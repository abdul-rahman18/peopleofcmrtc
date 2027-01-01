import * as THREE from 'three'
import { canvasTexture } from './materials'

// Small moving things that make the campus feel alive, and the events screen on the drive.
// Each is one draw call with no lights or shadows, so the frame rate is left alone.

export type ScreenItem = { title: string; by: string; when: string; now: boolean }

const W = 768, H = 432
/** A screen beside the drive that shows college events and notices in turn. */
export class EventScreen {
  group = new THREE.Group()
  private face = canvasTexture(W, H, () => {})
  private items: ScreenItem[] = []
  private shown = 0
  private next = 0
  constructor(x: number, y: number, z: number, ry: number) {
    this.face.userData.keep = true
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1f24, metalness: 0.6, roughness: 0.45 })
    const box = (w: number, h: number, d: number, px: number, py: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), dark)
      m.position.set(px, py, 0); m.castShadow = true; this.group.add(m)
    }
    for (const s of [-1, 1]) box(0.14, 2.2, 0.14, s * 1.6, 1.1)
    box(4.2, 2.45, 0.14, 0, 3.2)
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.25), new THREE.MeshBasicMaterial({ map: this.face, toneMapped: false, color: 0xe6e6e6 }))
    screen.position.set(0, 3.2, 0.08)
    this.group.add(screen)
    this.group.position.set(x, y, z); this.group.rotation.y = ry
    this.draw()
  }
  show(items: ScreenItem[]) {
    if (JSON.stringify(items) === JSON.stringify(this.items)) return
    this.items = items; this.shown = 0; this.next = 0; this.draw()
  }
  update(time: number) {
    if (this.items.length < 2 || time < this.next) return
    if (this.next) { this.shown = (this.shown + 1) % this.items.length; this.draw() }
    this.next = time + 7
  }
  private draw() {
    const c = (this.face.image as HTMLCanvasElement).getContext('2d')!, item = this.items[this.shown]
    const back = c.createLinearGradient(0, 0, W, H)
    back.addColorStop(0, '#0d2740'); back.addColorStop(1, '#3a1220')
    c.fillStyle = back; c.fillRect(0, 0, W, H)
    c.fillStyle = '#f4c343'; c.fillRect(0, 0, W, 8); c.fillRect(0, H - 8, W, 8)
    c.textAlign = 'left'; c.textBaseline = 'alphabetic'
    c.font = '700 30px Barlow, Arial, sans-serif'; c.fillText('WHAT’S ON AT CMRTC', 40, 62)
    if (item?.now) { c.fillStyle = '#e0453a'; c.fillRect(W - 190, 32, 150, 40); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText('LIVE NOW', W - 115, 63); c.textAlign = 'left' }
    c.fillStyle = '#ffffff'; c.font = '700 60px Barlow, Arial, sans-serif'
    const words = (item?.title ?? 'Events and notices appear here').split(/\s+/), lines: string[] = []
    for (const word of words) {
      const joined = lines.length ? `${lines[lines.length - 1]} ${word}` : word
      if (lines.length && c.measureText(joined).width <= W - 80) lines[lines.length - 1] = joined
      else lines.push(word)
    }
    lines.slice(0, 3).forEach((line, k) => c.fillText(line, 40, 150 + k * 66, W - 80))
    c.fillStyle = '#f4c343'; c.font = '600 34px Barlow, Arial, sans-serif'
    if (item?.when) c.fillText(item.when, 40, 340, W - 80)
    c.fillStyle = '#b9c7d6'; c.font = '500 28px Barlow, Arial, sans-serif'
    c.fillText(item ? item.by : 'Clubs and departments can post their own', 40, 388, W - 250)
    c.textAlign = 'right'; c.fillText('Press N', W - 40, 388)
    this.face.needsUpdate = true
  }
}

const BIRDS = 22, LEAVES = 36, FLIES = 70, SPARKS = 160
const spread = (n: number) => Math.random() * n - n / 2

