import * as THREE from 'three'
import { basketballEnds, basketballEquipment, court, footballField, footballGoals, heightAt, pitch } from './plan'

export type Sport = 'basketball' | 'cricket' | 'badminton' | 'football'
export type BallMsg = { sport: Sport; x: number; y: number; z: number; vx: number; vy: number; vz: number }
export type Meter = { value: number; from: number; to: number; label: string }
export type SportHud = { title: string; score: string; note: string; help: string; meter?: Meter }

const rnd = (a: number) => (Math.random() * 2 - 1) * a

export class Ball {
  v = new THREE.Vector3()
  live = false
  rest = 0
  held = false
  bounces = 0
  constructor(public mesh: THREE.Object3D, public r: number, public g: number, public bounce: number, public drag = 0) {}
  get p() { return this.mesh.position }
  set(m: { x: number; y: number; z: number; vx: number; vy: number; vz: number }) { this.p.set(m.x, m.y, m.z); this.v.set(m.vx, m.vy, m.vz); this.live = true; this.held = false; this.bounces = 0; this.rest = 0 }
  step(dt: number, floor = heightAt(this.p.x, this.p.z)) {
    if (!this.live || this.held) return
    this.v.y -= this.g * dt
    if (this.drag) this.v.multiplyScalar(Math.exp(-this.drag * dt))
    this.p.addScaledVector(this.v, dt)
    this.mesh.rotation.x += this.v.z * dt * 3; this.mesh.rotation.z -= this.v.x * dt * 3
    if (this.p.y < floor + this.r) {
      this.p.y = floor + this.r
      if (this.v.y < -0.7) { this.v.y *= -this.bounce; this.v.x *= 0.82; this.v.z *= 0.82; this.bounces++ }
      else { this.v.y = 0; const k = Math.exp(-1.5 * dt); this.v.x *= k; this.v.z *= k; if (this.v.lengthSq() < 0.02) this.v.set(0, 0, 0) }
    }
  }
}

// ------------------------------------------------------------------ Basketball
const { clamp } = THREE.MathUtils
type ShotVelocity = Pick<BallMsg, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'>

export class Basketball {
  onNet?: (end: number, point: THREE.Vector3, speed: number) => void
  ball: Ball
  score = 0; shots = 0; makes = 0; streak = 0
  charge = 0; charging = false
  note = 'Pick up the ball'
  private floor = heightAt(court.x, court.z)
  hoops = basketballEnds.map((end) => new THREE.Vector3(end.x, this.floor + basketballEquipment.rimHeight, end.z))
  private cool = 0
  private attempt: { points: number; rim: boolean; board: boolean; throughBottom: boolean } | null = null
  private previous = new THREE.Vector3()
  private normal = new THREE.Vector3()

  constructor(mesh: THREE.Object3D) {
    this.ball = new Ball(mesh, 0.12, 9.8, 0.72)
    this.ball.p.set(court.x, this.floor + this.ball.r, court.z)
    this.ball.live = true
  }

  target(yaw: number, from: THREE.Vector3) {
    const facing = (h: THREE.Vector3) => Math.cos(yaw - Math.atan2(h.x - from.x, h.z - from.z))
    return facing(this.hoops[0]) > facing(this.hoops[1]) ? this.hoops[0] : this.hoops[1]
  }

  zone(from: THREE.Vector3, hoop: THREE.Vector3, skill: number) {
    const d = Math.hypot(hoop.x - from.x, hoop.z - from.z)
    const center = clamp(0.32 + d * 0.039, 0.34, 0.88)
    const width = clamp(0.12 - d * 0.005 + skill * 0.0015, 0.048, 0.14)
    return { from: center - width, to: center + width, d }
  }

  private pointsAt(from: THREE.Vector3, hoop: THREE.Vector3) {
    const { threePointRadius: arc, cornerOffset: corner } = basketballEquipment
    const lateral = Math.abs(from.x - hoop.x), towardsCenter = (hoop.z - from.z) * Math.sign(hoop.z - court.z)
    const alongCorner = towardsCenter < Math.sqrt(arc * arc - corner * corner)
    const outside = alongCorner ? lateral > corner : Math.hypot(lateral, towardsCenter) > arc
    return outside ? 3 : 2
  }

  aim(from: THREE.Vector3, yaw: number) {
    const hoop = this.target(yaw, from), dx = hoop.x - from.x, dz = hoop.z - from.z
    const angle = Math.atan2(dx, dz) - yaw, error = Math.atan2(Math.sin(angle), Math.cos(angle))
    const distance = Math.hypot(dx, dz)
    const aligned = Math.abs(error) < Math.atan2(0.10, Math.max(0.3, distance))
    const cue = aligned ? 'On line' : error > 0 ? 'Aim left' : 'Aim right'
    return `${this.pointsAt(from, hoop)} pt · ${distance.toFixed(1)} m · ${cue}`
  }

