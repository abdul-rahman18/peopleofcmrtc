import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { bays, COLLEGE, SLOTS, slotAt, styles, tidy, workshop, type Cycle, type CycleDesign, type CycleExtra, type CycleStyle } from './cycling'
import type { Box } from './kit'
import type { Materials } from './materials'
import type { Person } from './people'
import { floorAt } from './plan'

type V = [number, number, number]
/** What a surface is made of. The shader turns this into the player's colours. */
const PAINT = 0, TRIM = 1, SEAT = 2, RUBBER = 3, STEEL = 4, LAMP = 5, TAIL = 6, GLOW = 7
const BIT: Record<CycleExtra, number> = { basket: 1, bottle: 2, flag: 4, glow: 8 }
const R = 0.34, REAR: V = [0, R, -0.48], FRONT: V = [0, R, 0.6], BB: V = [0, 0.29, 0], CRANK = 0.165

type Shape = { seat: V; head: V; neck: V; bar: V; tyre: number }
const SHAPE: Record<CycleStyle, Shape> = {
  roadster: { seat: [0, 0.93, -0.2], head: [0, 0.88, 0.4], neck: [0, 0.7, 0.45], bar: [0.27, 1.02, 0.26], tyre: 0.018 },
  city: { seat: [0, 0.92, -0.2], head: [0, 0.92, 0.39], neck: [0, 0.68, 0.45], bar: [0.28, 1.08, 0.24], tyre: 0.02 },
  mountain: { seat: [0, 0.94, -0.21], head: [0, 0.85, 0.41], neck: [0, 0.74, 0.44], bar: [0.32, 0.98, 0.38], tyre: 0.03 },
}