/** Birds by day, falling leaves, fireflies at night, confetti and the beam that marks someone arriving. */
export class Ambience {
  group = new THREE.Group()
  private birds: THREE.InstancedMesh
  private leaves: THREE.InstancedMesh
  private flies: THREE.Points
  private sparks: THREE.Points
  private beam: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>
  private drop = Array.from({ length: LEAVES }, () => ({ x: spread(30), y: Math.random() * 7, z: spread(30), turn: Math.random() * 6 }))
  private drift = Array.from({ length: FLIES }, () => ({ x: spread(26), y: 0.4 + Math.random() * 2, z: spread(26), turn: Math.random() * 6 }))
  private burst = Array.from({ length: SPARKS }, () => new THREE.Vector3())
  private burstAge = 9
  private beamAge = 9
  private put = new THREE.Object3D()
  private centre = new THREE.Vector3()
  constructor() {
    const wing = new THREE.BufferGeometry()
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.16, -0.55, 0.12, -0.05, 0, 0, -0.1, 0, 0, 0.16, 0, 0, -0.1, 0.55, 0.12, -0.05], 3))
    this.birds = new THREE.InstancedMesh(wing, new THREE.MeshBasicMaterial({ color: 0x23272b, side: THREE.DoubleSide }), BIRDS)
    // Pointed like a leaf: a square flying past reads as litter or a fault
    const leaf = new THREE.Shape().moveTo(-0.045, 0).quadraticCurveTo(0, 0.026, 0.045, 0).quadraticCurveTo(0, -0.026, -0.045, 0)
    this.leaves = new THREE.InstancedMesh(new THREE.ShapeGeometry(leaf, 5), new THREE.MeshBasicMaterial({ color: 0x6f6b32, side: THREE.DoubleSide }), LEAVES)
    const points = (n: number, size: number, colors: boolean) => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3))
      if (colors) {
        const tints = [0xf4c343, 0xe0453a, 0x4aa3ff, 0x6fdc8c, 0xffffff].map((h) => new THREE.Color(h))
        g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, (_, k) => tints[k % tints.length].toArray()).flat(), 3))
      }
      const dot = canvasTexture(32, 32, (c) => { const r = c.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(0.5, '#fffc'); r.addColorStop(1, '#fff0'); c.fillStyle = r; c.fillRect(0, 0, 32, 32) })
      return new THREE.Points(g, new THREE.PointsMaterial({ size, map: dot, transparent: true, depthWrite: false, vertexColors: colors, color: colors ? 0xffffff : 0xd9ff7a }))
    }
    this.flies = points(FLIES, 0.11, false)
    this.sparks = points(SPARKS, 0.14, true)
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 6, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x7fd0ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }))
    this.beam.visible = false
    this.sparks.visible = false
    for (const o of [this.birds, this.leaves, this.flies, this.sparks]) o.frustumCulled = false
    this.group.add(this.birds, this.leaves, this.flies, this.sparks, this.beam)
  }
  /** Confetti above a spot. */
  celebrate(at: THREE.Vector3) {
    const p = this.sparks.geometry.attributes.position as THREE.BufferAttribute
    for (let k = 0; k < SPARKS; k++) {
      p.setXYZ(k, at.x, at.y + 2.1, at.z)
      const a = Math.random() * Math.PI * 2, out = 0.4 + Math.random() * 1.8
      this.burst[k].set(Math.cos(a) * out, 1.5 + Math.random() * 3, Math.sin(a) * out)
    }
    p.needsUpdate = true
    this.burstAge = 0
  }
  /** A light column where another player has just appeared. */
  arrive(at: THREE.Vector3) {
    this.beam.position.set(at.x, at.y + 3, at.z)
    this.beamAge = 0
  }
  update(dt: number, time: number, me: THREE.Vector3, night: number, outdoors: boolean) {
    const put = this.put
    this.birds.visible = outdoors && night < 0.4
    if (this.birds.visible) {
      for (let k = 0; k < BIRDS; k++) {
        const flock = k % 2, a = time * (flock ? -0.09 : 0.12) + (k >> 1) * 0.07 + flock * 2.4, r = (flock ? 55 : 34) + (k % 5) * 1.3
        put.position.set((flock ? -90 : -35) + Math.cos(a) * r, 22 + flock * 8 + ((k * 7) % 5) * 0.6 + Math.sin(time * 0.7 + k) * 0.5, -95 + Math.sin(a) * r)
        put.rotation.set(0, flock ? Math.PI - a : -a, 0)
        put.scale.set(1, Math.sin(time * 7 + k * 1.7) * 2.2, 1)
        put.updateMatrix(); this.birds.setMatrixAt(k, put.matrix)
      }
      this.birds.instanceMatrix.needsUpdate = true
    }
    this.leaves.visible = outdoors && night < 0.6
    if (this.leaves.visible) {
      for (let k = 0; k < LEAVES; k++) {
        const l = this.drop[k]
        l.y -= dt * (0.35 + (k % 4) * 0.08)
        if (l.y < 0 || Math.abs(l.x - me.x) > 15 || Math.abs(l.z - me.z) > 15) { l.x = me.x + spread(30); l.z = me.z + spread(30); l.y = 3 + Math.random() * 4 }
        put.position.set(l.x + Math.sin(time * 1.1 + l.turn) * 0.5, me.y + l.y, l.z + Math.cos(time * 0.8 + l.turn) * 0.4)
        put.rotation.set(time * 1.7 + l.turn, l.turn + time, l.turn)
        put.scale.set(1, 1, 1)
        put.updateMatrix(); this.leaves.setMatrixAt(k, put.matrix)
      }
      this.leaves.instanceMatrix.needsUpdate = true
    }
    this.flies.visible = outdoors && night > 0.6
    if (this.flies.visible) {
      const p = this.flies.geometry.attributes.position as THREE.BufferAttribute
      for (let k = 0; k < FLIES; k++) {
        const f = this.drift[k]
        if (Math.abs(f.x - me.x) > 13 || Math.abs(f.z - me.z) > 13) { f.x = me.x + spread(26); f.z = me.z + spread(26) }
        p.setXYZ(k, f.x + Math.sin(time * 0.6 + f.turn) * 0.8, me.y + f.y + Math.sin(time * 1.4 + f.turn * 3) * 0.3, f.z + Math.cos(time * 0.5 + f.turn * 2) * 0.8)
      }
      p.needsUpdate = true
    }
    this.burstAge += dt
    this.sparks.visible = this.burstAge < 2.6
    if (this.sparks.visible) {
      const p = this.sparks.geometry.attributes.position as THREE.BufferAttribute
      for (let k = 0; k < SPARKS; k++) {
        const v = this.burst[k]
        v.y -= dt * 4.5; v.multiplyScalar(1 - dt * 0.7)
        this.centre.fromBufferAttribute(p, k).addScaledVector(v, dt)
        p.setXYZ(k, this.centre.x, this.centre.y, this.centre.z)
      }
      p.needsUpdate = true
      ;(this.sparks.material as THREE.PointsMaterial).opacity = Math.min(1, (2.6 - this.burstAge) / 0.8)
    }
    this.beamAge += dt
    this.beam.visible = this.beamAge < 2.2
    this.beam.material.opacity = Math.max(0, 0.22 * (1 - this.beamAge / 2.2))
  }
}