  previewShot(from: THREE.Vector3, yaw: number, skill: number): ShotVelocity {
    const hoop = this.target(yaw, from), zone = this.zone(from, hoop, skill)
    const error = (this.charge * 2 - zone.from - zone.to) / (zone.to - zone.from)
    const excess = Math.max(0, Math.abs(error) - 1)
    const rangeError = Math.sign(error) * (Math.min(1, Math.abs(error)) * 0.075 + excess * (0.30 + zone.d * 0.05))
    const s = Math.sin(yaw), c = Math.cos(yaw)
    const x = from.x + 0.36 * s, y = from.y + 2.00, z = from.z + 0.36 * c
    const rise = Math.max(0, hoop.y - y) + clamp(0.80 + zone.d * 0.22, 0.8, 4.0)
    // Time to rise to the apex plus time to fall back down to rim height.
    const vy = Math.sqrt(2 * this.ball.g * rise)
    const flight = vy / this.ball.g + Math.sqrt(2 * (rise + y - hoop.y) / this.ball.g)
    const range = clamp(Math.hypot(hoop.x - x, hoop.z - z) + rangeError, 0.08, 29)
    return { x, y, z, vx: s * range / flight, vy, vz: c * range / flight }
  }

  shoot(from: THREE.Vector3, yaw: number, skill: number): BallMsg {
    const hoop = this.target(yaw, from), zone = this.zone(from, hoop, skill)
    const v = this.previewShot(from, yaw, skill)
    this.attempt = { points: this.pointsAt(from, hoop), rim: false, board: false, throughBottom: false }
    this.note = this.charge < zone.from ? 'Early release' : this.charge > zone.to ? 'Late release' : 'Good release'
    this.charging = false; this.charge = 0; this.cool = 0.55; this.shots++
    this.ball.set(v)
    return { sport: 'basketball', ...v }
  }

  cancelAttempt() {
    this.attempt = null
    this.charging = false
    this.charge = 0
  }

  update(dt: number, me: THREE.Vector3, yaw: number, playing: boolean, mine: boolean) {
    const b = this.ball
    this.cool -= dt
    if (this.charging) this.charge = Math.min(1, this.charge + dt * 0.8)
    if (b.held) {
      if (mine) {
        const s = Math.sin(yaw), c = Math.cos(yaw)
        const side = this.charging ? 0.10 : 0.30
        const up = this.charging ? 1.89 : 0.25 + Math.abs(Math.cos(performance.now() / 175)) * 0.87
        b.p.set(me.x + s * 0.36 - c * side, me.y + up, me.z + c * 0.36 + s * side)
      }
      return
    }
    if (!b.live) return
    if (b.v.lengthSq() || b.p.y > this.floor + b.r + 0.001) {
      // A fast ball must not cross an entire rim tube or backboard between collision checks.
      const steps = Math.max(1, Math.ceil(dt * 180))
      for (let i = 0; i < steps; i++) this.step(dt / steps)
    }
    const hw = court.w / 2, hl = court.l / 2
    if (Math.abs(b.p.x - court.x) > hw + 1.8 || Math.abs(b.p.z - court.z) > hl + 1.8) {
      this.miss('Out of bounds')
      b.p.set(clamp(b.p.x, court.x - hw + 0.65, court.x + hw - 0.65), this.floor + b.r, clamp(b.p.z, court.z - hl + 0.65, court.z + hl - 0.65))
      b.v.set(0, 0, 0)
    }
    if (playing && this.cool <= 0 && Math.hypot(b.p.x - me.x, b.p.z - me.z) < 1.05 && b.p.y - me.y < 2.05) {
      this.miss('Rebound')
      this.note = 'Ball recovered · your shot'
      b.held = true
    }
  }

  private miss(reason: string) {
    if (!this.attempt) return
    this.attempt = null; this.streak = 0; this.note = reason
  }

