import { checkpoints, padAt, pads, PARKOUR_PRIZE, TOP } from './parkour'
import * as THREE from 'three'
import { Kit, type Axis, type Box, type Hole } from './kit'
import { canvasTexture, sign, type Materials } from './materials'
import { buildMembers, membersDoor, type Members } from './members'
import { buildStalls } from './stalls'
import { buildGarden } from './garden'
import { buildHall } from './hall'
import { basketballEnds, basketballEquipment, benchSeats, canteen, classDoors, court, edge, footballField, footballGoals, frontD, frontK, ground, GROUND_Y, garden, gym, hall, heightAt, hostel, inside, liftAt, library, pitch, places, PLINTH, shed, soilAt, STEPS, STOREY, tower, towerDoor, wings, type PlaceId, type Rect } from './plan'

export type Lamp = { x: number; y: number; z: number; color: number; power: number; always: boolean }
export type Campus = {
  /** Moves the sliding parkour pads. */
  slide(t: number): void
 
  group: THREE.Group
  blockBPortal: { position: THREE.Vector3; fallback: THREE.Group }
  boxes: Box[]
  lamps: Lamp[]
  trees: { kind: 'tree-a' | 'tree-b' | 'bush' | 'palm'; x: number; z: number; s: number; r: number; light?: boolean }[]
  props: { model: string; x: number; y: number; z: number; s: number; r: number }[]
  doors: Record<'library' | 'gym' | 'auditorium', Box[]>
  interiors: { zone: string; rect: Rect; mesh: THREE.Object3D[]; above: number }[]
  benches: { x: number; y: number; z: number; r: number }[]
  members: Members
}

