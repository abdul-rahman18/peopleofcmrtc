// Campus layout in metres. Same frame as src/world/survey.ts: the origin is the
// main gate, -z runs south into the campus, +x is west and -x is east.
//
// Building positions follow the team's survey. Storeys, roofs, outside colours and
// courts follow the 2026 map recording. Signs, Block D's front and the rooms follow
// the college's public 360 degree tour. Anything marked GUESS appears in neither.
export type Rect = [xMin: number, xMax: number, zMin: number, zMax: number]
export type PlaceId = 'auditorium' | 'garden' | 'campus' | 'block-a' | 'block-b' | 'block-c' | 'library' | 'gym' | 'canteen' | 'ground' | 'court'

export const DAY_SECONDS = 900
export const GROUND_Y = -1.92
export const STOREY = 3.5

export const edge: Rect = [-168, 66, -236, 0]
export const wings = [
  { id: 'block-a', name: 'Block A', rect: [15, 61, -48, -6] as Rect },
  { id: 'block-b', name: 'Block B', rect: [15, 61, -92, -50] as Rect },
  { id: 'block-c', name: 'Block C', rect: [15, 61, -134, -92] as Rect },
] as const
export const library: Rect = [-78.5, -23.5, -188, -154] // Block D, confirmed by its own sign
export const gym: Rect = [-131.5, -82.5, -189.5, -154.5] // the red-brown hall, confirmed by the team
export const canteen: Rect = [-48.5, -25.5, -230, -206]
export const hostel: Rect = [-135.5, -58.5, -262, -206]
export const shed: Rect = [-163.5, -148.5, -143, -105]
export const ground: Rect = [-139, -23, -149, -17]
export const pitch = { x: -81, z: -83, length: 20.12 }
export const court = { x: -37, z: -136, w: 15, l: 26 }

// Remembrance garden at the south end, beyond the drive. A place Vedhrishi asked for, not one in the recording.
export const garden: Rect = [9, 54, -229, -197]
/** Name plates: a panel is 5.4 m wide with 4 across and 5 down. Slot 0 is the top left of the long wall. */
export const MARKS = { panel: 5.4, cols: 4, rows: 5, each: 20, h: 0.44, y: 0.55, panels: 13, count: 260 }
/** Each wall starts at x, z and runs towards +x or +z. ry is the way it faces. */
export const markWalls = [{ x: 11, z: -228, ry: 0, panels: 8 }, { x: 54, z: -226, ry: -Math.PI / 2, panels: 5 }]
export function markAt(slot: number) {
  const p = Math.floor(slot / MARKS.each), q = slot % MARKS.each, long = p < markWalls[0].panels, w = markWalls[long ? 0 : 1], n = long ? p : p - markWalls[0].panels
  const col = q % MARKS.cols, y = MARKS.y + (MARKS.rows - 0.5 - Math.floor(q / MARKS.cols)) * MARKS.h, step = (MARKS.panel - 0.2) / MARKS.cols, along = n * MARKS.panel + 0.1 + (col + 0.5) * step
  return long ? { x: w.x + along, y, z: w.z, ry: w.ry } : { x: w.x, y, z: w.z + along, ry: w.ry }
}

// The classroom doors off each block's corridor. inward is +1 or -1 along z, towards the middle of the block.
export const classDoors = wings.flatMap((w, k) => [-1, 1].map((s) => ({ block: w.id, name: `${w.name}, Room ${k * 2 + (s < 0 ? 1 : 2)}`, x: 25.1, z: (w.rect[2] + w.rect[3]) / 2 + s * 8 })))
// FIBA-size board and rim. Offsets locate the equipment on this shorter campus court.
export const basketballEquipment = {
  rimHeight: 3.05, rimRadius: 0.233, tubeRadius: 0.008, rimOffset: 0.42,
  boardWidth: 1.8, boardBottom: 2.9, boardHeight: 1.05, boardThickness: 0.05,
  baselineOffset: 1.2, threePointRadius: 6.75, cornerOffset: 6.6,
}
export const basketballEnds = ([-1, 1] as const).map((out) => {
  const boardZ = court.z + out * (court.l / 2 - basketballEquipment.baselineOffset)
  return { x: court.x, z: boardZ - out * basketballEquipment.rimOffset, boardZ, out }
})