  private step(dt: number) {
    const b = this.ball, prev = this.previous.copy(b.p)
    const gear = basketballEquipment, contact = b.r + gear.tubeRadius
    b.step(dt, this.floor)
    if (b.bounces) this.miss('Miss · collect the rebound')
    for (const [i, h] of this.hoops.entries()) {
      if (Math.abs(b.p.z - h.z) > 1 || Math.abs(b.p.x - h.x) > gear.boardWidth / 2 + b.r) continue
      const end = basketballEnds[i]
      // A sphere against the finite board also catches glancing edge hits.
      const closestX = clamp(b.p.x, h.x - gear.boardWidth / 2, h.x + gear.boardWidth / 2)
      const closestY = clamp(b.p.y, this.floor + gear.boardBottom, this.floor + gear.boardBottom + gear.boardHeight)
      const closestZ = clamp(b.p.z, end.boardZ - gear.boardThickness / 2, end.boardZ + gear.boardThickness / 2)
      const n = this.normal.set(b.p.x - closestX, b.p.y - closestY, b.p.z - closestZ)
      const boardDistance = n.length()
      if (boardDistance < b.r && boardDistance > 0) {
        n.divideScalar(boardDistance)
        const speed = b.v.dot(n)
        if (speed < 0) {
          b.v.addScaledVector(n, -1.69 * speed)
          if (this.attempt) { this.attempt.board = true; this.note = 'Off the glass' }
        }
        b.p.addScaledVector(n, b.r - boardDistance)
      }

      const dx = b.p.x - h.x, dz = b.p.z - h.z, radial = Math.hypot(dx, dz)
      if (radial > gear.rimRadius + contact || Math.abs(b.p.y - h.y) > contact + 0.12) continue
      // Closest point on the circular rim centreline, then sphere-on-tube response.
      if (radial > 0) {
        n.set(dx - gear.rimRadius * dx / radial, b.p.y - h.y, dz - gear.rimRadius * dz / radial)
        const distance = n.length()
        if (distance < contact && distance > 0) {
          n.divideScalar(distance)
          const speed = b.v.dot(n)
          if (speed < 0) {
            b.v.addScaledVector(n, -1.62 * speed)
            if (this.attempt) { this.attempt.rim = true; this.note = 'Off the rim' }
          }
          b.p.addScaledVector(n, contact - distance)
        }
      }

      const shot = this.attempt
      if ((prev.y > h.y) === (b.p.y > h.y) || prev.y === b.p.y) continue
      const t = (h.y - prev.y) / (b.p.y - prev.y)
      const crossing = Math.hypot(prev.x + t * (b.p.x - prev.x) - h.x, prev.z + t * (b.p.z - prev.z) - h.z)
      if (crossing > gear.rimRadius - contact + 0.001) continue
      if (prev.y > h.y && b.v.y < 0) this.onNet?.(i, b.p, -b.v.y)
      if (!shot) continue
      if (prev.y <= h.y) { shot.throughBottom = true; continue }
      if (shot.throughBottom || b.v.y >= 0) continue
      this.score += shot.points; this.makes++; this.streak++
      this.note = `${shot.board ? 'Bank shot' : shot.rim ? 'Rimmed in' : 'Swish'} +${shot.points}`
      this.attempt = null
      b.v.x *= 0.72; b.v.z *= 0.72
    }
  }
}

