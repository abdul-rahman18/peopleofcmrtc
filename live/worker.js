// The shared live campus: one room that passes positions, balls and chat between
// players. It stores no play data. Points, tokens and bans live in Supabase, and
// Supabase confirms who each player is, so this needs no secret key.
import { DurableObject } from 'cloudflare:workers'
import { Voice } from './voice.js'

const TICK = 100 // everyone's movement goes out together, ten times a second
const FULL = 60
const WAITING = 100 // connections that have not finished signing in
const SPEED = 12 // metres a second; a fast cycle is 7.8
const anims = new Set(['idle', 'walk', 'run', 'jump', 'wave', 'sit', 'lift', 'sweep', 'throw', 'clap', 'cheer', 'dance', 'laugh', 'stretch', 'talk', 'shake', 'five', 'bump', 'namaste', 'ride'])
const greets = new Set(['shake', 'five', 'bump', 'dance'])
const activities = new Set(['cricket', 'football', 'basketball', 'badminton', 'weights', 'treadmill', 'spot', 'study', 'class'])
const walls = new Set(['wall-gate', 'wall-east', 'wall-court', 'wall-block-a'])
const near = (n, a, b) => (Number.isFinite(n) && n >= a && n <= b ? Math.round(n * 100) / 100 : undefined)
const all = (list) => (list.includes(undefined) ? undefined : list)

export function readState(m) {
  const pos = all([near(m.x, -171, 69), near(m.y, -5, 30), near(m.z, -239, 3), near(m.yaw, -1000, 1000)])
  if (!pos || !anims.has(m.anim)) return
  return [...pos, m.anim, activities.has(m.activity) ? m.activity : null]
}
export function readEvent(e) {
  if (e?.type === 'chat' && typeof e.text === 'string') {
    const text = e.text.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, 120)
    return text ? { type: 'chat', text } : undefined
  }
  if (e?.type === 'greet' && greets.has(e.act) && typeof e.to === 'string' && e.to.length <= 64) return { type: 'greet', to: e.to, act: e.act, ok: e.ok === true }
  if (e?.type === 'paint' && walls.has(e.wall)) return { type: 'paint', wall: e.wall }
  if (e?.type === 'ball' && ['cricket', 'football', 'basketball', 'badminton'].includes(e.sport)) {
    const n = all([
      near(e.x, -171, 69), near(e.y, -20, 60), near(e.z, -239, 3),
      near(e.vx, -60, 60), near(e.vy, -60, 60), near(e.vz, -60, 60),
    ])
    if (n) return { type: 'ball', sport: e.sport, x: n[0], y: n[1], z: n[2], vx: n[3], vy: n[4], vz: n[5] }
  }
}

