// The rules of a water gun match. The live server runs this file to decide every hit, and the
// browser runs it to move the player, draw the water and play practice matches.
// Metres and seconds. Yaw 0 looks along +z, as on campus.
export type Team = 0 | 1
export const TEAMS = ['Blue', 'Orange'] as const
export const PER_TEAM = 4
export const TICK = 50 // milliseconds between server steps
export const MATCH_MS = 180000
export const READY_MS = 4000
export const OUT_MS = 3000
export const SAFE_MS = 1500
export const goalFor = (players: number) => (players <= 2 ? 5 : 10)

export const RUN = 4.6
export const JUMP = 4.3
export const FALL = 12
export const EYE = 1.58
export const BODY = 0.3
export const TANK_MAX = 100
export const SHOT_MS = 100
const SHOT_COST = 2
const FILL = 75 // tank points a second beside a water tank
const WET = 9 // out of 100, for each splash
const DRY = 9 // wetness lost a second, after a while without a splash
const SPEED = 17
const LIFT = 1.2
export const DROP = 7
const REACH = 0.4 // how close water must pass to a player's middle
const TALL = 1.78
export const LIFE = 1.5

export const room = { x: 9, z: 14, h: 4.2 }
/** x0, x1, z0, z1, height and how it looks. */
export type Cover = { x0: number; x1: number; z0: number; z1: number; h: number; look: 'wall' | 'low' | 'pillar' | 'drums' | 'tank' }
const half: Cover[] = [
  { x0: -2.6, x1: 2.6, z0: -10.3, z1: -10, h: 2.3, look: 'wall' },
  { x0: -4.9, x1: -4.2, z0: -5.4, z1: -4.7, h: room.h, look: 'pillar' },
  { x0: 4.2, x1: 4.9, z0: -5.4, z1: -4.7, h: room.h, look: 'pillar' },
  { x0: -7.6, x1: -5.4, z0: -8, z1: -7.7, h: 1.25, look: 'low' },
  { x0: -0.6, x1: 2.2, z0: -6.6, z1: -6.3, h: 1.25, look: 'low' },
  { x0: -9, x1: -6.9, z0: -2.6, z1: -2.35, h: 2.3, look: 'wall' },
  { x0: -3.6, x1: -1.6, z0: -2.7, z1: -2.4, h: 1.25, look: 'low' },
  { x0: 6.1, x1: 7.3, z0: -3.4, z1: -2.2, h: 0.92, look: 'drums' },
  { x0: 6.6, x1: 7.2, z0: -9.4, z1: -8.8, h: 0.92, look: 'drums' },
  { x0: -8.55, x1: -7.15, z0: -13.15, z1: -11.75, h: 1.75, look: 'tank' },
]
export const covers: Cover[] = [
  ...half.flatMap((c) => [c, { ...c, x0: -c.x1, x1: -c.x0, z0: -c.z1, z1: -c.z0 }]),
  { x0: -0.7, x1: 0.7, z0: -0.7, z1: 0.7, h: 1.75, look: 'tank' },
]
export const tanks = covers.filter((c) => c.look === 'tank').map((c) => ({ x: (c.x0 + c.x1) / 2, z: (c.z0 + c.z1) / 2 }))
export const TANK_REACH = 1.75
export const atTank = (x: number, z: number) => tanks.some((t) => Math.hypot(t.x - x, t.z - z) < TANK_REACH)
export const spawnAt = (team: Team, slot: number) => {
  const s = team ? -1 : 1
  return { x: s * [-1, 1, -3, 3][slot % PER_TEAM], z: -12.4 * s, yaw: team ? Math.PI : 0 }
}

/** Keeps someone inside the room and out of the covers. */
export function push(p: { x: number; z: number }) {
  for (let pass = 0; pass < 2; pass++)
    for (const c of covers) {
      const cx = Math.max(c.x0, Math.min(p.x, c.x1)), cz = Math.max(c.z0, Math.min(p.z, c.z1))
      const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz)
      if (d >= BODY) continue
      if (d > 1e-6) { p.x = cx + (dx / d) * BODY; p.z = cz + (dz / d) * BODY; continue }
      const gaps = [p.x - c.x0, c.x1 - p.x, p.z - c.z0, c.z1 - p.z], k = gaps.indexOf(Math.min(...gaps))
      if (k === 0) p.x = c.x0 - BODY
      else if (k === 1) p.x = c.x1 + BODY
      else if (k === 2) p.z = c.z0 - BODY
      else p.z = c.z1 + BODY
    }
  p.x = Math.max(BODY - room.x, Math.min(room.x - BODY, p.x))
  p.z = Math.max(BODY - room.z, Math.min(room.z - BODY, p.z))
}

