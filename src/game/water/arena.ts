import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Kit } from '../kit'
import { canvasTexture, sign, type Materials } from '../materials'
import { covers, DROP, meet, room, tanks, TANK_REACH, TEAMS, type Team, type Vec } from './rules'

export const COLORS = ['#2f8fe8', '#f07a24'] as const

/** The old pump room: tiled walls, concrete, pipes and water tanks. */
export function buildArena(renderer: THREE.WebGLRenderer, shared: Materials) {
  const scene = new THREE.Scene(), { x: X, z: Z, h: H } = room
  scene.background = new THREE.Color(0x10181a)
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(new RoomEnvironment(), 0.04)
  pm.dispose()
  scene.environment = env.texture; scene.environmentIntensity = 0.42

  const mats: Record<string, THREE.Material> = { ...shared, upper: shared.pale, slab: shared.grey }
  const tile = (name: string, a: string, b: string, joint: string, size: number, n: number, rough: number) => {
    const map = canvasTexture(512, 512, (c, w) => {
      const s = w / n
      c.fillStyle = joint; c.fillRect(0, 0, w, w)
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        c.fillStyle = (i * 7 + j * 13 + ((i * j) % 5)) % 4 ? a : b; c.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3)
        const k = (i * 31 + j * 17) % 11
        c.fillStyle = k < 6 ? `rgba(20,40,40,${0.015 * k})` : `rgba(255,255,255,${0.012 * k})`; c.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3)
      }
      // Years of damp
      for (let k = 0; k < 26; k++) { const x = (k * 197) % w, y = (k * 331) % w, r = 20 + ((k * 53) % 70), g = c.createRadialGradient(x, y, 1, x, y, r); g.addColorStop(0, 'rgba(70,60,40,.10)'); g.addColorStop(1, 'rgba(70,60,40,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2) }
    }, true)
    const m = new THREE.MeshStandardMaterial({ map, roughness: rough }); m.userData.size = size; mats[name] = m
  }
  tile('pool', '#5fa9ae', '#4f979e', '#c7cfc9', 1.6, 8, 0.22)
  tile('white', '#dfe5df', '#d3dbd5', '#98a39d', 1.6, 8, 0.28)
  tile('floor', '#87928e', '#7c8884', '#59625f', 2.4, 4, 0.3)
  const flat = (name: string, color: number, roughness: number, more: THREE.MeshStandardMaterialParameters = {}) => { mats[name] = new THREE.MeshStandardMaterial({ color, roughness, ...more }) }
  flat('blue', 0x2f7fd0, 0.5); flat('orangeline', 0xe8762a, 0.5); flat('pipe', 0x8c9793, 0.45, { metalness: 0.55 }); flat('valve', 0xb52a22, 0.45); flat('grate', 0x23292a, 0.5, { metalness: 0.5 })

  const k = new Kit(mats); k.zone = 'pump'
  k.box('floor', -X, X, -0.2, 0, -Z, Z)
  k.box('grate', -X, X, 0, 0.006, -0.16, 0.16); for (let x = -X; x < X; x += 0.12) k.box('pipe', x, x + 0.02, 0, 0.012, -0.15, 0.15)
  for (const s of [-1, 1]) {
    const own = s < 0 ? 'blue' : 'orangeline'
    // Long walls, half in each team's colour
    for (const e of [-1, 1]) {
      const z0 = e < 0 ? -Z : 0, z1 = e < 0 ? 0 : Z, line = e < 0 ? 'blue' : 'orangeline'
      k.slab('z', 'pool', z0, z1, 0, 1.6, s * X, s * (X + 0.2)); k.slab('z', line, z0, z1, 1.6, 1.72, s * (X - 0.012), s * (X + 0.2)); k.slab('z', 'upper', z0, z1, 1.72, H, s * X, s * (X + 0.2))
    }
    k.slab('x', 'pool', -X, X, 0, 1.6, s * Z, s * (Z + 0.2)); k.slab('x', own, -X, X, 1.6, 1.72, s * (Z - 0.012), s * (Z + 0.2)); k.slab('x', 'upper', -X, X, 1.72, H, s * Z, s * (Z + 0.2))
    // Pipes along the walls, with brackets and a red valve
    const run = (y: number, r: number, at: number) => { const g = new THREE.CylinderGeometry(r, r, Z * 2, 14, 1, true); k.geometry('pipe', g, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(s * at, y, 0)); g.dispose() }
    run(3.45, 0.09, X - 0.16); run(3.18, 0.055, X - 0.12)
    for (let z = -12; z <= 12; z += 4) k.box('grate', s > 0 ? X - 0.3 : -X, s > 0 ? X : -X + 0.3, 3.02, 3.08, z - 0.03, z + 0.03)
    for (const z of [-7, 7]) { k.cylinder('pipe', s * (X - 0.14), z, 1.0, 3.2, 0.045, 0.045, 12); const w = new THREE.TorusGeometry(0.13, 0.02, 8, 22); k.geometry('valve', w, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(s * (X - 0.24), 1.35, z)); w.dispose() }
  }
  k.quad('slab', [-X, H, -Z], [X, H, -Z], [X, H, Z], [-X, H, Z])
  for (let z = -11.5; z < Z; z += 4.6) k.box('slab', -X, X, H - 0.42, H, z - 0.17, z + 0.17, false, true)
  for (const x of [-4.4, 4.4]) for (let z = -9.2; z < 10; z += 4.6) { k.box('trim', x - 0.1, x + 0.1, H - 0.52, H - 0.46, z - 0.75, z + 0.75, false, true); k.box('tube', x - 0.03, x + 0.03, H - 0.57, H - 0.52, z - 0.7, z + 0.7, false, true) }
  const drumAt: THREE.Vector3[] = []
  for (const c of covers) {
    const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, own = cz < 0 ? 'blue' : 'orangeline'
    if (c.look === 'pillar') { k.box('slab', c.x0, c.x1, 0, c.h, c.z0, c.z1); k.box(own, c.x0 - 0.008, c.x1 + 0.008, 1.05, 1.35, c.z0 - 0.008, c.z1 + 0.008, false, true) }
    else if (c.look === 'wall' || c.look === 'low') { k.box('white', c.x0, c.x1, 0, c.h - 0.06, c.z0, c.z1); k.box('slab', c.x0, c.x1, c.h - 0.06, c.h, c.z0, c.z1, false, true) }
    else if (c.look === 'drums') { if (c.x1 - c.x0 > 1) for (const dx of [-0.3, 0.3]) for (const dz of [-0.3, 0.3]) drumAt.push(new THREE.Vector3(cx + dx, 0, cz + dz)); else drumAt.push(new THREE.Vector3(cx, 0, cz)) }
  }
  scene.add(k.build())

  const add = (m: THREE.Object3D) => { scene.add(m); return m }
  const lathe = (pts: number[][], seg = 32) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg)
  // Blue drums, the kind every campus keeps water in
  const drum = lathe([[0, 0], [0.27, 0], [0.285, 0.03], [0.285, 0.28], [0.297, 0.3], [0.285, 0.32], [0.285, 0.58], [0.297, 0.6], [0.285, 0.62], [0.285, 0.86], [0.26, 0.9], [0.25, 0.88], [0, 0.88]], 24)
  const drums = new THREE.InstancedMesh(drum, new THREE.MeshStandardMaterial({ color: 0x1f5fb8, roughness: 0.38 }), drumAt.length)
  drumAt.forEach((p, n) => drums.setMatrixAt(n, new THREE.Matrix4().makeRotationY(n).setPosition(p)))
  drums.castShadow = drums.receiveShadow = true; add(drums)
  // Black rooftop tanks: standing beside one fills the water gun
  const ribs: number[][] = [[0, 0], [0.66, 0], [0.7, 0.05]]
  for (let q = 0; q < 6; q++) ribs.push([0.7, 0.08 + q * 0.2], [0.67, 0.11 + q * 0.2], [0.67, 0.18 + q * 0.2], [0.7, 0.21 + q * 0.2])
  ribs.push([0.7, 1.32], [0.6, 1.5], [0.3, 1.6], [0.3, 1.68], [0.33, 1.68], [0.33, 1.75], [0, 1.77])
  const body = lathe(ribs, 40), black = new THREE.MeshStandardMaterial({ color: 0x1d2224, roughness: 0.5 }), glow = new THREE.MeshBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.55, depthWrite: false })
  for (const t of tanks) {
    const m = new THREE.Mesh(body, black); m.position.set(t.x, 0, t.z); m.castShadow = m.receiveShadow = true; add(m)
    const ring = new THREE.Mesh(new THREE.RingGeometry(TANK_REACH - 0.07, TANK_REACH, 64), glow); ring.rotation.x = -Math.PI / 2; ring.position.set(t.x, 0.02, t.z); add(ring)
    for (const s of t.z ? [t.z < 0 ? 1 : -1] : [1, -1]) { const l = sign('WATER', 0.72, 0.2, { fg: '#e9f6f7', font: 'Barlow, Arial, sans-serif' }); l.position.set(t.x, 0.92, t.z + s * 0.715); l.rotation.y = s > 0 ? 0 : Math.PI; add(l) }
  }
  // Painted names at each end
  for (const t of [0, 1] as Team[]) {
    const l = sign(TEAMS[t].toUpperCase(), 5.4, 1.3, { fg: COLORS[t], font: 'Barlow, Arial, sans-serif' })
    l.position.set(0, 2.68, (t ? 1 : -1) * (Z - 0.02)); l.rotation.y = t ? Math.PI : 0; add(l)
  }
  for (const s of [-1, 1]) { const l = sign('PUMP ROOM', 2.8, 0.5, { fg: '#3d4b4b', font: 'Barlow, Arial, sans-serif' }); l.position.set(s * (X - 0.02), 2.4, 0); l.rotation.y = (-s * Math.PI) / 2; add(l) }
  // Standing water
  const pool = canvasTexture(256, 256, (c, w) => { for (let q = 0; q < 14; q++) { const a = q * 2.4, r = 22 + (q % 5) * 9, x = w / 2 + Math.cos(a) * 46, y = w / 2 + Math.sin(a) * 40, g = c.createRadialGradient(x, y, r * 0.55, x, y, r); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, w) } })
  const wet = new THREE.MeshStandardMaterial({ color: 0x39494a, roughness: 0.03, metalness: 0.2, alphaMap: pool, map: pool, transparent: true, opacity: 0.6, depthWrite: false, envMapIntensity: 1.8, polygonOffset: true, polygonOffsetFactor: -2 })
  for (const [x, z, s] of [[-5.6, -1, 3.2], [3.4, -8.6, 2.6], [-2.8, 6.2, 3], [6.4, 6.8, 2.4], [1.4, 1.9, 2.2], [-7, 9.4, 2.8]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(s, s), wet); p.rotation.set(-Math.PI / 2, 0, x); p.position.set(x, 0.008, z); p.receiveShadow = true; add(p) }

  scene.add(new THREE.HemisphereLight(0xeaf6f6, 0x6b7a76, 1.25))
  const sun = new THREE.DirectionalLight(0xf3fbff, 1.35)
  sun.position.set(3.5, 16, 5); sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 4, far: 26 }); sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3
  scene.add(sun)
  // The lamps hang below the ceiling, so it must not shade the room
  scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && /upper|\|slab|tube|trim|pipe$/.test(m.name)) m.castShadow = false })
  return { scene, dispose: () => { env.dispose(); sun.dispose(); scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose() }) } }
}

