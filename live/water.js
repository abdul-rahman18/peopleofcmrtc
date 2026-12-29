// Water gun matches: who is online to play, the teams they make, and every match. It is separate
// from the campus room (worker.js), so publishing one never disconnects the other. It sleeps
// whenever no match is on, which keeps it inside the free plan. Supabase confirms who each player
// is, as in the campus room, and matches pay nothing, so this needs no secret key.
// `npm run build:water` packs it with the rules into dist/water/worker.js.
import { DurableObject } from 'cloudflare:workers'
import { Match, PER_TEAM, TICK } from '../src/game/water/rules'

const FULL = 60
const RATE = 40 // messages a second from one player
const QUIET = 20000 // a player whose game stopped reporting leaves the match
const CHECK = 300000 // ask Supabase again about someone after this long
// The free plan's daily allowance is shared with the campus room, which stops when it runs out.
// 20 messages count as one request.
const DAY_MESSAGES = 500000
const DAY_MS = 3 * 3600000
const USED_UP = 'The water tanks are empty for today. They fill up again at 5:30 in the morning'

const card = (p) => ({ id: p.id, name: p.name, character: p.character })

export class Water extends DurableObject {
  matches = new Map() // room -> { match, heard }
  counts = new Map() // socket -> [second, messages]
  asked = new Map() // player -> when they last invited someone
  used = null // { day, messages, ms }

