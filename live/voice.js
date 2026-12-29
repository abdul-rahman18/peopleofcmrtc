// Voice for the live campus. The sound itself runs through Cloudflare Realtime and is never
// stored. This file only decides who may hear whom, and Realtime sends nobody anything else.
const API = 'https://rtc.live.cloudflare.com/v1/'
export const NEAR = 20 // metres at which a mic starts to be heard
const LOSE = 25 // and at which it stops, so walking along the edge doesn't flicker
const MOST = 8 // voices one player hears at once, the closest first
const TEAM = 10
const AWAY = 10000 // a host who left the auditorium this long ago is no longer the host
const HUSH = 24 * 3600e3 // an admin's mute ends by itself after a day
// Realtime's free allowance is 1,000 GB a month. Voice stops well before that, so it can never cost anything.
const MONTH_BYTES = 600e9
const STREAM = 8000 // bytes a second, a generous guess for one voice

/** The auditorium above the library. Keep equal to `hall` in src/game/plan.ts, which a test checks. */
export const hall = { rect: [-70.2, -24.2, -187.4, -159.6], y0: 5.2, y1: 10.5, stage: [-33, -24.2, -184, -163] }
const within = (r, s) => s[0] >= r[0] && s[0] <= r[1] && s[2] >= r[2] && s[2] <= r[3]
export const inHall = (s) => !!s && s[1] >= hall.y0 && s[1] <= hall.y1 && within(hall.rect, s)
export const onStage = (s) => inHall(s) && within(hall.stage, s)

const fresh = () => ({ out: null, making: 0, turn: 0, mutes: new Set(), session: null, pulls: new Map(), mids: 0, busy: 0, retry: new Map(), told: '', next: {} })

export class Voice {
  teams = new Map() // player id -> the set of ids in their team
  invites = new Map() // invited id -> { from, until }
  host = null // { id, open, quiet, seen }
  hushed = {} // ids an admin muted -> until when
  used = { month: '', bytes: 0 }
  saved = 0
  synced = 0