// ------------------------------------------------------------------ Cricket
const CREASE = pitch.length / 2 - 1.22
export class Cricket {
  ball: Ball
  role: 'bat' | 'bowl' = 'bat'
  runs = 0; balls = 0; wickets = 0; note = 'Get ready'
  swing = -1
  charge = 0; charging = false; line = 0
  run = 0 // bowler's run-up, 0 to 1
  private next = 3
  private state: 'wait' | 'runup' | 'flight' | 'hit' = 'wait'
  private hitAt = new THREE.Vector3()
  private floor = heightAt(pitch.x, pitch.z)
  constructor(mesh: THREE.Object3D) { this.ball = new Ball(mesh, 0.036, 9.8, 0.62) ; this.ball.p.set(pitch.x + 1, this.floor + 0.04, pitch.z) }
  /** Batters stand at the north end and bowlers run in from the south. */
  spot(role = this.role) { return role === 'bat' ? new THREE.Vector3(pitch.x + 0.42, this.floor, pitch.z + CREASE) : new THREE.Vector3(pitch.x - 0.7, this.floor, pitch.z - CREASE - 0.4) }
  bowlerAt() { const e = this.state === 'runup' ? this.run : this.state === 'wait' ? 0 : 1; return new THREE.Vector3(pitch.x - 0.7, this.floor, pitch.z - CREASE - 9 * (1 - e) - 0.4) }
  get running() { return this.state === 'runup' }
  deliver(pace: number, line: number): BallMsg {
    const from = new THREE.Vector3(pitch.x - 0.45, this.floor + 2.1, pitch.z - CREASE), len = 2 * CREASE - 5 + rnd(1.2), T = len / pace
    const m = { x: from.x, y: from.y, z: from.z, vx: (pitch.x + 0.05 + line * 0.35 - from.x) / ((2 * CREASE) / pace), vy: (this.floor + 0.04 - from.y) / T + 0.5 * 9.8 * T, vz: pace }
    this.receive(m)
    return { sport: 'cricket', ...m }
  }
  /** Any ball coming up the pitch is a delivery; anything else is a hit. */
  receive(m: { x: number; y: number; z: number; vx: number; vy: number; vz: number }) {
    this.ball.set(m)
    if (m.vz > 8 && m.z < pitch.z && m.y > this.floor + 1.5) { this.state = 'flight'; this.swing = -1; this.note = 'Ball coming' }
    else { this.state = 'hit'; this.hitAt.set(m.x, m.y, m.z) }
  }
  hit() { if (this.swing < 0 && this.role === 'bat') this.swing = 0 }
  private strike(q: number, aim: number): BallMsg {
    const power = q > 0.8 ? 25 + Math.random() * 6 : q > 0.45 ? 15 + Math.random() * 7 : 6 + Math.random() * 5, lift = q > 0.8 ? 0.5 + Math.random() * 0.25 : q > 0.45 ? 0.06 + Math.random() * 0.2 : 0.3
    const ang = Math.PI + aim * 0.95 + rnd(0.12) + (q < 0.45 ? rnd(1.4) : 0), b = this.ball.p
    const m = { x: b.x, y: Math.max(b.y, this.floor + 0.2), z: b.z, vx: Math.sin(ang) * Math.cos(lift) * power, vy: Math.sin(lift) * power, vz: Math.cos(ang) * Math.cos(lift) * power }
    this.receive(m)
    return { sport: 'cricket', ...m }
  }
  update(dt: number, o: { playing: boolean; aim: number; humanBowler: boolean; humanBatter: boolean; skill: number }): BallMsg | undefined {
    const b = this.ball, stumps = pitch.z + pitch.length / 2
    let msg: BallMsg | undefined
    if (this.swing >= 0) this.swing = Math.min(1, this.swing + dt / 0.38)
    if (this.charging) this.charge = Math.min(1, this.charge + dt * 0.8)
    if (o.playing) {
      if (this.state === 'wait') {
        this.next -= dt
        if (this.role === 'bat' && !o.humanBowler && this.next < 0) { this.state = 'runup'; this.run = 0; this.swing = -1; this.note = 'Bowler running in' }
      } else if (this.state === 'runup') {
        this.run += dt / 1.7
        if (this.run >= 1) { this.run = 1; msg = this.deliver(15 + Math.random() * 5, rnd(0.8)) }
      }
    }
    const z0 = b.p.z
    b.step(dt)
    if (this.state === 'flight') {
      const batZ = pitch.z + CREASE - 0.35, batting = this.role === 'bat' && o.playing, npc = this.role === 'bowl' && !o.humanBatter && o.playing
      if (b.p.z >= batZ && z0 < batZ) {
        if (batting && this.swing >= 0) {
          // Contact falls 45% of the way through the swing
          const err = Math.abs(this.swing - 0.45) * 0.38, q = 1 - err / (0.17 + o.skill * 0.001)
          this.balls++
          if (q > 0) { this.note = q > 0.8 ? 'Middled it' : q > 0.45 ? 'Good contact' : 'Edged'; msg = this.strike(q, o.aim) } else this.note = this.swing > 0.45 ? 'Swung too early' : 'Swung too late'
        } else if (batting) { this.balls++; this.note = 'Left alone' }
        else if (npc && Math.random() < 0.62) { this.note = 'Batter plays it'; msg = this.strike(Math.random(), rnd(1)) }
      }
      if (this.state === 'flight' && b.p.z >= stumps && z0 < stumps) {
        if (Math.abs(b.p.x - pitch.x) < 0.17 && b.p.y < this.floor + 0.75) { if (batting) this.wickets++; this.note = batting ? 'Bowled' : 'You hit the stumps'; b.v.multiplyScalar(0.25) }
        else if (npc) this.note = 'Past the bat'
        this.state = 'hit'; this.hitAt.set(1e4, 0, 0)
      }
      if (b.p.z > stumps + 8) this.reset()
    } else if (this.state === 'hit') {
      const far = Math.hypot(b.p.x - pitch.x, b.p.z - pitch.z), own = this.role === 'bat' && this.hitAt.x < 1e3
      const edge = far > 46
      if (edge || b.v.lengthSq() < 1.2 || (this.hitAt.x > 1e3 && b.p.z > stumps + 6)) {
        if (own && o.playing) { const got = edge ? (b.bounces ? 4 : 6) : Math.min(3, Math.floor(b.p.distanceTo(this.hitAt) / 13)); this.runs += got; this.note = got === 6 ? 'Six' : got === 4 ? 'Four' : got ? `${got} run${got > 1 ? 's' : ''}` : 'No run' }
        this.reset()
      }
    }
    return msg
  }
  private reset() { this.state = 'wait'; this.next = 2.4; this.swing = -1; this.ball.live = false; this.ball.v.set(0, 0, 0) }
}