// Small-sided campus pitch and 3 × 2 m clear futsal openings. out points from the field into the net.
export const footballField = { x: -49, z: -49, w: 20, l: 50 }
export const footballGoals = ([1, -1] as const).map((out) => ({
  x: footballField.x, z: footballField.z + out * footballField.l / 2,
  w: 3, h: 2, depth: 1.35, topDepth: 0.55, postRadius: 0.04, out,
}))

// Smaller places come first because the court lies inside the ground.
export const places: { id: PlaceId; name: string; rect: Rect; level: number }[] = [
  ...wings.map((w) => ({ id: w.id, name: w.name, rect: w.rect, level: 1 })),
  { id: 'library', name: 'Library', rect: library, level: 2 },
  { id: 'auditorium', name: 'Auditorium', rect: library, level: 3 },
  { id: 'garden', name: 'Remembrance garden', rect: garden, level: 1 },
  { id: 'gym', name: 'Gym', rect: gym, level: 3 },
  { id: 'canteen', name: 'Canteen', rect: canteen, level: 1 },
  { id: 'court', name: 'Basketball court', rect: [-46, -28, -153, -122], level: 1 },
  { id: 'ground', name: 'Ground', rect: ground, level: 1 },
  { id: 'campus', name: 'Campus', rect: edge, level: 1 },
]
export const inside = (r: Rect, x: number, z: number, pad = 0) =>
  x >= r[0] - pad && x <= r[1] + pad && z >= r[2] - pad && z <= r[3] + pad
/** Which place a point is in. The auditorium is above the library, so there the height decides. */
export const placeAt = (x: number, z: number, y = 0) => {
  const up = inTower(x, z) || (y > hall.y0 && inside(hall.rect, x, z, 0.6))
  return places.find((p) => (up ? p.id === 'auditorium' : p.id !== 'auditorium' && inside(p.rect, x, z))) ?? places[places.length - 1]
}

// The ground lies a short flight below the drive. Steep steps line its west and south sides
// (their height is a GUESS from the recording), and earth banks slope down on the others.
export const STEPS = { n: 6, rise: -GROUND_Y / 6, run: 0.42, west: -14.4, south: -152.6, north: -16.6, east: -139.5 }
const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c) }
const tread = (into: number) => (into <= 0 ? 0 : Math.min(STEPS.n, Math.floor(into / STEPS.run) + 1) / STEPS.n)
const across = STEPS.run * (STEPS.n - 1)
/** How far down the ground is, from 0 at the drive to 1. soil gives the earth under the steps. */
function depth(x: number, z: number, soil: boolean) {
  const w = STEPS.west - x, s = z - STEPS.south, bank = (into: number) => (into > 0 ? 1 : 0)
  const west = z > STEPS.north ? smooth(w / across) : soil ? bank(w) : tread(w)
  const south = x < STEPS.east ? smooth(s / across) : soil ? bank(s) : tread(s)
  return Math.min(west, south, smooth((-12 - z) / 4.6), smooth((x + 144) / 4.5))
}
export const heightAt = (x: number, z: number) => GROUND_Y * depth(x, z, false) || 0
export const soilAt = (x: number, z: number) => GROUND_Y * depth(x, z, true)
// Block D stands on a plinth with five black steps under its canopy.
export const PLINTH = 0.75
export const frontD = -159
export const frontK = -158