  sockets() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === 1)
  }
  /** Everyone signed in. It lives on the sockets themselves, so it survives sleeping. */
  players() {
    return this.sockets().map((ws) => ({ ws, ...ws.deserializeAttachment() })).filter((p) => p.id)
  }
  save(p, change) {
    const { ws, ...rest } = Object.assign(p, change)
    ws.serializeAttachment(rest)
  }
  async fetch() {
    const [client, server] = Object.values(new WebSocketPair())
    const all = this.sockets(), silent = all.filter((ws) => { const a = ws.deserializeAttachment(); return !a?.id && Date.now() - (a?.since ?? 0) > 10000 })
    for (const ws of silent) ws.close(4000, 'Sign in took too long')
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ since: Date.now() })
    if (all.length - silent.length >= FULL * 2) server.close(1013, 'Try again')
    return new Response(null, { status: 101, webSocket: client })
  }
  send(ws, data) {
    try { ws.send(typeof data === 'string' ? data : JSON.stringify(data)) } catch { /* its close event follows */ }
  }
  async webSocketMessage(ws, data) {
    const now = Date.now(), c = this.counts.get(ws)
    if (!c || now - c[0] > 1000) this.counts.set(ws, [now, 1])
    else if (++c[1] > RATE) return this.drop(ws, 1008, 'Too many messages')
    if (typeof data !== 'string' || data.length > 6000) return this.drop(ws, 1008, 'Bad message')
    let m
    try { m = JSON.parse(data) } catch { return this.drop(ws, 1003, 'Bad message') }
    const p = { ws, ...ws.deserializeAttachment() }
    if (!p.id) return m?.k === 'hello' && !p.busy ? this.hello(p, m.token) : undefined
    if (m?.k === 's') {
      const on = this.matches.get(p.room)
      if (on) { on.messages++; on.match.input(p.id, m.s, now) }
      return
    }
    if (m?.k === 'token' && typeof m.token === 'string') return this.save(p, { token: m.token })
    if (m?.k === 'quit') return this.quit(p)
    if (m?.k === 'invite') return this.invite(p, m.to, now)
    if (m?.k === 'team') return this.turn(p, m.team)
    if (m?.k === 'start') return this.start(p, now)
    if (m?.k === 'make' || m?.k === 'join') {
      if (now - p.checked > CHECK) {
        const who = await this.whois(p.token)
        if (who && who.status !== 'active') return this.drop(ws, 4001, 'Not allowed in')
        // Anything may have changed while asking
        Object.assign(p, ws.deserializeAttachment())
        if (who) this.save(p, { checked: now })
      }
      if (ws.readyState === 1) this.enter(p, m.k === 'join' ? m.room : undefined)
    }
  }
  async hello(p, token) {
    this.save(p, { busy: true })
    const who = await this.whois(token), { ws } = p
    if (ws.readyState !== 1) return
    if (!who) return ws.close(1011, 'Try again')
    if (who.status !== 'active' || !who.name) return ws.close(4001, 'Not allowed in')
    const all = this.players(), old = all.find((o) => o.id === who.id)
    if (!old && all.length >= FULL) return ws.close(1013, 'Full')
    if (old) this.drop(old.ws, 4002, 'Opened in another tab')
    this.save(p, { busy: false, id: who.id, name: who.name, character: who.character, token, checked: Date.now(), room: null, team: 0, since: Date.now() })
    this.send(ws, { k: 'ready', me: who.id })
    this.lobby()
  }
  async webSocketClose(ws) {
    this.gone(ws)
  }
  async webSocketError(ws) {
    this.gone(ws)
  }
  drop(ws, code, reason) {
    this.gone(ws)
    ws.close(code, reason)
  }
  gone(ws) {
    const p = ws.deserializeAttachment()
    this.counts.delete(ws)
    if (!p?.id) return
    this.asked.delete(p.id)
    ws.serializeAttachment({}) // forgotten at once, even if the other side never confirms the close
    this.matches.get(p.room)?.match.remove(p.id)
    this.lobby()
  }

  // ------------------------------------------------------------------ Teams
  /** Rooms are the players in them. The one who came first starts the matches. */
  rooms(all = this.players()) {
    const rooms = new Map()
    for (const p of all.filter((q) => q.room).sort((a, b) => a.joined - b.joined)) {
      const r = rooms.get(p.room) ?? { id: p.room, host: p.id, playing: this.matches.has(p.room), teams: [[], []] }
      r.teams[p.team].push(p.id)
      rooms.set(p.room, r)
    }
    return rooms
  }
  lobby() {
    const all = this.players(), text = JSON.stringify({ k: 'lobby', people: all.map(card), rooms: [...this.rooms(all).values()] })
    for (const p of all) this.send(p.ws, text)
  }
  enter(p, id) {
    if (p.room) { if (p.room === id) return; this.leave(p) }
    const room = id === undefined ? undefined : this.rooms().get(id)
    if (id !== undefined && !room) { this.lobby(); return this.send(p.ws, { k: 'say', text: 'That team has left' }) }
    if (room?.playing) { this.lobby(); return this.send(p.ws, { k: 'say', text: 'That match is still going. Try again in a moment' }) }
    const [a, b] = room?.teams ?? [[], []], team = a.length > b.length ? 1 : 0
    if ((room?.teams[team].length ?? 0) >= PER_TEAM) { this.lobby(); return this.send(p.ws, { k: 'say', text: 'That room is full' }) }
    this.save(p, { room: room?.id ?? crypto.randomUUID().slice(0, 8), team, joined: Date.now() })
    this.lobby()
  }
  leave(p) {
    this.matches.get(p.room)?.match.remove(p.id)
    this.save(p, { room: null })
  }
  quit(p) {
    if (!p.room) return
    this.leave(p)
    this.lobby()
  }
  turn(p, team) {
    const room = this.rooms().get(p.room)
    if (!room || room.playing || (team !== 0 && team !== 1) || team === p.team || room.teams[team].length >= PER_TEAM) return
    this.save(p, { team })
    this.lobby()
  }
  invite(p, to, now) {
    if (!p.room || typeof to !== 'string' || now < (this.asked.get(p.id) ?? 0)) return
    const who = this.players().find((o) => o.id === to)
    if (!who || who.id === p.id || who.room === p.room) return
    if (this.matches.has(who.room)) return this.send(p.ws, { k: 'say', text: `${who.name} is in a match` })
    this.asked.set(p.id, now + 1500)
    this.send(who.ws, { k: 'invite', from: p.id, name: p.name, room: p.room })
  }

  // ------------------------------------------------------------------ Matches
  async start(p, now) {
    const room = this.rooms().get(p.room)
    if (!room || room.playing || room.host !== p.id) return
    if (!room.teams[0].length || !room.teams[1].length) return this.send(p.ws, { k: 'say', text: 'Both teams need someone' })
    if (!this.used) this.used = (await this.ctx.storage.get('used')) ?? { day: '', messages: 0, ms: 0 }
    const day = new Date(now).toISOString().slice(0, 10)
    if (this.used.day !== day) this.used = { day, messages: 0, ms: 0 }
    if (this.used.messages > DAY_MESSAGES || this.used.ms > DAY_MS) return this.send(p.ws, { k: 'say', text: USED_UP })
    // Someone may have left while the storage was read
    const all = this.players().filter((o) => o.room === p.room)
    if (this.matches.has(p.room) || ![0, 1].every((t) => all.some((o) => o.team === t))) return
    const list = all.map((o) => ({ ...card(o), team: o.team }))
    this.matches.set(p.room, { match: new Match(list, Date.now()), messages: 0 })
    for (const o of all) this.send(o.ws, { k: 'match', players: list, t: Date.now() })
    this.lobby()
    this.timer ??= setInterval(() => this.tick(), TICK)
    this.awake ??= Date.now()
  }
  tick() {
    const now = Date.now(), all = this.players()
    let over = false
    for (const [id, on] of this.matches) {
      const { match } = on, here = all.filter((o) => o.room === id && match.players.has(o.id))
      for (const o of here) if (now - match.players.get(o.id).heard > QUIET) { this.leave(o); this.send(o.ws, { k: 'say', text: 'You left the match because your game went quiet' }); this.send(o.ws, { k: 'out' }); over = true }
      const { tick, spawns } = match.step(now), text = JSON.stringify(tick)
      for (const o of here) {
        const s = spawns.get(o.id)
        if (s) this.send(o.ws, s)
        this.send(o.ws, text)
      }
      if (!match.end) continue
      for (const o of here) this.send(o.ws, match.end)
      this.matches.delete(id)
      this.used.messages += on.messages
      over = true
    }
    if (!over) return
    this.lobby()
    if (this.matches.size) return
    clearInterval(this.timer)
    this.timer = undefined
    this.used.ms += now - this.awake
    this.awake = undefined
    this.ctx.waitUntil(this.ctx.storage.put('used', this.used))
  }
  // undefined means Supabase could not be reached.
  async whois(token) {
    if (typeof token !== 'string') return { status: 'signed out' }
    try {
      const res = await fetch(this.env.SUPABASE_URL + '/rest/v1/rpc/game_me', {
        method: 'POST',
        headers: { apikey: this.env.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: '{}',
      })
      if (res.ok) return await res.json()
      return res.status < 500 && res.status !== 429 ? { status: 'signed out' } : undefined
    } catch {
      return undefined
    }
  }
}

export default {
  fetch(request, env) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('People of CMRTC')
    return env.WATER.get(env.WATER.idFromName('cmrtc'), { locationHint: 'apac' }).fetch(request)
  },
}