// ------------------------------------------------------------------ Badminton
export const shuttleCourt = { x: -97.8, z: -179 }
const SG = 6.4
export class Badminton {
  ball: Ball
  me = 0; them = 0; rally = 0; note = 'Click to serve'
  side = 1 // which half this player uses, +1 is north
  rival = new THREE.Vector3(shuttleCourt.x, 0, shuttleCourt.z - 3.6)
  rivalSwing = 1; swing = 1
  private to = 0 // side the shuttle is travelling to
  private pause = 0
  private rest = false
  constructor(mesh: THREE.Object3D) { this.ball = new Ball(mesh, 0.04, SG, 0.1) }
  private send(side: number, aim: number, deep: number): BallMsg {
    const p = this.ball.p, tx = shuttleCourt.x + aim * 2.3 + rnd(0.35), tz = shuttleCourt.z + side * (2 + deep * 3.9), T = 1.25 + deep * 0.35
    const m = { x: p.x, y: p.y, z: p.z, vx: (tx - p.x) / T, vy: (0.04 - p.y) / T + 0.5 * SG * T, vz: (tz - p.z) / T }
    this.ball.set(m); this.to = side
    return { sport: 'badminton', ...m }
  }
  receive(m: { x: number; y: number; z: number; vx: number; vy: number; vz: number }) { this.ball.set(m); this.to = Math.sign(m.vz) || 1; this.rest = false; this.rivalSwing = 0 }
  hit(me: THREE.Vector3, aim: number, deep: number): BallMsg | undefined {
    if (this.swing < 0.6) return
    this.swing = 0
    const p = this.ball.p
    if (!this.ball.live) { if (this.pause > 0) return; p.set(me.x - 0.3, me.y + 1.3, me.z - this.side * 0.4); this.rally = 0; this.note = 'Rally on'; return this.send(-this.side, aim, 0.7) }
    if (this.to !== this.side) return
    if (Math.hypot(p.x - me.x, p.z - me.z) < 1.95 && p.y > 0.25 && p.y < 2.9) { this.rally++; this.note = `Rally ${this.rally}`; return this.send(-this.side, aim, deep) }
    this.note = 'Missed the shuttle'
  }
  update(dt: number, playing: boolean, human: boolean): BallMsg | undefined {
    this.swing = Math.min(1, this.swing + dt / 0.35); this.rivalSwing = Math.min(1, this.rivalSwing + dt / 0.35); this.pause -= dt
    const b = this.ball
    if (!b.live) return
    b.step(dt, 0)
    let msg: BallMsg | undefined
    if (!human && playing) {
      const goal = this.to === -this.side ? new THREE.Vector3(b.p.x + b.v.x * 0.35, 0, THREE.MathUtils.clamp(b.p.z + b.v.z * 0.35, shuttleCourt.z - 6.4, shuttleCourt.z - 1)) : new THREE.Vector3(shuttleCourt.x, 0, shuttleCourt.z - this.side * 3.6)
      if (this.side < 0) goal.z = 2 * shuttleCourt.z - goal.z
      const d = goal.sub(this.rival); this.rival.addScaledVector(d, Math.min(1, (3.6 * dt) / Math.max(0.01, d.length())))
      if (this.to === -this.side && !this.rest && b.v.y < 0 && b.p.y < 1.7 && b.p.y > 0.5 && Math.hypot(b.p.x - this.rival.x, b.p.z - this.rival.z) < 1.6) {
        this.rivalSwing = 0
        if (Math.random() < 0.86 - Math.min(0.3, this.rally * 0.02)) msg = this.send(this.side, rnd(0.9), Math.random())
        else this.rest = true
      }
    }
    if (b.p.y <= 0.05 && b.bounces) {
      const lostHere = b.p.z > shuttleCourt.z ? 1 : -1
      if (playing) { if (lostHere === this.side) { this.them++; this.note = 'Point to them' } else { this.me++; this.note = 'Your point' } if (this.me >= 11 || this.them >= 11) { this.note = this.me > this.them ? 'You win the game' : 'They win the game'; this.me = this.them = 0 } }
      b.live = false; this.rest = false; this.pause = 0.8
    }
    return msg
  }
}

// ------------------------------------------------------------------ Football
type FootballGoal = typeof footballGoals[number]
type BallFlight = Omit<BallMsg, 'sport'>
const LIMIT = THREE.MathUtils.clamp

