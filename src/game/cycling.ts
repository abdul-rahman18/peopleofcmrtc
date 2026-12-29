// Where the cycles stand, how they ride and what a player can change. No drawing here.
import { canteen, frontD, frontK, ground, gym, hostel, inside, library, shed, STEPS, wings, type Rect } from './plan'

export type CycleStyle = 'roadster' | 'city' | 'mountain'
export type CycleExtra = 'basket' | 'bottle' | 'flag' | 'glow'
export type CycleDesign = { style: CycleStyle; frame: string; trim: string; seat: string; extras: CycleExtra[] }
/** One player's cycle. slot is their place in the stand, or null when all 50 are taken. */
export type Cycle = { id: string; name: string; slot: number | null; design: CycleDesign; mine: boolean }

/** Everyone rides from level 1. Their own design and a reserved place come at level 2. The database has the same levels. */
export const OWN_LEVEL = 2
export const styles: { id: CycleStyle; name: string; level: number }[] = [
  { id: 'roadster', name: 'Roadster', level: 2 }, { id: 'city', name: 'City', level: 2 }, { id: 'mountain', name: 'Mountain', level: 3 },
]
export const extras: { id: CycleExtra; name: string; level: number }[] = [
  { id: 'basket', name: 'Basket', level: 2 }, { id: 'bottle', name: 'Water bottle', level: 2 }, { id: 'flag', name: 'Flag', level: 3 }, { id: 'glow', name: 'Glowing wheels', level: 4 },
]
export const colours = ['#c8202f', '#ef6c1a', '#f2c230', '#2f9e4f', '#14a3a8', '#1f5fd0', '#6b3fc0', '#e0529c', '#f4f4f0', '#15181b']
/** The plain blue cycles anyone may borrow. */
export const COLLEGE: CycleDesign = { style: 'roadster', frame: '#1d4f91', trim: '#d9dde0', seat: '#1a1a1a', extras: [] }
export const STARTER: CycleDesign = { style: 'roadster', frame: '#c8202f', trim: '#f4f4f0', seat: '#5a3422', extras: ['basket'] }

const hex = /^#[0-9a-f]{6}$/i
/** A design from outside made safe to draw. */
export function tidy(d: Partial<CycleDesign> | null | undefined): CycleDesign {
  const c = (v: unknown, or: string) => (typeof v === 'string' && hex.test(v) ? v.toLowerCase() : or)
  return {
    style: styles.some((s) => s.id === d?.style) ? d!.style! : COLLEGE.style, frame: c(d?.frame, COLLEGE.frame), trim: c(d?.trim, COLLEGE.trim), seat: c(d?.seat, COLLEGE.seat),
    extras: extras.map((e) => e.id).filter((e) => Array.isArray(d?.extras) && d!.extras!.includes(e)),
  }
}

// The stand runs along the inside of the west boundary wall, between its trees. GUESS
export const SLOTS = 50
const BAYS = [{ x: -17.6, n: 17 }, { x: -31.6, n: 17 }, { x: -45.9, n: 16 }], STEP = 0.68
export const bays = BAYS.map((b) => ({ x0: b.x - (b.n - 1) * STEP - 0.5, x1: b.x + 0.5 }))
/** Middle of a parked cycle. All face the wall. */
export const slotAt = (slot: number) => { let k = slot; for (const b of BAYS) { if (k < b.n) return { x: b.x - k * STEP, z: -1.62 }; k -= b.n } return { x: BAYS[0].x, z: -1.62 } }
export const standRect: Rect = [-57.2, -15.4, -6, 0]
/** Where players design their cycle, with the cycle they are working on. */
export const workshop = { x: -10.8, z: -2.5 }

/** Places a cycle can't go: indoors and on the seating steps. */
const closed: Rect[] = [...wings.map((w) => w.rect), [library[0], library[1], library[2], frontD + 3.3], [gym[0], gym[1], gym[2], frontK + 0.4], canteen, hostel, shed,
  [STEPS.west - 2.7, STEPS.west + 0.1, STEPS.south, STEPS.north + 0.3], [ground[0] - 0.5, STEPS.west + 0.1, STEPS.south - 0.1, STEPS.south + 2.7]]
/** Pushes a cycle back out of those places. True if it had to. */
export function keepOut(p: { x: number; z: number }, r = 0.45) {
  let hit = false
  for (const q of closed) {
    if (!inside(q, p.x, p.z, r)) continue
    hit = true
    const s = [p.x - q[0], q[1] - p.x, p.z - q[2], q[3] - p.z], k = s.indexOf(Math.min(...s))
    if (k === 0) p.x = q[0] - r; else if (k === 1) p.x = q[1] + r; else if (k === 2) p.z = q[2] - r; else p.z = q[3] + r
  }
  return hit
}

/** Metres a second. The live room and the database refuse anything faster than 9, so the top stays below that. */
export const SPEED = { easy: 2.4, ride: 5.2, fast: 7.8 }
export type Ride = { yaw: number; v: number; steer: number; lean: number; pedal: boolean; brake: boolean }
const turn = (a: number, b: number) => ((((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
/** One moment of riding. want is the way to go and how fast, or null to roll on. */
export function glide(r: Ride, want: { yaw: number; speed: number } | null, dt: number, stop = false) {
  const off = want ? turn(r.yaw, want.yaw) : 0, back = Math.abs(off) > 2.2 && r.v > 1.4
  r.brake = stop || back
  let rate = 0
  if (want && !r.brake) {
    // Tight turns are only possible slowly, so a cycle slows down for them by itself
    const top = want.speed * (0.32 + 0.68 * Math.max(0, Math.cos(off)))
    r.pedal = r.v < top + 0.3
    r.v += r.v < top ? Math.min(top - r.v, (3.4 - r.v * 0.26) * dt) : -Math.min(r.v - top, 3.2 * dt)
    rate = clamp(off * 3.6, -1, 1) * Math.min(2.3, r.v * 1.5, 11 / Math.max(r.v, 1))
  } else {
    r.pedal = false
    r.v = Math.max(0, r.v - (r.brake ? 7 : 0.85 + r.v * 0.09) * dt)
    if (want && !stop) rate = 0
  }
  r.yaw += rate * dt
  const ease = 1 - Math.exp(-dt * 7)
  r.steer += ((r.v > 0.2 ? clamp(Math.atan2(rate * 1.06, Math.max(r.v, 0.8)), -0.7, 0.7) : 0) - r.steer) * ease
  r.lean += (clamp(Math.atan2(rate * r.v, 9.8), -0.45, 0.45) - r.lean) * ease
  return r
}
