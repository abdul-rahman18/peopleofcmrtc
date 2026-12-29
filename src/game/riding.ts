import * as THREE from 'three'
import { unseat, type Bike, type Cycles } from './cycles'
import { COLLEGE, glide, keepOut, OWN_LEVEL, slotAt, SPEED, standRect, STARTER, workshop, type CycleDesign, type Ride } from './cycling'
import type { Game } from './engine'
import type { Person } from './people'
import { edge, floorAt, inside } from './plan'

type Prompt = { x: number; z: number; r: number; text: string; run: () => void; blocked?: boolean }
/** A cycle someone uses, or left standing. slot is the gap it leaves in the stand, or -1. */
type Out = { bike: Bike; slot: number; key: string }
type PeerRide = Out & { ride: Ride; on: number; quiet: number }
const clamp = THREE.MathUtils.clamp
const fresh = (yaw: number): Ride => ({ yaw, v: 0, steer: 0, lean: 0, pedal: false, brake: false })
const MOUNT = 1.05

/** Everything about cycles while playing: taking one, riding it, getting off, other riders and the workshop. */
export class Riding {
  /** The player's cycle while they are on it, or getting on or off. */
  now?: Out & { ride: Ride; on: number; off: boolean; stop: boolean; from?: THREE.Vector3; face: number }
  private left?: Out & { at: THREE.Vector3; yaw: number }
  private others = new Map<string, PeerRide>()
  private due = 0
  private sample?: Bike
  /** What the player is trying in the workshop. */
  draft: CycleDesign = STARTER
  private tick = 0
  constructor(private g: Game, public cycles: Cycles) { this.try(STARTER) }
  get level() { return this.g.ui.me?.level ?? 1 }

  async load() {
    this.due = performance.now() + 60000
    try { this.cycles.show(await this.g.opt.backend.cycles()); this.refresh() } catch { /* everyone rides a college cycle until this works */ }
  }
  private design(id: string) { const c = this.cycles.of(id); return { d: c?.design ?? COLLEGE, slot: c ? c.slot ?? -1 : this.cycles.loan(id) } }
  /** New colours reach cycles that are already out. */
  private refresh() {
    const mine = this.cycles.mine()
    if (mine) { this.try(mine.design); for (const o of [this.now, this.left]) if (o?.key === 'mine') { o.bike.dress(mine.design); o.slot = mine.slot ?? -1 } }
    for (const [id, o] of this.others) { const { d, slot } = this.design(id); o.bike.dress(d); o.slot = slot }
    this.gaps()
  }
  private gaps() { this.cycles.out([this.now, this.left, ...this.others.values()].flatMap((o) => (o && o.slot >= 0 ? [o.slot] : []))) }