export type Vec = { x: number; y: number; z: number }
/** Where a straight line first meets a wall, cover, floor or ceiling: its share of the way, and which way that surface faces. */
export function meet(a: Vec, b: Vec): { t: number; n: Vec } | null {
  let t = 1, n: Vec | null = null
  const out = (from: number, to: number, lim: number, x: number, y: number, z: number) => {
    if (to <= lim || to === from) return
    const q = Math.max(0, (lim - from) / (to - from))
    if (q <= t) { t = q; n = { x, y, z } }
  }
  out(a.x, b.x, room.x, -1, 0, 0); out(-a.x, -b.x, room.x, 1, 0, 0)
  out(a.z, b.z, room.z, 0, 0, -1); out(-a.z, -b.z, room.z, 0, 0, 1)
  out(a.y, b.y, room.h, 0, -1, 0); out(-a.y, -b.y, 0, 0, 1, 0)
  for (const c of covers) {
    let lo = 0, hi = t, axis = -1
    const from = [a.x, a.y, a.z], way = [b.x - a.x, b.y - a.y, b.z - a.z], min = [c.x0, 0, c.z0], max = [c.x1, c.h, c.z1]
    for (let k = 0; k < 3 && hi >= lo; k++) {
      if (Math.abs(way[k]) < 1e-9) { if (from[k] < min[k] || from[k] > max[k]) hi = -1; continue }
      const p = (min[k] - from[k]) / way[k], q = (max[k] - from[k]) / way[k]
      if (Math.min(p, q) > lo) { lo = Math.min(p, q); axis = k }
      hi = Math.min(hi, Math.max(p, q))
    }
    if (hi < lo || lo > t) continue
    t = lo
    n = axis === 0 ? { x: -Math.sign(way[0]), y: 0, z: 0 } : axis === 2 ? { x: 0, y: 0, z: -Math.sign(way[2]) } : { x: 0, y: 1, z: 0 }
  }
  return n && { t, n }
}
export const sees = (a: Vec, b: Vec) => !meet(a, b)

export const facing = (yaw: number, pitch: number): Vec => ({ x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) })
/** The end of the water gun, for someone standing at p. */
export function muzzle(p: Vec, yaw: number, pitch: number): Vec {
  const f = facing(yaw, pitch)
  return { x: p.x + f.x * 0.75 - Math.cos(yaw) * 0.15, y: p.y + EYE - 0.13 + f.y * 0.75, z: p.z + f.z * 0.75 + Math.sin(yaw) * 0.15 }
}
const wobble = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s) - 0.5 }
/** One splash of water. The same shot number always flies the same way, so everybody sees what the server decided. */
export function squirt(p: Vec, yaw: number, pitch: number, shot: number): { at: Vec; v: Vec } {
  const at = muzzle(p, yaw, pitch), f = facing(yaw, pitch), eye = { x: p.x, y: p.y + EYE, z: p.z }
  // Held against a wall, the water comes out in front of the wall
  const wall = meet(eye, at)
  if (wall) { const t = Math.max(0, wall.t - 0.08); at.x = eye.x + (at.x - eye.x) * t; at.y = eye.y + (at.y - eye.y) * t; at.z = eye.z + (at.z - eye.z) * t }
  // The gun sits right of the eye and points at what the eye looks at
  const w = { x: eye.x + f.x * 9 - at.x, y: eye.y + f.y * 9 - at.y, z: eye.z + f.z * 9 - at.z }, l = Math.hypot(w.x, w.y, w.z)
  return { at, v: { x: (w.x / l) * SPEED + wobble(shot) * 0.7, y: (w.y / l) * SPEED + LIFT + wobble(shot + 0.3) * 0.6, z: (w.z / l) * SPEED + wobble(shot + 0.6) * 0.7 } }
}

type Spot = [t: number, x: number, y: number, z: number]
export type Fighter = Vec & {
  id: string; name: string; character: unknown; team: Team; slot: number
  yaw: number; pitch: number; fire: boolean; wet: number; tank: number
  soaks: number; soaked: number; shots: number; hits: number
  out: number; safe: number; at: number; stride: number; next: number; dry: number; lag: number; heard: number; trail: Spot[]
}
type Glob = Vec & { id: number; from: Fighter; v: Vec; born: number }
/** What the browser reports: place, look, trigger, and the match time it was drawing. */
export type Input = [x: number, y: number, z: number, yaw: number, pitch: number, fire: 0 | 1, seen: number]
export type Row = [id: string, x: number, y: number, z: number, yaw: number, pitch: number, fire: 0 | 1, wet: number, tank: number, out: 0 | 1, safe: 0 | 1]
export type Shot = [owner: string, shot: number, x: number, y: number, z: number, vx: number, vy: number, vz: number]
export type Hit = [from: string, to: string, x: number, y: number, z: number, soaked: 0 | 1]
export type Tick = { k: 't'; t: number; p: Row[]; g: Shot[]; h: Hit[]; score: [number, number]; left: number; ready: number }
export type Result = { id: string; name: string; team: Team; soaks: number; soaked: number; hits: number; shots: number }
export type End = { k: 'end'; winner: Team | null; score: [number, number]; rows: Result[]; why: 'goal' | 'time' | 'left' }
export type Spawn = { k: 'spawn'; x: number; z: number; yaw: number }

