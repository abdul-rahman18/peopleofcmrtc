import * as THREE from 'three'
import type { Lamp } from './campus'
import type { Seats } from './client'
import type { Hole, Kit } from './kit'
import { canvasTexture, sign } from './materials'
import { inside, wings, type Rect } from './plan'
import { fit, HOME } from './stalls'

// The CodeOHolics members room, on the ground floor behind Block B's courtyard stage. GUESS
const wing = wings.find((w) => w.id === HOME.block)!.rect
const zc = (wing[2] + wing[3]) / 2
export const membersRoom: Rect = [49.1, 60.7, zc - 6, zc + 6]
/** The doorway in the courtyard's back wall. */
export const membersDoor: Hole = { a0: zc - 0.75, a1: zc + 0.75, y0: 0, y1: 2.3 }
const TOP = 3.2
const ROWS = 5, SIDE = [1.45, 2.55, 3.65, 4.75]
/** Forty seats facing away from the door, so the names on their backs greet whoever walks in. The database has the same count. */
export const seats = Array.from({ length: ROWS }, (_, r) => [...SIDE.map((d) => -d).reverse(), ...SIDE].map((d) => ({ x: 52.2 + r * 1.55, z: zc + d }))).flat()

const glow = (m: ReturnType<typeof sign>, power: number) => { m.material.emissive.setHex(0xffffff); m.material.emissiveMap = m.material.map; m.material.emissiveIntensity = power; return m }