/** A shared small-sided pitch. +Z points through the north goal. */
export class Football {
  onNet?: (end: number, point: THREE.Vector3, speed: number) => void
  ball: Ball
  goals = 0
  shots = 0
  charge = 0
  charging = false
  controlled = false
  note = 'Move onto the ball'
  keepers = footballGoals.map(g => new THREE.Vector3(g.x, heightAt(g.x, g.z), g.z - g.out * 0.55))
  private floor = heightAt(footballField.x, footballField.z)
  private localTouch = false
  private recover = 0
  private sinceKick = 0
  private gait = 0
  private sendIn = 0
  private confirmContact = 0
  private nextBall?: { x: number; z: number; delay: number }
  private old = new THREE.Vector3()
  private normal = new THREE.Vector3()

  constructor(mesh: THREE.Object3D) {
    this.ball = new Ball(mesh, 0.11, 9.8, 0.45, 0.14)
    this.place(footballGoals[0].x, this.spot(footballGoals[0]))
  }

  spot(g: FootballGoal) { return g.z - g.out * 10 }
  closestGoal(z: number) { return z >= footballField.z ? footballGoals[0] : footballGoals[1] }
  onPitch(x: number, z: number, margin = 0) {
    return Math.abs(x - footballField.x) <= footballField.w / 2 + margin && Math.abs(z - footballField.z) <= footballField.l / 2 + margin
  }

  start(z: number, solo: boolean) {
    this.goals = this.shots = 0
    this.charging = this.controlled = false
    this.charge = 0
    this.note = 'Hold the left mouse button to shoot. Tap for a pass'
    const goal = this.closestGoal(z)
    if (solo) this.place(goal.x, this.spot(goal))
    return goal
  }
  leave() { this.charging = this.controlled = this.localTouch = false; this.charge = this.confirmContact = 0 }
  private place(x: number, z: number) {
    this.ball.set({ x, y: this.floor + this.ball.r, z, vx: 0, vy: 0, vz: 0 })
    this.nextBall = undefined
    this.recover = 0
    this.leave()
  }
  private message(): BallMsg {
    const { p, v } = this.ball
    return { sport: 'football', x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z }
  }
  near(me: THREE.Vector3) {
    const { p } = this.ball
    return !this.nextBall && this.recover <= 0 && Math.hypot(p.x - me.x, p.z - me.z) <= 1.18 && Math.abs(p.y - me.y) < 0.85
  }
  beginCharge(me: THREE.Vector3) {
    if (this.charging) return
    if (!this.near(me)) { if (!this.nextBall) this.note = 'Move closer to the ball'; return }
    this.charge = 0
    this.charging = true
    this.note = 'Aim and release'
  }
  previewShot(me: THREE.Vector3, yaw: number, pitch: number): BallFlight | undefined {
    if (!this.near(me)) return
    const power = this.charge, speed = 5.5 + 18.5 * power
    // Low aim plays along the turf. Lifting the view turns the same kick into a chip.
    const angle = LIMIT(0.045 + pitch * 0.87 + power * 0.08, 0.018, 0.90)
    const flat = speed * Math.cos(angle), p = this.ball.p
    return { x: p.x, y: p.y, z: p.z, vx: Math.sin(yaw) * flat, vy: Math.sin(angle) * speed, vz: Math.cos(yaw) * flat }
  }
  kick(me: THREE.Vector3, yaw: number, pitch: number): BallMsg | undefined {
    const shot = this.previewShot(me, yaw, pitch), pass = this.charge < 0.26
    this.charge = 0
    this.controlled = this.charging = false
    if (!shot) { this.note = 'Move closer to the ball'; return }
    this.ball.set(shot)
    this.localTouch = true
    this.recover = 0.36
    // A dribble packet can land just before a kick inside the live server's 100 ms window.
    this.confirmContact = 0.16
    this.sinceKick = 0
    this.shots++
    this.note = pass ? 'Pass' : 'Shot'
    return this.message()
  }
  receive(m: BallFlight) {
    this.ball.set(m)
    this.nextBall = undefined
    this.leave()
    this.recover = 0.14
    this.sinceKick = 0
  }

  private dribble(me: THREE.Vector3, vel: THREE.Vector3, yaw: number, dt: number) {
    const b = this.ball, speed = Math.hypot(vel.x, vel.z), distance = Math.hypot(b.p.x - me.x, b.p.z - me.z)
    if (this.controlled && (distance > 1.7 || Math.abs(b.p.y - me.y) > 0.9)) this.controlled = false
    if (!this.controlled) {
      if (!this.near(me) || distance > 0.95 || Math.hypot(b.v.x - vel.x, b.v.z - vel.z) > 7) return
      this.controlled = this.localTouch = true
      if (!this.charging) this.note = 'At your feet · hold to shoot'
    }
    const heading = speed > 0.5 && !this.charging ? Math.atan2(vel.x, vel.z) : yaw
    this.gait += speed * dt * 3.4
    const lead = 0.53 + Math.min(speed / 6, 1) * (0.21 + 0.07 * Math.cos(this.gait))
    b.v.x = vel.x + (me.x + Math.sin(heading) * lead - b.p.x) * 8
    b.v.z = vel.z + (me.z + Math.cos(heading) * lead - b.p.z) * 8
    this.sendIn -= dt
    if (this.sendIn <= 0 && (b.v.x ** 2 + b.v.z ** 2 > 0.025 || this.sendIn < -0.6)) {
      this.sendIn = 0.16
      return this.message()
    }
  }