export class Campus extends DurableObject {
  players = new Map() // id -> player with an open socket
  left = []
  waiting = new Map() // socket -> has it said who it is
  voice = new Voice(this.players, this.env ?? {}, this.ctx?.storage)

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair())
    server.accept()
    if (this.waiting.size >= WAITING) {
      // Make room by dropping the oldest connection that never said who it is.
      const idle = [...this.waiting].find(([, spoke]) => !spoke)?.[0]
      idle?.close(4000, 'Sign in took too long')
      this.waiting.delete(idle)
    }
    if (this.waiting.size >= WAITING) server.close(1013, 'Try again')
    else this.connect(server)
    return new Response(null, { status: 101, webSocket: client })
  }
  connect(ws) {
    let p,
      ended = false,
      busy = false,
      start = Date.now(),
      count = 0
    this.waiting.set(ws, false)
    // Forget the connection at once. A silent client may never confirm that it closed.
    const end = () => {
      if (ended) return
      ended = true
      clearTimeout(wait)
      this.waiting.delete(ws)
      if (p) this.remove(p)
    }
    const drop = (code, reason) => {
      end()
      ws.close(code, reason)
    }
    const wait = setTimeout(() => !p && drop(4000, 'Sign in took too long'), 10000)
    ws.addEventListener('message', async ({ data }) => {
      // Someone removed or replaced can't keep talking by ignoring the close.
      if (ended || (p && this.players.get(p.id) !== p)) return
      const now = Date.now()
      if (now - start > 1000) [start, count] = [now, 0]
      if (++count > 20 || typeof data !== 'string' || data.length > (data.startsWith('{"k":"v"') ? 60000 : 6000)) return drop(1008, 'Too many messages')
      let m
      try {
        m = JSON.parse(data)
      } catch {
        return drop(1003, 'Bad message')
      }
      if (!p) {
        if (m?.k !== 'hello' || busy) return
        busy = true
        this.waiting.set(ws, true)
        const who = await this.whois(m.token)
        if (ended || ws.readyState !== WebSocket.OPEN) return
        if (!who) return drop(1011, 'Try again')
        if (who.status !== 'active' || !who.name) return drop(4001, 'Not allowed in')
        const old = this.players.get(who.id)
        if (!old && this.players.size >= FULL) return drop(1013, 'Campus is full')
        this.waiting.delete(ws)
        if (old) {
          this.remove(old)
          old.ws.close(4002, 'Opened in another tab')
        }
        p = { ws, id: who.id, name: who.name, character: who.character, admin: who.admin === true, token: m.token, checked: now, heard: now, shown: false, dirty: false, state: null, at: 0, arrives: 0, next: {} }
        this.voice.joined(p)
        this.players.set(p.id, p)
        ws.send('{"k":"ready","ride":true}')
        const here = [...this.players.values()].filter((o) => o.shown)
        ws.send(JSON.stringify({ k: 'peers', t: now, join: here.map(card), s: here.map((o) => [o.id, ...o.state]) }))
        this.timer ??= setInterval(() => this.tick(), TICK)
      } else if (m?.k === 's') {
        const state = readState(m)
        if (!state) return
        p.heard = now
        if (p.state) {
          // Same rule as the database: a jump waits as long as the walk would take.
          const metres = Math.hypot(state[0] - p.state[0], state[1] - p.state[1], state[2] - p.state[2])
          const arrives = Math.max(p.arrives, p.at) + (metres / SPEED) * 1000
          if (arrives > now + 500) return
          p.arrives = arrives
        }
        p.state = state
        p.at = now
        p.dirty = true
      } else if (m?.k === 'token' && typeof m.token === 'string') p.token = m.token
      else if (m?.k === 'v') await this.voice.hear(p, m)
      else if (m?.k === 'e') {
        const event = readEvent(m.event)
        if (!event || now < (p.next[event.type] || 0)) return
        if (event.type === 'greet' && (event.to === p.id || !this.players.get(event.to)?.shown)) return
        p.next[event.type] = now + { chat: 1000, paint: 10000, ball: 100, greet: 500 }[event.type]
        this.send({ k: 'event', event: { ...event, from: p.id } })
      }
    })
    ws.addEventListener('close', end)
    ws.addEventListener('error', end)
  }
  remove(p) {
    if (this.players.get(p.id) !== p) return
    this.players.delete(p.id)
    this.voice.left(p)
    if (p.shown) this.left.push(p.id)
  }
  send(data) {
    const text = JSON.stringify(data)
    for (const p of this.players.values())
      try {
        p.ws.send(text)
      } catch {
        this.remove(p)
      }
  }
  tick() {
    const now = Date.now(),
      join = [],
      s = []
    for (const p of this.players.values()) {
      if (now - p.heard > 300000) {
        this.remove(p)
        p.ws.close(4000, 'Away too long')
        continue
      }
      // A player whose tab went quiet leaves the campus until they move again.
      if (p.shown && now - p.heard > 15000) {
        p.shown = false
        this.left.push(p.id)
      }
      if (p.dirty) {
        if (!p.shown) join.push(card(p))
        p.shown = true
        p.dirty = false
        // How old it is lets the game draw an even walk from uneven updates
        s.push([p.id, ...p.state, now - p.at])
      }
      if (now - p.checked > 60000) {
        p.checked = now
        void this.recheck(p)
      }
    }
    this.voice.tick(now)
    // Someone who reopened the game in another tab left and joined at once: that is just a join.
    const back = new Set(join.map((p) => p.id))
    const left = this.left.filter((id) => !back.has(id))
    // Cleared before sending, because a failed send adds to it for the next tick.
    this.left = []
    if (join.length || s.length || left.length) this.send({ k: 'peers', t: now, left, join, s })
    if (!this.players.size && !this.left.length) {
      clearInterval(this.timer)
      this.timer = undefined
    }
  }
  // Bans and kicks reach the live campus within a minute.
  async recheck(p) {
    const who = await this.whois(p.token)
    if (who) p.admin = who.admin === true
    if (who && who.status !== 'active') {
      this.remove(p)
      p.ws.close(4001, 'Removed')
    } else if (who && this.players.get(p.id) === p && JSON.stringify([who.name, who.character]) !== JSON.stringify([p.name, p.character])) {
      // New clothes or a corrected name reach everyone without reconnecting
      p.name = who.name
      p.character = who.character
      if (p.shown) this.send({ k: 'peers', t: Date.now(), left: [], join: [card(p)], s: [] })
    }
  }
  // undefined means Supabase could not be reached, which is not a reason to remove anyone.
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
const card = (p) => ({ id: p.id, name: p.name, character: p.character })

export default {
  fetch(request, env) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('People of CMRTC live campus')
    // Keeps the room in Asia, close to the players. It stays where it was first opened.
    return env.CAMPUS.get(env.CAMPUS.idFromName('cmrtc'), { locationHint: 'apac' }).fetch(request)
  },
}
