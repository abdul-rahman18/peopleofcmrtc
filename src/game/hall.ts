import * as THREE from 'three'
import type { Kit } from './kit'
import { frontD, hall, library, rowAt, ROWS, seatsAt, STAGE, tower, towerDoor, TOWER } from './plan'
import { sign } from './materials'

type Put = (s: THREE.Object3D, x: number, y: number, z: number, ry: number) => void
type Room = (x: number, y: number, z: number, power?: number, color?: number) => void

const TOP = 12.9
/** The way in from the landing, along z. */
const door = { z: -183.4, w: 2.2, h: 2.3 }

/** The auditorium above the library and the stairs that lead to it. Returns the seats, which are drawn as copies of one chair. */
export function buildHall(k: Kit, put: Put, room: Room) {
  stairs(k, put, room)
  k.zone = 'hall-in'
  const [x0, x1, z0, z1] = hall.rect, [s0, , t0, t1] = hall.stage, low = ROWS.low, deck = low + STAGE, back = ROWS.x - ROWS.n
  // Floor: tiles in front, then a carpeted tier for every row
  k.box('tile', ROWS.x, x1, hall.y0 - 0.2, low, z0, z1)
  for (let r = 0; r < ROWS.n; r++) {
    const a = r === ROWS.n - 1 ? x0 : ROWS.x - r - 1, b = ROWS.x - r, y = low + (r + 1) * ROWS.rise
    k.quad('tier', [a, y, z1], [b, y, z1], [b, y, z0], [a, y, z0])
    k.quad('tieredge', [b, y - ROWS.rise, z1], [b, y - ROWS.rise, z0], [b, y, z0], [b, y, z1])
    k.quad('tieredge', [b - 0.05, y + 0.004, z1], [b, y + 0.004, z1], [b, y + 0.004, z0], [b - 0.05, y + 0.004, z0])
  }
  // Walls, with a wooden band to shoulder height
  const wall = (axis: 'x' | 'z', a0: number, a1: number, c0: number, c1: number, holes: { a0: number; a1: number; y0: number; y1: number }[] = []) => k.wall(axis, 'purple', a0, a1, hall.y0 - 0.2, TOP + 0.2, c0, c1, holes)
  wall('x', x0, x1, z0, z0 - 0.25); wall('x', x0, x1, z1, z1 + 0.25); wall('z', z0, z1, x1, x1 + 0.25)
  wall('z', z0, z1, x0, x0 - 0.12, [{ a0: door.z - door.w / 2, a1: door.z + door.w / 2, y0: ROWS.top, y1: ROWS.top + door.h }])
  k.solid(x0 - 0.3, x1 + 0.3, hall.y0, TOP, z0 - 0.4, z0); k.solid(x0 - 0.3, x1 + 0.3, hall.y0, TOP, z1, z1 + 0.4); k.solid(x1, x1 + 0.4, hall.y0, TOP, z0, z1)
  k.solid(x0 - 0.25, x0, hall.y0, TOP, z0, door.z - door.w / 2); k.solid(x0 - 0.25, x0, hall.y0, TOP, door.z + door.w / 2, z1)
  for (const [z, o] of [[z0, 1], [z1, -1]]) {
    k.box('purpledeep', x0, s0, low, low + 0.12, z, z + o * 0.04)
    // Slim pilasters and warm wall lights between them
    for (let x = -64; x < s0 - 1; x += 6.2) { k.box('purpledeep', x - 0.22, x + 0.22, low, TOP, z, z + o * 0.12); k.box('warmlight', x + 2.9, x + 3.1, 10.2, 10.7, z, z + o * 0.07) }
    lotus(k, -47.9, 10.4, z + o * 0.05, o)
  }
  // Black ceiling with rows of round white lights
  k.box('blackceiling', x0, x1, TOP, TOP + 0.2, z0, z1, false, true)
  for (let x = x0 + 1.2; x < x1; x += 1.2) k.box('charcoal', x - 0.012, x + 0.012, TOP - 0.012, TOP, z0, z1, false, true)
  for (let z = z0 + 1.2; z < z1; z += 1.2) k.box('charcoal', x0, x1, TOP - 0.012, TOP, z - 0.012, z + 0.012, false, true)
  const disc = new THREE.CircleGeometry(0.17, 14).rotateX(Math.PI / 2)
  for (let x = x0 + 3; x < s0 + 1; x += 3.6) for (let z = z0 + 2.4; z < z1; z += 3.3) k.geometry('tube', disc, new THREE.Matrix4().makeTranslation(x, TOP - 0.02, z))
  for (const [x, p] of [[-28.5, 60], [-38, 70], [-49, 70], [-60, 70]]) for (const z of [-179.5, -167.5]) room(x, TOP - 0.2, z, p, 0xf5f1ff)

  // Stage: plank front, steps along both ends, wings, screen and the college's name on both sides
  k.box('stagewood', s0, x1, low, deck, t0, t1); k.box('darkwood', s0 - 0.04, s0 + 0.12, deck - 0.05, deck + 0.012, t0, t1)
  for (let z = t0 + 0.6; z < t1; z += 0.6) k.box('darkwood', s0 - 0.012, s0, low, deck - 0.05, z - 0.01, z + 0.01)
  k.solid(s0, s0 + 0.2, low, deck - 0.05, t0, t1)
  for (const [z, o] of [[t0, -1], [t1, 1]]) {
    for (let q = 1; q < 5; q++) { const h = deck - q * 0.2; k.box('stagewood', s0, x1, low, h, Math.min(z + o * (q - 1) * 0.3, z + o * q * 0.3), Math.max(z + o * (q - 1) * 0.3, z + o * q * 0.3)) }
    const c = o < 0 ? z0 : z1, a = Math.min(z, c), b = Math.max(z, c)
    k.box('purpledeep', -29.6, x1, low, TOP, a, b, true)
    k.box('curtain', -29.62, -29.6, low, TOP, a, b); for (let q = a + 0.15; q < b; q += 0.3) k.cylinder('curtain', -29.62, q, low, TOP, 0.09, 0.09, 6)
    // Hanging speakers
    for (let q = 0; q < 6; q++) k.box('black', s0 - 0.35 + q * 0.03, s0 + 0.15 + q * 0.03, 11.9 - q * 0.3, 12.17 - q * 0.3, z - o * 0.6 - 0.42, z - o * 0.6 + 0.42, false, true)
    k.box('steel', s0 - 0.12, s0 - 0.09, 12.1, TOP, z - o * 0.6 - 0.02, z - o * 0.6 + 0.02)
    k.box('trim', x1 - 0.1, x1, 9.1, 11, z - o * 2.9 - 1.9, z - o * 2.9 + 1.9)
    put(sign('', 2, 1.2, { fg: '#243f7a', logo: true }), x1 - 0.11, 10.3, z - o * 2.9 - 0.05, -Math.PI / 2)
    put(sign('CMR TECHNICAL CAMPUS', 3.5, 0.36, { fg: '#243f7a' }), x1 - 0.11, 9.45, z - o * 2.9, -Math.PI / 2)
  }
  const zc = (t0 + t1) / 2
  k.box('black', x1 - 0.1, x1, 7.9, 12.1, zc - 3.75, zc + 3.75); k.box('screen', x1 - 0.12, x1 - 0.1, 8, 12, zc - 3.6, zc + 3.6)
  put(sign('WELCOME', 5.6, 1.5, { fg: '#3c2a63' }), x1 - 0.125, 10.1, zc, -Math.PI / 2)
  k.box('purpledeep', s0 + 0.4, s0 + 0.75, 12.1, TOP, t0, t1, false, true)
  // Panel table with red chairs, and a clear lectern
  const tx = -28, y = deck
  k.box('palewood', tx - 0.42, tx + 0.42, y + 0.74, y + 0.8, zc - 4.2, zc + 1.8); k.box('palewood', tx - 0.4, tx - 0.36, y + 0.06, y + 0.74, zc - 4.1, zc + 1.7); for (const z of [-4.15, 1.7]) k.box('palewood', tx - 0.4, tx + 0.4, y, y + 0.74, zc + z, zc + z + 0.05)
  k.solid(tx - 0.42, tx + 0.42, y, y + 0.8, zc - 4.2, zc + 1.8)
  for (let q = 0; q < 6; q++) {
    const z = zc - 3.7 + q
    k.box('redseat', tx + 0.75, tx + 1.25, y + 0.42, y + 0.52, z - 0.25, z + 0.25, false, true); k.box('redseat', tx + 1.22, tx + 1.3, y + 0.55, y + 1.15, z - 0.24, z + 0.24, false, true)
    k.cylinder('steel', tx + 1, z, y + 0.04, y + 0.42, 0.03, 0.03, 8); k.cylinder('steel', tx + 1, z, y, y + 0.04, 0.24, 0.22, 12); k.cylinder('steel', tx - 0.05, z, y + 0.8, y + 1.08, 0.008, 0.008, 5); k.box('black', tx - 0.09, tx - 0.02, y + 1.06, y + 1.11, z - 0.02, z + 0.02)
  }
  k.solid(tx + 0.7, tx + 1.3, y, y + 1.1, zc - 4, zc + 1.5)
  const lz = zc + 4.4, lx = -31.2
  k.box('clear', lx - 0.02, lx, y + 0.05, y + 1.1, lz - 0.32, lz + 0.32); for (const o of [-0.32, 0.3]) k.box('steel', lx - 0.02, lx + 0.4, y, y + 1.08, lz + o, lz + o + 0.02)
  k.box('palewood', lx - 0.06, lx + 0.46, y + 1.08, y + 1.12, lz - 0.38, lz + 0.38); k.cylinder('black', lx + 0.1, lz, y + 1.12, y + 1.42, 0.008, 0.008, 5); k.box('black', lx + 0.07, lx + 0.13, y + 1.4, y + 1.48, lz - 0.025, lz + 0.025)
  k.solid(lx - 0.06, lx + 0.46, y, y + 1.1, lz - 0.38, lz + 0.38)

  // Doors at the back, left open, and a lit exit sign
  for (const o of [-1, 1]) { const e = door.z + (o * door.w) / 2; k.box('doorpurple', x0, x0 + 1.05, ROWS.top, ROWS.top + door.h - 0.05, e - 0.025, e + 0.025); k.box('steel', x0 + 0.85, x0 + 0.88, ROWS.top + 0.9, ROWS.top + 1.3, e - o * 0.07 - 0.01, e - o * 0.07 + 0.01); k.box('trim', x0 - 0.13, x0 + 0.02, ROWS.top, ROWS.top + door.h + 0.08, e + o * 0.04 - 0.04, e + o * 0.04 + 0.04); k.solid(x0, x0 + 1.05, ROWS.top, ROWS.top + door.h, e - 0.03, e + 0.03) }
  put(sign('EXIT', 0.7, 0.26, { bg: '#13713f', fg: '#fff', font: 'Arial', glow: true }), x0 + 0.02, ROWS.top + door.h + 0.3, door.z, Math.PI / 2)
  k.solid(back - 0.5, back - 0.44, ROWS.top, ROWS.top + 1, ROWS.aisles[0][1], ROWS.aisles[1][0])
  for (const y2 of [0.55, 1]) k.box('steel', back - 0.49, back - 0.45, ROWS.top + y2 - 0.04, ROWS.top + y2, ROWS.aisles[0][1], ROWS.aisles[1][0], false, true)
  for (let z = ROWS.aisles[0][1]; z <= ROWS.aisles[1][0]; z += 2) k.cylinder('steel', back - 0.47, z, ROWS.top, ROWS.top + 1, 0.022, 0.022, 8)
  return chairs(k)
}

