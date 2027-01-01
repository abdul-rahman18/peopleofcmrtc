// The parkour course on the east side of the sports ground. A fair climb to the halfway pad, then a very hard one
// to the top. Anyone can climb it; only laptop players can win the prize. The server decides who finished (supabase/migrations/202612280019_parkour.sql): it keeps the same
// checkpoint places, so change both together. tests/parkour.test.mjs fails if they differ.
import { GROUND_Y, type Rect } from './plan'

export const PARKOUR_PRIZE = 10 // rupees, once per player, paid by hand
/** move: the pad slides back and forth along an axis, amp metres each way, once every period seconds. */
export type Pad = { x: number; z: number; w: number; d: number; top: number; cp?: number; move?: { axis: 'x' | 'z'; amp: number; period: number } }
const pad = (x: number, z: number, w: number, d: number, up: number, cp?: number): Pad => ({ x, z, w, d, top: GROUND_Y + up, cp })
const slider = (x: number, z: number, w: number, d: number, up: number, axis: 'x' | 'z', amp: number, period: number): Pad => ({ ...pad(x, z, w, d, up), move: { axis, amp, period } })

/** In climbing order. cp marks a checkpoint: 0 start, 1 first rest, 2 halfway, 3 the top. */
export const pads: Pad[] = [
  pad(-114, -52, 3, 3, 0.3, 0),
  pad(-114, -55.3, 2, 2, 0.7), pad(-114, -58.4, 1.8, 1.8, 1.1), pad(-114, -61.6, 1.8, 1.8, 1.5),
  pad(-114, -65, 2.6, 2.6, 1.8, 1),
  pad(-114, -69.5, 0.9, 4, 1.8), pad(-114, -74, 1.6, 1.6, 2.25), pad(-117, -75.5, 1.6, 1.6, 2.7),
  pad(-121, -75.5, 3.5, 3.5, 3.1, 2),
  // The hard half: small pads, thin beams, long jumps and sliding pads, with no rest until the top
  pad(-121, -80.1, 1, 1, 3.55), pad(-121, -83, 0.9, 0.9, 4), pad(-121, -85.9, 0.9, 0.9, 4.4),
  pad(-121, -91, 0.35, 5, 4.4), pad(-123.2, -93.9, 1, 1, 4.9), pad(-127.8, -95, 4, 0.35, 4.9),
  pad(-130, -96.9, 0.9, 0.9, 5.35), pad(-130, -100, 0.9, 0.9, 5.8), pad(-130, -104.8, 1, 4, 5.8),
  pad(-130, -110.5, 1.2, 1.2, 5.8), pad(-127, -112, 0.9, 0.9, 6.3), pad(-124, -113, 0.9, 0.9, 6.75),
  slider(-120.5, -113, 1.2, 1.2, 6.75, 'z', 1.8, 3.6), pad(-116.8, -113, 1, 1, 7.15), pad(-116.8, -109.8, 0.8, 0.8, 7.6),
  slider(-116.8, -106, 1.2, 1.2, 7.6, 'x', 2.2, 4), pad(-116.8, -101.5, 0.3, 4.5, 7.6), pad(-116.8, -95.8, 0.8, 0.8, 8.05),
  pad(-116.8, -91, 3.5, 3.5, 8.5, 3),
]
export const checkpoints = [0, 1, 2, 3].map((n) => pads.find((p) => p.cp === n)!)
export const TOP = checkpoints.length - 1
export const parkourRect: Rect = [-134, -108, -118, -48]

/** How far outside a pad a foot still holds, and how far below its top a jump still makes it. */
export const GRIP = 0.18
export const STEP_UP = 0.36
/** Where a pad is at time t, in seconds. Only sliding pads move. */
export function padAt(p: Pad, t: number) {
  const m = p.move, off = m ? m.amp * Math.sin((t / m.period) * Math.PI * 2) : 0
  return { x: p.x + (m?.axis === 'x' ? off : 0), z: p.z + (m?.axis === 'z' ? off : 0) }
}
const over = (p: Pad, x: number, z: number, t = 0) => {
  const c = padAt(p, t)
  return Math.abs(x - c.x) <= p.w / 2 + GRIP && Math.abs(z - c.z) <= p.d / 2 + GRIP
}

/** The highest pad under this point that someone whose feet are at y can stand on. */
export function padFloor(x: number, z: number, y: number, t = 0): number | null {
  let best: number | null = null
  for (const p of pads) if (p.top <= y + STEP_UP && (best === null || p.top > best) && over(p, x, z, t)) best = p.top
  return best
}
/** How far the sliding pad under a standing player moved between two moments. */
export function carry(x: number, y: number, z: number, from: number, to: number) {
  const p = pads.find((q) => q.move && Math.abs(y - q.top) < 0.05 && over(q, x, z, from))
  if (!p) return null
  const a = padAt(p, from), b = padAt(p, to)
  return { x: b.x - a.x, z: b.z - a.z }
}
/** The checkpoint the player stands on, if any. */
export function checkpointAt(x: number, y: number, z: number) {
  const p = checkpoints.find((q) => Math.abs(y - q.top) < 0.05 && over(q, x, z))
  return p ? p.cp! : null
}