/** A toy water gun that points along +z. The hand holds it at the origin, the other at `fore`. */
export function waterGun(team: Team) {
  const g = new THREE.Group(), lime = new THREE.MeshStandardMaterial({ color: 0xb9dc2f, roughness: 0.35 }), own = new THREE.MeshStandardMaterial({ color: COLORS[team], roughness: 0.35 }), dark = new THREE.MeshStandardMaterial({ color: 0x27302f, roughness: 0.6 })
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true; g.add(o); return o }
  const side = (pts: number[][], w: number) => { const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))), e = new THREE.ExtrudeGeometry(s, { depth: w - 0.016, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 3 }); e.translate(0, 0, -(w - 0.016) / 2); e.rotateY(-Math.PI / 2); return e }
  add(side([[-0.07, 0.03], [-0.09, 0.11], [-0.02, 0.135], [0.3, 0.125], [0.33, 0.1], [0.33, 0.06], [0.1, 0.045], [0.05, 0.03]], 0.058), lime, 0, 0, 0)
  add(side([[-0.035, 0.05], [0.03, 0.05], [0.005, -0.085], [-0.06, -0.085]], 0.04), own, 0, 0, 0)
  const guard = new THREE.TorusGeometry(0.034, 0.006, 8, 18, Math.PI); guard.rotateY(Math.PI / 2); guard.rotateX(Math.PI)
  add(guard, lime, 0, 0.035, 0.062); add(new THREE.BoxGeometry(0.012, 0.035, 0.012), dark, 0, 0.018, 0.045, 0.3)
  add(new THREE.CylinderGeometry(0.02, 0.026, 0.16, 18), own, 0, 0.088, 0.4, Math.PI / 2); add(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 18), own, 0, 0.088, 0.47, Math.PI / 2); add(new THREE.CylinderGeometry(0.009, 0.009, 0.034, 12), dark, 0, 0.088, 0.471, Math.PI / 2)
  const pump = add(new THREE.CapsuleGeometry(0.03, 0.09, 6, 16), own, 0, 0.03, 0.2, Math.PI / 2)
  for (let q = 0; q < 4; q++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.003, 6, 20), dark); r.position.y = -0.04 + q * 0.026; r.rotation.x = Math.PI / 2; pump.add(r) }
  // See-through bottle on top, with the water that is left inside
  add(new THREE.CapsuleGeometry(0.047, 0.12, 8, 22), new THREE.MeshStandardMaterial({ color: 0xd8f4ff, roughness: 0.05, transparent: true, opacity: 0.32, depthWrite: false, envMapIntensity: 1.6 }), 0, 0.185, 0.08, Math.PI / 2).castShadow = false
  const fill = add(new THREE.CylinderGeometry(0.04, 0.04, 1, 20), new THREE.MeshStandardMaterial({ color: 0x35a9e6, roughness: 0.1, transparent: true, opacity: 0.8 }), 0, 0.185, 0.08, Math.PI / 2)
  add(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 16), own, 0, 0.185, -0.035, Math.PI / 2)
  fill.castShadow = false
  return { root: g, fore: new THREE.Vector3(0, 0.01, 0.2), nose: new THREE.Vector3(0, 0.088, 0.49), level(v: number) { const l = 0.19 * v; fill.visible = v > 0.02; fill.scale.y = Math.max(0.001, l); fill.position.z = -0.015 + l / 2 } }
}