class Parts {
  list: THREE.BufferGeometry[] = []
  add(g: THREE.BufferGeometry, part: number, extra = 0, at?: V, turn?: V) {
    const q = g.index ? g.toNonIndexed() : g
    if (turn) q.rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2])
    if (at) q.translate(...at)
    q.deleteAttribute('uv')
    const n = q.attributes.position.count
    q.setAttribute('part', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1))
    q.setAttribute('extra', new THREE.BufferAttribute(new Float32Array(n).fill(extra), 1))
    this.list.push(q)
  }
  tube(a: V, b: V, r: number, part: number, extra = 0, seg = 6, r2 = r) {
    const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), g = new THREE.CylinderGeometry(r2, r, d.length(), seg, 1, false)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
    p.addScaledVector(d, 0.5); this.add(g, part, extra, [p.x, p.y, p.z])
  }
  box(w: number, h: number, d: number, part: number, at: V, extra = 0, turn?: V) { this.add(new THREE.BoxGeometry(w, h, d), part, extra, at, turn) }
  done() { return mergeGeometries(this.list) }
}
/** A wheel round its own axle, which runs along x. */
function wheel(s: Shape, fine: boolean) {
  const p = new Parts(), seg = fine ? 36 : 20
  p.add(new THREE.TorusGeometry(R - s.tyre, s.tyre, fine ? 8 : 5, seg), RUBBER, 0, undefined, [0, Math.PI / 2, 0])
  p.add(new THREE.CylinderGeometry(R - s.tyre * 1.7, R - s.tyre * 1.7, 0.022, seg, 1, true), TRIM, 0, undefined, [0, 0, Math.PI / 2])
  p.add(new THREE.TorusGeometry(R - s.tyre * 2.1, 0.007, 4, seg), GLOW, BIT.glow, undefined, [0, Math.PI / 2, 0])
  p.add(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 8), STEEL, 0, undefined, [0, 0, Math.PI / 2])
  const n = fine ? 18 : 10
  for (let k = 0; k < n; k++) {
    // Spokes lean from the hub's flanges to the rim, crossing one another
    const a = (k / n) * Math.PI * 2, side = k % 2 ? 0.032 : -0.032, b = a + (k % 4 < 2 ? 0.35 : -0.35), e = R - s.tyre * 1.8
    p.tube([side, Math.cos(b) * 0.02, Math.sin(b) * 0.02], [0, Math.cos(a) * e, Math.sin(a) * e], fine ? 0.0016 : 0.0028, STEEL, 0, 3)
  }
  return p.done()
}
/** Frame, seat and everything that stays still. */
function body(id: CycleStyle, s: Shape, fine: boolean) {
  const p = new Parts(), t = id === 'mountain' ? 0.021 : 0.016, seg = fine ? 10 : 6, top: V = [0, s.seat[1] - 0.17, s.seat[2] + 0.055]
  p.tube(BB, top, t, PAINT, 0, seg); p.tube(top, [0, s.seat[1] - 0.05, s.seat[2] + 0.015], 0.012, STEEL)
  p.tube(BB, s.neck, t * 1.15, PAINT, 0, seg)
  if (id === 'city') p.tube([0, 0.5, -0.06], [0, 0.8, 0.42], t, PAINT, 0, seg)
  else p.tube([0, id === 'mountain' ? top[1] - 0.09 : top[1] - 0.02, -0.13], [0, s.head[1] - 0.03, s.head[2]], t, PAINT, 0, seg)
  p.tube(s.neck, s.head, t * 1.3, PAINT, 0, seg)
  for (const x of [-0.052, 0.052]) { p.tube([x * 0.5, BB[1], BB[2]], [x, R, REAR[2]], 0.009, PAINT); p.tube([x * 0.35, top[1] - 0.03, top[2]], [x, R, REAR[2]], 0.008, PAINT) }
  p.add(new THREE.CylinderGeometry(0.026, 0.026, 0.08, seg), STEEL, 0, BB, [0, 0, Math.PI / 2])
  // The seat: a broad back, a narrow nose and two springs
  const y = s.seat[1], z = s.seat[2], soft = new THREE.SphereGeometry(0.1, fine ? 14 : 8, fine ? 8 : 5), nose = new THREE.CapsuleGeometry(0.03, 0.15, 3, fine ? 10 : 6)
  p.add(soft.scale(id === 'mountain' ? 0.72 : 0.95, 0.32, 0.9), SEAT, 0, [0, y - 0.03, z - 0.05]); p.add(nose.scale(1.15, 1, 0.8), SEAT, 0, [0, y - 0.03, z + 0.09], [Math.PI / 2, 0, 0])
  if (id !== 'mountain') for (const x of [-0.05, 0.05]) p.tube([x, y - 0.11, z - 0.08], [x, y - 0.04, z - 0.08], 0.013, STEEL)
  // Chain and guard on the right
  if (id === 'mountain') for (const d of [0.075, -0.05]) p.tube([-0.055, BB[1] + d, 0], [-0.055, R + d * 0.5, REAR[2]], 0.004, STEEL, 0, 4)
  else { p.box(0.02, 0.13, 0.53, TRIM, [-0.062, 0.325, -0.23], 0, [0.09, 0, 0]); p.add(new THREE.CylinderGeometry(0.105, 0.105, 0.02, fine ? 20 : 10), TRIM, 0, [-0.062, 0.29, 0], [0, 0, Math.PI / 2]) }
  // Mudguard, carrier, side stand and lights
  if (id !== 'mountain') {
    p.add(new THREE.CylinderGeometry(R + 0.022, R + 0.022, 0.055, fine ? 20 : 10, 1, true, Math.PI * 0.3, Math.PI * 0.85), PAINT, 0, REAR, [0, 0, Math.PI / 2])
    for (const x of [-0.055, 0.055]) { p.tube([x, 0.735, -0.72], [x, 0.735, -0.3], 0.005, STEEL, 0, 4); p.tube([x, 0.735, -0.64], [x, R, REAR[2]], 0.0045, STEEL, 0, 4) }
    for (let k = 0; k < 4; k++) p.tube([-0.055, 0.735, -0.7 + k * 0.12], [0.055, 0.735, -0.7 + k * 0.12], 0.004, STEEL, 0, 4)
  }
  p.box(0.05, 0.035, 0.02, TAIL, id === 'mountain' ? [0, 0.79, -0.19] : [0, 0.69, -0.735])
  // Extras
  p.tube([0, 0.4, 0.105], [0, 0.56, 0.225], 0.034, TRIM, BIT.bottle, 10); p.tube([0, 0.56, 0.225], [0, 0.59, 0.247], 0.02, RUBBER, BIT.bottle, 8)
  p.tube([0.07, R, REAR[2]], [0.09, 1.55, -0.62], 0.007, STEEL, BIT.flag, 4)
  p.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0.09, 1.54, -0.62, 0.09, 1.34, -0.603, 0.1, 1.43, -0.93], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3)).setAttribute('uv', new THREE.Float32BufferAttribute(6, 2)), TRIM, BIT.flag)
  return p.done()
}
/** Fork, handlebars, lamp and basket, which all turn together. */
function front(id: CycleStyle, s: Shape, fine: boolean) {
  const p = new Parts(), seg = fine ? 8 : 5, crown: V = [0, s.neck[1] - 0.02, s.neck[2] + 0.005], stem: V = [0, s.bar[1] - 0.01, s.head[2] - 0.02]
  for (const x of [-0.05, 0.05]) p.tube([x, crown[1], crown[2]], [x, R, FRONT[2]], id === 'mountain' ? 0.016 : 0.011, id === 'mountain' ? TRIM : PAINT, 0, seg)
  p.tube([-0.055, crown[1], crown[2]], [0.055, crown[1], crown[2]], 0.017, PAINT, 0, seg)
  p.tube([0, s.head[1] - 0.02, s.head[2]], stem, 0.013, STEEL, 0, seg)
  for (const x of [-1, 1]) {
    const end: V = [x * s.bar[0], s.bar[1], s.bar[2]], bend: V = id === 'mountain' ? [x * 0.05, stem[1], stem[2] + 0.03] : [x * s.bar[0] * 0.8, s.bar[1], stem[2] + 0.02]
    p.tube(stem, bend, 0.011, STEEL, 0, seg); p.tube(bend, end, 0.011, STEEL, 0, seg)
    const v = new THREE.Vector3(...end).sub(new THREE.Vector3(...bend)).normalize().multiplyScalar(0.12)
    p.tube([end[0] - v.x, end[1] - v.y, end[2] - v.z], end, 0.017, SEAT, 0, seg)
  }
  p.add(new THREE.SphereGeometry(0.024, 8, 5), STEEL, 0, [0.09, s.bar[1] + 0.02, stem[2] + 0.02])
  p.add(new THREE.CylinderGeometry(0.042, 0.03, 0.07, fine ? 14 : 8), STEEL, 0, [0, s.neck[1] + 0.09, s.neck[2] + 0.07], [Math.PI / 2, 0, 0]); p.add(new THREE.CircleGeometry(0.038, fine ? 14 : 8), LAMP, 0, [0, s.neck[1] + 0.09, s.neck[2] + 0.107])
  if (id !== 'mountain') p.add(new THREE.CylinderGeometry(R + 0.022, R + 0.022, 0.055, fine ? 18 : 9, 1, true, Math.PI * 0.3, Math.PI * 0.8), PAINT, 0, FRONT, [0, 0, Math.PI / 2])
  // Wire basket in front of the bars
  const z0 = s.head[2] + 0.09, z1 = z0 + 0.25, y0 = s.head[1] - 0.05, y1 = y0 + 0.2, w = 0.16, B = BIT.basket
  for (const [y, k] of [[y0, 0.82], [(y0 + y1) / 2, 0.92], [y1, 1]] as const) for (const [a, b] of [[[-w * k, y, z0], [w * k, y, z0]], [[-w * k, y, z1], [w * k, y, z1]], [[-w * k, y, z0], [-w * k, y, z1]], [[w * k, y, z0], [w * k, y, z1]]] as [V, V][]) p.tube(a, b, y === y1 ? 0.006 : 0.003, TRIM, B, 4)
  for (let k = 0; k <= 4; k++) { const x = (k / 2 - 1) * w; for (const z of [z0, z1]) p.tube([x * 0.82, y0, z], [x, y1, z], 0.003, TRIM, B, 3); p.tube([x * 0.82, y0, z0], [x * 0.82, y0, z1], 0.003, TRIM, B, 3) }
  for (let k = 1; k < 4; k++) for (const x of [-w, w]) p.tube([x * 0.82, y0, z0 + (k / 4) * 0.25], [x, y1, z0 + (k / 4) * 0.25], 0.003, TRIM, B, 3)
  return p.done()
}
/** Cranks and chainring round the bottom bracket. The pedals are separate because they stay level. */
function cranks() {
  const p = new Parts()
  for (const x of [-1, 1]) p.tube([x * 0.07, 0, 0], [x * 0.085, -x * CRANK, 0], 0.011, STEEL)
  p.add(new THREE.TorusGeometry(0.08, 0.008, 4, 22), STEEL, 0, [-0.055, 0, 0], [0, Math.PI / 2, 0])
  for (let k = 0; k < 3; k++) p.box(0.006, 0.16, 0.014, STEEL, [-0.055, 0, 0], 0, [(k * Math.PI) / 3, 0, 0])
  return p.done()
}
const pedal = () => { const p = new Parts(); p.box(0.085, 0.022, 0.07, RUBBER, [0, 0, 0]); return p.done() }