export type Step = [x: number, y: number, z: number]
export type Climb = {
  /** The next checkpoint to reach, 1 to 3. 4 once finished. 0 before the start pad has been stood on. */
  next: number
  /** Set once the top is reached: the place among finishers, and whether the prize has been paid. */
  done: { place: number; seconds: number; paid: boolean; laptop: boolean } | null
}
export type Finisher = {
  id: string; name: string; email: string; place: number; finished: number; seconds: number; tries: number
  /** Climbed the hard half with a keyboard. Only these get the prize. */
  laptop: boolean
  /** The hard half went faster than a good player manages, so worth watching them do it again. */
  quick: boolean
  paid: number | null
  /** This email was paid before, on an account since erased. */
  paidBefore?: boolean
}
export type ParkourBackend = {
  climb(): Promise<Climb>
  climbStart(): Promise<Climb>
  /** path is where the player has been since the last checkpoint, about five points a second while moving. */
  climbPoint(point: number, path: Step[], touch: boolean): Promise<Climb>
}

const EVERY = 0.2
const MOST = 1499 // with the last point, the most the server takes

/** Follows the player up the course and tells the server about each checkpoint. */
export class Climber {
  state: Climb | null = null
  private path: Step[] = []
  private clock = 0
  private busy = false
  private wait = 0
  private asked = 0
  /** True once touch controls are used on the way up from the last checkpoint. */
  touched = false
  constructor(private api: ParkourBackend, private say: (text: string, ms?: number) => void) {}

  /** The pad to climb back to after a fall. */
  get back() {
    const n = this.next - 1
    return n > 0 && n < TOP ? checkpoints[n] : null
  }
  /** A phone finisher who is now on a laptop may climb the hard half again for the prize. */
  private get next() {
    const s = this.state
    return !s ? 0 : s.done && !s.done.laptop && !this.touchDevice ? TOP : s.next
  }
  touchDevice = false
  /** Called every frame while walking. grounded: standing, not in the air. */
  tick(dt: number, x: number, y: number, z: number, grounded: boolean) {
    this.wait -= dt
    this.asked -= dt
    const [x0, x1, z0, z1] = parkourRect
    if (x < x0 || x > x1 || z < z0 || z > z1) return
    if (!this.state) { if (this.asked <= 0) { this.asked = 8; void this.run(this.api.climb()) } return }
    const next = this.next, at = grounded ? checkpointAt(x, y, z) : null
    // Each leg's path begins on its checkpoint, and a touch of the ground ends it
    if (grounded && y < GROUND_Y + 0.15) { this.path = []; return }
    if (at !== null && at === Math.max(0, next - 1)) { this.path = []; this.touched = this.touchDevice }
    this.touched ||= this.touchDevice
    this.clock += dt
    const last = this.path[this.path.length - 1]
    if (!last || (this.clock >= EVERY && Math.hypot(x - last[0], y - last[1], z - last[2]) > 0.05)) {
      this.clock = 0
      if (this.path.length < MOST) this.path.push([+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)])
    }
    if (at === null || this.busy || this.wait > 0 || next > TOP) return
    if (at === 0 && next === 0) void this.run(this.api.climbStart(), () => this.say(`Parkour: reach the top for ₹${PARKOUR_PRIZE}. Laptop players only, once each. Phones can climb for fun.`, 7000))
    else if (at === next && at > 0) {
      const end: Step = [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)]
      const sent = this.path.length
      void this.run(this.api.climbPoint(at, [...this.path, end], this.touched), (c) => {
        // Keep what was walked while the server answered
        this.path = [end, ...this.path.slice(sent)]
        if (c.done) this.say(c.done.laptop ? `You reached the top! You are finisher ${c.done.place}. An admin will check your run and pay your ₹${PARKOUR_PRIZE}.` : 'You reached the top! The prize is for laptop players, so climb it again on a laptop to claim it.', 9000)
        else this.say(at === 2 ? 'Halfway. From here it gets hard. Fall and you can climb back to this pad.' : 'Checkpoint saved', 5000)
      })
    }
  }
  private async run(call: Promise<Climb>, then?: (c: Climb) => void) {
    this.busy = true
    try { this.state = await call; then?.(this.state) }
    catch (e) {
      this.wait = 4
      if (then) this.say((e as Error).message, 5000)
      // The server may have taken a checkpoint whose answer never arrived
      this.state = await this.api.climb().catch(() => this.state)
    }
    finally { this.busy = false }
  }
}