export function buildCampus(m: Materials, terrain: THREE.Material): Campus {
  const k = new Kit(m), signs = new THREE.Group()
  const blockBPortal = { position: new THREE.Vector3(), fallback: new THREE.Group() }
  const lamps: Lamp[] = [], trees: Campus['trees'] = [], props: Campus['props'] = [], benches: Campus['benches'] = []
  const put = (s: THREE.Object3D, x: number, y: number, z: number, ry: number, parent = signs) => { s.position.set(x, y, z); s.rotation.y = ry; parent.add(s) }
  // Footprints cover the rigid bases of imported props. Their rendered meshes rest at the same y.
  const propBodies: Record<string, [radius: number, height: number]> = {
    street_lamp_01: [0.15, 3.87],
    metal_trash_can: [0.28, 0.91],
    potted_plant_02: [0.235, 0.336],
  }
  const prop = (model: string, x: number, z: number, s = 1, r = 0, y = heightAt(x, z)) => {
    props.push({ model, x, y, z, s, r })
    const body = propBodies[model]
    if (body) {
      const radius = body[0] * s
      k.solid(x - radius, x + radius, y, y + body[1] * s, z - radius, z + radius)
    }
    if (model === 'street_lamp_01') lamps.push({ x, y: y + 3.32 * s, z, color: 0xffd9a0, power: 60, always: false })
  }
  const room = (x: number, y: number, z: number, power = 14, color = 0xfff1dc) => lamps.push({ x, y: y - 0.7, z, color, power: power * 0.75, always: true })

  /** A soft shadow on a wall, darkest along its top edge. */
  const shade = (axis: Axis, c: number, out: number, a0: number, a1: number, y0: number, y1: number) => {
    const [p, q] = (axis === 'z') === out > 0 ? [a1, a0] : [a0, a1]
    const pt = (a: number, y: number) => axis === 'x' ? [a, y, c] : [c, y, a]
    k.quad('shade', pt(p, y0), pt(q, y0), pt(q, y1), pt(p, y1), [[0, 0], [1, 0], [1, 1], [0, 1]])
  }
  /** Shade on the paving along a wall, darkest against it. out points away from the wall. */
  const footing = (axis: Axis, c: number, out: number, a0: number, a1: number, reach = 1.1) => {
    const [p, q] = (axis === 'x') === out > 0 ? [a0, a1] : [a1, a0]
    const pt = (a: number, d: number) => axis === 'x' ? [a, 0.025, c + out * d] : [c + out * d, 0.025, a]
    k.quad('shade', pt(p, reach), pt(q, reach), pt(q, 0), pt(p, 0), [[0, 0], [1, 0], [1, 1], [0, 1]])
  }

  /** One recessed window. out is the direction the wall faces, c the wall's outer plane. */
  let count = 0
  const window = (axis: Axis, c: number, out: number, a: number, y: number, w: number, h: number, o: { glass?: string; surround?: string; ledge?: boolean; bars?: number; driveFacing?: boolean } = {}) => {
    const g = o.glass ?? ((++count * 7919) % 10 < 5 ? 'litglass' : 'glass')
    const a0 = a - w / 2, a1 = a + w / 2, y1 = y + h, at = c - out * 0.16
    if (o.driveFacing) {
      // A single pane avoids overlapping transparent faces. The furnished rooms at
      // ground level remain visible. Upper windows have a shallow, enclosed reveal.
      k.quad('facadePane', [at, y, a0], [at, y, a1], [at, y1, a1], [at, y1, a0])
      if (g !== 'clear') {
        const rear = at + 1.05, halfExtra = 0.66
        const left = a0 - halfExtra, right = a1 + halfExtra, floor = y - 0.40, top = y1 + 0.30
        const uv = Math.round(a) % 2 ? [[1, 0], [0, 0], [0, 1], [1, 1]] : [[0, 0], [1, 0], [1, 1], [0, 1]]
        k.quad(g === 'litglass' ? 'windowRoomLit' : 'windowRoom',
          [rear, floor, left], [rear, floor, right], [rear, top, right], [rear, top, left], uv)
        k.quad('frame', [rear, floor, left], [rear, top, left], [at, y1, a0], [at, y, a0])
        k.quad('frame', [at, y, a1], [at, y1, a1], [rear, top, right], [rear, floor, right])
        k.quad('frame', [rear, floor, right], [rear, floor, left], [at, y, a0], [at, y, a1])
        k.quad('frame', [at, y1, a1], [at, y1, a0], [rear, top, left], [rear, top, right])
      }
    } else if (g === 'clear') {
      const pt = (along: number, height: number) => axis === 'x' ? [along, height, at] : [at, height, along]
      k.quad('facadePane', pt(a0, y), pt(a1, y), pt(a1, y1), pt(a0, y1))
    } else {
      k.slab(axis, g, a0, a1, y, y1, at, at - out * 0.02)
    }
    // The head of the opening shades the top of the glass, and a sill or frame shades the wall under it
    if (g !== 'clear') shade(axis, at + out * 0.012, out, a0, a1, y1 - h * 0.3, y1)
    if (o.surround) shade(axis, c + out * 0.006, out, a0 - 0.14, a1 + 0.14, y - 0.55, y - 0.14)
    const bar = (p: number, q: number, r: number, s: number) => k.slab(axis, 'frame', p, q, r, s, at, at + out * 0.05)
    bar(a0, a0 + 0.06, y, y1); bar(a1 - 0.06, a1, y, y1); bar(a0, a1, y, y + 0.06); bar(a0, a1, y1 - 0.06, y1); bar(a0, a1, y + h * 0.66, y + h * 0.66 + 0.05)
    for (let q = 1; q < (o.bars ?? 3); q++) { const p = a0 + (w * q) / (o.bars ?? 3); bar(p - 0.025, p + 0.025, y, y1) }
    if (o.surround) {
      const s = o.surround, t = 0.14
      k.slab(axis, s, a0 - t, a0, y - t, y1 + t, c, c + out * 0.07); k.slab(axis, s, a1, a1 + t, y - t, y1 + t, c, c + out * 0.07)
      k.slab(axis, s, a0, a1, y1, y1 + t, c, c + out * 0.07); k.slab(axis, s, a0, a1, y - t, y, c, c + out * 0.1)
    }
    if (o.ledge) k.slab(axis, 'white', a0 - 0.25, a1 + 0.25, y1 + 0.16, y1 + 0.24, c, c + out * 0.5)
    return { a0, a1, y0: y, y1 } as Hole
  }

  /** Small condensers visible between some of the upper windows in the campus panorama. */
  const condenser = (face: number, y: number, z: number) => {
    const front = face - 0.40
    k.box('ivory', front, face - 0.07, y, y + 0.47, z - 0.41, z + 0.41)
    k.box('grey', front - 0.015, front, y + 0.04, y + 0.43, z - 0.32, z + 0.10)
    for (let i = 0; i < 6; i++) {
      const slat = y + 0.07 + i * 0.061
      k.box('trim', front - 0.03, front - 0.015, slat, slat + 0.017, z - 0.32, z + 0.10)
    }
    for (const foot of [z - 0.28, z + 0.28]) k.box('frame', front, face, y - 0.055, y, foot, foot + 0.05)
  }

  // ------------------------------------------------------------------ Blocks A, B and C
  const H = STOREY * 5
  wings.forEach((wing, index) => {
    const [x0, x1, z0, z1] = wing.rect, zc = (z0 + z1) / 2, main = wing.id === 'block-b', L = z1 - z0, bays = 10, bay = L / bays
    const wall = main ? 'ivory' : 'pale'
    k.zone = wing.id
    const glazing = ['glass', 'darkglass', 'litglass', 'blueglass']
    // The field-facing elevation steps back behind concrete fins and projecting floor slabs.
    // Block B has a tall ivory base and separate blue piers above it. The neighbouring wings
    // carry their blue bands horizontally. Keep the occupied ground floor on its original line.
    for (let floor = 0; floor < 5; floor++) {
      const y = floor * STOREY
      const upper = floor >= 3
      const reveal = floor === 0 ? 0 : main ? (upper ? 0.86 : 0.12) : 0.48
      const face = x0 + reveal
      const holes: Hole[] = []
      for (let b = 0; b < bays; b++) {
        const z = z0 + (b + 0.5) * bay
        const middle = b === 4 || b === 5
        if (middle && (main || floor < 2)) continue
        // One end bay is the painted upright with the red panel in the entrance photograph.
        if (main && b === bays - 1 && upper) continue
        const paired = !main && (b === 1 || b === 2 || b === 7 || b === 8)
        const width = main ? (upper ? 2.48 : 2.1) : (paired ? 2.84 : 2.20)
        const sill = y + (upper ? 0.88 : 0.94)
        const height = main && upper ? 1.88 : 1.64
        const glass = floor === 0 ? 'clear' : glazing[(b + floor * 3 + index) % glazing.length]
        holes.push(window('z', face, -1, z, sill, width, height, { glass, bars: paired ? 4 : 3, driveFacing: true }))
        k.slab('z', 'concrete', z - width / 2 - 0.07, z + width / 2 + 0.07, sill - 0.09, sill, face + 0.23, face - 0.17)
        if ((floor === 1 && (b === 1 || b === 7)) || (floor === 3 && b === 2)) {
          condenser(face, sill - 0.60, z + width / 2 - 0.38)
        }
        if (main && !upper) {
          const head = sill + height + 0.10
          // Blue-edged concrete sun hoods leave a shadow line above the lower B windows.
          k.slab('z', 'ivory', z - width / 2 - 0.22, z + width / 2 + 0.22, head, head + 0.10, face, face - 0.57)
          k.slab('z', 'steelblue', z - width / 2 - 0.22, z + width / 2 + 0.22, head + 0.10, head + 0.17, face, face - 0.59)
        }
      }
      if (floor === 0) holes.push({ a0: zc - 2.6, a1: zc + 2.6, y0: 0, y1: 3 })
      if (!main && floor === 1) holes.push(window('z', face, -1, zc, y + 0.8, 6.4, 1.9, { glass: 'blueglass', surround: 'white', bars: 6, driveFacing: true }))
      k.wall('z', wall, z0, z1, y, y + STOREY, face, face + 0.30, holes)
      if (floor > 0) {
        // Wrap the ends of each recessed bank back to the side wall.
        for (const end of [z0, z1 - 0.2]) k.box(wall, x0, face + 0.30, y, y + STOREY, end, end + 0.2)
      }
      if (!main) {
        const band = floor === 0 ? 'grey' : 'blue', apron = floor === 0 ? 0.24 : 0.79
        // Below each bank of windows the deep parapet and projecting coping return at the corners.
        const spans = floor === 0 ? [[z0, zc - 2.6], [zc + 2.6, z1]] : [[z0, z1]]
        for (const [left, right] of spans) {
          k.slab('z', band, left, right, y, y + apron, face, x0 - 0.25)
          k.slab('z', 'white', left, right, y + apron, y + apron + 0.085, face, x0 - 0.35)
        }
        for (const end of [z0, z1 - 0.22]) k.box(band, x0 - 0.25, x0 + 2.6, y + 0.015, y + apron - 0.015, end, end + 0.22)
      }
    }
    for (let b = 0; b <= bays; b++) {
      if (b === 5) continue
      const z = z0 + b * bay
      if (main && b >= 1 && b <= 9 && Math.abs(z - zc) > 5.9) {
        k.slab('z', 'blue', z - 0.41, z + 0.41, STOREY * 3 - 0.16, H + 0.02, x0 + 0.86, x0 - 0.30)
      } else if (!main) {
        k.slab('z', 'ivory', z - 0.20, z + 0.20, 0, H, x0 + 0.50, x0 - 0.13)
      }
    }
    // Fascias, darker recessed soffits and a separate coping keep the roofline legible from the ground.
    for (const [left, right] of main ? [[z0, zc - 5.6], [zc + 5.6, z1]] : [[z0, z1]]) {
      k.slab('z', 'concrete', left, right, H - 0.32, H - 0.23, x0 + 0.90, x0 - 0.53)
      k.slab('z', 'ivory', left, right, H - 0.23, H + 0.42, x0 + 0.9, x0 - 0.62)
      k.slab('z', 'white', left - 0.04, right + 0.04, H + 0.42, H + 0.53, x0 + 0.97, x0 - 0.70)
    }
    if (main) {
      // The terminal blue return and its high inset red rectangle face the playing field.
      const end = z1 - bay / 2
      k.slab('z', 'blue', end - 1.58, end + 1.58, STOREY * 3 - 0.16, H - 1.70, x0 + 0.88, x0 - 0.48)
      for (const edge of [end - 1.30, end + 1.23]) k.slab('z', 'white', edge, edge + 0.07, STOREY * 3 + 0.15, H - 2.20, x0 - 0.48, x0 - 0.51)
      k.slab('z', 'white', end - 1.30, end + 1.30, H - 2.27, H - 2.20, x0 - 0.48, x0 - 0.51)
      k.slab('z', 'ivory', end - 1.65, end + 1.65, H - 1.70, H + 0.42, x0 + 0.89, x0 - 1.03)
      k.slab('z', 'rubyred', end - 1.16, end + 1.16, H - 1.27, H - 0.43, x0 - 1.03, x0 - 1.05)
    } else {
      // A stepped blue parapet above the middle bays of the flanking blocks.
      k.slab('z', 'blue', zc - 2 * bay, zc + 2 * bay, H + 0.50, H + 1.0, x0 + 0.55, x0 - 0.37)
      k.slab('z', 'white', zc - 2 * bay - 0.04, zc + 2 * bay + 0.04, H + 1.0, H + 1.09, x0 + 0.61, x0 - 0.43)
    }

    if (main) {
      // The artist-built portal replaces this zone after it loads. Its colliders remain in the grid.
      blockBPortal.position.set(x0, 0, zc)
      k.zone = 'block-b-portal'
      // White portal with tall glass, over a flat-roofed porch on paired columns
      const w = 5.6, d = 0.9
      k.slab('z', 'white', zc - w, zc - w + 1.5, 0, H - STOREY + 1.2, x0, x0 - d); k.slab('z', 'white', zc + w - 1.5, zc + w, 0, H - STOREY + 1.2, x0, x0 - d)
      k.slab('z', 'white', zc - w, zc + w, H - STOREY - 0.6, H - STOREY + 1.4, x0, x0 - d - 0.05); k.slab('z', 'white', zc - w - 0.25, zc + w + 0.25, H - STOREY + 1.4, H - STOREY + 1.7, x0, x0 - d - 0.35)
      k.slab('z', 'blueglass', zc - w + 1.5, zc + w - 1.5, 5.6, H - STOREY - 0.6, x0 - 0.12, x0 - 0.2)
      for (let q = 0; q <= 5; q++) { const z = zc - w + 1.5 + q * ((2 * w - 3) / 5); k.slab('z', 'charcoal', z - 0.04, z + 0.04, 5.6, H - STOREY - 0.6, x0 - 0.2, x0 - 0.26) }
      for (let y = 7; y < H - STOREY - 0.8; y += 1.45) k.slab('z', 'charcoal', zc - w + 1.5, zc + w - 1.5, y, y + 0.06, x0 - 0.2, x0 - 0.26)
      const p0 = 6.4, p1 = x0, s0 = zc - 6, s1 = zc + 6
      k.box('white', p0 - 0.5, p1, 4.85, 5.25, s0 - 0.5, s1 + 0.5); k.box('white', p0 - 0.2, p1, 4.3, 4.85, s0 - 0.2, s1 + 0.2)
      k.box('white', p0 - 0.5, p0 - 0.25, 5.25, 5.85, s0 - 0.5, s1 + 0.5); k.box('white', p0 - 0.5, p1, 5.25, 5.85, s0 - 0.5, s0 - 0.25); k.box('white', p0 - 0.5, p1, 5.25, 5.85, s1 + 0.25, s1 + 0.5)
      for (let z = s0 - 0.3; z < s1 + 0.4; z += 0.5) k.box('white', p0 - 0.42, p0 - 0.2, 4.62, 4.85, z, z + 0.24)
      k.box('redporch', p0, p1 - 0.02, 4.24, 4.3, s0, s1, false, true)
      for (const z of [s0 + 0.35, s0 + 1.5, s1 - 1.5, s1 - 0.35]) {
        k.box('white', p0 + 0.05, p0 + 0.95, 0, 0.9, z - 0.45, z + 0.45, true); k.box('white', p0, p0 + 1, 0.82, 0.92, z - 0.5, z + 0.5)
        k.cylinder('white', p0 + 0.5, z, 0.9, 4, 0.32, 0.27, 20); k.box('white', p0 + 0.1, p0 + 0.9, 4, 4.3, z - 0.4, z + 0.4)
      }
      for (const z of [s0 + 0.35, s1 - 0.35]) { k.box('white', 13.4, 14.2, 0, 0.9, z - 0.4, z + 0.4, true); k.cylinder('white', 13.8, z, 0.9, 4.3, 0.32, 0.27, 20) }
      k.box('redporch', x0 - 0.06, x0 - 0.01, 0, 4.3, zc - 5.6, zc - 2.7); k.box('redporch', x0 - 0.06, x0 - 0.01, 0, 4.3, zc + 2.7, zc + 5.6)
      k.box('redporch', p0 - 0.4, p1, 0.005, 0.03, s0, s1)
      put(sign('BLOCK-B', 5, 0.6, { bg: '#9b1f2a', glow: true }), p0 - 0.22, 4.52, zc, -Math.PI / 2, blockBPortal.fallback)
      put(sign('CMR TECHNICAL CAMPUS', 5.4, 0.5, { fg: '#f2e6c8', bg: '#5a1c1f' }), x0 - 0.5, 3.62, zc, -Math.PI / 2, blockBPortal.fallback)
      lamps.push({ x: 10.5, y: 4, z: zc, color: 0xffe2b8, power: 16, always: false })
      k.zone = wing.id
      // Tall columns at the wing's corners
      for (const z of [z0 + 1.5, z1 - 1.5]) {
        k.box('white', x0 - 1.5, x0, 0, 1.3, z - 1.4, z + 1.4, true); k.box('white', x0 - 1.7, x0, 1.3, 1.6, z - 1.55, z + 1.55)
        k.cylinder('white', x0 - 0.75, z, 1.6, H - STOREY - 1.4, 0.55, 0.48, 24)
        k.box('white', x0 - 1.4, x0, H - STOREY - 1.4, H - STOREY - 0.9, z - 0.75, z + 0.75)
        k.box('white', x0 - 1.6, x0, H - STOREY - 0.9, H - STOREY + 0.1, z - 1.5, z + 1.5); k.box('white', x0 - 1.9, x0, H - STOREY + 0.1, H - STOREY + 0.4, z - 1.7, z + 1.7)
        k.box('white', x0 - 0.9, x0, H - STOREY + 0.4, H - 0.3, z - 1.2, z + 1.2)
      }
    } else {
      // Smaller entrance with a red-edged canopy and brick path
      k.box('white', x0 - 3.4, x0, 3.12, 3.45, zc - 4, zc + 4); k.box('maroon', x0 - 3.46, x0 - 3.4, 3.05, 3.65, zc - 4.05, zc + 4.05)
      k.box('maroon', x0 - 3.4, x0, 3.05, 3.65, zc - 4.06, zc - 4); k.box('maroon', x0 - 3.4, x0, 3.05, 3.65, zc + 4, zc + 4.06)
      for (const z of [zc - 3.7, zc + 3.7]) k.box('white', x0 - 3.2, x0 - 2.8, 0, 3.12, z - 0.2, z + 0.2, true)
      put(sign(wing.name.toUpperCase().replace(' ', '-'), 3.6, 0.46, { glow: true }), x0 - 3.47, 3.35, zc, -Math.PI / 2)
      k.quad('brick', [6, 0.025, zc + 5.4], [x0, 0.025, zc + 2.9], [x0, 0.025, zc - 2.9], [6, 0.025, zc - 5.4])
      lamps.push({ x: x0 - 1.8, y: 2.9, z: zc, color: 0xffe2b8, power: 10, always: false })
    }
    // Glass doors, standing open
    for (const s of [-1, 1]) { k.box('clear', x0 + 0.1, x0 + 1.3, 0.05, 2.9, zc + s * 2.55 - 0.02, zc + s * 2.55 + 0.02); k.box('black', x0 + 0.08, x0 + 0.16, 0, 3, zc + s * 2.55 - 0.05, zc + s * 2.55 + 0.05) }

    // Back and ends
    const strip = wing.id === 'block-c' ? 'teal' : 'dark'
    const side = (axis: Axis, c: number, out: number, a0: number, a1: number, n: number, mat: string, stripMat: string) => {
      const hs: Hole[] = [], step = (a1 - a0) / n
      for (let f = 0; f < 5; f++) for (let b = 0; b < n; b++) hs.push(window(axis, c, out, a0 + (b + 0.5) * step, f * STOREY + 1.1, 1.35, 1.25, { bars: 2, surround: mat }))
      k.wall(axis, mat, a0, a1, 0, H, c, c - out * 0.3, hs)
      for (let b = 1; b < n; b++) { const a = a0 + b * step; k.slab(axis, stripMat, a - 0.12, a + 0.12, 0, H - 0.3, c, c + out * 0.06) }
      for (let f = 1; f < 5; f++) k.slab(axis, mat, a0, a1, f * STOREY - 0.05, f * STOREY + 0.08, c, c + out * 0.05)
    }
    side('z', x1, 1, z0, z1, 10, 'grey', strip)
    if (index === 0) side('x', z1, 1, x0, x1, 10, 'grey', 'dark')
    else k.wall('x', 'grey', x0, x1, 0, H, z1, z1 - 0.3)
    if (index === 2) { side('x', z0, -1, x0, x1, 10, 'white', 'teal'); k.box('white', x0 - 0.6, x1 + 0.6, STOREY * 4 - 0.1, STOREY * 4 + 0.2, z0 - 1, z0) }
    else k.wall('x', 'grey', x0, x1, 0, H, z0, z0 + 0.3)
    if (index === 0) k.box('grey', x0 + 2.5, x0 + 2.8, 0, H - 1, z0 - 2, z0, true)

    // Roof: white pitched sheets round an open courtyard, with solar strips
    const cx0 = 29, cx1 = 47, cz0 = zc - 7, cz1 = zc + 7
    k.gable('roof', 'grey', x0 - 0.7, 28, z0 - 0.2, z1 + 0.2, H, 1.7, 'z'); k.gable('roof', 'grey', 48, x1 + 0.7, z0 - 0.2, z1 + 0.2, H, 1.7, 'z')
    k.gable('roof', 'grey', 30.4, 45.6, z0, cz0 - 0.3, H + 0.1, 1.1, 'x'); k.gable('roof', 'grey', 30.4, 45.6, cz1 + 0.3, z1, H + 0.1, 1.1, 'x')
    for (const [a, b] of [[28, 30.4], [45.6, 48]]) {
      k.box('grey', a, b, H - 0.2, H, z0, z1)
      for (let z = z0 + 0.6; z < z1 - 2; z += 2.1) k.quad('solar', [a + 0.2, H + 0.25, z + 1.9], [b - 0.2, H + 0.25, z + 1.9], [b - 0.2, H + 0.8, z], [a + 0.2, H + 0.8, z])
    }
    if (wing.id === 'block-c') for (let x = cx0 + 0.4; x < cx1 - 1; x += 2.1) k.quad('solar', [x, H + 0.2, zc], [x + 1.95, H + 0.2, zc], [x + 1.95, H + 1.6, cz0], [x, H + 1.6, cz0])

    // Courtyard: turf floor, open galleries on every floor
    k.zone = wing.id
    k.box('turf', cx0, cx1, 0, 0.03, cz0, cz1)
    k.box('tile', cx0, cx1 + 2, 0, 0.02, cz0 - 2, cz0); k.box('tile', cx0, cx1 + 2, 0, 0.02, cz1, cz1 + 2); k.box('tile', cx1, cx1 + 2, 0, 0.02, cz0, cz1)
    // A solid hanging board keeps the orbiting camera in front of the lettering at close range.
    k.box('frame', 24.80, 25.02, 2.47, 2.97, zc - 1.84, zc + 1.84, true)
    for (const z of [zc - 1.44, zc + 1.44]) k.box('frame', 24.87, 24.94, 2.97, 3.20, z - 0.025, z + 0.025)
    put(sign(main ? 'CODEOHOLICS CLUB' : 'CLUB STALLS', 3.6, 0.42, { bg: main ? '#12303c' : '#7a2226', font: 'Barlow, Arial, sans-serif' }), 24.795, 2.72, zc, -Math.PI / 2)
    for (const [axis, c, out, a0, a1] of [['z', cx0, 1, cz0, cz1], ['z', cx1, -1, cz0, cz1], ['x', cz0, 1, cx0, cx1], ['x', cz1, -1, cx0, cx1]] as [Axis, number, number, number, number][]) {
      const back = c - out * 2, open = axis === 'z' && c === cx0, members = main && axis === 'z' && !open
      if (axis === 'x' && out > 0) {
        // This side has the lift: a shaft with an opening on every floor
        const l = liftAt(wing.id)!.x, holes = Array.from({ length: 5 }, (_, f) => ({ a0: l - 0.65, a1: l + 0.65, y0: f * STOREY, y1: f * STOREY + 2.15 }))
        k.wall(axis, 'cream', a0 - 2, a1 + 2, 0, H, back, back - 0.1, holes); k.solid(a0 - 2, a1 + 2, 2.2, H, back - 0.1, back)
        for (let f = 0; f < 5; f++) {
          const y = f * STOREY
          for (const s of [-1, 1]) { k.box('steel', l + s * 0.7 - 0.05, l + s * 0.7 + 0.05, y, y + 2.25, back, back + 0.04); k.box('steel', l + s * 0.72 - 0.02, l + s * 0.72 + 0.02, y, y + 2.3, back - 1.5, back - 0.1) }
          k.box('steel', l - 0.75, l + 0.75, y + 2.15, y + 2.25, back, back + 0.04); k.box('steel', l - 0.72, l + 0.72, y, y + 2.3, back - 1.54, back - 1.5); k.box('granite', l - 0.72, l + 0.72, y - 0.05, y + 0.02, back - 1.5, back)
          k.box('tube', l - 0.4, l + 0.4, y + 2.26, y + 2.3, back - 1.1, back - 0.5, false, true); k.box('steel', l + 0.85, l + 0.97, y + 1.05, y + 1.35, back, back + 0.02); k.box('lamp', l + 0.89, l + 0.93, y + 1.22, y + 1.26, back + 0.02, back + 0.03); k.box('tube', l + 0.89, l + 0.93, y + 1.13, y + 1.17, back + 0.02, back + 0.03)
          for (const s of [-1, 1]) k.box('yellow', l + s * 0.8 - 0.05, l + s * 0.8 + 0.05, y, y + 2.3, back + 0.01, back + 0.05)
          k.box('tube', l - 0.7, l + 0.7, y + 2.58, y + 2.63, back + 0.02, back + 0.1, false, true)
          put(sign(f ? `LIFT  FLOOR ${f}` : 'LIFT  GROUND', 1.4, 0.24, { bg: '#1d4f6b', font: 'Barlow, Arial, sans-serif' }), l, y + 2.42, back + 0.05, 0)
        }
        k.solid(l - 0.75, l + 0.75, 0, 2.2, back - 0.1, back)
      } else if (members) k.wall(axis, 'cream', a0 - 2, a1 + 2, 0, H, back, back - out * 0.1, [membersDoor])
      else if (!open) k.slab(axis, 'cream', a0 - 2, a1 + 2, 0, H, back, back - out * 0.1, true)
      else k.slab(axis, 'cream', a0 - 2, a1 + 2, STOREY, H, back, back - out * 0.1, true)
      for (let f = 0; f < 5; f++) {
        const y = f * STOREY
        if (f) { k.slab(axis, 'white', a0, a1, y - 0.3, y, c, back); k.slab(axis, f % 2 ? 'blue' : 'white', a0, a1, y, y + 1, c, c - out * 0.14); k.slab(axis, 'steel', a0, a1, y + 1.02, y + 1.07, c - out * 0.04, c - out * 0.1) }
        if (!(open && f === 0)) for (let a = a0 + 2.4; a < a1 - 1.5; a += 4.6) { if (members && !f && Math.abs(a - zc) < 1) continue; k.slab(axis, 'maroonwood', a - 0.5, a + 0.5, y + 0.02, y + 2.15, back, back + out * 0.04); k.slab(axis, 'frame', a + 1.1, a + 2.7, y + 0.95, y + 2.15, back, back + out * 0.04) }
        if (!open && f === 0) k.wall(axis, 'dado', a0 - 2, a1 + 2, 0, 1.15, back, back + out * 0.02, axis === 'x' && out > 0 ? [{ a0: liftAt(wing.id)!.x - 0.75, a1: liftAt(wing.id)!.x + 0.75, y0: 0, y1: 1.15 }] : members ? [membersDoor] : [], false)
      }
      // A central bay frames the welcome desk along Block B's entrance axis.
      const bays = main && open ? 3 : 4
      for (let i = 0; i <= bays; i++) {
        const a = a0 + (a1 - a0) * i / bays
        k.slab(axis, 'blue', a - 0.2, a + 0.2, 0, H, c + out * 0.02, c - out * 0.4, true)
      }
      k.slab(axis, 'white', a0, a1, H - 0.5, H + 0.35, c, c - out * 0.3)
    }

    // Gallery corners, and a stair door at each end of every floor
    for (let f = 1; f < 5; f++) for (const x of [cx0 - 2, cx1]) for (const z of [cz0 - 2, cz1]) k.box('white', x, x + 2, f * STOREY - 0.3, f * STOREY, z, z + 2, false, true)
    for (let f = 0; f < 5; f++) for (const s of [-1, 1]) {
      if ((s < 0 && f === 4) || (s > 0 && f === 0)) continue
      const x = cx0 - 1.05, z = zc + s * 8.94, y = f * STOREY
      if (f) { k.slab('x', 'charcoal', x - 0.75, x + 0.75, y, y + 2.3, z, z - s * 0.03); k.slab('x', 'dado', x - 0.85, x + 0.85, y + 2.3, y + 2.75, z, z - s * 0.05) }
      else { k.box('charcoal', cx0 + 0.02 - 0.05, cx0 - 0.02, 0, 2.3, z - 0.75, z + 0.75); k.box('dado', cx0 - 0.06, cx0, 2.3, 2.75, z - 0.85, z + 0.85) }
      put(sign(s < 0 ? 'STAIRS UP' : 'STAIRS DOWN', 1.4, 0.28, { fg: '#ffffff' }), f ? x : cx0 - 0.08, y + 2.52, f ? z - s * 0.07 : z, f ? (s < 0 ? 0 : Math.PI) : -Math.PI / 2)
    }

    // Ground floor rooms: lobby, corridor beside the courtyard, a classroom each side
    k.zone = wing.id + '-in'
    const q0 = 25, q1 = 25.2, top = 3.2
    k.box('granite', x0 + 0.02, cx0, 0, 0.02, zc - 5, zc + 5); k.box('tile', q1, cx0, 0, 0.02, z0 + 0.3, zc - 5); k.box('tile', q1, cx0, 0, 0.02, zc + 5, z1 - 0.3)
    // The first gallery and its corner slabs already cover the inner two metres at this height.
    // End the lobby's soffit at the gallery; continue it to the corridor wall beyond the corners.
    const galleryBack = cx0 - 2
    k.box('ceiling', x0 + 0.3, galleryBack, top, STOREY - 0.05, z0 + 0.3, z1 - 0.3)
    k.box('ceiling', galleryBack, cx0, top, STOREY - 0.05, z0 + 0.3, cz0 - 2)
    k.box('ceiling', galleryBack, cx0, top, STOREY - 0.05, cz1 + 2, z1 - 0.3)
    k.solid(x0 + 0.3, cx0, top, STOREY, z0 + 0.3, z1 - 0.3)
    const beamCenters = [18.4, 22], halfBeam = 0.15

    for (const s of [-1, 1]) {
      const a = zc + s * 5, dadoAt = a - s * 0.11
      k.slab('x', 'peach', x0 + 0.3, q1, 0, top, a - 0.1, a + 0.1, true); k.slab('x', 'dado', x0 + 0.3, q1, 0.12, 1.15, dadoAt, dadoAt - s * 0.012); k.slab('x', 'black', x0 + 0.3, q1, 0, 0.12, dadoAt, dadoAt - s * 0.02)
      // granite bands and beams
      k.box('black', x0 + 0.4, q1, 0.02, 0.026, a - s * 1.1 - 0.14, a - s * 1.1 + 0.14); k.box('black', x0 + 0.4, q1, 0.02, 0.026, a - s * 0.45 - 0.07, a - s * 0.45 + 0.07)
      // Terminate each cross member against the continuous beams so their bottom faces never overlap.
      let start = x0 + 0.3
      for (const end of [...beamCenters.map((x) => x - halfBeam), q1]) {
        k.box('beam', start, end, top - 0.45, top, zc + s * 1.9 - halfBeam, zc + s * 1.9 + halfBeam, true)
        start = end + 2 * halfBeam
      }
      const door = zc + s * 8, z2 = s < 0 ? z0 + 0.3 : z1 - 0.3, lo = Math.min(a, z2), hi = Math.max(a, z2)
      k.wall('z', 'room', lo, hi, 0, top, q0, q1, [{ a0: door - 0.65, a1: door + 0.65, y0: 0, y1: 2.3 }])
      k.solid(q0, q1, 0, 2.3, door - 0.65, door + 0.65)
      for (const e2 of [door - 0.72, door + 0.65]) k.box('darkwood', q0 - 0.02, q1 + 0.04, 0, 2.37, e2, e2 + 0.07)
      k.box('darkwood', q0 - 0.02, q1 + 0.04, 2.3, 2.37, door - 0.65, door + 0.65, false, true)
      for (const e2 of [door - 0.86, door + 0.74]) k.box('yellow', q1 + 0.03, q1 + 0.07, 0, 2.44, e2, e2 + 0.12)
      k.box('yellow', q1 + 0.03, q1 + 0.07, 2.37, 2.44, door - 0.74, door + 0.74, false, true); k.box('tube', q1 + 0.03, q1 + 0.12, 2.73, 2.78, door - 0.6, door + 0.6, false, true)
      const room2 = classDoors.find((d) => d.block === wing.id && Math.abs(d.z - door) < 0.1)!
      put(sign(room2.name.split(', ')[1].toUpperCase(), 1.1, 0.26, { bg: '#1f3e63', fg: '#ffffff', font: 'Arial' }), q1 + 0.05, 2.55, door, Math.PI / 2)
      k.slab('z', 'dado', lo, hi, 0.1, 1.15, q1, q1 + 0.012); k.slab('z', 'maroonwood', door + 0.7, door + 1.9, 0.03, 2.25, q1 + 0.02, q1 + 0.07)
      k.box('tile', x0 + 0.3, q0, 0, 0.02, lo, hi)
      // Corridor's far side, where it runs past the solid part of the block
      const e = zc + s * 7
      k.wall('z', 'peach', Math.min(e, z2), Math.max(e, z2), 0, top, cx0, cx0 + 0.15); k.slab('z', 'dado', Math.min(e, z2), Math.max(e, z2), 0.1, 1.15, cx0, cx0 - 0.012)
      k.slab('x', 'peach', q1, cx0, 0, top, z2, z2 - s * 0.05, true)
      // Classroom: green board on the end wall, maroon benches, false ceiling
      const face = z2 - s * 0.02, dir = -s
      k.slab('x', 'room', x0 + 0.3, q0, 0, top, z2, z2 + dir * 0.02); k.slab('x', 'room', x0 + 0.3, q0, 0, top, a + s * 0.1, a + s * 0.12)
      k.box('falseceiling', x0 + 0.3, q0, top - 0.06, top, lo, hi, false, true)
      k.slab('x', 'steel', 17.4, 22.6, 0.95, 2.45, face + dir * 0.02, face + dir * 0.05); k.slab('x', 'green', 17.46, 22.54, 1.01, 2.39, face + dir * 0.05, face + dir * 0.06)
      k.slab('x', 'tile', x0 + 0.3, q0 - 1.6, 0, 0.16, face, face + dir * 2.1); k.box('panel', 16.2, 16.8, 0.16, 1.3, z2 + dir * 1.2 - 0.25, z2 + dir * 1.2 + 0.25, true)
      for (let r = 0; r < 6; r++)
        for (const x of [16.1, 20.3]) {
          const z = z2 + dir * (3.6 + r * 1.55)
          k.slab('x', 'maroonwood', x, x + 3.5, 0.74, 0.8, z, z + dir * 0.45); k.slab('x', 'maroonwood', x, x + 3.5, 0.3, 0.8, z, z + dir * 0.03); k.slab('x', 'maroonwood', x, x + 3.5, 0.42, 0.47, z + dir * 0.62, z + dir * 0.96)
          for (const q of [x + 0.05, x + 1.7, x + 3.4]) { k.slab('x', 'trim', q, q + 0.06, 0, 0.74, z + dir * 0.05, z + dir * 0.4); k.slab('x', 'trim', q, q + 0.06, 0, 0.42, z + dir * 0.66, z + dir * 0.92) }
          k.solid(x, x + 3.5, 0, 0.8, Math.min(z, z + dir * 0.96), Math.max(z, z + dir * 0.96))
        }
      for (const x of [17.6, 22]) { k.box('tube', x - 0.3, x + 0.3, top - 0.09, top - 0.05, (lo + hi) / 2 - 0.6, (lo + hi) / 2 + 0.6, false, true); prop('ceiling_fan', x, a + s * 5, 0.9, 0, top - 0.62) }
      room(20, 2.8, (lo + hi) / 2)
    }
    for (const x of beamCenters) k.box('beam', x - halfBeam, x + halfBeam, top - 0.45, top, zc - 5, zc + 5, true)
    // Admin office portal on the lobby's south wall, seats and plants
    const w = zc - 4.88
    k.box('trim', 17, 21.4, 0, 2.7, w, w + 0.14, false); k.box('steel', 18, 20.4, 0, 2.15, w + 0.14, w + 0.16); k.box('clear', 18.05, 20.35, 0.05, 2.1, w + 0.17, w + 0.18)
    if (main) put(sign('ADMIN OFFICE', 3, 0.4, { fg: '#6b6e73' }), 19.2, 2.43, w + 0.16, 0)
    else put(sign('STAFF ROOM', 2.4, 0.34, { fg: '#6b6e73' }), 19.2, 2.43, w + 0.16, 0)
    for (let q = 0; q < 6; q++) { const x = 17.2 + q * 0.62 + (q > 2 ? 0.3 : 0); k.box('steel', x, x + 0.55, 0.42, 0.46, zc + 3.95, zc + 4.5); k.box('steel', x, x + 0.55, 0.46, 0.95, zc + 4.5, zc + 4.54); k.box('charcoal', x + 0.25, x + 0.3, 0, 0.42, zc + 4.2, zc + 4.26) }
    k.solid(17.2, 21.2, 0, 0.9, zc + 3.95, zc + 4.6)
    for (const [x, z] of [[24.2, zc - 4.3], [24.2, zc + 4.3], [16.2, zc - 4.3], [16.2, zc + 4.3]]) prop('potted_plant_02', x, z, 1.5, x + z, 0.02)
    room(20, 2.7, zc, 20, 0xffe6c4); room(27.1, 2.8, zc - 12, 8); room(27.1, 2.8, zc + 12, 8)
    for (let z = z0 + 3; z < z1; z += 6) k.box('tube', 26.9, 27.3, top - 0.05, top - 0.01, z - 0.6, z + 0.6, false, true)
    if (index < 2) prop('metal_trash_can', 14, zc + 6.5, 1, 0)
  })
  k.zone = 'block-a'
  // North end sign and the sheet-roofed sheds at its foot
  const board = new THREE.Group(); board.add(sign('CMR TECHNICAL CAMPUS', 38, 2.6, { bg: '#2b2a2c', fg: '#e9ecef', logo: true, glow: true }))
  put(board, 38, STOREY * 5 + 0.35, -5.6, 0); k.box('dark', 19, 57, H - 1, H + 1.7, -5.95, -5.66)
  for (const [a, b, y] of [[33, 47, 3], [48.5, 59, 2.6]]) { k.quad('rust', [a, y - 0.5, -1.6], [b, y - 0.5, -1.6], [b, y, -5.8], [a, y, -5.8]); for (const x of [a + 0.2, (a + b) / 2, b - 0.2]) k.cylinder('charcoal', x, -1.8, 0, y - 0.5, 0.05, 0.05, 8, true) }

  // ------------------------------------------------------------------ Gate, walls and drive
  k.zone = 'gate'
  const arch = new THREE.Shape(), hw = 7.4, ah = 6.2, rad = 2
  arch.moveTo(-hw, 0); arch.lineTo(-hw, ah - rad); arch.quadraticCurveTo(-hw, ah, -hw + rad, ah); arch.lineTo(hw - rad, ah); arch.quadraticCurveTo(hw, ah, hw, ah - rad); arch.lineTo(hw, 0)
  arch.lineTo(hw - 1.1, 0); arch.lineTo(hw - 1.1, ah - 2.3); arch.quadraticCurveTo(hw - 1.1, ah - 1, hw - 2.4, ah - 1); arch.lineTo(-hw + 2.4, ah - 1); arch.quadraticCurveTo(-hw + 1.1, ah - 1, -hw + 1.1, ah - 2.3); arch.lineTo(-hw + 1.1, 0)
  const ag = new THREE.ExtrudeGeometry(arch, { depth: 3, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2, curveSegments: 10 })
  k.geometry('charcoal', ag, new THREE.Matrix4().makeTranslation(0, 0, -1.5))
  k.box('trim', -hw + 1.6, hw - 1.6, ah + 0.08, ah + 0.16, -1.4, 1.4)
  k.solid(-hw, -hw + 1.1, 0, 6, -1.6, 1.6); k.solid(hw - 1.1, hw, 0, 6, -1.6, 1.6)
  for (let x = -6.2; x <= 6.2; x += 0.22) k.box('black', x - 0.018, x + 0.018, 0.12, 2.1, 0.9, 0.94)
  for (const y of [0.12, 1.1, 2.06]) k.box('black', -6.3, 6.3, y, y + 0.07, 0.88, 0.96)
  k.solid(-7, 7, 0, 6, 0.8, 1.2, 'edge')
  k.box('cream', 8, 11.4, 0, 2.9, -3.6, -0.6, true); k.box('white', 7.7, 11.7, 2.9, 3.1, -3.9, -0.3); k.box('glass', 7.97, 8, 1, 2.2, -2.9, -1.4); k.box('maroonwood', 8.6, 9.5, 0, 2.1, -3.63, -3.6)
  lamps.push({ x: 0, y: 4.8, z: 0, color: 0xffe0b0, power: 26, always: false })
  const perimeter = (axis: Axis, a0: number, a1: number, c: number) => {
    k.slab(axis, 'boundary', a0, a1, 0, 2.4, c - 0.15, c + 0.15); k.slab(axis, 'grey', a0, a1, 2.4, 2.5, c - 0.22, c + 0.22)
    for (let a = a0; a < a1; a += 6) k.slab(axis, 'boundary', a, a + 0.4, 0, 2.6, c - 0.24, c + 0.24)
    if (axis === 'x') k.solid(a0, a1, 0, 9, c - 0.4, c + 0.4, 'edge')
    else k.solid(c - 0.4, c + 0.4, 0, 9, a0, a1, 'edge')
  }
  perimeter('x', edge[0], -163, 0); perimeter('x', -154, -7.4, 0); k.solid(-163, -154, 0, 9, -0.4, 0.4, 'edge')
  // Second gate in the north-east corner: guard post, barrier and the road along the ground
  for (const x of [-163.2, -154.4]) { k.box('concrete', x - 0.35, x + 0.35, 0, 3, -0.35, 0.35, true); k.box('white', x - 0.45, x + 0.45, 3, 3.15, -0.45, 0.45) }
  k.box('concrete', -167, -163.8, 0, 2.7, -5.4, -2, true); k.box('roof', -167.5, -163.2, 2.7, 2.85, -6, -1.4); k.box('glass', -163.8, -163.77, 1, 2.1, -4.6, -2.8); k.box('boundary', -163.6, -163, 0, 1, -7.4, -5.6, true)
  k.box('yellow', -163, -162.7, 0, 1.1, -1.5, -1.2); for (let q = 0; q < 8; q++) k.box(q % 2 ? 'maroon' : 'trim', -162.7 + q, -161.7 + q, 0.95, 1.05, -1.4, -1.32)
  lamps.push({ x: -161, y: 3.4, z: -3, color: 0xffd9a0, power: 40, always: false }); perimeter('x', 7.4, edge[1], 0); perimeter('z', edge[2], 0, edge[0]); perimeter('z', edge[2], 0, edge[1])
  perimeter('x', edge[0], -56, -203.5); perimeter('z', edge[2], -203.5, -56); perimeter('x', -56, edge[1], edge[2])

  k.zone = 'drive'
  const flat = (mat: string, x0: number, x1: number, z0: number, z1: number, y: number) => k.quad(mat, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0])
  flat('drive', -7, 10.6, -212, 40, 0.012); flat('concrete', -145, -7, -158.6, -152.6, 0.012); flat('concrete', -7, 14, -206, -136, 0.016); flat('concrete', -24, -7, -236, -152.6, 0.012); flat('concrete', -56, -24, -205.6, -189, 0.012)
  for (const [a, b] of [[-5.6, -16], [-38, -60.4], [-81.6, -102], [-124, -134]]) flat('brick', 10.6, 11.2, Math.min(a, b), Math.max(a, b), 0.02)
  flat('concrete', -163, -154, -11, 42, 0.012); flat('concrete', -154, -7, -10.6, -4.4, 0.012); flat('concrete', -154, -144.4, -14, -10.6, 0.012); flat('concrete', -148.4, -144.4, -158, -14, 0.012)
  for (const [a, b, c, d] of [[-144.4, -144.2, -152, -14], [-144.2, -16, -10.8, -10.6]]) k.box('trim', a, b, 0, 0.12, c, d)
  // Kerbed beds in front of the blocks, and islands beside the porch
  const bed = (x0: number, x1: number, z0: number, z1: number) => {
    k.box('soil', x0, x1, 0, 0.14, z0, z1); k.quad('grass', [x0, 0.145, z1], [x1, 0.145, z1], [x1, 0.145, z0], [x0, 0.145, z0])
    for (const [a, b, c, d] of [[x0 - 0.16, x0, z0 - 0.16, z1 + 0.16], [x1, x1 + 0.16, z0 - 0.16, z1 + 0.16], [x0, x1, z0 - 0.16, z0], [x0, x1, z1, z1 + 0.16]]) k.box('steps', a, b, 0, 0.22, c, d)
  }
  for (const [a, b] of [[-46, -33], [-21, -8], [-63, -52], [-90, -79], [-107, -94], [-132, -119]]) {
    bed(11.4, 14.6, a, b)
    for (let z = a + 1.2; z < b - 0.6; z += 2.1) trees.push({ kind: 'bush', x: 12.2 + ((z * 7) % 1.8 + 1.8) % 1.8, z, s: 0.55 + Math.abs((z * 3.7) % 0.35), r: z })
    trees.push({ kind: 'palm', x: 13, z: (a + b) / 2, s: 0.55, r: a })
  }
  // Planted islands flank the central walk, with the taller palms beside the paired piers.
  for (const side of [-1, 1]) {
    const inner = -71 + side * 4.8, outer = -71 + side * 17
    bed(3.9, 6.15, Math.min(inner, outer), Math.max(inner, outer))
    trees.push({ kind: 'palm', x: 5.5, z: inner + side * 0.9, s: 0.84, r: side * 1.7 })
    for (const offset of [2.8, 5.2, 7.6, 10]) {
      trees.push({ kind: 'bush', x: 5, z: inner + side * offset, s: 0.68, r: offset * side })
    }
  }
  // Steep steps down to the ground: pale treads with red-brown fronts, on the drive side and in front of the library and gym
  for (let q = 0; q < STEPS.n - 1; q++) {
    const y = -(q + 1) * STEPS.rise, w = STEPS.west - q * STEPS.run, e = STEPS.south + q * STEPS.run, low = GROUND_Y - 0.3
    k.box('steps', w - STEPS.run, w, low, y - 0.04, e, STEPS.north); k.box('concrete', w - STEPS.run - 0.03, w, y - 0.04, y, e, STEPS.north, false, true)
    k.box('steps', STEPS.east, w, low, y - 0.04, e, e + STEPS.run); k.box('concrete', STEPS.east, w, y - 0.04, y, e, e + STEPS.run + 0.03, false, true)
  }
  k.box('steps', STEPS.west, STEPS.west + 0.02, GROUND_Y, 0, STEPS.south, STEPS.north); k.box('steps', STEPS.east, STEPS.west, GROUND_Y, 0, STEPS.south - 0.02, STEPS.south)
  // Low walls close the ends of the steps
  k.box('redbrown', STEPS.west - 2.4, STEPS.west + 0.1, GROUND_Y - 0.2, 0.12, STEPS.north, STEPS.north + 0.3, true); k.box('redbrown', STEPS.east - 0.3, STEPS.east, GROUND_Y - 0.2, 0.12, STEPS.south - 0.1, STEPS.south + 2.4, true)
  k.box('steps', -14.4, -13.9, 0, 0.35, -120, -99); k.box('steps', -14.4, -13.9, 0, 0.35, -88, -76); k.box('steps', -14.4, -13.9, 0, 0.35, -66, -14)
  // Face the drive and put the backrest behind the same hip anchors used by the sitting animation.
  for (const [x, z, facing] of benchSeats) {
    const back = x - 0.35, front = x + 0.25
    for (let slat = 0; slat < 4; slat++) {
      const left = back + 0.055 + slat * 0.134
      k.box('wood', left, left + 0.123, 0.426, 0.48, z - 0.94, z + 0.94)
    }
    for (const y of [0.61, 0.74, 0.87]) k.box('wood', back, back + 0.045, y, y + 0.105, z - 0.94, z + 0.94)
    for (const leg of [z - 0.72, z + 0.72]) {
      k.box('charcoal', back - 0.045, back, 0.02, 0.96, leg, leg + 0.045)
      k.box('charcoal', front - 0.085, front - 0.035, 0.02, 0.426, leg, leg + 0.045)
      k.box('charcoal', back - 0.045, front, 0.37, 0.426, leg - 0.02, leg + 0.065)
    }
    benches.push({ x, y: 0, z, r: facing })
    k.solid(back - 0.045, front, 0, 0.48, z - 0.94, z + 0.94)
    k.solid(back - 0.045, back + 0.045, 0.48, 0.975, z - 0.94, z + 0.94)
  }
  for (const z of [-12, -34, -58, -86, -112, -138, -166, -196]) prop('street_lamp_01', -8, z, 1, Math.PI / 2)
  for (const [x, z] of [[-60, -154.5], [-86, -154.5], [-112, -154.5], [-22, -154.5], [-20, -196], [-30, -200]]) prop('street_lamp_01', x, z)
  for (const [x, z] of [[-9.6, -42], [-9.6, -96], [-26, -156.6], [-22, -202]]) prop('metal_trash_can', x, z, 1, 0)

  // ------------------------------------------------------------------ Block D: the blue library building
  k.zone = 'library'
  {
    const [x0, x1, z0] = library, z1 = frontD, xc = -51, T = 15.4, tower = x0 + 8, P = PLINTH
    const hs: Hole[] = [{ a0: xc - 2.4, a1: xc + 2.4, y0: P, y1: P + 2.7 }], n = 11, step = (x1 - tower) / n
    for (let b = 0; b < n; b++) {
      const x = tower + (b + 0.5) * step, mid = Math.abs(x - xc) < 6
      if (!mid) { hs.push(window('x', z1, 1, x, P + 0.9, 1.7, 1.7, { surround: 'white', glass: 'clear' })); k.slab('x', 'white', x - 1.35, x + 1.35, P + 0.1, 7.1, z1, z1 + 0.05) }
      else if (Math.abs(x - xc) > 3) hs.push({ a0: x - 0.01, a1: x, y0: 6, y1: 6.01 })
      hs.push(window('x', z1, 1, x, 4.9, mid ? 2.6 : 1.7, mid ? 2.2 : 1.5, { surround: 'white' }))
      hs.push(window('x', z1, 1, x, 7.9, 1.2, 0.8, { surround: 'white', bars: 2 }))
    }
    k.wall('x', 'steelblue', tower, x1, 0, 9, z1, z1 - 0.3, hs)
    // Overhanging pale top floor with tall glass, and the blue centre panel
    const up: Hole[] = []
    for (let b = 0; b < n; b++) { const x = tower + (b + 0.5) * step; if (Math.abs(x - xc) > 6) up.push(window('x', z1 + 1.1, 1, x, 9.9, 2.5, 4, { glass: 'darkglass', bars: 2 })) }
    k.wall('x', 'white', tower, x1, 9, T, z1 + 1.1, z1 + 0.8, up, false); k.box('white', tower, x1, 8.9, 9.05, z1, z1 + 1.1, false, true)
    k.box('steelblue', xc - 6, xc + 6, 9, T + 0.9, z1, z1 + 1.9, false, true); k.box('trim', xc - 4.9, xc + 4.9, 10, 14.7, z1 + 1.9, z1 + 1.95); k.box('darkglass', xc - 4.7, xc + 4.7, 10.2, 14.5, z1 + 1.95, z1 + 1.98)
    for (let q = 1; q < 8; q++) k.box('charcoal', xc - 4.7 + q * 1.175 - 0.03, xc - 4.7 + q * 1.175 + 0.03, 10.2, 14.5, z1 + 1.98, z1 + 2)
    for (const y of [11.6, 13]) k.box('charcoal', xc - 4.7, xc + 4.7, y, y + 0.05, z1 + 1.98, z1 + 2)
    for (let b = 0; b <= n; b += 2) k.box('white', tower + b * step - 0.15, tower + b * step + 0.15, 8.3, 8.9, z1, z1 + 1)
    // Ends and back
    const flank = (axis: Axis, c: number, out: number, a0: number, a1: number, cnt: number, mat: string) => {
      const h2: Hole[] = [], s2 = (a1 - a0) / cnt
      for (let f = 0; f < 4; f++) for (let b = 0; b < cnt; b++) if (!(out > 0 && axis === 'z' && f === 0)) h2.push(window(axis, c, out, a0 + (b + 0.5) * s2, f * 3.6 + 1.6, 1.4, 1.4, { surround: 'white', ledge: true }))
      k.wall(axis, mat, a0, a1, 0, T, c, c - out * 0.3, h2)
      for (let y = 2.4; y < T; y += 2.2) k.slab(axis, 'white', a0, a1, y, y + 0.04, c, c + out * 0.015)
    }
    flank('z', x0, -1, z0, z1, 7, 'steelblue'); flank('z', x1, 1, z0, z1, 6, 'steelblue'); flank('x', z0, -1, x0, x1, 12, 'cream')
    k.wall('x', 'steelblue', x0, tower, 0, T, z1, z1 - 0.3, [{ a0: towerDoor.x - towerDoor.w / 2, a1: towerDoor.x + towerDoor.w / 2, y0: 0, y1: 2.6 }])
    for (let y = 1.8; y < T; y += 1.7) k.box('white', x0, tower, y, y + 0.05, z1, z1 + 0.015)
    k.box('white', x0 - 0.3, tower, T, T + 0.5, z0, z1 + 0.3); k.gable('roof', 'white', tower - 0.2, x1 + 0.4, z0 - 0.4, z1 + 1.4, T, 3, 'x')
    put(sign('CMR TECHNICAL CAMPUS', 9, 1, { fg: '#24385c' }), tower - 0.22, T + 1.2, (z0 + z1) / 2, -Math.PI / 2)
    // Canopy, name and the black steps
    k.box('white', xc - 6.5, xc + 6.5, 3.95, 4.3, z1, z1 + 4.2, false, true); k.box('maroon', xc - 6.55, xc + 6.55, 3.85, 4.85, z1 + 4.2, z1 + 4.3, false, true); k.box('trim', xc - 6.6, xc + 6.6, 4.85, 4.95, z1, z1 + 4.35)
    for (const s of [-1, 1]) { k.box('maroon', xc + s * 6.5 - 0.05, xc + s * 6.5 + 0.05, 3.85, 4.85, z1, z1 + 4.2); k.box('steelblue', xc + s * 6.1 - 0.4, xc + s * 6.1 + 0.4, 0, 4, z1 + 0.1, z1 + 1.2, true) }
    put(sign('BLOCK-D', 5.2, 0.8, { glow: true }), xc, 4.36, z1 + 4.32, 0); k.box('black', xc - 3, xc + 3, P + 2.7, P + 3.15, z1, z1 + 0.05); put(sign('CENTRAL LIBRARY', 4.6, 0.36, { fg: '#e8d9b0' }), xc, P + 2.93, z1 + 0.06, 0)
    for (let q = 0; q < 5; q++) k.box('black', xc - 6.5, xc + 6.5, 0, P - q * 0.15, z1 + 1.3 + q * 0.38 - 0.38, z1 + 1.3 + q * 0.38)
    k.box('black', xc - 6.5, xc + 6.5, 0, P, z1 - 0.3, z1 + 0.95)
    lamps.push({ x: xc, y: 3.6, z: z1 + 2.4, color: 0xffe2b8, power: 18, always: false })
    for (const [a, b] of [[tower + 1, xc - 7], [xc + 7, x1 - 1]]) { k.box('steps', a, b, 0, 0.5, z1 + 0.05, z1 + 1.2, true); k.box('soil', a + 0.1, b - 0.1, 0.5, 0.52, z1 + 0.1, z1 + 1.1); for (let x = a + 0.8; x < b; x += 1.7) trees.push({ kind: 'bush', x, z: z1 + 0.65, s: 0.6 + Math.abs((x * 1.7) % 0.3), r: x }) }

    // Inside: white polished tiles, wood counter, stacks, long reading tables
    k.zone = 'library-in'
    const f = P, top = P + 3.8, i0 = tower + 0.2, i1 = x1 - 0.3, j0 = z0 + 0.3, j1 = z1 - 0.3
    k.box('tile', i0, i1, 0, f, j0, j1); k.box('ceiling', i0, i1, top, top + 0.15, j0, j1, false, true)
    k.wall('z', 'room', j0, j1, f, top, i0 - 0.15, i0); k.slab('x', 'room', i0, i1, f, top, j0, j0 + 0.04); k.slab('z', 'room', j0, j1, f, top, i1, i1 - 0.04)
    for (const x of [-62, -51, -40, -30]) for (const z of [-167, -177]) { k.box('room', x - 0.3, x + 0.3, f, top, z - 0.3, z + 0.3, true); k.box('panel', x - 0.33, x + 0.33, f, f + 1.2, z - 0.33, z + 0.33) }
    for (const z of [-167, -177]) k.box('ceiling', i0, i1, top - 0.45, top, z - 0.2, z + 0.2, false, true)
    // Counter by the door
    k.box('counter', -60, -54.5, f, f + 1.05, -165.6, -164.9, true); k.box('panel', -60.1, -54.4, f + 0.2, f + 0.85, -164.9, -164.86); k.box('greytop', -60.2, -54.3, f + 1.05, f + 1.1, -165.8, -164.75)
    k.box('panel', -62.5, -54, f + 2.5, top, -166.9, -166.7); k.box('trim', -62.5, -54, f + 2.4, f + 2.5, -166.92, -166.68); k.box('clear', -62.5, -54, f, f + 2.4, -166.82, -166.78, true)
    put(sign('ISSUE COUNTER', 3, 0.34, { fg: '#f5efe2' }), -57.3, f + 2.95, -166.68, 0)
    // Stacks
    for (let q = 0; q < 9; q++) {
      const x = -31 - q * 3
      if (Math.abs(x + 40) < 0.6 || Math.abs(x + 51) < 0.6) continue
      k.box('books', x - 0.28, x + 0.28, f + 0.08, f + 2.05, -187, -181, true); k.box('panel', x - 0.36, x + 0.36, f, f + 2.25, -181, -180.93); k.box('panel', x - 0.36, x + 0.36, f, f + 2.25, -187.07, -187); k.box('greytop', x - 0.32, x + 0.32, f + 2.05, f + 2.1, -187, -181)
      put(sign(String(q + 1), 0.34, 0.34, { bg: '#f6f6f2', fg: '#222', font: 'Arial' }), x, f + 1.95, -180.92, 0)
    }
    for (let x = i0 + 0.5; x < -60; x += 2.2) { k.box('books', x, x + 2, f + 0.1, f + 1.9, j0 + 0.05, j0 + 0.4, true) }
    const seat = (x: number, z: number, r: number, c: string) => { const s = Math.sin(r), q = Math.cos(r); k.box(c, x - 0.23, x + 0.23, f + 0.42, f + 0.5, z - 0.23, z + 0.23); k.box(c, x - 0.22 - s * 0.24, x + 0.22 - s * 0.24, f + 0.58, f + 0.98, z - 0.04 - q * 0.24, z + 0.04 - q * 0.24); for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) k.box('black', x + dx - 0.015, x + dx + 0.015, f, f + 0.42, z + dz - 0.015, z + dz + 0.015) }
    for (const z of [-170.2, -174])
      for (const x of [-66, -57, -46, -35.5]) {
        k.box('greytop', x - 1.8, x + 1.8, f + 0.74, f + 0.79, z - 0.6, z + 0.6); for (const s of [-1, 1]) { k.box('counter', x + s * 1.7 - 0.05, x + s * 1.7 + 0.05, f, f + 0.74, z - 0.55, z + 0.55); for (const d of [-0.3, 0, 0.3]) k.box('greytop', x + s * 1.7 - 0.055, x + s * 1.7 + 0.055, f + 0.12, f + 0.6, z + d - 0.05, z + d + 0.05) }
        k.solid(x - 1.8, x + 1.8, f, f + 0.8, z - 0.6, z + 0.6)
        for (const d of [-1.2, -0.4, 0.4, 1.2]) { seat(x + d, z + 0.95, Math.PI, 'tealseat'); seat(x + d, z - 0.95, 0, 'tealseat') }
      }
    for (let q = 0; q < 7; q++) seat(-46.5 + q * 0.62 + 4, j1 - 0.6, Math.PI, 'blueseat')
    for (const x of [-64.5, -56, -45.5, -34.5]) for (const z of [-163, -172, -182]) { k.box('tube', x - 0.7, x + 0.7, top - 0.1, top - 0.05, z - 0.06, z + 0.06, false, true); prop('ceiling_fan', x + 2.4, z - 1.6, 0.9, x, top - 0.72) }
    for (const x of [-60, -46, -33]) for (const z of [-164, -174, -184]) room(x, top - 0.5, z, 17, 0xf6f8ff)
  }

  // ------------------------------------------------------------------ Red-brown hall: badminton and fitness centre
  k.zone = 'gym'
  {
    const [x0, x1, z0] = gym, z1 = frontK, T = 12, xc = (x0 + x1) / 2, g0 = x0 + 5.5, g1 = x1 - 9
    const door: Hole = { a0: xc - 1.8, a1: xc + 1.8, y0: 0, y1: 2.8 }
    k.wall('x', 'cream', x0, x1, 0, T, z1, z1 - 0.3, [door])
    k.box('maroon', x0, x1, T, T + 0.35, z1 - 0.3, z1 + 0.6); k.box('redbrown', x0 - 0.05, x1 + 0.05, T - 0.35, T, z1, z1 + 0.35)
    const n = 5, s = (g1 - g0) / n
    for (let b = 0; b < n; b++) {
      const a = g0 + b * s, y0 = 6.2, y1 = T - 0.35, d = z1 + 0.1, c = (y1 - y0) / 2, w = (s - 0.5) / 3
      const cell = (mat: string, i: number, j: number, h = 1) => k.box(mat, a + 0.25 + i * w, a + 0.25 + (i + 1) * w, y0 + j * c, y0 + (j + h) * c, z1, d)
      cell('redbrown', 0, 1); cell('rubyred', 0, 0); cell('ochre', 1, 1); cell('darkglass', 1, 0); cell('darkglass', 2, 1); cell('green', 2, 0)
      for (let y = y0 + 0.5; y < y1; y += 0.55) k.box('charcoal', a + 0.25, a + s - 0.25, y, y + 0.03, d, d + 0.01)
      k.box('white', a - 0.14, a + 0.14, y0, y1, z1, z1 + 0.5); k.box('white', a - 0.2, a + 0.2, 0, 5.2, z1 + 2.3, z1 + 2.7, true)
    }
    k.box('white', g1 - 0.14, g1 + 0.14, 6.2, T - 0.35, z1, z1 + 0.5)
    // Rounded band framing the open gallery
    k.box('redbrown', g0 - 1.2, g1 + 1.2, 5.2, 6.2, z1, z1 + 2.9, false, true); for (const x of [g0 - 1.2, g1 + 0.2]) k.box('redbrown', x, x + 1, 0, 5.4, z1, z1 + 2.9, true)
    k.box('white', g0 - 0.2, g1 + 0.2, 2.9, 3.9, z1 + 2.4, z1 + 2.6); k.box('concrete', g0 - 0.2, g1 + 0.2, 2.8, 2.95, z1, z1 + 2.6, false, true)
    for (let b = 0; b < n; b++) { const a = g0 + (b + 0.5) * s; if (Math.abs(a - xc) > 3) window('x', z1 + 0.18, 1, a, 0.9, 3.4, 1.6, { bars: 5 }); window('x', z1 + 0.18, 1, a, 3.6, 3.6, 1.3, { bars: 5 }) }
    lamps.push({ x: xc, y: 2.5, z: z1 + 1.6, color: 0xffe2b8, power: 12, always: false })
    put(sign('GYM & BADMINTON', 6, 0.6, { glow: true }), xc, 5.7, z1 + 2.92, 0)
    // Ends with tall blue strips, plain back, shallow curved roof
    const ends = (c: number, out: number) => { const h: Hole[] = []; for (let b = 0; b < 6; b++) for (const [y, hh] of [[1, 2.6], [4.4, 2.8], [8, 2.6]]) h.push(window('z', c, out, z0 + 4 + b * 4.4, y, 1.3, hh, { glass: 'darkglass', bars: 2, surround: 'white' })); k.wall('z', 'grey', z0, z1, 0, T, c, c - out * 0.3, h) }
    ends(x0, -1); ends(x1, 1); k.wall('x', 'grey', x0, x1, 0, T, z0, z0 + 0.3, [])
    const seg = 14, arc = (q: number) => T + 0.3 + Math.sin((q / seg) * Math.PI) * 2.6, zz = (q: number) => z1 + 0.7 + (q / seg) * (z0 - 0.4 - z1 - 0.7)
    for (let q = 0; q < seg; q++) {
      k.quad('roof', [x0 - 0.5, arc(q), zz(q)], [x1 + 0.5, arc(q), zz(q)], [x1 + 0.5, arc(q + 1), zz(q + 1)], [x0 - 0.5, arc(q + 1), zz(q + 1)])
      k.quad('dark', [x0, arc(q + 1) - 0.12, zz(q + 1)], [x1, arc(q + 1) - 0.12, zz(q + 1)], [x1, arc(q) - 0.12, zz(q)], [x0, arc(q) - 0.12, zz(q)])
      for (const [x, o] of [[x0, -1], [x1, 1]]) o < 0 ? k.quad('grey', [x, T, zz(q + 1)], [x, T, zz(q)], [x, arc(q), zz(q)], [x, arc(q + 1), zz(q + 1)]) : k.quad('grey', [x, T, zz(q)], [x, T, zz(q + 1)], [x, arc(q + 1), zz(q + 1)], [x, arc(q), zz(q)])
    }

    // Hall: four green courts on wood, blue walls, orange ends, bleachers, two balconies
    k.zone = 'gym-in'
    const i0 = x0 + 0.3, i1 = x1 - 0.3, j0 = z0 + 0.3, j1 = z1 - 0.3, div = -168.4
    k.box('wood', i0, i1, 0, 0.02, j0, div)
    k.slab('x', 'skyblue', i0, i1, 0, T, j0, j0 + 0.05); k.slab('z', 'orange', j0, div, 0, T + 2.6, i0, i0 + 0.05); k.slab('z', 'orange', j0, div, 0, T + 2.6, i1, i1 - 0.05)
    for (const [x, o] of [[i0 + 0.05, 1], [i1 - 0.05, -1]]) for (const y of [7.6, 9.6]) for (let z = j0 + 3; z < div - 2; z += 4) k.slab('z', 'tube', z, z + 1.6, y, y + 0.7, x, x + o * 0.02)
    for (let q = 0; q < 8; q++) k.box('wood', i1 - 0.7 * (8 - q) , i1 - 0.7 * (7 - q), 0, 0.4 * (q + 1), j0 + 3, div - 2.4)
    k.solid(i1 - 5.6, i1, 0, 3, j0 + 3, div - 2.4)
    for (let q = 0; q < 4; q++) {
      const cx = -126 + q * 9.4, cz = -179
      k.box('courtgreen', cx - 4.1, cx + 4.1, 0.02, 0.035, cz - 8.2, cz + 8.2)
      const ln = (a: number, b: number, c: number, d: number) => k.box('trim', cx + a, cx + b, 0.035, 0.04, cz + c, cz + d)
      for (const x of [-3.05, -2.59, 2.55, 3.01]) ln(x, x + 0.04, -6.7, 6.7)
      for (const z of [-6.7, -5.94, -1.98, 1.94, 5.9, 6.66]) ln(-3.05, 3.05, z, z + 0.04)
      ln(-0.02, 0.02, -6.7, -1.98); ln(-0.02, 0.02, 1.98, 6.7)
      for (const x of [-3.15, 3.15]) { k.cylinder('yellow', cx + x, cz, 0, 1.55, 0.04, 0.04, 10, true); k.box('yellow', cx + x - 0.2, cx + x + 0.2, 0, 0.22, cz - 0.3, cz + 0.3) }
      k.box('trim', cx - 3.1, cx + 3.1, 1.48, 1.55, cz - 0.01, cz + 0.01)
      k.box('tube', cx - 0.12, cx + 0.12, 10.4, 10.5, cz - 7, cz + 7, false, true)
      room(cx, 8, cz, 90, 0xf3f7ff)
    }
    // Fitness centre behind glass under the balconies
    const zd = div
    k.wall('x', 'skyblue', i0, i1, 0, 3, zd - 0.1, zd + 0.1, [{ a0: i0 + 3, a1: xc - 1.6, y0: 1, y1: 2.6 }, { a0: xc - 1.6, a1: xc + 1.6, y0: 0, y1: 2.6 }, { a0: xc + 1.6, a1: i1 - 3, y0: 1, y1: 2.6 }])
    k.box('clear', i0 + 3, xc - 1.6, 1, 2.6, zd - 0.02, zd + 0.02); k.box('clear', xc + 1.6, i1 - 3, 1, 2.6, zd - 0.02, zd + 0.02)
    k.wall('x', 'skyblue', i0, i1, 3, T, zd - 0.1, zd + 0.1, [], false)
    for (const y of [3, 6.4]) { k.box('skyblue', i0, i1, y, y + 0.3, zd - 1.7, zd, false, true); for (const h of [0.55, 0.8, 1.05, 1.3]) k.box('steel', i0, i1, y + h, y + h + 0.03, zd - 1.66, zd - 1.63); for (let x = i0; x < i1; x += 2) k.box('steel', x, x + 0.04, y + 0.3, y + 1.33, zd - 1.67, zd - 1.62); for (let x = i0 + 5; x < i1; x += 9) k.box('trim', x, x + 1.1, y + 0.3, y + 2.4, zd - 0.13, zd - 0.1) }
    put(sign('STUDENT ACTIVITY CENTRE', 4.4, 0.4, { bg: '#e9e6de', fg: '#333' }), xc, 5.8, zd - 0.14, Math.PI)
    k.box('darkwood', i0, i1, 0, 0.02, zd, j1); k.box('ceiling', i0, i1, 2.95, 3, zd, j1, false, true); k.slab('x', 'orange', i0, i1, 0, 2.95, j1, j1 - 0.04); k.wall('z', 'skyblue', zd, j1, 0, 2.95, i0, i0 + 0.06); k.wall('z', 'skyblue', zd, j1, 0, 2.95, i1 - 0.06, i1)
    k.box('turf', i0, i0 + 8, 0.02, 0.03, zd, j1)
    for (let x = i0 + 1.5; x < i1 - 4; x += 5.2) if (Math.abs(x + 1.2 - xc) > 3.2) { k.box('charcoal', x - 0.05, x + 2.45, 0.35, 2.45, j1 - 0.07, j1 - 0.045); k.box('mirror', x, x + 2.4, 0.4, 2.4, j1 - 0.09, j1 - 0.07) }
    // Treadmills face the courts
    for (let q = 0; q < 4; q++) { const x = -96 + q * 1.7, z = -166.6; k.box('black', x - 0.42, x + 0.42, 0.02, 0.2, z - 0.95, z + 0.95); k.box('rubber', x - 0.27, x + 0.27, 0.2, 0.215, z - 0.85, z + 0.85); for (const s2 of [-1, 1]) k.box('charcoal', x + s2 * 0.38 - 0.03, x + s2 * 0.38 + 0.03, 0.2, 1.25, z - 0.85, z - 0.78); k.box('black', x - 0.42, x + 0.42, 1.2, 1.32, z - 0.98, z - 0.72); k.box('darkglass', x - 0.2, x + 0.2, 1.32, 1.52, z - 0.9, z - 0.87) }
    // Racks, cable tower, dumbbells
    for (const x of [-124, -120.5, -117]) { for (const s2 of [-1, 1]) for (const z of [-160.4, -159.4]) k.box('black', x + s2 * 0.7 - 0.04, x + s2 * 0.7 + 0.04, 0, 2.2, z - 0.04, z + 0.04, true); k.box('black', x - 0.74, x + 0.74, 2.14, 2.22, -160.44, -160.36); k.box('black', x - 0.74, x + 0.74, 2.14, 2.22, -159.44, -159.36) }
    k.box('charcoal', -103.6, -102.4, 0, 2.25, -160.2, -159.2, true); k.box('steel', -103.4, -102.6, 0.3, 1.6, -160.24, -160.2)
    k.box('black', -114.4, -110.8, 0.5, 0.56, -159.3, -158.8); k.box('black', -114.4, -110.8, 0.95, 1.01, -159.15, -158.7); k.solid(-114.4, -110.8, 0, 1, -159.4, -158.6)
    for (let q = 0; q < 10; q++) for (const [y, z] of [[0.64, -159.05], [1.09, -158.95]]) { const x = -114.2 + q * 0.36; k.box('steel', x + 0.03, x + 0.07, y - 0.02, y + 0.02, z - 0.16, z + 0.16); for (const s2 of [-1, 1]) k.box(q % 3 ? 'black' : 'maroon', x, x + 0.1, y - 0.07, y + 0.07, z + s2 * 0.15 - 0.05, z + s2 * 0.15 + 0.05) }
    for (const x of [-125, -114, -103, -92]) { room(x, 2.6, -163.5, 14, 0xffe9d0); k.box('lamp', x - 0.15, x + 0.15, 2.93, 2.95, -163.65, -163.35, false, true) }
  }

  // ------------------------------------------------------------------ Canteen
  k.zone = 'canteen'
  {
    const [x0, x1, z0, z1] = canteen, T = 4.4, xc = (x0 + x1) / 2
    const hs = (skip: boolean): Hole[] => [-9, -5.6, 5.6, 9].map((d) => ({ a0: xc + d - 1, a1: xc + d + 1, y0: 1, y1: 2.5 })).concat(skip ? [] : [{ a0: xc - 1.6, a1: xc + 1.6, y0: 0, y1: 2.6 }])
    k.wall('x', 'white', x0, x1, 0, T, z1, z1 - 0.25, hs(false)); k.wall('x', 'white', x0, x1, 0, T, z0, z0 + 0.25, [])
    const sideHoles = [-8, -4, 0, 4, 8].map((d) => ({ a0: (z0 + z1) / 2 + d - 1, a1: (z0 + z1) / 2 + d + 1, y0: 1, y1: 2.5 }))
    k.wall('z', 'white', z0, z1, 0, T, x0, x0 + 0.25, sideHoles); k.wall('z', 'white', z0, z1, 0, T, x1 - 0.25, x1, sideHoles)
    for (const d of [-9, -5.6, 5.6, 9]) for (const q of [-1, -0.33, 0.33, 1]) k.box('frame', xc + d + q * 0.97 - 0.03, xc + d + q * 0.97 + 0.03, 1, 2.5, z1 - 0.15, z1 - 0.1)
    k.box('sage', x0, x1, 0, 1, z1, z1 + 0.01); k.box('redroof', x0 - 0.8, x1 + 0.8, T, T + 0.2, z0 - 0.8, z1 + 2.2, false, true)
    for (const x of [x0 + 0.4, xc - 3, xc + 3, x1 - 0.4]) k.cylinder('white', x, z1 + 1.8, 0, T, 0.16, 0.16, 14, true)
    put(sign('CMRTC CANTEEN', 6, 0.7, { bg: '#9b1f2a' }), xc, 3.45, z1 + 0.03, 0)
    lamps.push({ x: xc, y: 3.6, z: z1 + 1, color: 0xffe2b8, power: 14, always: false })
    k.zone = 'canteen-in'
    k.box('browntile', x0 + 0.25, x1 - 0.25, 0, 0.02, z0 + 0.25, z1)
    for (const x of [x0 + 0.26, x1 - 0.27]) k.box('sage', x, x + 0.01, 0, 1, z0, z1)
    for (let z = z0 + 3; z < z1; z += 4) { k.box('charcoal', x0, x1, T - 0.5, T - 0.4, z - 0.04, z + 0.04, false, true); k.box('charcoal', x0, x1, T - 0.08, T, z - 0.04, z + 0.04, false, true); for (let x = x0; x < x1 - 1; x += 1.5) k.box('charcoal', x, x + 0.05, T - 0.45, T, z - 0.03, z + 0.03) }
    for (const x of [xc - 5, xc + 5]) for (const z of [-213, -221]) { k.cylinder('white', x, z, 1, T, 0.22, 0.22, 16); k.cylinder('sage', x, z, 0, 1, 0.23, 0.23, 16, true) }
    // Tiled counter and menu
    k.box('whitetile', xc - 6, xc + 6, 0, 1.05, -227.4, -226.7, true); k.box('steel', xc - 6.1, xc + 6.1, 1.05, 1.1, -227.6, -226.5); k.box('white', xc - 6, xc + 6, 2.3, T, -227.4, -227.1); for (const x of [xc - 6, xc, xc + 5.8]) k.box('white', x, x + 0.2, 1.1, 2.3, -227.4, -227.1)
    const menu = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.5), new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTexture(1024, 334, (c, w, h) => {
      c.fillStyle = '#f7f4ea'; c.fillRect(0, 0, w, h); c.fillStyle = '#b3202c'; c.fillRect(0, 0, w, 64); c.fillStyle = '#fff'; c.font = '700 44px Arial'; c.textAlign = 'center'; c.fillText('TODAY', w / 2, 48)
      c.fillStyle = '#2a2420'; c.font = '600 46px Arial'
      ;[['Samosa', '5'], ['Chai', '3'], ['Dosa', '12'], ['Biryani', '25']].forEach(([a, b], q) => { const x = q % 2 ? w / 2 + 40 : 50, y = 150 + Math.floor(q / 2) * 105; c.textAlign = 'left'; c.fillText(a, x, y); c.textAlign = 'right'; c.fillText(b + ' tokens', x + w / 2 - 90, y) })
    }) }))
    put(menu, xc, 3.35, -227.08, 0)
    for (const x of [xc - 8, xc - 2.4, xc + 2.4, xc + 8]) {
      const a = -224, b = -210.5
      k.box('steel', x - 0.4, x + 0.4, 0.74, 0.78, a, b); k.solid(x - 0.4, x + 0.4, 0, 0.8, a, b)
      for (let z = a + 0.4; z < b; z += 2.9) for (const s of [-1, 1]) k.box('black', x + s * 0.33 - 0.025, x + s * 0.33 + 0.025, 0, 0.74, z, z + 0.05)
      for (let z = a + 0.8; z < b - 0.2; z += 1.2) for (const s of [-1, 1]) { k.cylinder('steel', x + s * 0.8, z, 0.44, 0.48, 0.18, 0.18, 14); k.box('black', x + s * 0.8 - 0.02, x + s * 0.8 + 0.02, 0, 0.44, z - 0.02, z + 0.02); k.box('black', Math.min(x + s * 0.33, x + s * 0.8), Math.max(x + s * 0.33, x + s * 0.8), 0.12, 0.16, z - 0.02, z + 0.02) }
      room(x, 3.6, -217, 14)
    }
    for (const z of [-213, -220]) for (const x of [xc - 5, xc, xc + 5]) { k.box('tube', x - 0.6, x + 0.6, T - 0.62, T - 0.57, z - 0.05, z + 0.05, false, true) }
  }

  // ------------------------------------------------------------------ Hostel, shed and neighbours (outside only)
  k.zone = 'far'
  {
    const [x0, x1, , z1] = hostel, T = 14
    k.box('pale', x0, x1, 0, T, hostel[2], z1); k.box('white', x0 - 0.4, x1 + 0.4, T, T + 0.5, hostel[2], z1 + 0.4)
    for (let x = x0 + 3; x < x1 - 1; x += 4) for (let f = 0; f < 4; f++) window('x', z1 + 0.17, 1, x, f * 3.4 + 1.1, 1.6, 1.4, { surround: 'white', ledge: true })
    for (let x = x0 + 5; x < x1; x += 12) k.box('steelblue', x - 0.8, x + 0.8, 0, T, z1, z1 + 0.05)
    put(sign('CMR GIRLS HOSTEL', 9, 1.1, { bg: '#f4efe4', fg: '#a3222d', font: 'Arial' }), (x0 + x1) / 2, 11, z1 + 0.3, 0)
    const [a0, a1, b0, b1] = shed
    k.box('cream', a0, a1, 0, 3.6, b0, b1, true); k.gable('redroof', 'cream', a0 - 0.8, a1 + 0.8, b0 - 0.6, b1 + 0.6, 3.6, 2, 'z')
    for (let z = b0 + 3; z < b1; z += 4.5) window('z', a1 + 0.17, 1, z, 1, 1.6, 1.3, { surround: 'white' })
    // Low houses to the south-west, warehouses to the west
    const hue = ['cream', 'pale', 'white', 'cream', 'grey', 'steelblue', 'peach', 'pale']
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let q = 0; q < 90; q++) {
      const x = 74 + rnd() * 90, z = -100 - rnd() * 190, w = 8 + rnd() * 6, d = 8 + rnd() * 6, h = 3.4 * (1 + Math.floor(rnd() * 3)), mat = hue[Math.floor(rnd() * hue.length)]
      k.box(mat, x, x + w, 0, h, z, z + d); k.box('white', x - 0.2, x + w + 0.2, h, h + 0.7, z - 0.2, z + d + 0.2)
      // Balconies towards the college and a stair room on the roof break up the plain blocks
      for (let y = 3.4; y < h; y += 3.4) { k.box('white', x - 0.9, x, y - 0.12, y, z + 1, z + d - 1); k.box('frame', x - 0.9, x - 0.86, y + 0.85, y + 0.93, z + 1, z + d - 1) }
      if (q % 3) k.box(mat, x + w - 3, x + w - 0.4, h, h + 2.4, z + d - 3.2, z + d - 0.4)
      // A water tank on most roofs, as on the houses around the college
      if (q % 4) k.box('charcoal', x + 1, x + 2.8, h + 0.7, h + 2.2, z + 1, z + 2.8)
      for (let y = 1; y < h; y += 3.4) for (let v = z + 1.5; v < z + d - 1; v += 3) k.box(rnd() < 0.35 ? 'litglass' : 'glass', x - 0.03, x, y, y + 1.2, v, v + 1.2)
    }
    for (const [x, z, w, d] of [[95, -60, 50, 70], [150, -30, 40, 60], [110, 40, 60, 40]]) { k.box('grey', x, x + w, 0, 8, z, z + d); k.gable('roof', 'grey', x - 1, x + w + 1, z - 1, z + d + 1, 8, 3, 'z') }
    // Road outside the gate
    flat('charcoal', -260, 260, 42, 52, 0.02); for (let x = -250; x < 250; x += 9) flat('trim', x, x + 4, 46.9, 47.1, 0.03)
    for (const x of [-9.4, 9.4]) { bed(x - 0.9, x + 0.9, 6, 38) } bed(-0.6, 0.6, 8, 38)
    for (let z = 8; z < 38; z += 2.4) for (const x of [-9.4, 0, 9.4]) trees.push({ kind: 'bush', x, z, s: 0.75, r: z + x })
  }

  // ------------------------------------------------------------------ Where walls meet the ground
  k.zone = 'ground'
  // A wall two blocks share has rooms on both sides, not paving
  const joined = (z: number) => wings.filter(({ rect }) => Math.abs(rect[2] - z) < 0.5 || Math.abs(rect[3] - z) < 0.5).length > 1
  for (const { rect: [x0, x1, z0, z1] } of wings) {
    footing('z', x0, -1, z0, z1); footing('z', x1, 1, z0, z1)
    if (!joined(z0)) footing('x', z0, -1, x0, x1)
    if (!joined(z1)) footing('x', z1, 1, x0, x1)
  }
  for (const rect of [library, gym, canteen, hostel, shed]) {
    // The library and gym walls stand behind the terrace their plan rectangles include
    const [x0, x1, z0] = rect, z1 = rect === library ? frontD : rect === gym ? frontK : rect[3]
    footing('z', x0, -1, z0, z1); footing('z', x1, 1, z0, z1); footing('x', z0, -1, x0, x1)
    // The canteen's front stands open
    if (rect !== canteen) footing('x', z1, 1, x0, x1)
  }
  for (const [a, b] of [[edge[0], -163], [-154, -7.4], [7.4, edge[1]]]) footing('x', -0.15, -1, a, b, 0.9)
  footing('z', edge[0] + 0.15, 1, edge[2], 0, 0.9); footing('z', edge[1] - 0.15, -1, edge[2], 0, 0.9)

  // ------------------------------------------------------------------ Planting
  let seed = 41
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  // Nothing grows through a roof
  const covered = [...wings.map((w) => w.rect), library, gym, canteen, hostel, shed, garden]
  const tree = (x: number, z: number, s = 1, solid = true) => { if (covered.some((r) => inside(r, x, z, 2.6))) return; trees.push({ kind: rnd() < 0.55 ? 'tree-a' : 'tree-b', x, z, s: s * (0.85 + rnd() * 0.35), r: rnd() * 6 }); if (solid) k.solid(x - 0.25, x + 0.25, -1, 6, z - 0.25, z + 0.25) }
  // The drive has a thick line of trees with a hedge under it. Each tree is two crowns turned against each other.
  for (const z of [-8, -14.5, -21, -31.5, -38, -44.5, -52.5, -59, -65, -90, -96.5, -103, -108.5, -116.5, -123, -129.5, -136, -143]) {
    const x = -12.4 + rnd() * 1, at = z + rnd(), size = 0.92 + rnd() * 0.16
    tree(x, at, size); const t = trees[trees.length - 1]; trees.push({ ...t, light: true, r: t.r + 2.2, s: t.s * 0.94 })
    for (const d of [-2.4, 0.9]) trees.push({ kind: 'bush', x: x - 0.6 + rnd() * 0.5, z: at + d, s: 1.5 + rnd() * 0.7, r: rnd() * 6 })
  }
  // Hedge between the ground and the east road, and planting in front of the library and gym
  for (let z = -18; z > -112; z -= 2.1) trees.push({ kind: 'bush', x: -142.9 + rnd() * 0.8, z, s: 2.3 + rnd() * 0.9, r: rnd() * 6 })
  for (const z of [-24, -36, -49, -63, -78, -92, -106]) tree(-142.6, z, 0.7)
  for (let x = -74; x < -24; x += 2.3) if (Math.abs(x + 51) > 8 && Math.abs(x + 0.5 - towerDoor.x) > 3.6) trees.push({ kind: 'bush', x: x + rnd(), z: -156.6 + rnd() * 0.7, s: 1.3 + rnd() * 1.1, r: rnd() * 6 })
  for (let x = -128; x < -84; x += 2.2) if (Math.abs(x + 107.5) > 5.4) trees.push({ kind: 'bush', x: x + rnd(), z: -154.3 + rnd() * 0.5, s: 1.3 + rnd() * 1, r: rnd() * 6 })
  for (const [x, z] of [[-16, -2.4], [-30, -2.4], [-44, -2.4], [-58, -2.4], [-74, -2.4], [-92, -2.4], [-108, -2.4], [-126, -2.4], [18, -141], [26, -146], [34, -142], [44, -147], [55, -142], [22, -158], [36, -162], [50, -158], [26, -176], [44, -180], [56, -172], [20, -198], [38, -204], [54, -214], [16, -222], [30, -226], [-14, -168], [-14, -182], [-60, -197], [-75, -198], [-92, -198], [-110, -198], [-130, -198], [-140, -170], [-146, -186], [-30, -156.2], [-68, -156.3], [-90, -156.3], [-124, -156.3], [-155, -60], [-157, -84], [-159, -96], [-158, -30], [-153, -152], [-160, -165]]) tree(x, z)
  for (let q = 0; q < 70; q++) { const a = rnd() * Math.PI * 2, r = 1 + rnd() * 0.9, x = -50 + Math.cos(a) * 150 * r, z = -118 + Math.sin(a) * 165 * r; if ((x < -172 || x > 72 || z > 56 || z < -270) && !(z > 38 && z < 56)) tree(x, z, 1.15) }
  for (let z = -10; z > -132; z -= 7) trees.push({ kind: 'palm', x: 63.6, z, s: 0.95 + rnd() * 0.3, r: rnd() * 6 })
  for (const x of [18, 25, 33, 42, 51, 58]) trees.push({ kind: 'palm', x, z: -137.4, s: 1 + rnd() * 0.3, r: rnd() * 6 })
  for (const [x, z] of [[8.4, -50.6], [8.4, -91.4], [-10, -72], [-10, -80]]) trees.push({ kind: 'palm', x, z, s: 0.8, r: x + z })

  // Only woody cores stop the player and camera. Leaves can overhang a walkable path.
  const trunks = { 'tree-a': [0.27, 4.0], 'tree-b': [0.23, 3.4], palm: [0.26, 4.5], bush: [0.14, 0.9] }
  for (const plant of trees) {
    if (plant.light || !inside(edge, plant.x, plant.z)) continue
    const [radius, height] = trunks[plant.kind], r = radius * plant.s
    const y = heightAt(plant.x, plant.z) - 0.04
    k.solid(plant.x - r, plant.x + r, y, y + height * plant.s, plant.z - r, plant.z + r)
  }

  // ------------------------------------------------------------------ Courts and markings on the ground
  k.zone = 'ground'
  const group = new THREE.Group()
  const decal = (x: number, z: number, w: number, l: number, draw: (c: CanvasRenderingContext2D, px: (v: number) => number) => void, rough = 0.85) => {
    const s = Math.min(48, 1536 / Math.max(w, l)), map = canvasTexture(Math.round(w * s), Math.round(l * s), (c, cw, ch) => {
      c.lineWidth = 0.07 * s; c.strokeStyle = '#f4f3ee'; draw(c, (v) => v * s)
      // Grit in the surface, only where something was painted
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop'
      for (let q = (cw * ch) / 22; q > 0; q--) { c.fillStyle = q % 2 ? 'rgba(20,16,12,.08)' : 'rgba(255,248,232,.07)'; c.fillRect(Math.random() * cw, Math.random() * ch, 2, 2) }
    })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: rough, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }))
    p.rotation.x = -Math.PI / 2; p.position.set(x, heightAt(x, z) + 0.02, z); p.receiveShadow = true; group.add(p)
  }
  const worn = (c: CanvasRenderingContext2D, w: number, h: number, n: number, tone: string) => { for (let q = 0; q < n; q++) { c.fillStyle = tone; c.beginPath(); c.ellipse(rnd() * w, rnd() * h, 2 + rnd() * 26, 1 + rnd() * 9, rnd() * 3, 0, 7); c.fill() } }
  const W = court.w + 2, Lc = court.l + 2.4
  decal(court.x, court.z, W, Lc, (c, px) => {
    c.fillStyle = '#93414b'; c.fillRect(0, 0, px(W), px(Lc)); c.translate(px(1), px(1.2)); c.fillStyle = '#2c6153'; c.fillRect(0, 0, px(15), px(26)); c.strokeRect(0, 0, px(15), px(26))
    c.fillStyle = '#28407c'; c.beginPath(); c.arc(px(7.5), px(13), px(1.8), 0, 7); c.fill(); c.stroke(); c.beginPath(); c.moveTo(0, px(13)); c.lineTo(px(15), px(13)); c.stroke()
    const e = basketballEquipment, mid = court.w / 2, basket = e.baselineOffset + e.rimOffset
    const cornerAngle = Math.acos(e.cornerOffset / e.threePointRadius)
    for (const end of [0, 1]) {
      c.save()
      if (end) { c.translate(px(court.w), px(court.l)); c.rotate(Math.PI) }
      c.fillStyle = '#28407c'; c.beginPath(); c.arc(px(mid), px(5.8), px(1.8), 0, Math.PI); c.fill(); c.stroke()
      c.fillStyle = '#93414b'; c.fillRect(px(mid - 2.45), 0, px(4.9), px(5.8)); c.strokeRect(px(mid - 2.45), 0, px(4.9), px(5.8))
      c.beginPath(); c.arc(px(mid), px(basket), px(1.25), 0, Math.PI); c.stroke()
      c.beginPath(); c.moveTo(px(mid - e.cornerOffset), 0)
      c.arc(px(mid), px(basket), px(e.threePointRadius), Math.PI - cornerAngle, cornerAngle, true)
      c.lineTo(px(mid + e.cornerOffset), 0); c.stroke(); c.restore()
    }
    worn(c, px(15), px(26), 90, 'rgba(210,190,165,.07)')
  }, 0.7)
  const clay = (x: number, z: number, w: number, l: number, paint: boolean, lines: (c: CanvasRenderingContext2D, px: (v: number) => number) => void) => decal(x, z, w + 2, l + 2, (c, px) => {
    if (paint) { const g = c.createLinearGradient(0, 0, 0, px(l + 2)); g.addColorStop(0, 'rgba(176,84,58,.0)'); g.addColorStop(0.08, 'rgba(176,84,58,.92)'); g.addColorStop(0.92, 'rgba(176,84,58,.92)'); g.addColorStop(1, 'rgba(176,84,58,0)'); c.fillStyle = g; c.fillRect(px(0.4), 0, px(w + 1.2), px(l + 2)); worn(c, px(w), px(l), 60, 'rgba(196,150,112,.22)') }
    c.translate(px(1), px(1)); c.strokeRect(0, 0, px(w), px(l)); lines(c, px)
  })
  const h = (c: CanvasRenderingContext2D, px: (v: number) => number, w: number, ...ys: number[]) => ys.forEach((y) => { c.beginPath(); c.moveTo(0, px(y)); c.lineTo(px(w), px(y)); c.stroke() })
  clay(-55, -139.5, 9, 18, true, (c, px) => h(c, px, 9, 6, 9, 12)); clay(-70, -139.5, 9, 18, true, (c, px) => h(c, px, 9, 6, 9, 12)); clay(-85, -139.5, 10, 16, false, (c, px) => h(c, px, 10, 8))
  clay(-104, -140, 20, 15, true, (c, px) => { for (let x = 2; x < 20; x += 2) { c.beginPath(); c.moveTo(px(x), 0); c.lineTo(px(x), px(15)); c.stroke() } h(c, px, 20, 7.5) })
  clay(-31, -112, 9, 7.5, true, (c, px) => { for (const x of [0.7, 2.4, 4.5, 6.6, 8.3]) { c.beginPath(); c.moveTo(px(x), 0); c.lineTo(px(x), px(7.5)); c.stroke() } })
  decal(pitch.x, pitch.z, 26, 40, (c, px) => { const g = c.createRadialGradient(px(13), px(20), px(3), px(13), px(20), px(13)); g.addColorStop(0, 'rgba(176,96,66,.6)'); g.addColorStop(1, 'rgba(176,96,66,0)'); c.fillStyle = g; c.fillRect(0, 0, px(26), px(40)) })
  decal(pitch.x, pitch.z, 5, 24, (c, px) => { c.fillStyle = '#4b473f'; c.fillRect(px(0.98), px(0.8), px(3.05), px(22.4)); worn(c, px(5), px(24), 160, 'rgba(180,160,130,.12)'); for (const s of [0, 1]) { c.save(); if (s) { c.translate(0, px(24)); c.scale(1, -1) } h(c, px, 0); c.beginPath(); c.moveTo(px(0.4), px(3.16)); c.lineTo(px(4.6), px(3.16)); c.moveTo(px(1.18), px(1.94)); c.lineTo(px(3.82), px(1.94)); c.stroke(); c.restore() } })
  const G = (x: number, z: number) => heightAt(x, z)
  for (const s of [-1, 1]) {
    const z = pitch.z + s * (pitch.length / 2), y = G(pitch.x, z)
    for (const d of [-0.115, 0, 0.115]) k.cylinder('wood', pitch.x + d, z, y, y + 0.71, 0.019, 0.019, 8)
  }
  for (const end of basketballEnds) {
    const floor = G(end.x, end.z)
    prop('basketball-hoop', end.x, end.z, 1, end.out === 1 ? Math.PI : 0, floor)
    const standZ = end.z + end.out * 2.22
    k.solid(end.x - 0.2, end.x + 0.2, floor, floor + 2.8, standZ - 0.2, standZ + 0.2)
  }
  const net = (x: number, z: number, w: number, y: number, hh: number, ry: number) => { const t = canvasTexture(256, 64, (c, a, b) => { c.strokeStyle = 'rgba(245,245,245,.9)'; for (let q = 0; q <= a; q += 8) { c.beginPath(); c.moveTo(q, 0); c.lineTo(q, b); c.stroke() } for (let q = 0; q <= b; q += 8) { c.beginPath(); c.moveTo(0, q); c.lineTo(a, q); c.stroke() } }); const n = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide })); n.position.set(x, y + hh / 2, z); n.rotation.y = ry; group.add(n); return n }
  for (const x of [-55, -70]) { const y = G(x, -139.5); net(x, -139.5, 9.4, y + 1.4, 1, 0); for (const s of [-1, 1]) k.cylinder('steel', x + s * 4.8, -139.5, y, y + 2.5, 0.05, 0.05, 10, true) }
  for (let q = 0; q < 4; q++) net(-126 + q * 9.4, -179, 6.1, 0.79, 0.76, 0)
  const field = footballField
  clay(field.x, field.z, field.w, field.l, false, (c, px) => {
    const mid = field.w / 2, halfGoal = footballGoals[0].w / 2
    h(c, px, field.w, field.l / 2)
    c.beginPath(); c.arc(px(mid), px(field.l / 2), px(3), 0, Math.PI * 2); c.stroke()
    c.fillStyle = c.strokeStyle
    for (const end of [0, 1]) {
      c.save()
      if (end) { c.translate(px(field.w), px(field.l)); c.rotate(Math.PI) }
      c.beginPath(); c.arc(px(mid - halfGoal), 0, px(6), Math.PI, Math.PI / 2, true)
      c.lineTo(px(mid + halfGoal), px(6)); c.arc(px(mid + halfGoal), 0, px(6), Math.PI / 2, 0, true); c.stroke()
      for (const mark of [6, 10]) { c.beginPath(); c.arc(px(mid), px(mark), px(0.09), 0, Math.PI * 2); c.fill() }
      c.restore()
    }
  })
  for (const end of footballGoals) {
    const floor = G(end.x, end.z)
    prop('football-goal', end.x, end.z, 1, end.out === 1 ? Math.PI : 0, floor)
    for (const side of [-1, 1]) {
      const r = end.postRadius, x = end.x + side * (end.w / 2 + r)
      k.solid(x - r, x + r, floor, floor + end.h + r * 2, end.z - r, end.z + r)
    }
  }
  for (const x of [-119, -122.6]) { net(x, -29, 20, G(x, -29), 3, Math.PI / 2); for (let z = -39; z <= -19; z += 5) k.cylinder('charcoal', x, z, G(x, z), G(x, z) + 3, 0.04, 0.04, 8, true) }

  // ------------------------------------------------------------------ Terrain
  {
    const N = 190, g = new THREE.BufferGeometry(), p: number[] = [], u: number[] = [], w: number[] = [], idx: number[] = []
    // Extra lines at the edges of the steps let the earth drop straight down behind them
    const line = (lo: number, hi: number, far: number, extra: number[]) => { const a: number[] = [-far, ...extra.flatMap((v) => [v - 0.005, v + 0.005])]; for (let q = 0; q <= N; q++) a.push(lo + ((hi - lo) * q) / N); a.push(far); return a.sort((v, w) => v - w) }
    const xs = line(-176, 76, 900, [STEPS.west, STEPS.east]), zs = line(-262, 56, 900, [STEPS.south, STEPS.north])
    for (const z of zs) for (const x of xs) {
      const inGround = x > ground[0] && x < ground[1] && z > ground[2] && z < ground[3]
      const y = soilAt(x, z), noise = Math.sin(x * 0.13 + 1.7) * Math.cos(z * 0.11) + Math.sin(x * 0.31 - z * 0.23) * 0.5
      const middle = Math.max(0, 1 - Math.hypot(x - pitch.x, z - pitch.z) / 34)
      let green = inGround ? 0.1 + noise * 0.24 - middle * 0.4 : 0.44 + noise * 0.3
      if (x > 62 || x < -145) green = 0.32 + noise * 0.3
      if (x <= -176 || x >= 76 || z <= -262 || z >= 56) green = 0.3
      p.push(x, y - 0.012, z); u.push(x / 3.2, z / 3.2); w.push(Math.max(0, Math.min(1, green)))
    }
    const row = xs.length
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < row - 1; i++) { const a = j * row + i; idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1) }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('green', new THREE.Float32BufferAttribute(w, 1)); g.setIndex(idx); g.computeVertexNormals()
    const t = new THREE.Mesh(g, terrain); t.receiveShadow = true; t.name = 'terrain'; group.add(t)
  }

  buildGarden(k, put, lamps, trees as never[], (x, z, r) => prop('painted_wooden_bench', x, z, 1, r))
  // Doors that open at a level. Each is a glass pair across the entrance.
  const doors = {
    library: [k.solid(-53.4, -48.6, PLINTH, PLINTH + 3, frontD - 0.3, frontD, 'door')],
    gym: [k.solid((gym[0] + gym[1]) / 2 - 1.8, (gym[0] + gym[1]) / 2 + 1.8, 0, 3, frontK - 0.3, frontK, 'door')],
    auditorium: [k.solid(towerDoor.x - towerDoor.w / 2, towerDoor.x + towerDoor.w / 2, 0, 3, frontD - 0.3, frontD, 'door')],
  }
  const seats = buildHall(k, put, room)
  // ------------------------------------------------------------------ Gateways
  // The gym and library doors stand above the steps, which hide them from the ground. A tall gateway at the top
  // of the steps, a red walk and a yellow surround show where each way in is, and the level it opens at.
  const gateway = (zone: string, name: string, id: PlaceId, x: number, half: number, z: number, door: { w: number; h: number; y: number; z: number }) => {
    k.zone = zone
    const level = places.find((p) => p.id === id)!.level, sub = level > 1 ? `WAY IN  ·  LEVEL ${level}` : 'WAY IN  ·  OPEN TO ALL', w = half * 2 + 0.7
    for (const s of [-1, 1]) { k.box('white', x + s * half - 0.2, x + s * half + 0.2, 0, 5.8, z - 0.2, z + 0.2, true); k.box('yellow', x + s * half - 0.24, x + s * half + 0.24, 0, 0.5, z - 0.24, z + 0.24) }
    k.box('maroon', x - half - 0.35, x + half + 0.35, 3.85, 5.95, z - 0.14, z + 0.14); k.box('lamp', x - half, x + half, 3.8, 3.85, z - 0.1, z + 0.1)
    for (const [side, ry] of [[1, 0], [-1, Math.PI]]) {
      put(sign(name, w - 0.2, 1.15, { fg: '#ffffff', bg: '#7a1822', glow: true }), x, 5.22, z + side * 0.22, ry)
      put(sign(sub, w - 0.7, 0.55, { fg: '#2a1c10', bg: '#f2c14e', glow: true }), x, 4.24, z + side * 0.22, ry)
    }
    lamps.push({ x, y: 3.6, z: z + 0.4, color: 0xffe2b8, power: 14, always: false })
    k.box('redporch', x - door.w / 2, x + door.w / 2, 0.004, 0.016, door.z + (door.y ? 3.3 : 0), z)
    const side = door.w / 2
    for (const s of [-1, 1]) k.box('yellow', x + s * side - 0.11, x + s * side + 0.11, door.y, door.y + door.h + 0.22, door.z, door.z + 0.12)
    k.box('yellow', x - side - 0.11, x + side + 0.11, door.y + door.h, door.y + door.h + 0.22, door.z, door.z + 0.12)
  }
  gateway('gym', 'GYM & BADMINTON', 'gym', (gym[0] + gym[1]) / 2, 4.2, -153.3, { w: 3.6, h: 2.8, y: 0, z: frontK })
  gateway('library', 'CENTRAL LIBRARY', 'library', -51, 4.2, -153.3, { w: 4.8, h: 2.66, y: PLINTH, z: frontD })
  gateway('library', 'AUDITORIUM', 'auditorium', towerDoor.x, 2.3, -153.3, { w: towerDoor.w, h: 2.75, y: 0, z: frontD })
  gateway('canteen', 'CANTEEN', 'canteen', (canteen[0] + canteen[1]) / 2, 3, canteen[3] + 4.4, { w: 3.2, h: 2.6, y: 0, z: canteen[3] })

  // ------------------------------------------------------------------ Parkour course on the ground
  k.zone = 'ground'
  const sliders: { mesh: THREE.Mesh; pad: (typeof pads)[number] }[] = []
  for (const p of pads) {
    const mat = p.cp === TOP ? 'yellow' : p.cp !== undefined ? 'redporch' : p.move ? 'maroon' : 'charcoal', low = p.top - 0.22, w = p.w / 2, d = p.d / 2
    if (p.move) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.22, p.d), m[mat]); mesh.position.set(p.x, p.top - 0.11, p.z); mesh.castShadow = mesh.receiveShadow = true
      signs.add(mesh); sliders.push({ mesh, pad: p })
      continue
    }
    k.box(mat, p.x - w, p.x + w, low, p.top, p.z - d, p.z + d, true, true)
    k.box('yellow', p.x - w, p.x + w, p.top - 0.06, p.top + 0.002, p.z + d, p.z + d + 0.02)
    // Thin legs, so the course stands on the ground
    for (const [x, z] of w + d > 1.4 ? [[p.x - w + 0.1, p.z - d + 0.1], [p.x + w - 0.1, p.z + d - 0.1]] : [[p.x, p.z]]) if (low > GROUND_Y + 0.05) k.cylinder('steel', x, z, GROUND_Y, low, 0.06, 0.06, 8)
  }
  const first = checkpoints[0], last = checkpoints[TOP]
  put(sign(`PARKOUR  REACH THE TOP FOR \u20B9${PARKOUR_PRIZE}`, 4.6, 0.55, { bg: '#5a1c1f', fg: '#f7e3a1' }), first.x, GROUND_Y + 2.7, first.z + 2.2, 0)
  put(sign('Prize for laptop players only, once each', 4.6, 0.34, { bg: '#2b2a2c', fg: '#e9ecef', font: 'Barlow, Arial, sans-serif' }), first.x, GROUND_Y + 2.22, first.z + 2.2, 0)
  for (const x of [-2.4, 2.4]) k.cylinder('steel', first.x + x, first.z + 2.2, GROUND_Y, GROUND_Y + 3, 0.06, 0.06, 8, true)
  k.cylinder('steel', last.x - 1.4, last.z - 1.4, last.top, last.top + 2.4, 0.05, 0.05, 8)
  put(sign('TOP', 1.1, 0.6, { bg: '#9b1f2a' }), last.x - 0.82, last.top + 2.05, last.z - 1.4, 0)
  const slide = (t: number) => { for (const s of sliders) { const at = padAt(s.pad, t); s.mesh.position.x = at.x; s.mesh.position.z = at.z } }

  const boards = buildStalls(k), members = buildMembers(k, lamps)
  const built = k.build()
  built.add(...boards, ...members.meshes)
  blockBPortal.fallback.add(...built.children.filter((mesh) => mesh.name.startsWith('block-b-portal|')))
  group.add(built, signs, blockBPortal.fallback)
  const interiors = [...wings, { id: 'library', rect: library }, { id: 'hall', rect: library }, { id: 'tower', rect: tower }, { id: 'gym', rect: gym }, { id: 'canteen', rect: canteen }].map((r) => ({ zone: r.id, rect: r.rect as Rect, mesh: built.children.filter((c) => c.name.startsWith(r.id + '-in|')) as THREE.Object3D[], above: r.id === 'hall' ? hall.y0 : -9 }))
  group.add(...seats); interiors.find((i) => i.zone === 'hall')!.mesh.push(...seats)
  return { group, slide, blockBPortal, boxes: k.boxes, lamps, trees, props, doors, interiors, benches, members }
}
