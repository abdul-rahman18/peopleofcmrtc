import { benchSeats, canteen, classDoors, garden, court, edge, goal, gym, library, noticeBoards, paintWalls, pitch, places, tap, TOWER, wings } from './plan'
import { stalls } from './stalls'

/** What the server keeps for the map. cells is one '1' or '0' for each square, or null before the first save. */
export type Saved = { cells: string | null; x: number | null; z: number | null; finds?: string[] }
type Store = { explored?(): Promise<Saved>; explore?(cells: string): Promise<string>; find?(id: string): Promise<string[]> }

/** The map in squares of 6 metres. The database checks the total, so changing it needs a new migration. */
export const GRID = { x: -180, z: -276, size: 6, w: 44, h: 48 }
const TOTAL = GRID.w * GRID.h
/** How far around the player the map opens, in metres. */
const SIGHT = 15
/** Once this share is open, the rest opens too, so nobody hunts for a last corner. */
const WHOLE = 0.95

export type Spot = { id: string; name: string; kind: 'place' | 'sport' | 'board' | 'wall' | 'class' | 'stall' | 'secret'; x: number; z: number; level?: number }
const level = (id: string) => places.find((p) => p.id === id)?.level ?? 1
/** Everything the map can name. x and z sit at the way in, so a name appears once the player has been there. */
export const spots: Spot[] = [
  { id: 'gate', name: 'Main gate', kind: 'place', x: 0, z: -4 },
  ...wings.map((w): Spot => ({ id: w.id, name: w.name, kind: 'place', x: 20, z: (w.rect[2] + w.rect[3]) / 2 })),
  { id: 'library', name: 'Library', kind: 'place', x: (library[0] + library[1]) / 2, z: library[3] - 4, level: level('library') },
  { id: 'auditorium', name: 'Auditorium stairs', kind: 'place', x: (library[0] + TOWER.lane) / 2, z: TOWER.foot, level: level('auditorium') },
  { id: 'gym', name: 'Gym', kind: 'place', x: (gym[0] + gym[1]) / 2, z: gym[3] - 4, level: level('gym') },
  { id: 'canteen', name: 'Canteen', kind: 'place', x: (canteen[0] + canteen[1]) / 2, z: (canteen[2] + canteen[3]) / 2 },
  { id: 'garden', name: 'Remembrance garden', kind: 'place', x: (garden[0] + garden[1]) / 2, z: garden[3] - 3 },
  ...classDoors.map((d, k): Spot => ({ id: `class-${k}`, name: d.name, kind: 'class', x: d.x, z: d.z })),
  { id: 'cricket', name: 'Cricket pitch', kind: 'sport', x: pitch.x, z: pitch.z },
  { id: 'court', name: 'Basketball court', kind: 'sport', x: court.x, z: court.z },
  { id: 'goal', name: 'Penalty practice', kind: 'sport', x: goal.x, z: goal.z },
  ...noticeBoards.map(([x, z], k): Spot => ({ id: `board-${k}`, name: k ? 'Block B notice board' : 'Gate notice board', kind: 'board', x, z })),
  ...paintWalls.map((w): Spot => ({ id: w.id, name: `Painting wall: ${w.name.replace(/^the /, '')}`, kind: 'wall', x: w.x, z: w.z })),
  ...stalls.map((s): Spot => ({ id: `stall-${s.club}`, name: `${s.name} stall`, kind: 'stall', x: s.x, z: s.z })),
]
/** Hidden things. They are never listed, counted or hinted at until the player finds them. */
export const secrets: Spot[] = [{ id: 'pump-room', name: 'Pump room', kind: 'secret', x: tap.x, z: tap.z }]
export const seats = benchSeats.map(([x, z]) => [x, z] as const)

/** The squares that count towards the whole map: inside the walls, without the hostel side that has its own wall. */
const counts = Array.from({ length: TOTAL }, (_, k) => {
  const x = GRID.x + ((k % GRID.w) + 0.5) * GRID.size, z = GRID.z + (Math.floor(k / GRID.w) + 0.5) * GRID.size
  return x > edge[0] && x < edge[1] && z > edge[2] && z < edge[3] && !(x < -56 && z < -203.5)
})
const goalCells = counts.filter(Boolean).length
const column = (x: number) => Math.floor((x - GRID.x) / GRID.size), row = (z: number) => Math.floor((z - GRID.z) / GRID.size)

/** Which parts of campus this player has opened. A square never closes again. */
export class Explored {
  cells = new Uint8Array(TOTAL)
  finds = new Set<string>()
  /** Goes up whenever something opens, so drawings know when to refresh. */
  version = 0
  /** False while something here has not reached the server. */
  saved = true
  private at = -1
  private key = ''
  private store: Store = {}
  private open = 0
  private sent = new Set<string>()
  private busy?: Promise<boolean>
  private wait = 0
  /** Set by the game: tells the server where the player is, which a secret needs. */
  arrive?: () => Promise<void>