/** Three blocks of tip-up seats: a purple cushion and back in a black shell. */
function chairs(k: Kit) {
  const pad = new Merge(), shell = new Merge()
  // Facing +z, floor at 0
  pad.box(-0.22, 0.22, 0.4, 0.5, -0.2, 0.26); pad.box(-0.21, 0.21, 0.52, 0.98, -0.25, -0.17)
  shell.box(-0.24, 0.24, 0.36, 1.03, -0.3, -0.25); shell.box(-0.275, -0.235, 0, 0.64, -0.24, 0.16); shell.box(0.235, 0.275, 0, 0.64, -0.24, 0.16)
  const count = ROWS.n * seatsAt.length, at = new THREE.Matrix4(), tint = new THREE.Color()
  const mats = [new THREE.MeshStandardMaterial({ color: 0x6b3f9a, roughness: 0.88 }), new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.5 })]
  const out = [pad, shell].map((g, n) => { const m = new THREE.InstancedMesh(g.build(), mats[n], count); m.receiveShadow = true; m.name = 'hall-seats'; return m })
  let n = 0
  const [z0, , z1] = [hall.rect[2] + ROWS.side, 0, hall.rect[3] - ROWS.side], spans = [[z0, ROWS.aisles[0][0]], [ROWS.aisles[0][1], ROWS.aisles[1][0]], [ROWS.aisles[1][1], z1]]
  for (let r = 0; r < ROWS.n; r++) {
    const { x, y } = rowAt(r)
    for (const z of seatsAt) {
      at.makeRotationY(Math.PI / 2).setPosition(x, y, z)
      out[0].setMatrixAt(n, at); out[1].setMatrixAt(n, at)
      out[0].setColorAt(n, tint.setScalar(0.9 + ((n * 37) % 17) / 85)); n++
    }
    for (const [a, b] of spans) k.solid(x - 0.5, x + 0.5, y - 0.2, y + 0.95, a, b)
  }
  for (const m of out) m.computeBoundingSphere()
  return out
}