/** Two shared materials colour every cycle, whoever owns it. */
function finish() {
  const night = { value: 0 }
  const decl = 'attribute float part, extra, iMask; attribute vec3 iPaint, iTrim, iSeat;\n'
  const hide = '#include <begin_vertex>\n if (extra > .5 && mod(floor(iMask / extra), 2.) < .5) transformed = vec3(0.);'
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.4, metalness: 0.2 })
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = night
    s.vertexShader = decl + 'varying vec3 vTint; varying vec3 vKind;\n' + s.vertexShader.replace('#include <begin_vertex>', hide + `
      vTint = part < .5 ? iPaint : part < 1.5 ? iTrim : part < 2.5 ? iSeat : part < 3.5 ? vec3(.016) : part < 4.5 ? vec3(.55, .57, .6) : part < 5.5 ? vec3(1., .93, .78) : part < 6.5 ? vec3(.7, .02, .02) : iTrim;
      vKind = part < .5 ? vec3(.24, .3, 0.) : part < 1.5 ? vec3(.36, .25, 0.) : part < 3.5 ? vec3(.72, 0., 0.) : part < 4.5 ? vec3(.26, .9, 0.) : part < 5.5 ? vec3(.3, 0., 5.) : part < 6.5 ? vec3(.4, 0., 3.) : vec3(.4, 0., 2.6);`)
    s.fragmentShader = 'varying vec3 vTint; varying vec3 vKind; uniform float uNight;\n' + s.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = vTint;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vKind.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vKind.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vTint * vKind.z * uNight;')
  }
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })
  depth.onBeforeCompile = (s) => { s.vertexShader = decl + s.vertexShader.replace('#include <begin_vertex>', hide) }
  return { m, depth, night }
}
const tint = new THREE.Color()
type Set = { body: THREE.BufferGeometry; front: THREE.BufferGeometry; wheel: THREE.BufferGeometry; parked: THREE.BufferGeometry }
const names = ['iPaint', 'iTrim', 'iSeat'] as const, from = { iPaint: 'frame', iTrim: 'trim', iSeat: 'seat' } as const