  constructor(players, env, storage) {
    this.players = players
    this.env = env
    this.storage = storage
    this.on = !!(env.REALTIME_APP_ID && env.REALTIME_APP_SECRET)
    this.loaded = this.load()
  }
  async load() {
    if (!this.on || !this.storage) return
    this.hushed = (await this.storage.get('hushed')) ?? {}
    this.used = (await this.storage.get('used')) ?? this.used
  }
  async api(method, path, body) {
    const res = await fetch(`${API}apps/${this.env.REALTIME_APP_ID}/${path}`, {
      method,
      headers: { Authorization: 'Bearer ' + this.env.REALTIME_APP_SECRET, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(8000),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok || !data || data.errorCode) throw Error(`Voice ${path.split('/').slice(-1)}: ${res.status} ${data?.errorCode ?? ''}`)
    return data
  }
  tell(p, data) {
    try {
      p.ws.send(JSON.stringify({ k: 'v', ...data }))
    } catch {
      // The room notices a dead connection by itself
    }
  }
  here(p) {
    return this.players.get(p.id) === p
  }
  isHushed(id) {
    return (this.hushed[id] ?? 0) > Date.now()
  }
  spent() {
    const month = new Date().toISOString().slice(0, 7)
    if (this.used.month !== month) this.used = { month, bytes: 0 }
    return this.used.bytes > MONTH_BYTES
  }

  joined(p) {
    p.voice = fresh()
  }
  left(p) {
    const v = p.voice
    if (!v) return
    this.stop(p)
    void this.unhear(p)
    if (this.host?.id === p.id) this.host = null
    const team = this.teams.get(p.id)
    if (team && ![...team].some((id) => this.players.has(id))) for (const id of team) this.teams.delete(id)
  }

  /** Messages from one player. Everything is checked here, because a browser can send anything. */
  async hear(p, m) {
    const v = p.voice, now = Date.now()
    if (!this.on || !v) return
    const often = (ms) => (now < (v.next[m.op] ?? 0) ? true : ((v.next[m.op] = now + ms), false))
    const other = typeof m.to === 'string' ? this.players.get(m.to) : undefined
    if (m.op === 'mic') {
      if (often(400) || typeof m.sdp !== 'string' || typeof m.mid !== 'string' || !['near', 'team'].includes(m.to)) return
      return this.publish(p, m)
    }
    if (m.op === 'live') {
      if (v.out && v.out.turn === m.turn) v.out.live = true
    } else if (m.op === 'off') this.stop(p)
    else if (m.op === 'answer') return this.answered(p, m)
    else if (m.op === 'fail') {
      if (!often(2000)) await this.unhear(p)
    } else if (m.op === 'relay') {
      if (!often(600000)) await this.relay(p)
    } else if (m.op === 'mute') {
      if (Array.isArray(m.ids)) v.mutes = new Set(m.ids.filter((id) => typeof id === 'string' && id.length <= 64).slice(0, 300))
    } else if (m.op === 'invite') {
      if (often(1000) || !other || other === p || this.teams.get(p.id)?.has(other.id) || other.voice.mutes.has(p.id)) return
      this.invites.set(other.id, { from: p.id, until: now + 60000 })
      this.tell(other, { op: 'invite', from: p.id, name: p.name })
    } else if (m.op === 'join') {
      const i = this.invites.get(p.id), from = i && i.until > now ? this.players.get(i.from) : undefined
      this.invites.delete(p.id)
      if (!from) return this.tell(p, { op: 'note', text: 'That invitation has ended' })
      const team = this.teams.get(from.id) ?? new Set([from.id])
      if (team.size >= TEAM) for (const id of team) if (!this.players.has(id)) (team.delete(id), this.teams.delete(id))
      if (team.size >= TEAM) return this.tell(p, { op: 'note', text: 'That team is full' })
      this.leave(p)
      this.teams.set(from.id, team.add(from.id).add(p.id))
      this.teams.set(p.id, team)
    } else if (m.op === 'leave') this.leave(p)
    else if (m.op === 'host') {
      if (!onStage(p.state) || (this.host && !p.admin) || this.isHushed(p.id)) return
      this.host = { id: p.id, open: false, quiet: new Set(), seen: now }
    } else if (m.op === 'end') {
      if (this.host && (this.host.id === p.id || p.admin)) this.host = null
    } else if (m.op === 'open') {
      if (this.host?.id === p.id) this.host.open = m.on === true
    } else if (m.op === 'quiet') {
      // The host's mute covers the auditorium only, and ends with the session
      if (this.host?.id !== p.id || typeof m.to !== 'string' || m.to === p.id) return
      if (m.on === true && other) this.host.quiet.add(m.to)
      else this.host.quiet.delete(m.to)
    } else if (m.op === 'hush') {
      if (!p.admin || typeof m.to !== 'string' || (m.on === true && (!other || other.admin))) return
      if (m.on === true) {
        this.hushed[m.to] = now + HUSH
        this.stop(other, 'An admin muted you')
        if (this.host?.id === m.to) this.host = null
      } else delete this.hushed[m.to]
      for (const id in this.hushed) if (!this.isHushed(id)) delete this.hushed[id]
      await this.storage?.put('hushed', this.hushed)
    } else return
    this.sync()
  }
  leave(p) {
    const team = this.teams.get(p.id)
    if (!team) return
    team.delete(p.id)
    this.teams.delete(p.id)
    if (team.size < 2) for (const id of team) this.teams.delete(id)
    if (p.voice.out?.to === 'team') this.stop(p, 'You left the team, so your mic is off')
  }

  /** Every time a mic is switched on or changes who it is for, it becomes a new stream. Nobody keeps an old one. */
  async publish(p, m) {
    const v = p.voice
    this.stop(p)
    const no = (why) => this.tell(p, { op: 'off', turn: m.turn, why })
    await this.loaded
    if (this.isHushed(p.id)) return no('An admin muted you')
    if (this.spent()) return no('Voice is used up for this month')
    if (m.to === 'team' && !this.teams.has(p.id)) return no('Invite someone to your team first')
    // Sound only: a camera or screen would use up the free allowance
    if (/^m=(?!audio)/m.test(m.sdp) || (m.sdp.match(/^m=/gm) ?? []).length !== 1) return no('The mic could not start')
    const turn = ++v.making
    try {
      const { sessionId } = await this.api('POST', 'sessions/new')
      const r = await this.api('POST', `sessions/${sessionId}/tracks/new`, {
        sessionDescription: { type: 'offer', sdp: m.sdp },
        tracks: [{ location: 'local', mid: m.mid, trackName: 'mic' }],
      })
      if (r.tracks?.[0]?.errorCode) throw Error(r.tracks[0].errorCode)
      // Switched off, muted or gone while this was being set up
      if (v.making !== turn || !this.here(p)) return void this.close(sessionId, [m.mid])
      v.out = { session: sessionId, mid: m.mid, to: m.to, turn: m.turn, live: false }
      this.tell(p, { op: 'mic', turn: m.turn, sdp: r.sessionDescription.sdp })
    } catch (e) {
      console.error(String(e))
      if (v.making === turn) no('Voice is not answering. Try again')
    }
  }
  stop(p, why) {
    const v = p.voice, out = v.out
    v.making++
    v.out = null
    if (why) this.tell(p, { op: 'off', turn: out?.turn, why })
    if (out) void this.close(out.session, [out.mid])
  }
  /** Stops the sound at Realtime, whatever the browser does. Gives the streams that failed, or null when the whole connection is gone. */
  async close(session, mids) {
    try {
      const r = await this.api('PUT', `sessions/${session}/tracks/close`, { tracks: mids.map((mid) => ({ mid })), force: true })
      return new Set((r.tracks ?? []).filter((t) => t.errorCode && t.errorCode !== 'close_track_error').map((t) => t.mid))
    } catch (e) {
      if (String(e).includes(' 410 ')) return null
      console.error(String(e))
      return new Set(mids)
    }
  }

  /** 0 is no. 2 means equally loud everywhere, 1 means louder up close. */
  can(l, s, held) {
    const out = s.voice?.out
    if (!out?.live || l === s || !l.state || !s.state || !l.shown || !s.shown || l.voice.mutes.has(s.id) || this.isHushed(s.id)) return 0
    if (out.to === 'team') return this.teams.get(s.id)?.has(l.id) ? 2 : 0
    const a = inHall(l.state), b = inHall(s.state)
    if (a !== b) return 0
    if (a && this.host) return this.host.id === s.id || (this.host.open && !this.host.quiet.has(s.id)) ? 2 : 0
    const [x, y, z] = l.state, q = s.state
    // One floor doesn't hear another
    return Math.abs(y - q[1]) < 2.5 && Math.hypot(x - q[0], z - q[2]) < (held ? LOSE : NEAR) ? 1 : 0
  }
  /** Called by the room's clock. */
  tick(now) {
    if (!this.on || now - this.synced < 500) return
    const gap = Math.min(5, (now - this.synced) / 1000)
    this.synced = now
    let streams = 0
    for (const p of this.players.values()) {
      if (!p.shown && p.voice.out) this.stop(p, 'You were away, so your mic is off')
      streams += p.voice.pulls.size
    }
    this.spent()
    this.used.bytes += streams * STREAM * gap
    if (streams && now - this.saved > 60000) {
      this.saved = now
      void this.storage?.put('used', this.used)
    }
    if (this.host) {
      if (inHall(this.players.get(this.host.id)?.state)) this.host.seen = now
      else if (now - this.host.seen > AWAY) this.host = null
    }
    this.sync()
  }
  sync() {
    for (const l of this.players.values()) {
      void this.follow(l)
      this.report(l)
    }
  }
  wanted(l) {
    const list = []
    for (const s of this.players.values()) {
      const how = this.can(l, s, l.voice.pulls.has(s.voice?.out?.session))
      if (how) list.push({ s, how, far: how === 2 ? (s.id === this.host?.id ? -2 : -1) : Math.hypot(l.state[0] - s.state[0], l.state[2] - s.state[2]) })
    }
    return list.sort((a, b) => a.far - b.far).slice(0, MOST)
  }
  /** Brings what one player receives in line with what they may hear. One change at a time, as Realtime asks. */
  async follow(l) {
    const v = l.voice, now = Date.now()
    if (v.busy) {
      if (now - v.busy > 12000) await this.unhear(l)
      return
    }
    const want = new Map(this.wanted(l).map((w) => [w.s.voice.out.session, w]))
    const drop = [...v.pulls].filter(([session]) => !want.has(session))
    const add = this.spent() ? [] : [...want].filter(([session]) => !v.pulls.has(session) && !(v.retry.get(session) > now))
    if (!drop.length && !add.length) return
    v.busy = now
    const session = v.session
    if (drop.length) {
      const failed = await this.close(session, drop.map(([, q]) => q.mid))
      if (v.busy !== now || v.session !== session) return
      if (!failed) {
        v.pulls.clear()
        return this.unhear(l)
      }
      for (const [key, q] of drop) if (!failed.has(q.mid)) v.pulls.delete(key)
      if (failed.size) {
        v.busy = 0
        return
      }
    }
    // Closed streams leave a trace in the connection, so start a clean one now and then
    if (v.mids > 60 && !v.pulls.size) await this.unhear(l)
    else v.busy = 0
    if (!add.length || v.busy || !this.here(l)) return
    v.busy = now
    try {
      if (!v.session) {
        const made = (await this.api('POST', 'sessions/new')).sessionId
        if (v.busy !== now) return
        v.session = made
        v.turn++
      }
      const mine = v.session
      const r = await this.api('POST', `sessions/${mine}/tracks/new`, { tracks: add.map(([sessionId]) => ({ location: 'remote', sessionId, trackName: 'mic' })) })
      if (v.busy !== now || v.session !== mine) return void this.close(mine, (r.tracks ?? []).filter((t) => t.mid).map((t) => t.mid))
      for (const t of r.tracks ?? []) {
        const w = want.get(t.sessionId)
        if (!w) continue
        if (t.errorCode || !t.mid) v.retry.set(t.sessionId, now + 2000)
        else {
          v.pulls.set(t.sessionId, { id: w.s.id, mid: t.mid })
          v.mids++
        }
      }
      if (v.retry.size > 100) v.retry.clear()
      if (r.requiresImmediateRenegotiation && r.sessionDescription) this.tell(l, { op: 'offer', turn: v.turn, sdp: r.sessionDescription.sdp })
      else v.busy = 0
      this.report(l)
    } catch (e) {
      console.error(String(e))
      for (const [session] of add) v.retry.set(session, now + 3000)
      if (v.busy === now) await this.unhear(l)
    }
  }
  async answered(p, m) {
    const v = p.voice, busy = v.busy
    if (!busy || m.turn !== v.turn || typeof m.sdp !== 'string' || v.answering) return
    v.answering = true
    try {
      await this.api('PUT', `sessions/${v.session}/renegotiate`, { sessionDescription: { type: 'answer', sdp: m.sdp } })
      if (v.busy === busy) v.busy = 0
    } catch (e) {
      console.error(String(e))
      if (v.busy === busy) await this.unhear(p)
    } finally {
      v.answering = false
    }
    void this.follow(p)
  }
  /** Drops everything one player receives. The next sync starts again. */
  async unhear(p) {
    const v = p.voice, { session, pulls } = v
    v.session = null
    v.pulls = new Map()
    v.mids = 0
    v.busy = 0
    if (!session) return
    this.tell(p, { op: 'reset' })
    if (pulls.size) await this.close(session, [...pulls.values()].map((q) => q.mid))
  }
  /** For networks that block direct sound, such as some college Wi-Fi. */
  async relay(p) {
    if (!this.env.TURN_KEY_ID || !this.env.TURN_KEY_SECRET || this.spent()) return
    try {
      const res = await fetch(`${API}turn/keys/${this.env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + this.env.TURN_KEY_SECRET, 'Content-Type': 'application/json' },
        body: '{"ttl":14400}',
      })
      if (res.ok) this.tell(p, { op: 'relay', servers: (await res.json()).iceServers })
    } catch (e) {
      console.error(String(e))
    }
  }
  /** What the player's screen shows. Sent only when it changes. */
  report(l) {
    const v = l.voice, out = v.out, h = this.host
    let heard = 0
    if (out) for (const o of this.players.values()) if (o.voice.pulls.has(out.session)) heard++
    const hear = []
    for (const [session, q] of v.pulls) {
      const s = this.players.get(q.id), how = s?.voice.out?.session === session ? this.can(l, s, true) : 0
      if (how) hear.push([q.id, q.mid, how])
    }
    const name = (id) => ({ id, name: this.players.get(id)?.name })
    const text = JSON.stringify({
      op: 'state',
      hear,
      heard,
      team: [...(this.teams.get(l.id) ?? [])].filter((id) => id !== l.id && this.players.has(id)).map(name),
      hall: inHall(l.state) ? { host: h ? name(h.id) : null, open: !!h?.open, quiet: h ? [...h.quiet] : [], stage: onStage(l.state) } : null,
      hushed: this.isHushed(l.id),
      ...(l.admin ? { admin: true, silent: Object.keys(this.hushed).filter((id) => this.isHushed(id)) } : {}),
    })
    if (text === v.told) return
    v.told = text
    this.tell(l, JSON.parse(text))
  }
}