  get share() { return this.whole ? 1 : this.open / goalCells }
  get whole() { return this.open >= goalCells * WHOLE }
  lit(x: number, z: number) {
    if (this.whole) return true
    const i = column(x), j = row(z)
    return i >= 0 && i < GRID.w && j >= 0 && j < GRID.h && this.cells[j * GRID.w + i] === 1
  }
  has(id: string) { return this.finds.has(id) }
  /** The names this player may see. */
  known() { return [...spots.filter((s) => this.lit(s.x, s.z)), ...secrets.filter((s) => this.finds.has(s.id))] }
  text() { return this.cells.join('') }

  /** Joins this browser's copy with the server's, so neither can lose what the other has. Returns the last spot. */
  async load(who: string, store: Store): Promise<Saved | null> {
    this.cells = new Uint8Array(TOTAL); this.finds = new Set(); this.sent = new Set(); this.at = -1; this.open = 0
    this.key = `cmrtc-map-${who}`; this.store = store
    let own: { cells?: unknown; finds?: unknown } = {}
    try { own = JSON.parse(localStorage.getItem(this.key) ?? '{}') ?? {} } catch { /* storage is off */ }
    this.merge(own.cells)
    if (Array.isArray(own.finds)) own.finds.forEach((f) => typeof f === 'string' && this.finds.add(f))
    const local = this.text()
    let online: Saved | null = null
    try { online = (await store.explored?.()) ?? null } catch { /* the browser's copy is enough for now, and is sent later */ }
    this.merge(online?.cells)
    online?.finds?.forEach((f) => { this.finds.add(f); this.sent.add(f) })
    this.saved = !!online && (online.cells ?? '') === this.text() && this.sent.size === this.finds.size
    if (this.text() !== local) this.keep()
    this.version++
    return online
  }
  private merge(cells: unknown) {
    if (typeof cells !== 'string' || cells.length !== TOTAL) return
    for (let k = 0; k < TOTAL; k++) if (cells[k] === '1') this.light(k)
  }
  private light(k: number) { if (this.cells[k]) return false; this.cells[k] = 1; if (counts[k]) this.open++; return true }
  private keep() { try { localStorage.setItem(this.key, JSON.stringify({ cells: this.text(), finds: [...this.finds] })) } catch { /* storage is off */ } }

  /** Opens the map around the player. Returns the places that came into view, and whether that finished the map. */
  walk(x: number, z: number): { found: Spot[]; done: boolean } | null {
    const i = column(x), j = row(z), here = j * GRID.w + i
    if (here === this.at || i < 0 || i >= GRID.w || j < 0 || j >= GRID.h) return null
    this.at = here
    const before = this.whole, hidden = spots.filter((s) => s.kind !== 'stall' && !this.lit(s.x, s.z)), n = Math.ceil(SIGHT / GRID.size)
    let fresh = false
    for (let b = Math.max(0, j - n); b <= Math.min(GRID.h - 1, j + n); b++)
      for (let a = Math.max(0, i - n); a <= Math.min(GRID.w - 1, i + n); a++)
        if (Math.hypot(a - i, b - j) * GRID.size <= SIGHT && this.light(b * GRID.w + a)) fresh = true
    if (!fresh) return null
    this.version++; this.saved = false; this.keep()
    const done = this.whole && !before
    return { found: done ? [] : hidden.filter((s) => this.lit(s.x, s.z)), done }
  }
  /** Records a secret for good. It counts at once and is sent again later if the server could not be reached. */
  find(id: string) {
    if (this.finds.has(id)) return
    this.finds.add(id); this.version++; this.saved = false; this.keep()
    void Promise.resolve(this.arrive?.()).then(() => this.save(true))
  }
  /** Sends whatever the server does not have yet. True when the server has it. After a failure it waits a minute, unless now is set. */
  save(now = false): Promise<boolean> {
    if (this.saved) return Promise.resolve(true)
    if (!now && Date.now() < this.wait) return Promise.resolve(false)
    return (this.busy ??= this.send().finally(() => (this.busy = undefined)))
  }
  private async send() {
    const { explore, find } = this.store, cells = this.text(), key = this.key
    try {
      if (!explore || !find) return false
      await explore(cells)
      // A secret is accepted only beside it, so one that was missed goes through on the next visit
      for (const f of [...this.finds]) if (!this.sent.has(f)) try { (await find(f)).forEach((q) => this.sent.add(q)) } catch { /* next time */ }
    } catch { this.wait = Date.now() + 60_000; return false }
    if (key !== this.key || cells !== this.text()) return false
    this.saved = [...this.finds].every((f) => this.sent.has(f))
    return true
  }
}