// The auditorium is above the library, reached by the stairs in Block D's tower. The room follows the
// college tour: purple walls, a wooden stage and rows that climb away from it. Its place in the building is
// Vedhrishi's choice. y0 and y1 are the lowest and highest a player can stand in it.
export const hall = { rect: [-70.2, -24.2, -187.4, -159.6] as Rect, y0: 5.2, y1: 10.5, stage: [-33, -24.2, -184, -163] as Rect }
export const ROWS = { n: 28, x: -37.2, rise: 0.12, low: 5.64, top: 9, aisles: [[-179.9, -178.5], [-168.5, -167.1]] as const, side: 1.2 }
export const STAGE = 1
/** Middle of every seat along a row. */
export const seatsAt = [[hall.rect[2] + ROWS.side, ROWS.aisles[0][0]], [ROWS.aisles[0][1], ROWS.aisles[1][0]], [ROWS.aisles[1][1], hall.rect[3] - ROWS.side]].flatMap(([a, b]) => {
  const n = Math.floor((b - a) / 0.56), w = (b - a) / n
  return Array.from({ length: n }, (_, k) => a + (k + 0.5) * w)
})
export const rowAt = (r: number) => ({ x: ROWS.x - r - 0.5, y: ROWS.low + (r + 1) * ROWS.rise })
export function hallFloor(x: number, z: number) {
  const [s0, , t0, t1] = hall.stage
  if (x > s0) { const off = Math.max(t0 - z, z - t1); return ROWS.low + (off <= 0 ? STAGE : Math.max(0, STAGE - Math.ceil(off / 0.3) * 0.2)) }
  return ROWS.low + Math.min(ROWS.n, Math.max(0, Math.floor(ROWS.x - x) + 1)) * ROWS.rise
}
export const tower: Rect = [-78.2, -70.7, -187.7, frontD]
export const TOWER = { lane: -74.5, foot: -163, flight: 7.8, rest: 1.4, tread: 0.3, step: 9 / 52, head: -180 }
export const towerDoor = { x: -72.6, w: 2.8 }
export const inTower = (x: number, z: number) => x > library[0] && x < -70.45 && z > library[2] && z < frontD
/** Two flights along the outer wall, and a small foyer beside them. */
export function towerFloor(x: number, z: number) {
  const t = TOWER, up = t.foot - z
  if (up <= 0 || (x > t.lane && z > t.head)) return 0
  const climb = (d: number) => Math.min(26, Math.ceil(d / t.tread)) * t.step
  return up < t.flight + t.rest ? climb(up) : 4.5 + climb(up - t.flight - t.rest)
}
/** Height of the floor. y is where the person is now, which tells the auditorium from the library under it. */
export function floorAt(x: number, z: number, y = 0) {
  if (inTower(x, z)) return towerFloor(x, z)
  if (y > hall.y0 && inside(hall.rect, x, z, 0.6)) return hallFloor(x, z)
  if (x > library[0] && x < library[1] && z > library[2] && z < frontD) return PLINTH
  if (x > -57.5 && x < -44.5 && z >= frontD && z < frontD + 3.2) return PLINTH * Math.min(1, Math.max(0, (frontD + 3.2 - z) / 1.9))
  return heightAt(x, z)
}

export const levelFor = (xp: number) => 1 + Math.floor(Math.sqrt(xp / 50))
export const xpFor = (level: number) => 50 * (level - 1) ** 2

export const foods = [
  { id: 'samosa', name: 'Samosa', price: 5, energy: 15 },
  { id: 'chai', name: 'Chai', price: 3, energy: 8 },
  { id: 'dosa', name: 'Dosa', price: 12, energy: 35 },
  { id: 'biryani', name: 'Biryani', price: 25, energy: 70 },
] as const
export type FoodId = (typeof foods)[number]['id']