  private moveKeepers(dt: number) {
    const b = this.ball
    footballGoals.forEach((g, i) => {
      const keeper = this.keepers[i], remaining = (g.z - b.p.z) * g.out, speed = b.v.z * g.out
      let x = g.x + (b.p.x - g.x) * 0.36
      if (speed > 6 && remaining > 0 && remaining / speed < 0.9 && this.sinceKick > 0.22)
        x = b.p.x + b.v.x * remaining / speed
      x = LIMIT(x, g.x - g.w / 2 + 0.42, g.x + g.w / 2 - 0.42)
      keeper.x += LIMIT(x - keeper.x, -1.85 * dt, 1.85 * dt)
    })
  }
  private frame(x: number, y: number, z: number, radius: number) {
    const b = this.ball, n = this.normal.set(b.p.x - x, b.p.y - y, b.p.z - z), length = n.length(), contact = b.r + radius
    if (length >= contact || length < 0.000001) return false
    n.divideScalar(length)
    b.p.addScaledVector(n, contact - length)
    const inward = b.v.dot(n)
    if (inward >= 0) return false
    b.v.addScaledVector(n, -1.72 * inward)
    this.controlled = false
    this.recover = 0.12
    return true
  }
  private net(g: FootballGoal) {
    const b = this.ball, r = b.r, depth = (b.p.z - g.z) * g.out, oldDepth = (this.old.z - g.z) * g.out
    if (Math.max(depth, oldDepth) < 0 || Math.min(depth, oldDepth) > g.depth + r) return
    const dx = b.p.x - g.x, oldX = this.old.x - g.x, y = b.p.y - this.floor
    // The model's back slopes inward from its ground anchor to the shallow roof.
    const slope = (g.depth - g.topDepth) / g.h, scale = Math.hypot(1, slope)
    const distance = (depth + slope * y - g.depth) / scale
    const oldDistance = (oldDepth + slope * (this.old.y - this.floor) - g.depth) / scale
    if (Math.abs(dx) <= g.w / 2 + r && y <= g.h + r) {
      const side = Math.sign(oldDistance) || -1
      const n = this.normal.set(0, slope * side / scale, g.out * side / scale)
      const speed = b.v.dot(n)
      if (distance * side < r && speed < 0) {
        this.onNet?.(footballGoals.indexOf(g), b.p, -speed)
        b.p.addScaledVector(n, r - distance * side)
        b.v.addScaledVector(n, -1.20 * speed).multiplyScalar(0.65)
      }
    }
    if (depth < 0 || distance > r) return
    if (y <= g.h + r) {
      const side = Math.sign(dx) || 1, edge = side * g.w / 2, normal = Math.sign(oldX - edge) || -side
      if ((dx - edge) * normal < r && b.v.x * normal < 0) {
        this.onNet?.(footballGoals.indexOf(g), b.p, Math.abs(b.v.x))
        b.p.x = g.x + edge + normal * r
        b.v.x *= -0.12; b.v.z *= 0.6
      }
    }
    if (Math.abs(dx) <= g.w / 2 + r) {
      const normal = this.old.y > this.floor + g.h ? 1 : -1
      if ((y - g.h) * normal < r && b.v.y * normal < 0) {
        this.onNet?.(footballGoals.indexOf(g), b.p, Math.abs(b.v.y))
        b.p.y = this.floor + g.h + normal * r
        b.v.y *= -0.14
      }
    }
  }
  private step(dt: number, playing: boolean, keepers: boolean) {
    const b = this.ball, p = b.p, v = b.v, r = b.r
    this.old.copy(p)
    const airborne = p.y > this.floor + r + 0.001 || v.y > 0.04
    if (airborne) { v.y -= b.g * dt; v.multiplyScalar(Math.exp(-b.drag * dt)) }
    else {
      const speed = Math.hypot(v.x, v.z), roll = Math.max(0, speed * Math.exp(-0.55 * dt) - 0.9 * dt)
      if (speed) { v.x *= roll / speed; v.z *= roll / speed }
      v.y = 0
    }
    p.addScaledVector(v, dt)
    if (p.y <= this.floor + r) {
      p.y = this.floor + r
      if (v.y < -0.65) { v.y *= -b.bounce; v.x *= 0.85; v.z *= 0.85; b.bounces++ } else v.y = 0
    }
    b.mesh.rotation.x += (p.z - this.old.z) / r
    b.mesh.rotation.z -= (p.x - this.old.x) / r
    const g = this.closestGoal(p.z)
    if (Math.abs(p.z - g.z) < g.depth + 1) {
      const dx = p.x - g.x, y = p.y - this.floor, half = g.w / 2 + g.postRadius, bar = this.floor + g.h + g.postRadius
      const keeper = this.keepers[g.out > 0 ? 0 : 1]
      if (!this.nextBall && keepers && (this.old.z - keeper.z) * g.out <= 0 && (p.z - keeper.z) * g.out > 0 && Math.abs(p.x - keeper.x) < 0.55 && y < 1.95) {
        p.z = keeper.z - g.out * r; v.z *= -0.47; v.x += (p.x >= keeper.x ? 1 : -1) * 1.4; v.y = Math.max(0.85, v.y * 0.28)
        this.controlled = false; this.recover = 0.18
        if (this.localTouch) this.confirmContact = 0.12
        if (playing) this.note = 'Saved · rebound in play'
        return
      }
      if (Math.abs(dx) < half + r + g.postRadius) {
        const post = this.frame(g.x + (dx < 0 ? -half : half), LIMIT(p.y, this.floor, bar), g.z, g.postRadius)
        const crossbar = this.frame(LIMIT(p.x, g.x - half, g.x + half), bar, g.z, g.postRadius)
        if ((post || crossbar) && playing) this.note = crossbar ? 'Off the bar' : 'Off the post'
      }
      if (!this.nextBall && (this.old.z - g.z) * g.out < r && (p.z - g.z) * g.out >= r) {
        const fraction = (g.z + g.out * r - this.old.z) / (p.z - this.old.z)
        const crossingX = THREE.MathUtils.lerp(this.old.x, p.x, fraction), crossingY = THREE.MathUtils.lerp(this.old.y, p.y, fraction)
        if (Math.abs(crossingX - g.x) <= half - g.postRadius - r && crossingY <= bar - g.postRadius - r) {
          if (playing) { if (this.localTouch) this.goals++; this.note = this.localTouch ? 'Goal!' : 'Goal for the other player' }
          this.restart(g.x, this.spot(g), 1.6)
        } else {
          if (playing) this.note = crossingY > bar ? 'Over the bar' : 'Wide'
          this.restart(g.x, this.spot(g), 0.95)
        }
      }
      this.net(g)
    }
    if (!this.nextBall && !this.onPitch(p.x, p.z, r)) {
      const touchline = Math.abs(p.x - footballField.x) > footballField.w / 2
      const x = touchline ? footballField.x + Math.sign(p.x - footballField.x) * (footballField.w / 2 - 0.75) : g.x
      const z = touchline ? LIMIT(p.z, footballField.z - footballField.l / 2 + 1, footballField.z + footballField.l / 2 - 1) : this.spot(g)
      if (playing) this.note = touchline ? 'Out · sideline restart' : 'Goal kick'
      this.restart(x, z, 0.95)
    }
  }