  // ---------------------------------------------------------------- Getting on and off
  acts(): Prompt[] {
    const a: Prompt[] = [], { x, z } = this.g.pos
    if (this.left) a.push({ x: this.left.at.x, z: this.left.at.z, r: 1.7, text: 'Get back on the cycle', run: () => this.mount() })
    if (Math.hypot(x - workshop.x, z - workshop.z) < 3.2) a.push(this.level < OWN_LEVEL
      ? { x: workshop.x, z: workshop.z, r: 2.6, text: `Design your own cycle from level ${OWN_LEVEL}. You are level ${this.level}`, run: () => {}, blocked: true }
      : { x: workshop.x, z: workshop.z, r: 2.6, text: 'Customize your cycle', run: () => this.workshop() })
    if (!inside(standRect, x, z)) return a
    // Only the closest place in the stand
    let slot = -1, d = 2.6
    for (let k = 0; k < 50; k++) { const s = slotAt(k), r = Math.hypot(s.x - x, s.z - 1.6 - z); if (r < d) { d = r; slot = k } }
    if (slot < 0) return a
    const own = this.cycles.list.find((c) => c.slot === slot), at = slotAt(slot), mine = this.cycles.mine()
    if (own && !own.mine) a.push({ x: at.x, z: at.z - 1.6, r: 2.6, text: `Place ${slot + 1} is kept for ${own.name}. The blue cycles are free to use`, run: () => {}, blocked: true })
    else a.push({ x: at.x, z: at.z - 1.6, r: 2.6, text: own || mine ? 'Ride your cycle' : 'Take a college cycle', run: () => this.take(mine ? mine.slot ?? -1 : slot, mine?.design) })
    return a
  }
  private take(slot: number, design?: CycleDesign) {
    this.left?.bike.dispose(); this.left = undefined
    const bike = this.cycles.make(design ?? COLLEGE), p = this.g.pos, at = slot < 0 ? undefined : slotAt(slot), far = at && Math.hypot(at.x - p.x, at.z - p.z) > 6
    this.g.scene.add(bike.root)
    // Rolls out of its place to the player's right side, facing the gate
    this.now = { bike, slot, key: design ? 'mine' : 'college', ride: fresh(Math.PI / 2), on: 0, off: false, stop: false, from: at && !far ? new THREE.Vector3(at.x, 0, at.z) : undefined, face: 0 }
    p.z = Math.min(p.z, -4.1); this.beside(1)
    this.gaps(); this.g.sound.clank()
  }
  /** Gets on the cycle left nearby. */
  private mount() {
    const l = this.left!
    this.left = undefined
    this.now = { bike: l.bike, slot: l.slot, key: l.key, ride: fresh(l.yaw), on: 0, off: false, stop: false, face: 0 }
    this.g.pos.copy(l.at); this.gaps()
  }
  /** Steps between standing to the left of the cycle and its own middle. */
  private beside(way: 1 | -1) {
    const p = this.g.pos, y = this.now!.ride.yaw
    p.x -= Math.cos(y) * 0.42 * way; p.z += Math.sin(y) * 0.42 * way
  }
  press(k: string) {
    const n = this.now!
    if (k === 'KeyQ' || k === 'KeyE') { if (n.on >= 1) n.stop = true; else if (!n.off && k === 'KeyQ') n.off = true }
    else if (k === 'Space') this.g.sound.bell()
    else return false
    return true
  }
  /** Leaves the cycle at once, such as when the player is taken elsewhere. */
  drop() {
    if (this.now) { this.now.bike.dispose(); this.now = undefined; if (this.g.hero) unseat(this.g.hero) }
    this.gaps()
  }
  private done() {
    const n = this.now!, g = this.g, at = g.pos.clone()
    this.beside(-1); this.now = undefined
    if (g.hero) unseat(g.hero)
    g.vel.set(0, 0, 0)
    if (inside(standRect, at.x, at.z)) { n.bike.dispose(); g.say(n.key === 'mine' && n.slot >= 0 ? `Your cycle is back in place ${n.slot + 1}` : 'The cycle is back in the stand') }
    else { this.left = { bike: n.bike, slot: n.slot, key: n.key, at, yaw: n.ride.yaw } }
    this.gaps()
  }
  prompt() {
    const n = this.now!
    if (n.on < 1 || n.off) return null
    return n.ride.v < 1.6 || this.g.lite ? { key: 'Q', text: inside(standRect, this.g.pos.x, this.g.pos.z) ? 'Park the cycle' : 'Get off', hold: 0 } : null
  }