// Each round picks some of a chore's spots, so the walk differs every time. With near, they are all in one block.
const rooms = wings.flatMap((w) => [1, -1].map((dir) => ({ end: dir > 0 ? w.rect[2] + 0.3 : w.rect[3] - 0.3, dir })))
type Spots = readonly (readonly [x: number, z: number])[]
const corridor: Spots = wings.flatMap((w) => [13, 4, -5, -14].map((d) => [27.2, (w.rect[2] + w.rect[3]) / 2 + d] as const))
const boardsAt: Spots = rooms.map((r) => [20, r.end + r.dir * 1.5] as const)
const aisles: Spots = rooms.flatMap((r) => [1, 4].map((q) => [24.35, r.end + r.dir * (4 + q * 1.55)] as const))
export const chores = [
  { id: 'pick-litter', points: 5, xp: 5, perDay: 5, name: 'Pick up litter', where: 'Around the drive and ground', verb: 'Pick up litter', pick: 5, near: false, spots: [[-9, -30], [8, -58], [-19, -75], [-24, -100], [9, -118], [6, -20], [-10, -92], [-30, -60], [-40, -96], [4, -140], [-9.5, -126], [-55, -70]] },
  { id: 'water-plants', points: 8, xp: 8, perDay: 3, name: 'Water the plants', where: 'Beds in front of the blocks', verb: 'Water the plants', pick: 4, near: false, spots: [[12.2, -17], [12.2, -38], [12.2, -84], [12.2, -104], [12.2, -14], [12.2, -41], [12.2, -87], [12.2, -124]] },
  { id: 'sweep-corridor', points: 10, xp: 10, perDay: 3, name: 'Sweep the corridor', where: 'Inside Blocks A to C', verb: 'Sweep', pick: 4, near: true, spots: corridor },
  { id: 'arrange-books', points: 12, xp: 12, perDay: 3, name: 'Arrange the books', where: 'Library, level 2', verb: 'Put the book back', pick: 4, near: false, spots: [[-31, -180], [-37, -180], [-43, -180], [-49, -180], [-34, -180], [-46, -180], [-55, -180]] },
  { id: 'wipe-boards', points: 8, xp: 8, perDay: 2, name: 'Wipe the boards', where: 'Classrooms in Blocks A to C', verb: 'Wipe the board', pick: 3, near: false, spots: boardsAt },
  { id: 'straighten-benches', points: 8, xp: 8, perDay: 2, name: 'Straighten the benches', where: 'Classrooms in Blocks A to C', verb: 'Straighten the bench', pick: 4, near: true, spots: aisles },
  { id: 'clear-tables', points: 8, xp: 8, perDay: 2, name: 'Clear the tables', where: 'Canteen', verb: 'Clear the table', pick: 4, near: false, spots: [[-42.2, -213], [-42.2, -217], [-42.2, -222], [-37, -212], [-37, -216], [-37, -220], [-31.8, -213], [-31.8, -217], [-31.8, -222]] },
  { id: 'pin-notices', points: 6, xp: 6, perDay: 2, name: 'Pin up the notices', where: 'Notice boards on the drive', verb: 'Pin up the notice', pick: 2, near: false, spots: [[-4.2, -9], [7.8, -61]] },
  { id: 'rack-weights', points: 12, xp: 12, perDay: 2, name: 'Put the weights back', where: 'Gym, level 3', verb: 'Rack the weights', pick: 4, near: false, spots: [[-124, -162], [-117, -162], [-111, -161.5], [-106, -162], [-101, -161.5], [-113, -164.5]] },
  { id: 'collect-balls', points: 6, xp: 6, perDay: 2, name: 'Collect the balls', where: 'Around the ground', verb: 'Pick up the ball', pick: 4, near: false, spots: [[-37, -125], [-33, -147], [-46, -28], [-72, -92], [-60, -60], [-90, -74], [-52, -118], [-38, -48]] },
  { id: 'set-chairs', points: 12, xp: 12, perDay: 2, name: 'Set out the chairs', where: 'Auditorium, level 3', verb: 'Set out the chair', pick: 4, near: false, spots: [[-29, -165], [-29, -182], [-31.5, -170], [-31.5, -177], [-30, -173.5]] },
  { id: 'check-lamps', points: 6, xp: 6, perDay: 2, name: 'Check the lamp posts', where: 'Along the drive', verb: 'Check the lamp', pick: 4, near: false, spots: [[-7, -12], [-7, -34], [-7, -58], [-7, -86], [-7, -112], [-7, -138]] },
] as const
/** The spots for one round: near ones all come from the same block. */
export function roundOf(c: (typeof chores)[number], random = Math.random): Spots {
  const all: Spots = c.spots, home = c.near ? wings[Math.floor(random() * wings.length)].rect : null
  const near = home ? all.filter(([, z]) => z > home[2] && z < home[3]) : all
  return near.map((s) => ({ s, n: random() })).sort((a, b) => a.n - b.n).slice(0, c.pick).map((q) => q.s)
}
export type ChoreId = (typeof chores)[number]['id']