/** The staircase in the tower: two flights along the outer wall, with a small foyer beside them. */
function stairs(k: Kit, put: Put, room: Room) {
  k.zone = 'tower-in'
  const [x0, x1, z0, z1] = tower, t = TOWER, wall = 0.07, i = z1 - 0.3
  k.box('tile', x0, x1, 0, 0.015, t.head, z1)
  for (let q = 0; q < 52; q++) {
    const a = t.foot - q * t.tread - (q >= 26 ? t.rest : 0), y = (q + 1) * t.step
    k.box('granite', x0, t.lane, Math.max(0, y - 0.5), y, a - t.tread, a, false, true)
    k.box('yellow', x0, t.lane, y, y + 0.003, a - 0.04, a)
  }
  const m = t.foot - t.flight
  k.box('granite', x0, t.lane, 4.2, 4.5, m - t.rest, m, false, true)
  k.box('granite', x0, x1, 8.7, 9, z0, t.head, false, true)
  // Foyer walls, and the wall that carries the stairs
  k.box('room', t.lane, x1, 0, 8.7, t.head, t.head + 0.1); k.solid(t.lane, x1, 0, 8.7, t.head - 0.1, t.head + 0.1)
  for (const [a, b, y0, y1] of [[m, t.foot, 0, 4.5], [m - t.rest, m, 4.5, 4.5], [t.head, m - t.rest, 4.5, 9]]) {
    k.quad('purpledeep', [t.lane + wall, 0, b], [t.lane + wall, 0, a], [t.lane + wall, y1 + 0.95, a], [t.lane + wall, y0 + 0.95, b])
    k.quad('purpledeep', [t.lane, y1 - 0.4, a], [t.lane, y0 - 0.4, b], [t.lane, y0 + 0.95, b], [t.lane, y1 + 0.95, a])
    k.quad('steel', [t.lane - 0.03, y0 + 0.99, b], [t.lane + wall + 0.03, y0 + 0.99, b], [t.lane + wall + 0.03, y1 + 0.99, a], [t.lane - 0.03, y1 + 0.99, a])
  }
  k.box('purpledeep', t.lane, t.lane + wall, 0, 0.95, t.foot - 0.02, t.foot + 0.02)
  k.solid(t.lane, t.lane + wall, 0, 3.2, t.head, t.foot); k.solid(t.lane, t.lane + wall, 3.2, 6, t.head, t.foot - 4.5); k.solid(t.lane, t.lane + wall, 6, 10, t.head, m - t.rest)
  for (const y of [0.5, 0.97]) k.box('steel', t.lane, x1, 9 + y, 9.03 + y, t.head, t.head + 0.04, false, true)
  for (let x = t.lane; x < x1; x += 0.62) k.cylinder('steel', x, t.head + 0.02, 9, 10, 0.018, 0.018, 6)
  k.solid(t.lane, x1, 9, 10, t.head - 0.05, t.head + 0.08)
  // Cream lining inside the outer walls
  k.wall('z', 'room', z0, i, 0, 13, x1 + 0.12, x1, [{ a0: door.z - door.w / 2, a1: door.z + door.w / 2, y0: 9, y1: 9 + door.h }])
  k.box('ceiling', x0, x1, 13, 13.1, z0, i, false, true)
  k.solid(library[0], x0, 1.9, 13, z0 - 0.3, z1); k.solid(x0, x1, 1.9, 13, z0 - 0.3, z0); k.solid(x1, x1 + 0.2, 1.9, 9, z0, z1)
  k.solid(x1, x1 + 0.2, 8.9, 13, z0, door.z - door.w / 2); k.solid(x1, x1 + 0.2, 8.9, 13, door.z + door.w / 2, z1)
  for (const [y, z] of [[4, -161], [8.6, -171], [12.9, -184]]) { k.box('tube', -76.9, -75.7, y > 12 ? y : 12.9, (y > 12 ? y : 12.9) + 0.06, z - 0.08, z + 0.08, false, true); room(-74.6, y, z, 16, 0xfff6e4) }
  put(sign('AUDITORIUM', 2.6, 0.42, { fg: '#4b2a78' }), -72.5, 2.5, t.head + 0.115, 0)
  put(sign('AUDITORIUM', 2.6, 0.42, { fg: '#4b2a78' }), x1 - 0.01, 9 + door.h + 0.45, door.z, -Math.PI / 2)
  // Outside: a porch and the name over the door
  k.zone = 'library'
  k.box('white', towerDoor.x - 1.9, towerDoor.x + 1.9, 2.75, 2.95, frontD, frontD + 1.7, false, true)
  k.box('white', towerDoor.x - 1.55, towerDoor.x - 1.4, 0, 2.7, frontD, frontD + 0.06); k.box('white', towerDoor.x + 1.4, towerDoor.x + 1.55, 0, 2.7, frontD, frontD + 0.06)
  put(sign('AUDITORIUM', 3.2, 0.5, { fg: '#ffffff', bg: '#4b2a78' }), towerDoor.x, 3.3, frontD + 0.03, 0)
}