export type Pose = { pos: THREE.Vector3; yaw: number; v: number; steer: number; lean: number; pedal: boolean; on: number }

/** Builds cycles, and holds the stand with everyone's parked ones. */
export class Cycles {
  group = new THREE.Group()
  /** Everyone's designs, as last loaded. */
  list: Cycle[] = []
  private look = finish()
  private sets = new Map<CycleStyle, Set>()
  private small = { crank: cranks(), pedal: pedal() }
  private rows = new Map<CycleStyle, THREE.InstancedMesh>()
  private plates!: THREE.CanvasTexture
  private away = ''
  private beamMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 })
  private beamShape = new THREE.PlaneGeometry(2.6, 6).rotateX(-Math.PI / 2).translate(0, 0.05, 4.1)

  constructor(private mats: Materials) {
    for (const { id } of styles) {
      const s = SHAPE[id], far = { b: body(id, s, false), f: front(id, s, false), w: wheel(s, false) }, c = this.small.crank.clone().translate(...BB)
      const parked = mergeGeometries([far.b, far.f, far.w.clone().translate(...REAR), far.w.clone().translate(...FRONT), c])
      this.sets.set(id, { body: body(id, s, true), front: front(id, s, true), wheel: wheel(s, true), parked })
      const m = this.mesh(parked, SLOTS)
      m.count = 0; m.name = 'cycles ' + id; m.castShadow = false // they stand under a roof
       this.rows.set(id, m); this.group.add(m)
    }
    const c = document.createElement('canvas'); c.width = c.height = 128
    const g = c.getContext('2d')!, r = g.createRadialGradient(64, 90, 4, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 128, 128)
    this.beamMat.map = new THREE.CanvasTexture(c)
    this.shed(); this.fill()
  }
  /** Instances carry the colours, so one cycle is simply a row of one. */
  private mesh(shape: THREE.BufferGeometry, n: number) {
    const g = new THREE.BufferGeometry()
    for (const k of ['position', 'normal', 'part', 'extra']) g.setAttribute(k, shape.attributes[k])
    for (const k of names) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3))
    g.setAttribute('iMask', new THREE.InstancedBufferAttribute(new Float32Array(n), 1))
    const m = new THREE.InstancedMesh(g, this.look.m, n)
    m.customDepthMaterial = this.look.depth; m.castShadow = m.receiveShadow = true
    for (let k = 0; k < n; k++) m.setMatrixAt(k, new THREE.Matrix4())
    return m
  }
  private dye(m: THREE.InstancedMesh, k: number, d: CycleDesign) {
    for (const a of names) { tint.set(d[from[a]]); const q = m.geometry.attributes[a] as THREE.InstancedBufferAttribute; q.setXYZ(k, tint.r, tint.g, tint.b); q.needsUpdate = true }
    const q = m.geometry.attributes.iMask as THREE.InstancedBufferAttribute
    q.setX(k, d.extras.reduce((s, e) => s + BIT[e], 0)); q.needsUpdate = true
  }
  of(id: string) { return this.list.find((c) => c.id === id) }
  mine() { return this.list.find((c) => c.mine) }
  make(d: CycleDesign) { return new Bike(d, (s, n) => this.mesh(s, n), (m, q) => this.dye(m, 0, q), this.sets, this.small, new THREE.Mesh(this.beamShape, this.beamMat)) }
  show(list: Cycle[]) {
    this.list = list.map((c) => ({ ...c, design: tidy(c.design), slot: Number.isInteger(c.slot) && c.slot! >= 0 && c.slot! < SLOTS ? c.slot : null }))
    this.fill(); this.label()
  }
  /** Leaves gaps in the stand for cycles that are out. */
  out(slots: number[]) { const key = slots.sort((a, b) => a - b).join(); if (key !== this.away) { this.away = key; this.fill() } }
  /** A free college cycle for someone. The same player always gets the same one while the stand does not change. */
  loan(id: string) {
    const taken = new Set(this.list.map((c) => c.slot)), free = Array.from({ length: SLOTS }, (_, k) => k).filter((k) => !taken.has(k))
    let h = 7
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
    return free.length ? free[h % free.length] : -1
  }
  private fill() {
    const o = new THREE.Object3D(), gone = new Set(this.away ? this.away.split(',').map(Number) : []), n = new Map<CycleStyle, number>(styles.map((s) => [s.id, 0]))
    for (let k = 0; k < SLOTS; k++) {
      if (gone.has(k)) continue
      const d = this.list.find((c) => c.slot === k)?.design ?? COLLEGE, m = this.rows.get(d.style)!, at = slotAt(k), i = n.get(d.style)!
      o.position.set(at.x, floorAt(at.x, at.z), at.z); o.rotation.set(0, Math.sin(k * 5.1) * 0.035, -0.06); o.updateMatrix()
      m.setMatrixAt(i, o.matrix); this.dye(m, i, d); n.set(d.style, i + 1)
    }
    for (const [id, m] of this.rows) { m.count = n.get(id)!; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere() }
  }
  /** Number and owner for all 50 places, on one picture. */
  private label() {
    const cv = this.plates.image as HTMLCanvasElement, c = cv.getContext('2d')!, w = cv.width / 5, h = cv.height / 10
    c.textAlign = 'center'
    for (let k = 0; k < SLOTS; k++) {
      const x = (k % 5) * w, y = Math.floor(k / 5) * h, own = this.list.find((q) => q.slot === k)
      c.fillStyle = own ? '#f3c04a' : '#e9ebe8'; c.fillRect(x, y, w, h); c.fillStyle = '#171a18'
      c.font = '700 44px Barlow, Arial, sans-serif'; c.fillText(String(k + 1), x + w / 2, y + 48, w - 16)
      c.font = '600 32px Barlow, Arial, sans-serif'; c.fillText(own ? own.name.slice(0, 24) : 'CMRTC', x + w / 2, y + 86, w - 14)
    }
    this.plates.needsUpdate = true
  }
  private shed() {
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = o.receiveShadow = true; o.matrixAutoUpdate = false; o.updateMatrix(); this.group.add(o); return o }
    const steel: THREE.BufferGeometry[] = [], bar = (w: number, h: number, d: number, x: number, y: number, z: number) => steel.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z))
    for (const b of bays) {
      const w = b.x1 - b.x0, x = (b.x0 + b.x1) / 2, n = 4
      for (let k = 0; k <= n; k++) { const px = b.x0 + 0.05 + (k / n) * (w - 0.1); bar(0.07, 2.36, 0.07, px, 1.18, -2.95); bar(0.06, 0.06, 2.6, px, 2.42, -1.7) }
      bar(w, 0.08, 0.08, x, 2.36, -2.95); bar(w, 0.04, 0.04, x, 0.42, -0.74); bar(w, 0.04, 0.04, x, 0.98, -0.62)
      add(new THREE.BoxGeometry(w + 0.5, 0.05, 2.95), this.mats.steelblue, x, 2.53, -1.72, -0.07)
      add(new THREE.BoxGeometry(w + 0.2, 0.05, 2.5), this.mats.concrete, x, 0.0, -1.6)
    }
    add(mergeGeometries(steel), this.mats.steel, 0, 0, 0)
    // Plates hang from the upper rail and face the road
    const cv = document.createElement('canvas'); cv.width = 1100; cv.height = 1040
    this.plates = new THREE.CanvasTexture(cv); this.plates.colorSpace = THREE.SRGBColorSpace; this.plates.anisotropy = 8; this.plates.userData.keep = true
    const quads = Array.from({ length: SLOTS }, (_, k) => {
      const g = new THREE.PlaneGeometry(0.46, 0.22).rotateY(Math.PI), at = slotAt(k), uv = g.attributes.uv
      for (let q = 0; q < 4; q++) uv.setXY(q, ((k % 5) + uv.getX(q)) / 5, 1 - (Math.floor(k / 5) + 1 - uv.getY(q)) / 10)
      return g.translate(at.x, 1.28, -0.66)
    })
    add(mergeGeometries(quads), new THREE.MeshStandardMaterial({ map: this.plates, roughness: 0.6 }), 0, 0, 0); this.label()
    const board = (text: string, w: number, h: number, x: number, y: number, z: number, ry = Math.PI) => {
      const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round((1024 * h) / w); const g = c.getContext('2d')!
      g.fillStyle = '#143a63'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${Math.round(c.height * 0.6)}px Barlow, Arial, sans-serif`; g.fillText(text, 512, c.height / 2 + 4, 980)
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
      const o = add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.12 }), x, y, z); o.rotation.y = ry; o.updateMatrix()
    }
    for (const b of bays) board('CYCLE STAND', 3, 0.36, (b.x0 + b.x1) / 2, 2.52, -3.24)
    board('CYCLE WORKSHOP', 2.6, 0.32, workshop.x, 2.0, workshop.z + 1.42)
    const post = [-1.25, 1.25].map((x) => new THREE.BoxGeometry(0.06, 2.2, 0.06).translate(workshop.x + x, 1.1, workshop.z + 1.46))
    add(mergeGeometries(post), this.mats.steel, 0, 0, 0); add(new THREE.CylinderGeometry(1.15, 1.2, 0.1, 40), this.mats.concrete, workshop.x, 0.05, workshop.z)
  }
  /** Things to walk round. */
  boxes(): Box[] {
    return [...bays.map((b) => ({ x0: b.x0, x1: b.x1, y0: 0, y1: 1.1, z0: -2.45, z1: 0 })), { x0: workshop.x - 0.75, x1: workshop.x + 0.75, y0: 0, y1: 1, z0: workshop.z - 0.75, z1: workshop.z + 0.75 }]
  }
  update(eye: THREE.Vector3, night: number) {
    this.group.visible = eye.x > -170 && eye.z > -135
    this.look.night.value = night; this.beamMat.opacity = night * 0.5; this.beamMat.visible = night > 0.05
  }
}

const q = new THREE.Quaternion(), v3 = new THREE.Vector3()
/** One cycle that moves: turning wheels, cranks and bars, with or without a rider. */
export class Bike {
  root = new THREE.Group()
  private body!: THREE.InstancedMesh
  private front!: THREE.InstancedMesh
  private wheels!: THREE.InstancedMesh[]
  private crank: THREE.InstancedMesh
  private pedals: THREE.InstancedMesh[]
  private roll = 0
  private spin = Math.random() * 6
  private rest = 1
  private shape!: Shape
  design!: CycleDesign
  constructor(d: CycleDesign, private mesh: (s: THREE.BufferGeometry, n: number) => THREE.InstancedMesh, private dye: (m: THREE.InstancedMesh, d: CycleDesign) => void, private sets: Map<CycleStyle, Set>, small: { crank: THREE.BufferGeometry; pedal: THREE.BufferGeometry }, private beam: THREE.Mesh) {
    this.root.rotation.order = 'YXZ'
    this.crank = mesh(small.crank, 1); this.crank.position.set(...BB); this.pedals = [mesh(small.pedal, 1), mesh(small.pedal, 1)]
    this.root.add(this.crank, ...this.pedals, beam); beam.visible = false
    this.dress(d)
  }
  dress(d: CycleDesign) {
    if (this.design?.style !== d.style) {
      for (const m of [this.body, this.front, ...(this.wheels ?? [])]) if (m) { m.removeFromParent(); m.dispose() }
      const s = this.sets.get(d.style)!
      this.shape = SHAPE[d.style]; this.body = this.mesh(s.body, 1); this.front = this.mesh(s.front, 1); this.wheels = [this.mesh(s.wheel, 1), this.mesh(s.wheel, 1)]
      this.wheels[0].position.set(...REAR); this.wheels[1].position.set(...FRONT); this.front.add(this.wheels[1]); this.root.add(this.body, this.front, this.wheels[0])
    }
    this.design = d
    for (const m of [this.body, this.front, ...this.wheels, this.crank, ...this.pedals]) this.dye(m, d)
  }
  /** Moves the cycle. on goes from 0, standing beside it, to 1, riding. */
  update(dt: number, p: Pose, flat = false) {
    const s = this.shape, h = flat ? p.pos.y : floorAt(p.pos.x, p.pos.z), sx = Math.sin(p.yaw), sz = Math.cos(p.yaw)
    const a = flat ? h : floorAt(p.pos.x + sx * 0.6, p.pos.z + sz * 0.6), b = flat ? h : floorAt(p.pos.x - sx * 0.48, p.pos.z - sz * 0.48), slope = THREE.MathUtils.clamp(Math.atan2(a - b, 1.08), -0.6, 0.6)
    // Standing still, it leans on the rider's left foot
    this.rest += ((p.v < 0.35 ? 1 : 0) - this.rest) * (1 - Math.exp(-dt * 7))
    this.root.position.set(p.pos.x, p.pos.y, p.pos.z)
    this.root.rotation.set(this.root.rotation.x + (-slope - this.root.rotation.x) * Math.min(1, dt * 12), p.yaw, -p.lean - this.rest * 0.1 * (p.on > 0 ? 1 : 0.8))
    this.roll += (p.v * dt) / R; this.wheels[0].rotation.x = this.roll; this.wheels[1].rotation.x = this.roll
    if (p.pedal) this.spin += (dt * p.v) / 0.82
    else if (this.rest > 0.5) this.spin += Math.atan2(Math.sin(Math.PI / 2 - this.spin), Math.cos(Math.PI / 2 - this.spin)) * Math.min(1, dt * 4)
    this.crank.rotation.x = this.spin
    for (const [k, x] of [-1, 1].entries()) this.pedals[k].position.set(x * 0.13, BB[1] - x * Math.cos(this.spin) * CRANK, -x * Math.sin(this.spin) * CRANK)
    // The bars turn round the sloping head tube
    v3.set(0, s.head[1] - s.neck[1], s.head[2] - s.neck[2]).normalize()
    const turn = p.steer * 1.25 + this.rest * 0.12
    this.front.quaternion.setFromAxisAngle(v3, turn); this.front.position.set(...s.neck).sub(v3.set(...s.neck).applyQuaternion(this.front.quaternion))
    this.beam.visible = p.on > 0.5; this.beam.rotation.y = turn * 0.8
  }
  /** Sits someone on it: hips on the seat, feet on the pedals, hands on the bars. */
  seat(p: Person, on: number, v: number) {
    const s = this.shape, e = THREE.MathUtils.smoothstep
    this.root.updateMatrixWorld(true); this.front.updateMatrixWorld(true)
    const r = p.rider ??= { hip: new THREE.Vector3(), L: new THREE.Vector3(), R: new THREE.Vector3(), fold: 0, w: 0, pitch: 0, roll: 0 }
    const up = e(on, 0.1, 0.85), still = this.rest, foot = (k: number, x: number) => this.pedals[k].position.clone().add(v3.set(x * 0.01, 0.105, -0.1))
    // From standing on its left, the right leg swings over the back wheel
    r.hip.set(THREE.MathUtils.lerp(0.42, still * 0.045, up), THREE.MathUtils.lerp(0.92, s.seat[1] + 0.075, up) + Math.sin(up * Math.PI) * 0.1, THREE.MathUtils.lerp(-0.05, s.seat[2] + 0.01 + still * 0.05, up))
    const l = foot(1, 1), down = Math.max(still, 1 - e(on, 0.75, 1)), rf = foot(0, -1), arc = e(on, 0.15, 0.8)
    r.L.copy(l).lerp(v3.set(0.33, 0.12, 0.02), down)
    const ground = new THREE.Vector3(0.5, 0.1, -0.12), over = new THREE.Vector3(0.05, 1.02, -0.78)
    r.R.copy(ground).multiplyScalar((1 - arc) ** 2).addScaledVector(over, 2 * arc * (1 - arc) * 1.25).addScaledVector(rf, arc * arc)
    for (const k of [r.hip, r.L, r.R]) k.applyMatrix4(this.root.matrixWorld)
    // A foot on the ground stays on it, however far the cycle leans
    if (down > 0.6) { const g = floorAt(r.L.x, r.L.z) + 0.09; if (Math.abs(g - r.L.y) < 0.3) r.L.y += (g - r.L.y) * down }
    r.w = e(on, 0, 0.15); r.fold = (this.design.style === 'mountain' ? 0.5 : 0.26) + Math.min(0.16, Math.max(0, v - 5) * 0.06); r.pitch = this.root.rotation.x; r.roll = this.root.rotation.z * up
    this.root.getWorldQuaternion(q)
    for (const [k, x] of [['L', 1], ['R', -1]] as const) {
      const hand = this.hold[k], held = k === 'L' || on > 0.3
      const g = this.grips[k], mtb = this.design.style === 'mountain'
      hand.set(x * (s.bar[0] - (mtb ? 0.05 : 0.005)), s.bar[1] + 0.035, s.bar[2] - (mtb ? 0.075 : 0.02)).applyMatrix4(this.front.matrixWorld)
      if (mtb) { g.to.set(0, -0.35, 1); g.thumb.set(-x, 0, 0) } else { g.to.set(-x * 0.5, -0.62, 0.62); g.thumb.set(-x * 0.6, 0.35, 0.7) }
      g.to.applyQuaternion(q); g.thumb.applyQuaternion(q)
      p.hands[k] = held ? hand : undefined; p.grips[k] = held ? g : undefined
    }
  }
  private hold = { L: new THREE.Vector3(), R: new THREE.Vector3() }
  private grips = { L: { to: new THREE.Vector3(), thumb: new THREE.Vector3(), close: 0.75, thumbs: 0.5 }, R: { to: new THREE.Vector3(), thumb: new THREE.Vector3(), close: 0.75, thumbs: 0.5 } }
  dispose() { this.root.removeFromParent(); this.root.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isInstancedMesh) { m.geometry.dispose(); m.dispose() } }) }
}
/** Lets go of the cycle. */
export function unseat(p: Person) { p.rider = undefined; p.hands.L = p.hands.R = p.grips.L = p.grips.R = undefined }