const r2 = (v: number) => Math.round(v * 100) / 100
const SWIFT = RUN + 0.9 // a little over running speed forgives an uneven connection
const LAG = 400

export class Match {
  players = new Map<string, Fighter>()
  score: [number, number] = [0, 0]
  goal: number
  end?: End
  private globs: Glob[] = []
  private last: number
  private begin: number
  private count = 0
  private rested = new Map<string, Fighter>()

  constructor(list: { id: string; name: string; character: unknown; team: Team }[], now: number) {
    this.last = now
    this.begin = now + READY_MS
    this.goal = goalFor(list.length)
    const slots = [0, 0]
    for (const p of list) {
      const slot = slots[p.team]++, s = spawnAt(p.team, slot)
      this.players.set(p.id, {
        ...p, slot, x: s.x, y: 0, z: s.z, yaw: s.yaw, pitch: 0, fire: false, wet: 0, tank: TANK_MAX,
        soaks: 0, soaked: 0, shots: 0, hits: 0, out: 0, safe: 0, at: now, stride: 1, next: 0, dry: 0, lag: 0, heard: now, trail: [],
      })
    }
  }
  remove(id: string) {
    const p = this.players.get(id)
    if (!p) return
    this.rested.set(id, p)
    this.players.delete(id)
  }
  /** Takes a report from a player. Anything they could not have done is left out. */
  input(id: string, m: unknown, now: number) {
    const p = this.players.get(id)
    if (!p || !Array.isArray(m) || m.length !== 7 || !m.every((v) => Number.isFinite(v))) return
    const [x, y, z, yaw, pitch, fire, seen] = m as Input
    p.heard = now
    p.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw))
    p.pitch = Math.max(-1.3, Math.min(1.3, pitch))
    p.lag = Math.max(0, Math.min(LAG, now - seen))
    const able = now >= this.begin && !p.out
    p.fire = able && fire === 1
    if (!able) { p.at = now; return }
    // Time earns distance and moving spends it, with enough saved up to forgive a short break in the connection
    p.stride = Math.min(4, p.stride + ((now - p.at) / 1000) * SWIFT)
    p.at = now
    const to = { x, z }
    push(to)
    const far = Math.hypot(to.x - p.x, to.z - p.z)
    if (far > p.stride) return
    if (far > 1.5 && !sees({ x: p.x, y: 0.5, z: p.z }, { x: to.x, y: 0.5, z: to.z })) return
    p.stride -= far
    p.x = to.x; p.z = to.z
    p.y = Math.max(0, Math.min((JUMP * JUMP) / (2 * FALL) + 0.05, y))
  }
  /** Moves the match on. Returns what everybody sees, and what only one player needs. */
  step(now: number): { tick: Tick; spawns: Map<string, Spawn> } {
    const dt = Math.max(0, Math.min(0.25, (now - this.last) / 1000)), shots: Shot[] = [], hits: Hit[] = [], spawns = new Map<string, Spawn>()
    this.last = now
    for (const p of this.players.values()) {
      if (p.out && now >= p.out) {
        const s = spawnAt(p.team, p.slot)
        Object.assign(p, { x: s.x, y: 0, z: s.z, yaw: s.yaw, pitch: 0, out: 0, wet: 0, tank: TANK_MAX, safe: now + SAFE_MS, at: now, stride: 1, fire: false, trail: [] })
        spawns.set(p.id, { k: 'spawn', ...s })
      }
      p.trail.push([now, p.x, p.y, p.z])
      while (p.trail.length > 2 && p.trail[1][0] < now - LAG - 50) p.trail.shift()
      if (p.out || now < this.begin || this.end) continue
      if (now > p.dry) p.wet = Math.max(0, p.wet - DRY * dt)
      const filling = atTank(p.x, p.z)
      if (filling) p.tank = Math.min(TANK_MAX, p.tank + FILL * dt)
      // A silent connection stops spraying
      if (!p.fire || now - p.heard > 700) { p.next = Math.max(p.next, now); continue }
      p.next = Math.max(p.next, now - 200)
      while (p.next <= now && p.tank >= SHOT_COST) {
        p.next += SHOT_MS; p.tank -= SHOT_COST; p.safe = 0
        const n = p.shots++, g = squirt(p, p.yaw, p.pitch, n)
        this.globs.push({ ...g.at, id: this.count++, from: p, v: g.v, born: now })
        shots.push([p.id, n, r2(g.at.x), r2(g.at.y), r2(g.at.z), r2(g.v.x), r2(g.v.y), r2(g.v.z)])
      }
    }
    if (!this.end) this.fly(dt, now, hits)
    if (!this.end) {
      const sides = [0, 1].map((t) => [...this.players.values()].some((p) => p.team === t))
      if (!sides[0] || !sides[1]) this.finish('left', sides[0] ? 0 : sides[1] ? 1 : null)
      else if (Math.max(...this.score) >= this.goal) this.finish('goal')
      else if (now > this.begin + MATCH_MS) this.finish('time')
    }
    return {
      tick: {
        k: 't', t: now, g: shots, h: hits, score: [...this.score], ready: Math.max(0, this.begin - now), left: Math.max(0, Math.min(MATCH_MS, this.begin + MATCH_MS - now)),
        p: [...this.players.values()].map((p) => [p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), r2(p.pitch), p.fire ? 1 : 0, Math.round(p.wet), Math.round(p.tank), p.out ? 1 : 0, now < p.safe ? 1 : 0]),
      },
      spawns,
    }
  }
  private finish(why: End['why'], winner: Team | null = this.score[0] === this.score[1] ? null : this.score[0] > this.score[1] ? 0 : 1) {
    const rows = [...this.players.values(), ...this.rested.values()].map(({ id, name, team, soaks, soaked, hits, shots }) => ({ id, name, team, soaks, soaked, hits, shots }))
    this.end = { k: 'end', winner, why, score: [...this.score], rows: rows.sort((a, b) => b.soaks - a.soaks || a.soaked - b.soaked) }
  }
  private fly(dt: number, now: number, hits: Hit[]) {
    const n = Math.max(1, Math.ceil(dt / 0.025)), h = dt / n
    this.globs = this.globs.filter((g) => {
      if (now - g.born > LIFE * 1000) return false
      for (let k = 0; k < n; k++) {
        const to = { x: g.x + g.v.x * h, y: g.y + g.v.y * h, z: g.z + g.v.z * h }
        g.v.y -= DROP * h
        const wall = meet(g, to), stop = wall ? wall.t : 1
        const at = this.touch(g, to, stop, now)
        if (at) { this.splash(g, at.who, at, now, hits); return false }
        if (wall) return false
        g.x = to.x; g.y = to.y; g.z = to.z
      }
      return true
    })
  }
  /** The first opponent in the way, standing where the shooter saw them. */
  private touch(g: Glob, to: Vec, stop: number, now: number) {
    let best: (Vec & { who: Fighter; t: number }) | null = null
    for (const p of this.players.values()) {
      if (p.team === g.from.team || p.out || now < p.safe) continue
      const s = spotAt(p.trail, now - g.from.lag) ?? [now, p.x, p.y, p.z]
      const dx = to.x - g.x, dz = to.z - g.z, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(stop, ((s[1] - g.x) * dx + (s[3] - g.z) * dz) / l)) : 0
      const x = g.x + dx * t, y = g.y + (to.y - g.y) * t, z = g.z + dz * t
      if (Math.hypot(x - s[1], z - s[3]) > REACH || y < s[2] || y > s[2] + TALL) continue
      if (!best || t < best.t) best = { who: p, x, y, z, t }
    }
    return best
  }
  private splash(g: Glob, p: Fighter, at: Vec, now: number, hits: Hit[]) {
    p.wet += WET; p.dry = now + 3500; g.from.hits++
    const done = p.wet >= 100
    if (done) {
      p.wet = 100; p.out = now + OUT_MS; p.fire = false; p.soaked++
      g.from.soaks++; this.score[g.from.team]++
    }
    hits.push([g.from.id, p.id, r2(at.x), r2(at.y), r2(at.z), done ? 1 : 0])
  }
}
function spotAt(trail: Spot[], t: number): Spot | undefined {
  for (let k = trail.length - 1; k > 0; k--) {
    const a = trail[k - 1], b = trail[k]
    if (a[0] > t) continue
    const q = Math.min(1, (t - a[0]) / Math.max(1, b[0] - a[0]))
    return [t, a[1] + (b[1] - a[1]) * q, a[2] + (b[2] - a[2]) * q, a[3] + (b[3] - a[3]) * q]
  }
  return trail[0]
}