  // ---------------------------------------------------------------- Riding
  move(dt: number, want: { yaw: number; speed: number } | null) {
    const n = this.now!, g = this.g, h = g.hero, r = n.ride, p = g.pos
    if (n.off || n.on < 1) {
      n.on = clamp(n.on + ((n.off ? -1 : 1) * dt) / MOUNT, 0, 1)
      if (n.off && !n.on) { this.done(); if (h) { h.root.position.copy(p); h.anim = 'idle'; h.update(dt, 0) } return }
      want = null
    }
    if (n.stop && r.v < 0.25) { n.stop = false; n.off = true }
    glide(r, want, dt, n.stop)
    const next = { x: p.x + Math.sin(r.yaw) * r.v * dt, z: p.z + Math.cos(r.yaw) * r.v * dt }, aim = { ...next }
    g.hit.push(next, p.y, 0.42); const wall = keepOut(next)
    next.x = clamp(next.x, edge[0] + 0.8, edge[1] - 0.8); next.z = clamp(next.z, edge[2] + 0.8, edge[3] - 0.6)
    // Running into something takes the speed away, sliding along it only some
    const lost = Math.hypot(next.x - aim.x, next.z - aim.z) / Math.max(dt, 0.001)
    if (lost > 0.4 && r.v > 0.3) {
      if (lost > 3) g.sound.clank()
      r.v = Math.max(0, r.v - Math.min(r.v, lost) * 0.75)
      if (wall) g.say('Cycles stay outside. Press Q to get off', 2500)
    }
    p.x = next.x; p.z = next.z; p.y += (floorAt(p.x, p.z) - p.y) * Math.min(1, dt * 14)
    g.yaw = r.yaw; g.vel.set(Math.sin(r.yaw) * r.v, 0, Math.cos(r.yaw) * r.v)
    if (r.v > 1.2 && !r.pedal && (this.tick += r.v * dt) > 0.55) { this.tick = 0; g.sound.ratchet() }
    if (!h) return
    // The cycle rolls out of the stand while the player reaches for it
    const roll = n.from && !n.off ? 1 - THREE.MathUtils.smoothstep(n.on, 0, 0.3) : 0, face = r.yaw * (1 - roll)
    const at = roll ? new THREE.Vector3().lerpVectors(p, n.from!, roll) : p
    n.bike.update(dt, { pos: at, yaw: face, v: r.v, steer: r.steer, lean: r.lean, pedal: r.pedal, on: n.on })
    this.pose(h, n.bike, p, r.yaw, n.on, r.v)
    h.gaze = 0; h.ground = undefined; h.phase = 0; h.update(dt, 0)
  }
  private pose(h: Person, b: Bike, p: THREE.Vector3, yaw: number, on: number, v: number) {
    h.root.position.copy(p); h.root.rotation.y = yaw; h.anim = 'ride'
    b.seat(h, on, v)
  }
  /** Draws another player's cycle under them. Returns true while it has posed them. */
  peer(id: string, person: Person, riding: boolean, pos: THREE.Vector3, yaw: number, speed: number, dt: number) {
    let o = this.others.get(id)
    if (!riding) {
      if (!o) return false
      // It stays where they left it, unless that is the stand or they walk far away
      if (person.rider) { unseat(person); o.on = 0; o.ride.v = 0; if (inside(standRect, o.bike.root.position.x, o.bike.root.position.z)) this.gone(id) }
      else if (o.bike.root.position.distanceToSquared(pos) > 3600 && (o.quiet += dt) > 60) this.gone(id)
      return false
    }
    if (!o) { const { d, slot } = this.design(id); o = { bike: this.cycles.make(d), slot, key: id, ride: fresh(yaw), on: 0, quiet: 0 }; this.g.scene.add(o.bike.root); this.others.set(id, o); this.gaps() }
    const r = o.ride, was = r.v, ease = 1 - Math.exp(-dt * 6)
    o.quiet = 0; o.on = Math.min(1, o.on + dt / 0.6)
    const rate = Math.atan2(Math.sin(yaw - r.yaw), Math.cos(yaw - r.yaw)) / Math.max(dt, 0.001)
    r.v += (Math.min(9, speed) - r.v) * ease; r.yaw = yaw
    r.steer += (clamp(Math.atan2(rate * 1.06, Math.max(r.v, 0.8)), -0.6, 0.6) * (r.v > 0.3 ? 1 : 0) - r.steer) * ease
    r.lean += (clamp(Math.atan2(rate * r.v, 9.8), -0.4, 0.4) - r.lean) * ease
    r.pedal = r.v > 0.5 && r.v > was - dt * 0.6
    o.bike.update(dt, { pos, yaw, v: r.v, steer: r.steer, lean: r.lean, pedal: r.pedal, on: o.on })
    this.pose(person, o.bike, pos, yaw, o.on, r.v)
    return true
  }
  /** Takes away the cycle of someone who left. */
  gone(id: string) { const o = this.others.get(id); if (!o) return; o.bike.dispose(); this.others.delete(id); this.gaps() }
  update(dt: number) {
    const g = this.g
    this.cycles.update(g.camera.position, g.day.night)
    if (g.ui.phase === 'play' && performance.now() > this.due) void this.load()
    if (this.left) this.left.bike.update(dt, { pos: this.left.at, yaw: this.left.yaw, v: 0, steer: 0, lean: 0, pedal: false, on: 0 })
    if (this.sample) { const see = g.camera.position.distanceToSquared(this.sample.root.position) < 3600; this.sample.root.visible = see; if (see) this.sample.update(dt, { pos: stand, yaw: 2.5, v: 0, steer: 0, lean: 0, pedal: false, on: 0 }, true) }
  }

  // ---------------------------------------------------------------- Workshop
  workshop() { this.try(this.cycles.mine()?.design ?? STARTER); this.g.look.yaw = 0.7; this.g.look.pitch = -0.12; this.g.open('cycle') }
  try(d: CycleDesign) {
    this.draft = d
    if (this.sample) this.sample.dress(d)
    else { this.sample = this.cycles.make(d); this.g.scene.add(this.sample.root) }
  }
  async save() {
    const first = !this.cycles.mine()
    this.cycles.show(await this.g.opt.backend.saveCycle(this.draft)); this.refresh()
    const slot = this.cycles.mine()?.slot
    this.g.say(slot == null ? 'Saved. All 50 places are taken, so your cycle has no place of its own yet' : first ? `Saved. Place ${slot + 1} in the cycle stand is yours` : 'Saved. Your cycle is ready', 5000)
  }
  /** Looks at the cycle on the round base, leaving room for the workshop's menu. */
  film(c: THREE.PerspectiveCamera) {
    const tall = c.aspect < 1, y = this.g.look.yaw, up = clamp(-this.g.look.pitch, 0.02, 0.9), d = tall ? 3.9 : 3.3
    c.position.set(stand.x - Math.sin(y) * Math.cos(up) * d, 0.75 + Math.sin(up) * d, stand.z - Math.cos(y) * Math.cos(up) * d)
    const side = tall ? 0 : 0.75
    c.lookAt(stand.x - Math.cos(y) * side, tall ? 0.05 : 0.6, stand.z + Math.sin(y) * side)
  }
}
const stand = new THREE.Vector3(workshop.x, 0.1, workshop.z)