// Each wall is a rectangle facing one axis. u runs left to right for the viewer.
export type PaintWall = { id: string; name: string; x: number; y: number; z: number; w: number; h: number; ry: number }
export const paintWalls: PaintWall[] = [
  { id: 'wall-gate', name: 'the gate wall', x: 24, y: 1.25, z: -0.42, w: 14, h: 2.1, ry: Math.PI },
  { id: 'wall-east', name: 'the east wall', x: -167.6, y: 1.25, z: -70, w: 14, h: 2.1, ry: Math.PI / 2 },
  { id: 'wall-court', name: 'the library side wall', x: -23.38, y: 1.7, z: -173, w: 12, h: 2.6, ry: Math.PI / 2 },
  { id: 'wall-block-a', name: 'the Block A end wall', x: 24, y: 1.55, z: -5.7, w: 10, h: 2.4, ry: 0 },
]

export const people = [
  { id: 'arjun', name: 'Arjun' }, { id: 'ananya', name: 'Ananya' },
  { id: 'dev', name: 'Dev' }, { id: 'meera', name: 'Meera' },
  { id: 'kabir', name: 'Kabir' }, { id: 'sana', name: 'Sana' },
  { id: 'rahul', name: 'Rahul' }, { id: 'priya', name: 'Priya' },
] as const
export const female = new Set(['ananya', 'meera', 'sana', 'priya'])

// [x, z, facing] for the benches along the drive
export const benchSeats: [number, number, number][] = [[-9.2, -28, Math.PI / 2], [-9.2, -112, Math.PI / 2], [-9.2, -48, Math.PI / 2], [-9.2, -84, Math.PI / 2]]
// Notice boards: [x, z, facing]. One inside the gate, one by the Block B porch.
export const noticeBoards: [number, number, number][] = [[-5.5, -9, Math.PI / 2], [9, -61, -Math.PI / 2]]

/** Upper floors: a gallery two metres wide round each block's courtyard. */
export function gallery(id: string) {
  const w = wings.find((q) => q.id === id)
  if (!w) return null
  const zc = (w.rect[2] + w.rect[3]) / 2
  return { x0: 27, x1: 49, z0: zc - 9, z1: zc + 9, up: [27.95, zc - 8], down: [27.95, zc + 8] } as const
}
/** Each block has one lift, on the gallery beside the stairs. Its doors face the courtyard. GUESS */
export function liftAt(id: string) {
  const w = wings.find((q) => q.id === id)
  return w ? { x: 30, z: (w.rect[2] + w.rect[3]) / 2 - 9 } : null
}
/** The north goal and its practice mark, kept for existing local games. */
export const goal = { ...footballGoals[0], spot: footballGoals[0].z - 10 }
/** A leaking tap on the wall beside the shut store-room door in Block C. ry faces the player. Keep it off maps, signs and help: players find it themselves. */
export const tap: { x: number; y?: number; z: number; ry: number } = { x: 26.4, z: -133.64, ry: 0 }
