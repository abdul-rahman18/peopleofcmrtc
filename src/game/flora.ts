import * as THREE from 'three'
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Campus } from './campus'
import { canvasTexture } from './materials'
import { ground, heightAt, pitch } from './plan'

export const wind = { value: 0 }
// Canvas textures are black where they are clear, which darkens thin leaves. solid undoes that.
const sway = (mat: THREE.Material, amount: number, solid = false) => {
  mat.customProgramCacheKey = () => `sway${amount}${solid}`
  mat.onBeforeCompile = (s) => {
    // Leaves and blades take the same light from both sides
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
    if (solid) s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb /= max(diffuseColor.a, .12); diffuseColor.a = min(1., diffuseColor.a * 1.2);')
    s.uniforms.wind = wind
    // No two plants are the same green: each takes its own shade from where it stands
    s.vertexShader = 'varying float leafShade;\n' + s.vertexShader
    s.fragmentShader = 'varying float leafShade;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= mix(vec3(.74, .82, .7), vec3(1.2, 1.12, .86), leafShade);`)
    s.vertexShader = 'uniform float wind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 root = instanceMatrix[3].xyz;
      #else
        vec3 root = vec3(0.);
      #endif
      leafShade = fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453);
      float g = max(position.y, 0.) * ${amount.toFixed(4)};
      transformed.x += sin(wind * 1.3 + root.x * .4 + position.y * .6 + position.z) * g;
      transformed.z += cos(wind * 1.05 + root.z * .4 + position.x * .8) * g;`)
  }
}
type Part = { geometry: THREE.BufferGeometry; material: THREE.Material }
type Spot = Campus['trees'][number]
/** Two upright planes crossed, one metre each way and standing on the ground, showing one of the three scanned trees. */
function crossed(tile: number) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []
  for (const turned of [0, 1]) {
    const s = pos.length / 3
    for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { pos.push(turned ? 0 : x, y, turned ? x : 0); nor.push(0, 1, 0); uv.push((tile + x + 0.5) / 3, y) }
    // Both sides as their own triangles, so the back is lit from above too instead of turning dark
    idx.push(s, s + 1, s + 2, s, s + 2, s + 3, s, s + 2, s + 1, s, s + 3, s + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx)
  return g
}
const billboard = (map: THREE.Texture, color = 0xffffff) => new THREE.MeshLambertMaterial({ map, color, alphaTest: 0.3, alphaToCoverage: true })
/** The sun's shadow map covers 70 m each way, so its corners are just inside this. */
const SHADED = 104

function palm(): Part[] {
  const p: number[] = [], n: number[] = [], u: number[] = [], i: number[] = []
  for (let k = 0; k <= 6; k++) for (let s = 0; s <= 8; s++) { const a = (s / 8) * Math.PI * 2, y = (k / 6) * 5.2, r = 0.2 - k * 0.013; p.push(Math.cos(a) * r + Math.sin(k * 0.3) * 0.12, y, Math.sin(a) * r); n.push(Math.cos(a), 0, Math.sin(a)); u.push(s / 8, y); if (k < 6 && s < 8) { const q = k * 9 + s; i.push(q, q + 9, q + 1, q + 1, q + 9, q + 10) } }
  const trunk = new THREE.BufferGeometry()
  trunk.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); trunk.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); trunk.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); trunk.setIndex(i)
  const bark = canvasTexture(64, 256, (c, w, h) => { c.fillStyle = '#8d8071'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 14) { c.fillStyle = `rgba(50,40,30,${0.25 + Math.random() * 0.2})`; c.fillRect(0, y, w, 3) } }, true)
  const leaf = canvasTexture(128, 512, (c, w, h) => {
    const greens = ['#29482a', '#3b5935', '#345533', '#435d33', '#2b4930']
    for (let row = 1; row < 72; row++) {
      const t = row / 72, y = t * h
      const length = w * 0.47 * Math.pow(Math.sin(t * Math.PI), 0.68)
      for (const side of [-1, 1]) {
        const tip = w / 2 + side * length, droop = 14 + 25 * Math.sin(t * Math.PI)
        c.fillStyle = greens[(row * 3 + side + 1) % greens.length]
        c.beginPath()
        c.moveTo(w / 2, y)
        c.quadraticCurveTo(w / 2 + side * length * 0.56, y - 5, tip, y - droop)
        c.quadraticCurveTo(w / 2 + side * length * 0.55, y - 11, w / 2, y - 4)
        c.fill()
      }
    }
    c.strokeStyle = '#596638'; c.lineWidth = 2.5
    c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, h); c.stroke()
  })
  const lp: number[] = [], lu: number[] = [], li: number[] = [], ln: number[] = []
  for (let f = 0; f < 24; f++) {
    const a = f * 2.399, lift = 1.25 - (f / 24) * 1.4, len = 2.7 + ((f * 7) % 5) * 0.12, base = lp.length / 3
    for (let k = 0; k <= 6; k++) {
      const t = k / 6, r = len * t * (0.75 + 0.25 * Math.cos(lift)), y = 5.15 + lift * len * t - 1.55 * t * t * len * 0.62, w = 0.56
      for (const s of [-1, 1]) { lp.push(0.1 + Math.cos(a) * r - Math.sin(a) * s * w, y - 0.13, Math.sin(a) * r + Math.cos(a) * s * w); ln.push(Math.cos(a) * 0.3, 0.95, Math.sin(a) * 0.3); lu.push(s < 0 ? 0 : 1, 1 - t) }
      if (k < 6) { const q = base + k * 2; li.push(q, q + 1, q + 2, q + 1, q + 3, q + 2) }
    }
  }
  const fr = new THREE.BufferGeometry()
  fr.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); fr.setAttribute('normal', new THREE.Float32BufferAttribute(ln, 3)); fr.setAttribute('uv', new THREE.Float32BufferAttribute(lu, 2)); fr.setIndex(li)
  return [{ geometry: trunk, material: new THREE.MeshStandardMaterial({ map: bark, roughness: 0.95 }) }, { geometry: fr, material: new THREE.MeshStandardMaterial({ map: leaf, color: 0x809276, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.92, envMapIntensity: 0.4 }) }]
}

export class Flora {
  group = new THREE.Group()
  private sets: { spots: Spot[]; at: THREE.Matrix4[]; round: THREE.Sphere[]; group: number[]; seen: boolean[]; meshes: THREE.InstancedMesh[][] }[] = []
  private last = new THREE.Vector3(1e6, 0, 0)
  /** light draws fewer shadows and drops far bushes, for built-in graphics. */
  constructor(private trees: Spot[], private light = false) {}
  async load(loader: GLTFLoader, base: string) {
    const read = async (name: string): Promise<Part[]> => {
      const g = await loader.loadAsync(`${base}props/${name}.glb`), out: Part[] = []
      g.scene.updateMatrixWorld(true)
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        const mat = m.material as THREE.MeshStandardMaterial
        mat.metalness = 0; mat.roughness = 1
        if (mat.name === 'leaf') { mat.alphaTest = 0.45; mat.side = THREE.DoubleSide; mat.transparent = false; mat.color.setHex(name.startsWith('bush') ? 0xa9c468 : 0xaec26c); mat.envMapIntensity = 0.5 }
        else if (name !== 'campus-palm') mat.color.setHex(0xb8a48e)
        out.push({ geometry: m.geometry.clone().applyMatrix4(m.matrixWorld), material: mat })
      })
      return out
    }
    const kinds = ['tree-a', 'tree-b', 'bush'] as const
    const [parts, palmParts] = await Promise.all([
      Promise.all(kinds.flatMap((k) => [read(k), read(k + '-far')])),
      read('campus-palm').catch(() => palm()),
    ])
    // Pictures rendered from scanned trees of millions of triangles, drawn as a few flat ones
    this.scans = await new THREE.TextureLoader().loadAsync(`${base}tex/trees-far.webp`).catch(() => undefined)
    if (this.scans) { this.scans.colorSpace = THREE.SRGBColorSpace; this.scans.anisotropy = 4 }
    kinds.forEach((kind, q) => this.add(kind, parts[q * 2], parts[q * 2 + 1]))
    this.add('palm', palmParts, palmParts)
    this.grass()
    if (this.scans) this.wild()
  }
  /** Groves far outside the walls: two crossed pictures each of a scanned tree, never walked up to. */
  private wild() {
    const mat = billboard(this.scans!)
    let seed = 97
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    // Clear of the campus, the road outside the gate, the houses and the warehouses
    const taken = (x: number, z: number) => (x > -180 && x < 78 && z > -250 && z < 62) || (z > 36 && z < 58) || (x > 70 && x < 184 && z > -312 && z < -94) || (x > 90 && x < 215 && z > -66 && z < 104)
    const o = new THREE.Object3D(), tint = new THREE.Color(), shapes = [crossed(0), crossed(1), crossed(2)]
    // In eight slices round the campus, so those behind the camera are not drawn
    for (let slice = 0; slice < 8; slice++) {
      const m = new THREE.InstancedMesh(shapes[slice % 3], mat, 220)
      let n = 0
      for (let grove = 0; grove < 90 && n < 220; grove++) {
        const a = ((slice + rnd()) / 8) * Math.PI * 2, r = 1 + rnd() * rnd() * 1.6
        const cx = -51 + Math.cos(a) * 160 * r, cz = -110 + Math.sin(a) * 180 * r
        for (let k = 0; k < 3 + Math.floor(rnd() * 7) && n < 220; k++) {
          const x = cx + (rnd() - 0.5) * 18, z = cz + (rnd() - 0.5) * 18, size = 5 + rnd() * 6
          if (taken(x, z)) continue
          o.position.set(x, heightAt(x, z) - 0.1, z); o.rotation.y = rnd() * 6; o.scale.setScalar(size); o.updateMatrix()
          m.setMatrixAt(n, o.matrix); m.setColorAt(n++, tint.setHSL(0.2 + rnd() * 0.08, 0.18, 0.72 + rnd() * 0.2))
        }
      }
      m.count = n; m.computeBoundingSphere(); this.group.add(m)
    }
  }
  private add(kind: Spot['kind'], near: Part[], far: Part[]) {
    const spots = this.trees.filter((t) => t.kind === kind)
    if (!spots.length) return
    const make = (parts: Part[], shadow: boolean, moves = true) => parts.map((p) => {
      const canvasMap = (p.material as THREE.MeshStandardMaterial).map instanceof THREE.CanvasTexture
      const amount = kind === 'bush' ? 0.02 : 0.006, solid = kind === 'palm' && canvasMap
      if (moves) sway(p.material, amount, solid)
      const m = new THREE.InstancedMesh(p.geometry, p.material, spots.length)
      if (shadow) {
        m.customDepthMaterial = new THREE.MeshDepthMaterial()
        sway(m.customDepthMaterial, amount, solid)
      }
      m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; m.count = 0
      // Plants in view come first in the list, so the picture can stop there while the shadows use all of them
      m.onBeforeRender = () => { m.count = m.userData.seen }
      m.onBeforeShadow = () => { m.count = m.userData.all }
      m.onAfterRender = m.onAfterShadow = () => { m.count = m.userData.all }
      m.userData = { seen: 0, all: 0 }
      this.group.add(m)
      return m
    })
    const o = new THREE.Object3D(), tall = kind === 'bush' ? 1 : 3.4
    const at = spots.map((t) => { o.position.set(t.x, heightAt(t.x, t.z) - 0.04, t.z); o.rotation.y = t.r; o.scale.setScalar(t.s); o.updateMatrix(); return o.matrix.clone() })
    const round = spots.map((t, k) => new THREE.Sphere(new THREE.Vector3(t.x, at[k].elements[13] + tall * t.s, t.z), tall * 1.9 * t.s))
    // Past the reach of the shadows a big tree becomes a flat picture of a scanned one, in a fraction of the triangles
    let flat: THREE.InstancedMesh[] | undefined
    if (this.scans && (kind === 'tree-a' || kind === 'tree-b')) {
      const box = new THREE.Box3()
      for (const p of near) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox!) }
      const scan = kind === 'tree-a' ? { tile: 0, fill: 0.81 } : { tile: 1, fill: 1 }, size = box.max.y / scan.fill
      flat = make([{ geometry: crossed(scan.tile).scale(size, size, size), material: billboard(this.scans, 0xcfdcb0) }], false, false)
    }
    this.sets.push({ spots, at, round, group: spots.map(() => 0), seen: spots.map(() => true), meshes: [make(near, true), near === far ? [] : make(far, true), near === far ? [] : (flat ?? make(far, false))] })
  }
  private grass() {
    const t = canvasTexture(256, 128, (c, w, h) => { for (let k = 0; k < 90; k++) { const x = 8 + Math.random() * (w - 16), l = 34 + Math.random() * 84; c.strokeStyle = ['#6f8f3a', '#86a145', '#58772d', '#a3a758'][k % 4]; c.lineWidth = 2.4; c.beginPath(); c.moveTo(x, h); c.quadraticCurveTo(x + 2, h - l * 0.6, x + (Math.random() - 0.5) * 34, h - l); c.stroke() } })
    const one = new THREE.PlaneGeometry(0.6, 0.22), pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []
    for (const r of [0, Math.PI / 2]) { const g = one.clone().rotateY(r).translate(0, 0.1, 0), s = pos.length / 3; pos.push(...Array.from(g.attributes.position.array)); for (let k = 0; k < 4; k++) nor.push(0, 1, 0); uv.push(...Array.from(g.attributes.uv.array)); idx.push(...Array.from(g.index!.array, (v) => v + s)) }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx)
    const mat = new THREE.MeshStandardMaterial({ map: t, color: 0x7d7650, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 1 })
    sway(mat, 0.16, true)
    const o = new THREE.Object3D(), clear = (x: number, z: number) => Math.hypot(x - pitch.x, z - pitch.z) > 17 && !(z < -120 && x < -26 && x > -118) && !(x > -38 && z < -106)
    // Split by area so the camera only draws the patches in view
    for (let gx = 0; gx < 4; gx++) for (let gz = 0; gz < 4; gz++) {
      const m = new THREE.InstancedMesh(g, mat, 230), w = (ground[1] - ground[0]) / 4, l = (ground[3] - ground[2]) / 4
      let k = 0
      for (let q = 0; q < 2600 && k < 230; q++) {
        const x = ground[0] + (gx + Math.random()) * w, z = ground[2] + (gz + Math.random()) * l, noise = Math.sin(x * 0.13 + 1.7) * Math.cos(z * 0.11) + Math.sin(x * 0.31 - z * 0.23) * 0.5
        if (noise + Math.random() * 0.5 < 0.35 || !clear(x, z)) continue
        o.position.set(x, heightAt(x, z) - 0.02, z); o.rotation.y = Math.random() * 6; o.scale.setScalar(0.5 + Math.random() * 0.75); o.updateMatrix(); m.setMatrixAt(k++, o.matrix)
      }
      m.count = k; m.receiveShadow = true; m.computeBoundingSphere(); this.group.add(m)
    }
  }
  /** Full trees close to the player, light ones beyond, and no shadows where the sun's shadow map doesn't reach. */
  update(focus: THREE.Vector3, reach: number, view?: THREE.Frustum) {
    const moved = this.last.distanceToSquared(focus) >= 16 || reach !== this.reach
    if (moved) { this.last.copy(focus); this.reach = reach }
    for (const s of this.sets) {
      let changed = moved
      if (moved) s.spots.forEach((t, k) => {
        const d = (t.x - focus.x) ** 2 + (t.z - focus.z) ** 2
        const shaded = this.light ? 45 : SHADED
        if (this.light && t.kind === 'bush' && d > 75 * 75) { s.group[k] = 3; return }
        s.group[k] = !s.meshes[1].length || (!t.light && d < reach * reach * (t.kind === 'bush' ? 0.3 : 1)) ? 0 : s.meshes[2].length && d > shaded * shaded ? 2 : 1
      })
      for (let k = 0; k < s.spots.length; k++) { const v = !view || view.intersectsSphere(s.round[k]); if (v !== s.seen[k]) { s.seen[k] = v; changed = true } }
      if (!changed) continue
      s.meshes.forEach((list, g) => {
        let n = 0
        for (const v of [true, false]) {
          for (let k = 0; k < s.spots.length; k++) if (s.group[k] === g && s.seen[k] === v) { for (const m of list) m.setMatrixAt(n, s.at[k]); n++ }
          for (const m of list) m.userData[v ? 'seen' : 'all'] = n
        }
        for (const m of list) { m.count = n; m.instanceMatrix.needsUpdate = true }
      })
    }
  }
  private reach = 0
  private scans?: THREE.Texture
}