type Drop = { p: THREE.Vector3; v: THREE.Vector3; age: number; life: number; size: number; jet: boolean; from?: string }
const MAX = 900, MARKS = 140
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), d3 = new THREE.Vector3(), FRONT = new THREE.Vector3(0, 0, 1)

/** Everything wet that moves: jets, splashes and damp patches. Only for show, the server decides the hits. */
export class Spray {
  root = new THREE.Group()
  private drops: Drop[] = []
  private mesh: THREE.InstancedMesh
  private marks: THREE.InstancedMesh
  private stains: { p: THREE.Vector3; q: THREE.Quaternion; size: number; age: number }[] = []
  private turn = 0
  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc9efff, emissive: 0x4f9fc4, emissiveIntensity: 0.35, roughness: 0.04, transparent: true, opacity: 0.72, depthWrite: false, envMapIntensity: 2.2 }), MAX)
    const map = canvasTexture(128, 128, (c, w) => { for (let k = 0; k < 9; k++) { const a = k * 2.4, d = k ? 10 + k * 3.6 : 0, r = k ? 15 - k : 30, x = w / 2 + Math.cos(a) * d, y = w / 2 + Math.sin(a) * d, g = c.createRadialGradient(x, y, r * 0.4, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, w) } })
    this.marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x5d7476, map, transparent: true, opacity: 0.3, roughness: 0.03, metalness: 0.15, envMapIntensity: 1.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), MARKS)
    for (const m of [this.mesh, this.marks]) { m.frustumCulled = false; m.count = 0; this.root.add(m) }
  }
  add(p: Vec, v: Vec, size: number, life: number, jet = false, from?: string) {
    if (this.drops.length >= MAX) this.drops.shift()
    this.drops.push({ p: new THREE.Vector3(p.x, p.y, p.z), v: new THREE.Vector3(v.x, v.y, v.z), age: 0, life, size, jet, from })
  }
  burst(p: Vec, n: Vec, count: number, force = 2.2) {
    for (let k = 0; k < count; k++) this.add(p, { x: n.x * force * 0.6 + (Math.random() - 0.5) * force, y: n.y * force * 0.6 + Math.random() * force * 0.8, z: n.z * force * 0.6 + (Math.random() - 0.5) * force }, 0.01 + Math.random() * 0.016, 0.25 + Math.random() * 0.3)
  }
  private stain(p: Vec, n: Vec) {
    const s = { p: new THREE.Vector3(p.x + n.x * 0.012, p.y + n.y * 0.012, p.z + n.z * 0.012), q: new THREE.Quaternion().setFromUnitVectors(FRONT, d3.set(n.x, n.y, n.z)), size: 0.28 + Math.random() * 0.4, age: 0 }
    if (this.stains.length < MARKS) this.stains.push(s)
    else { this.stains[this.turn] = s; this.turn = (this.turn + 1) % MARKS }
  }
  /** touch says whether a jet has reached somebody. */
  update(dt: number, eye: THREE.Vector3, touch: (p: THREE.Vector3, from?: string) => boolean) {
    let n = 0
    this.drops = this.drops.filter((d) => {
      d.age += dt
      if (d.age > d.life) return false
      const to = { x: d.p.x + d.v.x * dt, y: d.p.y + d.v.y * dt, z: d.p.z + d.v.z * dt }
      if (d.jet) {
        const hit = meet(d.p, to)
        if (hit) {
          const at = { x: d.p.x + (to.x - d.p.x) * hit.t, y: d.p.y + (to.y - d.p.y) * hit.t, z: d.p.z + (to.z - d.p.z) * hit.t }
          if (hit.n.y >= 0 && Math.random() < 0.28) this.stain(at, hit.n)
          if (Math.random() < 0.5) this.burst(at, hit.n, 2, 1.7)
          return false
        }
        if (touch(d.p, d.from)) { this.burst(d.p, { x: -d.v.x / 17, y: 0.3, z: -d.v.z / 17 }, 3, 2); return false }
      } else if (to.y < 0) return false
      d.p.set(to.x, to.y, to.z); d.v.y -= (d.jet ? DROP : 9) * dt
      return true
    })
    for (const d of this.drops) {
      // Right in front of the eye a drop would fill the screen
      if (d.p.distanceToSquared(eye) < 0.3) continue
      const fast = d.v.length(), grow = d.jet ? 1 + d.age * 1.6 : 1, r = d.size * grow
      q4.setFromUnitVectors(FRONT, d3.copy(d.v).normalize()); m4.compose(d.p, q4, s3.set(r, r, d.jet ? Math.max(r, fast * 0.0105) : r * 1.5)); this.mesh.setMatrixAt(n++, m4)
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true
    let k = 0
    for (const s of this.stains) { s.age += dt; const v = s.size * Math.min(1, 0.4 + s.age * 5) * Math.max(0, Math.min(1, (14 - s.age) / 5)); if (v > 0.01) this.marks.setMatrixAt(k++, m4.compose(s.p, s.q, s3.set(v, v, v))) }
    this.marks.count = k; this.marks.instanceMatrix.needsUpdate = true
  }
  clear() { this.drops = []; this.stains = []; this.turn = 0 }
}