/** Builds the room. Its meshes carry the block's inside zone, so they are drawn only from nearby. */
export function buildMembers(k: Kit, lamps: Lamp[]) {
  const [x0, x1, z0, z1] = membersRoom, zone = HOME.block + '-in', meshes: THREE.Object3D[] = []
  const put = (o: THREE.Object3D, x: number, y: number, z: number, ry = -Math.PI / 2) => { o.position.set(x, y, z); o.rotation.y = ry; o.name = zone + '|members'; meshes.push(o) }
  k.zone = zone
  k.box('darkwood', x0 - 0.1, x1, 0, 0.02, z0, z1); k.box('falseceiling', x0, x1, TOP - 0.06, TOP, z0, z1, false, true)
  for (const s of [-1, 1]) {
    const z = zc + s * 6
    k.slab('x', 'room', x0, x1, 0, TOP, z, z + s * 0.12, true); k.slab('x', 'teal', x0, x1, 0.1, 1.1, z, z - s * 0.015); k.slab('x', 'ochre', x0, x1, 1.1, 1.14, z, z - s * 0.025)
  }
  k.wall('z', 'room', z0, z1, 0, TOP, x0, x0 + 0.02, [membersDoor], false)
  // Front wall over the block's outer windows, with a low platform
  k.box('dark', x1 - 0.15, x1, 0, TOP, z0, z1, true); k.box('panel', x1 - 1.1, x1 - 0.15, 0.02, 0.16, z0, z1)
  for (const y of [0.3, 2.95]) k.box('tube', x1 - 0.18, x1 - 0.15, y, y + 0.03, z0 + 0.2, z1 - 0.2)
  put(glow(sign('CodeOHolics Members', 5.4, 0.66, { fg: '#e8eef2', font: 'Barlow, Arial, sans-serif' }), 0.45), x1 - 0.17, 1.5, zc)
  // Vedhrishi's name, lit in gold at the top left corner
  const at = z0 + 1.7
  put(glow(sign('VEDHRISHI', 2.7, 0.56, { bg: '#3a2708', fg: '#ffd479', font: 'Barlow, Arial, sans-serif' }), 0.9), x1 - 0.21, 2.48, at)
  k.box('ochre', x1 - 0.2, x1 - 0.15, 2.14, 2.82, at - 1.41, at + 1.41)
  for (const z of [zc - 3.1, zc + 3.1]) for (const x of [52.6, 57]) k.box('tube', x - 0.6, x + 0.6, TOP - 0.09, TOP - 0.05, z - 0.12, z + 0.12, false, true)
  // Nearer the door, so the backs of the seats are lit
  lamps.push({ x: 51.2, y: 2.5, z: zc, color: 0xffecd0, power: 15, always: true })

  for (const s of seats) {
    k.box('tealseat', s.x - 0.25, s.x + 0.27, 0.4, 0.48, s.z - 0.44, s.z + 0.44); k.box('tealseat', s.x - 0.33, s.x - 0.25, 0.42, 1.12, s.z - 0.48, s.z + 0.48)
    k.box('charcoal', s.x - 0.06, s.x + 0.06, 0.02, 0.4, s.z - 0.05, s.z + 0.05); k.box('steel', s.x - 0.25, s.x + 0.2, 0.62, 0.65, s.z + 0.49, s.z + 0.53)
  }
  for (let r = 0; r < ROWS; r++) for (const e of [-1, 1]) { const x = seats[r * 8].x, a = zc + e * 0.95, b = zc + e * 5.25; k.solid(x - 0.33, x + 0.27, 0, 1.12, Math.min(a, b), Math.max(a, b)) }

  // All the names share one picture, so they cost a single draw
  const W = 256, H = 60, COLS = 4, LINES = seats.length / COLS
  const map = canvasTexture(W * COLS, H * LINES, () => {})
  map.userData.keep = true
  const p: number[] = [], n: number[] = [], u: number[] = [], idx: number[] = []
  seats.forEach((s, q) => {
    const i = p.length / 3, c = q % COLS, l = Math.floor(q / COLS)
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { p.push(s.x - 0.336, 0.82 + b * 0.2, s.z - 0.427 + a * 0.854); n.push(-1, 0, 0); u.push((c + a) / COLS, 1 - (l + 1 - b) / LINES) }
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx)
  const plates = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.25 }))
  plates.receiveShadow = true; plates.name = zone + '|members'; meshes.push(plates)

  // Signs in the courtyard: over the door, and on both sides of the stage that hides it
  const style = { bg: '#12303c', fg: '#ffd479', font: 'Barlow, Arial, sans-serif' }
  put(glow(sign('MEMBERS ROOM', 2.8, 0.46, style), 0.8), 48.94, 2.6, zc); put(glow(sign('MEMBERS ROOM BEHIND THE STAGE', 4.2, 0.4, style), 0.6), 46.4, 4.28, zc); put(sign('MEMBERS ROOM →', 1.9, 0.28, style), 48.94, 2.4, zc - 5.6); put(sign('← MEMBERS ROOM', 1.9, 0.28, style), 48.94, 2.4, zc + 5.6)
  // Keeps the camera from looking through the stage's screen while someone walks behind it
  k.solid(46.5, 46.62, 0.95, 4.05, zc - 3.8, zc + 3.8)
  // A pair of doors that swing into the room
  const wood = new THREE.MeshStandardMaterial({ color: 0x4d231f, roughness: 0.5 }), brass = new THREE.MeshStandardMaterial({ color: 0xd9b45a, metalness: 0.8, roughness: 0.3 })
  const leaves = [-1, 1].map((s) => {
    const leaf = new THREE.Group(), panel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.28, 0.74), wood)
    panel.position.set(0, 1.15, -s * 0.37); panel.castShadow = panel.receiveShadow = true
    leaf.add(panel)
    for (const e of [-1, 1]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.4, 0.03), brass); bar.position.set(e * 0.045, 1.1, -s * 0.66); leaf.add(bar) }
    put(leaf, 49.05, 0, zc + s * 0.75, 0)
    return leaf
  })

  let open = 0, drawn = ''
  let list: Seats | undefined
  return {
    meshes,
    get list() { return list },
    /** Writes the names on the seats. The picture is drawn again only when one changed. */
    show(next: Seats) {
      list = next
      const key = JSON.stringify(next.seats)
      if (key === drawn) return
      drawn = key
      const c = (map.image as HTMLCanvasElement).getContext('2d')!, by = new Map(next.seats.map((s) => [s.seat, s]))
      c.textAlign = 'center'; c.textBaseline = 'middle'
      seats.forEach((_, q) => {
        const s = by.get(q), x = (q % COLS) * W, y = Math.floor(q / COLS) * H
        c.fillStyle = s?.mine ? '#ffd479' : s ? '#f7f3ea' : '#0f5a6a'; c.fillRect(x, y, W, H)
        c.fillStyle = s ? '#1c1607' : '#8fc3cd'; fit(c, s ? s.name : String(q + 1), x + W / 2, y + H / 2 + 1, W - 16, H - 4, s ? 38 : 26, s ? 700 : 500)
      })
      map.needsUpdate = true
    },
    /** Opens the doors for anyone on the ground floor who comes close. */
    update(dt: number, people: Iterable<THREE.Vector3>) {
      let want = 0
      for (const q of people) if (q.y < 1.5 && Math.hypot(q.x - 49, q.z - zc) < 2.4) { want = 1; break }
      if (open === want) return
      open = Math.abs(want - open) < 0.002 ? want : open + (want - open) * (1 - Math.exp(-dt * 5))
      leaves[0].rotation.y = open * 1.5; leaves[1].rotation.y = -open * 1.5
    },
    /** Close enough to read the names. */
    near: (at: THREE.Vector3) => at.y < 1.5 && inside(membersRoom, at.x, at.z, 5),
  }
}
export type Members = ReturnType<typeof buildMembers>