/** The college's lotus: orange petals over green leaves, flat on a side wall. */
function lotus(k: Kit, x: number, y: number, z: number, out: number) {
  const petal = new THREE.CircleGeometry(1, 18), m = new THREE.Matrix4(), turn = new THREE.Matrix4(), flip = out < 0 ? Math.PI : 0
  const leaf = (mat: string, a: number, long: number, wide: number, off: number, n: number) => {
    m.makeRotationY(flip).setPosition(x, y - 1.1, z + out * 0.004 * n); turn.makeRotationZ(a)
    k.geometry(mat, petal, m.multiply(turn).multiply(new THREE.Matrix4().makeTranslation(0, off, 0)).multiply(new THREE.Matrix4().makeScale(wide, long, 1)))
  }
  for (const [n, a] of [-1.45, 1.45, -1.15, 1.15].entries()) leaf('lotusleaf', a, 0.85, 0.24, 0.95, n + 1)
  for (const [n, a] of [-0.84, 0.84, -0.56, 0.56, -0.28, 0.28, 0].entries()) leaf(n % 4 < 2 ? 'lotusdeep' : 'lotus', a, 0.95, 0.27, 1, n + 6)
}

/** Joins a few plain boxes into one shape. */
class Merge {
  private p: number[] = []; private n: number[] = []; private i: number[] = []
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), s = this.p.length / 3
    this.p.push(...g.attributes.position.array); this.n.push(...g.attributes.normal.array)
    for (const v of g.index!.array) this.i.push(v + s)
  }
  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setIndex(this.i)
    return g
  }
}
