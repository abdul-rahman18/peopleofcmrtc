import { atTank, DROP, push, room, sees, tanks, EYE, type Fighter, type Input, type Match, type Vec } from './rules'

const SPEED = 3.3
/** Open spots about two metres apart that a person can walk between. */
const spots: { x: number; z: number }[] = []
for (let x = -room.x + 1; x <= room.x - 1; x += 2)
  for (let z = -room.z + 1; z <= room.z - 1; z += 2) { const p = { x, z }; push(p); if (Math.hypot(p.x - x, p.z - z) < 0.01) spots.push(p) }
const clear = (a: { x: number; z: number }, b: { x: number; z: number }) => {
  // Wide enough for shoulders
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, sx = (-(b.z - a.z) / l) * 0.32, sz = ((b.x - a.x) / l) * 0.32
  return [-1, 1].every((s) => sees({ x: a.x + sx * s, y: 0.4, z: a.z + sz * s }, { x: b.x + sx * s, y: 0.4, z: b.z + sz * s }))
}
const links = spots.map((a) => spots.flatMap((b, k) => (a !== b && Math.hypot(a.x - b.x, a.z - b.z) < 3 && clear(a, b) ? [k] : [])))
const nearest = (p: { x: number; z: number }) => { let best = 0, d = 1e9; spots.forEach((s, k) => { const q = Math.hypot(s.x - p.x, s.z - p.z) + (clear(p, s) ? 0 : 50); if (q < d) { d = q; best = k } }); return best }
/** The next spot on the shortest way there. */
function next(from: number, to: number) {
  const back = new Map<number, number>([[to, to]]), queue = [to]
  for (const k of queue) { if (k === from) break; for (const n of links[k]) if (!back.has(n)) { back.set(n, k); queue.push(n) } }
  return back.get(from) ?? from
}

/** The computer's player: walks to where it last saw someone, sidesteps while spraying and refills when low. */
export class Bot {
  private yaw = 0
  private pitch = 0
  private goal = 0
  private until = 0
  private side = 1
  private last = 0
  private thirsty = false
  private notice = 0
  constructor(private id: string) {}
  think(m: Match, now: number): Input {
    const me = m.players.get(this.id), dt = Math.min(0.1, (now - (this.last || now)) / 1000)
    this.last = now
    if (!me) return [0, 0, 0, 0, 0, 0, now]
    const rival = [...m.players.values()].find((p) => p.team !== me.team && !p.out)
    const eye = { x: me.x, y: EYE, z: me.z }, seen = !!rival && sees(eye, { x: rival.x, y: rival.y + 1.1, z: rival.z }), far = rival ? Math.hypot(rival.x - me.x, rival.z - me.z) : 99
    this.notice = seen ? this.notice + dt : 0
    if (me.tank < 18) this.thirsty = true
    if (me.tank > 92) this.thirsty = false
    const to = { x: me.x, z: me.z }
    if (!me.out) {
      let way: { x: number; z: number } | null = null
      if (this.thirsty) {
        if (!atTank(me.x, me.z)) { const t = [...tanks].sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0]; way = this.along(me, t) }
      } else if (seen && far < 9) {
        if (now > this.until) { this.side = Math.random() < 0.5 ? -1 : 1; this.until = now + 500 + Math.random() * 900 }
        const dx = (rival!.x - me.x) / far, dz = (rival!.z - me.z) / far, close = far > 6 ? 0.5 : far < 3.5 ? -0.6 : 0
        way = { x: me.x - dz * this.side + dx * close, z: me.z + dx * this.side + dz * close }
      } else if (rival) {
        if (now > this.until) { this.goal = nearest({ x: rival.x + (Math.random() - 0.5) * 5, z: rival.z + (Math.random() - 0.5) * 5 }); this.until = now + 2500 }
        way = this.along(me, spots[this.goal])
      }
      if (way) { const dx = way.x - me.x, dz = way.z - me.z, d = Math.hypot(dx, dz); if (d > 0.05) { to.x += (dx / d) * Math.min(d, SPEED * dt); to.z += (dz / d) * Math.min(d, SPEED * dt); push(to); if (!seen) this.turn(Math.atan2(dx, dz), 0, dt, 5) } }
    }
    let fire = false
    if (seen && rival) {
      const aim = this.aim(eye, rival, far, now)
      this.turn(aim.yaw, aim.pitch, dt, 5)
      const off = Math.abs(Math.atan2(Math.sin(aim.yaw - this.yaw), Math.cos(aim.yaw - this.yaw)))
      fire = this.notice > 0.45 && off < 0.16 && far < 11 && me.tank > 4
    }
    return [to.x, 0, to.z, this.yaw, this.pitch, fire ? 1 : 0, now]
  }
  private along(me: Fighter, to: { x: number; z: number }) {
    const from = nearest(me), end = nearest(to), step = next(from, end)
    return step !== from && clear(me, spots[step]) ? spots[step] : spots[from]
  }
  /** Allows for the fall of the water, and wavers like a person would. */
  private aim(eye: Vec, p: Fighter, far: number, now: number) {
    const t = far / 17, sway = Math.sin(now / 370) * 0.045 + Math.sin(now / 143) * 0.02
    return { yaw: Math.atan2(p.x - eye.x, p.z - eye.z) + sway, pitch: Math.atan2(p.y + 1.05 + DROP * t * t * 0.5 - 1.2 * t - eye.y, far) + Math.sin(now / 290) * 0.03 }
  }
  private turn(yaw: number, pitch: number, dt: number, rate: number) {
    this.yaw += Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) * Math.min(1, dt * rate)
    this.pitch += (pitch - this.pitch) * Math.min(1, dt * rate)
  }
}