  private restart(x: number, z: number, delay: number) {
    this.nextBall = { x, z, delay }
    this.controlled = this.charging = false
    this.charge = 0
  }
  update(dt: number, me: THREE.Vector3, vel: THREE.Vector3, yaw: number, playing: boolean, keepers: boolean): BallMsg | undefined {
    this.recover -= dt
    this.sinceKick += dt
    if (this.charging) this.charge = Math.min(1, this.charge + dt / 1.1)
    if (keepers && playing) this.moveKeepers(dt)
    if (this.nextBall && (this.nextBall.delay -= dt) <= 0) {
      const announce = playing && this.localTouch
      this.place(this.nextBall.x, this.nextBall.z)
      return announce ? this.message() : undefined
    }
    const touch = playing && !this.nextBall ? this.dribble(me, vel, yaw, dt) : undefined
    if (this.ball.v.lengthSq() > 0 || this.ball.p.y > this.floor + this.ball.r + 0.001) {
      const steps = Math.max(1, Math.ceil(dt * Math.max(85, this.ball.v.length() / 0.07)))
      for (let i = 0; i < steps; i++) this.step(dt / steps, playing, keepers && playing)
    }
    if (this.confirmContact > 0 && (this.confirmContact -= dt) <= 0 && this.localTouch) return this.message()
    return touch
  }
}
