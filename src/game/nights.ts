import * as THREE from 'three'
import type { Lamp } from './campus'
import type { Box } from './kit'
import { canvasTexture, type Materials } from './materials'
import { canteen, DAY_SECONDS, edge, frontD, ground, gym, heightAt, hostel, library, STOREY, wings, type Rect } from './plan'
import { lampsAt, MIDNIGHT } from './sky'
import type { Sound } from './sound'

// Everything that makes the campus glow after 6 PM, and the crackers at midnight.
// None of it adds a real light: a new light would make every material prepare itself again and cost
// every pixel more. Lamp pools come from one small picture of the campus seen from above.

const LIT = { glow: { value: 0 }, map: { value: null as THREE.Texture | null } }
const AREA: Rect = [edge[0] - 4, edge[1] + 4, edge[2] - 4, 6]
const n = (v: number) => v.toFixed(2)

/** Lets a material catch lamp pools, and uplights on the fronts of the buildings. */
function catchLight(m: THREE.Material) {
  const before = m.onBeforeCompile, key = before.toString()
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r)
    s.uniforms.lampGlow = LIT.glow; s.uniforms.lampMap = LIT.map
    s.vertexShader = 'varying vec3 vLampAt; varying vec3 vLampN;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vLampAt = (modelMatrix * vec4(transformed, 1.)).xyz; vLampN = mat3(modelMatrix) * normal;')
    s.fragmentShader = `uniform float lampGlow; uniform sampler2D lampMap; varying vec3 vLampAt; varying vec3 vLampN;
      float scallop(float a, float y){ float c = abs(fract(a) - .5) * 2.; return exp(-max(y, 0.) / 5.5) * (.3 + .9 * pow(c, 1.6 + max(y, 0.) * .12)); }
      ` + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (lampGlow > 0.) {
        vec3 at = vLampAt, face = normalize(vLampN);
        vec3 lit = texture2D(lampMap, vec2((at.x - ${n(AREA[0])}) / ${n(AREA[1] - AREA[0])}, (at.z - ${n(AREA[2])}) / ${n(AREA[3] - AREA[2])})).rgb;
        lit *= lit * 1.5 * exp(-max(at.y, 0.) / 2.6) * (.4 + .6 * max(face.y, 0.));
        float wash = 0.;
        if (face.x < -.4 && at.x > 11.3 && at.x < 15.36 && at.z < ${n(wings[0].rect[3])} && at.z > ${n(wings[2].rect[2])}) wash = scallop((at.z > -49. ? at.z + 6. : at.z + 50.) / 4.2, at.y);
        else if (face.z > .4 && at.z > ${n(frontD - 0.1)} && at.z < -153.9 && at.x > ${n(gym[0])} && at.x < ${n(library[1])}) wash = scallop(at.x / 4.6, at.y - .7) * .8;
        else if (face.z > .4 && at.z > -6.3 && at.z < -4. && at.x > 15. && at.x < 61.) wash = scallop((at.x - 15.) / 4.6, at.y) * .8;
        totalEmissiveRadiance += diffuseColor.rgb * lampGlow * (lit + vec3(1., .7, .4) * wash * .62);
      }`)
  }
  m.customProgramCacheKey = () => 'lamplit ' + key
}

/** The college's flower, letters and motto, drawn again as shapes because the website only has a tiny picture. */
function drawLogo(c: CanvasRenderingContext2D, W: number, night: boolean) {
  const s = W / 1008
  c.setTransform(s, 0, 0, s, 0, 0)
  const petal = (x0: number, y0: number, x1: number, y1: number, wide: number, color: string) => {
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, l = Math.hypot(x1 - x0, y1 - y0), px = (-(y1 - y0) / l) * wide, py = ((x1 - x0) / l) * wide
    c.fillStyle = color; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(mx + px, my + py, x1, y1); c.quadraticCurveTo(mx - px, my - py, x0, y0); c.fill()
  }
  const orange = night ? '#ff7a14' : '#f58220', green = night ? '#7fd62a' : '#8cc63f', ink = night ? '#dff1ff' : '#123a55'
  petal(288, 98, 424, 268, 74, green); petal(640, 98, 508, 268, 74, green)
  petal(466, 36, 466, 282, 108, orange); petal(190, 274, 434, 306, 104, orange); petal(738, 274, 496, 306, 104, orange)
  c.fillStyle = green; c.beginPath(); c.arc(466, 356, 36, 0, 7); c.fill()
  c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'alphabetic'
  const line = (text: string, y: number, size: number, wide: number, font: string) => { c.save(); c.font = `${font.startsWith('B') ? 600 : 700} ${size}px ${font}`; c.translate(488, y); c.scale(wide / c.measureText(text).width, 1); c.fillText(text, 0, 0); c.restore() }
  line('CMR', 556, 268, 620, 'Georgia, "Times New Roman", serif')
  line('GROUP OF INSTITUTIONS', 648, 78, 970, 'Georgia, "Times New Roman", serif')
  c.fillRect(6, 672, 970, 6)
  line('EXPLORE TO INVENT', 742, 50, 612, 'Barlow, Arial, sans-serif')
}

type Shell = { at: THREE.Vector3; burst: number; color: THREE.Color; crackle: boolean }
const RISE = 1.6
/** Seconds the show lasts, from midnight on the campus clock. */
export const SHOW = 50
/** Seconds from this campus day's midnight: below 0 before it, above 0 after it. */
export function sinceMidnight(serverMs: number) {
  return ((serverMs / 1000) % DAY_SECONDS) - MIDNIGHT * DAY_SECONDS
}

/** The whole show is worked out once from a fixed seed, so every player sees the same sparks at the same moment. */
export function planShow() {
  let seed = 20261228
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const tones = ['#ff5a3c', '#ffb52e', '#5fd0ff', '#7dff7a', '#d987ff', '#ff6fae', '#fff0c0'].map((c) => new THREE.Color(c))
  const orange = new THREE.Color('#ff8a1e'), green = new THREE.Color('#8cff3a'), gold = new THREE.Color('#ffc46a')
  const shells: Shell[] = [], sparks: number[][] = []
  const dir = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3()
  const spark = (at: THREE.Vector3, v: THREE.Vector3, start: number, life: number, kind: number, lag: number, c: THREE.Color, size: number) => sparks.push([at.x, at.y, at.z, v.x, v.y, v.z, start, life, kind, lag, c.r, c.g, c.b, size])
  const ball = () => { const y = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - y * y); return dir.set(Math.cos(a) * r, y, Math.sin(a) * r) }
  // Never closer than half a second, so the sky glows instead of flashing
  const bursts: number[] = []
  for (let t = 1.8; t < 37; t += 1.15 + rnd() * 0.5) bursts.push(t)
  for (let t = 39; t < 44.5; t += 0.55) bursts.push(t)
  bursts.forEach((burst, k) => {
    const last = burst > 38, kind = last ? (k % 3 === 0 ? 2 : k % 3 === 1 ? 0 : 3) : [0, 1, 0, 2, 4, 0, 3][k % 7]
    const at = new THREE.Vector3(-94 + (rnd() - 0.5) * 30, 34 + rnd() * 22, -80 + (last ? ((k * 37) % 100) - 50 : (rnd() - 0.5) * 84))
    const color = kind === 2 ? gold : tones[Math.floor(rnd() * tones.length)], other = tones[Math.floor(rnd() * tones.length)]
    shells.push({ at, burst, color, crackle: kind === 3 })
    // The rocket on its way up
    const base = new THREE.Vector3(at.x + (rnd() - 0.5) * 14, -1.5, at.z + (rnd() - 0.5) * 10).sub(at)
    for (let q = 0; q < 26; q++) spark(at, base, burst - RISE, RISE, 1, q * 0.016 + rnd() * 0.01, gold, 0.42)
    const tail = (v: THREE.Vector3, life: number, k2: number, c: THREE.Color, size: number, dots: number, gap: number) => { for (let q = 0; q < dots; q++) spark(at, v, burst, life, k2, q * gap, c, size * 1.75 * (1 - (q / dots) * 0.6)) }
    // A soft bloom of colour at the heart, rising and fading gently
    spark(at, new THREE.Vector3(), burst, 0.9, 0, 0, color.clone().multiplyScalar(0.22), 16)
    if (kind === 4) {
      // A flower in the college's colours, turned towards the blocks
      side.set(0, 0, 1); up.set(0, 1, 0)
      for (let p = 0; p < 5; p++) for (let q = 0; q < 26; q++) {
        const mid = [0, -0.62, 0.62, -1.38, 1.38][p], w = (q / 26) * Math.PI * 2, r = 0.62 + Math.cos(w) * 0.38, a = mid + Math.sin(w) * 0.2
        const v = new THREE.Vector3().addScaledVector(side, Math.sin(a) * r * 34).addScaledVector(up, Math.cos(a) * r * 34)
        tail(v, 2.7, 0, p === 1 || p === 2 ? green : orange, 0.9, 6, 0.035)
      }
    } else if (kind === 1) {
      const tilt = rnd() * 1.2, spin = rnd() * 3
      for (let q = 0; q < 64; q++) { const a = (q / 64) * Math.PI * 2; tail(new THREE.Vector3(Math.cos(a) * 30, 0, Math.sin(a) * 30).applyEuler(new THREE.Euler(tilt, spin, 0.5)), 2.2, 0, color, 0.8, 5, 0.04) }
      for (let q = 0; q < 50; q++) tail(ball().clone().multiplyScalar(13), 2, 0, other, 0.75, 3, 0.04)
    } else {
      const rays = kind === 2 ? 70 : 96, speed = kind === 2 ? 25 : 27 + rnd() * 9
      for (let q = 0; q < rays; q++) {
        const v = ball().clone().multiplyScalar(speed * (0.86 + rnd() * 0.16))
        if (kind === 2) tail(v, 4.2, 2, gold, 0.75, 9, 0.075)
        else tail(v, kind === 3 ? 2.9 : 2.4, kind === 3 ? 3 : 0, q % 3 ? color : other, 0.85, 8, 0.035)
      }
    }
  })
  // Anars, the cone-shaped fountains, in a row across the ground
  for (let k = 0; k < 7; k++) {
    const at = new THREE.Vector3(-100, 0, -113 + k * 11); at.y = heightAt(at.x, at.z) + 0.25
    for (let q = 0; q < 170; q++) { const a = rnd() * 6.283, r = Math.pow(rnd(), 1.4) * 2.1; spark(at, new THREE.Vector3(Math.cos(a) * r, 9.5 + rnd() * 3.5, Math.sin(a) * r), 0.4 + Math.abs(k - 3) * 0.5, 41 - Math.abs(k - 3), 4, rnd() * 1.9, k % 2 ? gold : tones[6], 0.42) }
  }
  // Mixed order, so phones can draw the first half and still see every cracker
  for (let k = sparks.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); const s = sparks[k]; sparks[k] = sparks[j]; sparks[j] = s }
  return { shells, sparks }
}

export class Nights {
  group = new THREE.Group()
  private parts: THREE.MeshStandardMaterial[] = []
  private signs: THREE.MeshStandardMaterial[] = []
  private halo!: THREE.MeshBasicMaterial
  private strip = new THREE.MeshStandardMaterial({ color: 0xf4efe6, emissive: 0xffc98a, emissiveIntensity: 0 })
  private bulbs!: THREE.ShaderMaterial
  private show!: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private shells: Shell[] = []
  private cue = NaN
  private tint = new THREE.Color()

  constructor(private mats: Materials, ground: THREE.Material, campus: THREE.Object3D, lamps: Lamp[], boxes: Box[], lite: boolean) {
    campus.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.userData?.afterDark) this.signs.push(m) })
    for (const k of ['white', 'pale', 'grey', 'steelblue', 'teal', 'cream', 'redbrown', 'boundary', 'drive', 'concrete', 'brick', 'steps', 'grass', 'soil', 'trim']) if (mats[k]) catchLight(mats[k])
    catchLight(ground)
    const street = lamps.filter((l) => !l.always)
    const masts = this.masts(boxes)
    LIT.map.value = this.pools(street, masts)
    this.glowDots(street, masts)
    this.strips()
    this.logo()
    this.fireworks(lite)
  }

  /** Tall floodlights at the corners of the ground, so cricket and football work after dark. Their place is a GUESS. */
  private masts(boxes: Box[]) {
    const spots: [number, number][] = [[-134, -34], [-134, -128], [-27, -30], [-27, -112]], H = 13
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.2, H, 10), this.mats.steel, 4), head = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 0.9, 0.16), this.mats.dark, 4), face = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.2, 0.7), this.mats.lamp, 4)
    const o = new THREE.Object3D(), mid = new THREE.Vector3((ground[0] + ground[1]) / 2, -2, (ground[2] + ground[3]) / 2)
    const out = spots.map(([x, z], k) => {
      const y = heightAt(x, z)
      o.rotation.set(0, 0, 0); o.position.set(x, y + H / 2, z); o.updateMatrix(); pole.setMatrixAt(k, o.matrix)
      o.position.set(x, y + H, z); o.lookAt(mid); o.updateMatrix(); head.setMatrixAt(k, o.matrix); o.translateZ(0.1); o.updateMatrix(); face.setMatrixAt(k, o.matrix)
      boxes.push({ x0: x - 0.22, x1: x + 0.22, y0: y - 1, y1: y + H, z0: z - 0.22, z1: z + 0.22 })
      return new THREE.Vector3(x, y + H, z).addScaledVector(mid.clone().sub(o.position).normalize(), 0.4)
    })
    pole.castShadow = true
    for (const m of [pole, head, face]) { m.frustumCulled = false; this.group.add(m) }
    return out
  }

  /** The picture of the campus from above, with a soft pool under every lamp. */
  private pools(street: Lamp[], masts: THREE.Vector3[]) {
    const S = 512, [x0, x1, z0, z1] = AREA, u = (x: number) => ((x - x0) / (x1 - x0)) * S, v = (z: number) => ((z - z0) / (z1 - z0)) * S
    const t = canvasTexture(S, S, (c) => {
      c.fillStyle = '#000'; c.fillRect(0, 0, S, S); c.globalCompositeOperation = 'lighter'
      const pool = (x: number, z: number, r: number, rgb: string, a: number) => {
        const R = (r / (x1 - x0)) * S, g = c.createRadialGradient(u(x), v(z), 0, u(x), v(z), R)
        for (const [q, k] of [[0, 1], [0.25, 0.8], [0.5, 0.45], [0.75, 0.15], [1, 0]]) g.addColorStop(q, `rgba(${rgb},${a * k})`)
        c.fillStyle = g; c.fillRect(u(x) - R, v(z) - R, R * 2, R * 2)
      }
      for (const l of street) pool(l.x, l.z, l.power > 100 ? 17 : l.power < 20 ? 9 : 13, '255,205,140', l.power < 20 ? 0.6 : 0.85)
      // The light reaches across the ground from each mast
      for (const m of masts) { const dx = -81 - m.x, dz = -80 - m.z; pool(m.x + dx * 0.25, m.z + dz * 0.25, 34, '225,235,255', 0.5); pool(m.x + dx * 0.6, m.z + dz * 0.6, 44, '225,235,255', 0.32) }
      // No lamp shines through a wall
      c.globalCompositeOperation = 'source-over'; c.fillStyle = '#000'
      for (const [a, b, d, e] of [...wings.map((w) => [w.rect[0] + 0.5, w.rect[1], w.rect[2], w.rect[3]]), library, gym, canteen, hostel]) c.fillRect(u(a), v(d), u(b) - u(a), v(e) - v(d))
    })
    t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.anisotropy = 1; t.userData.keep = true
    return t
  }

  /** A soft glow round every bulb, all drawn at once. */
  private glowDots(street: Lamp[], masts: THREE.Vector3[]) {
    const at: number[] = [], size: number[] = []
    for (const l of street) if (l.power >= 50 && l.power < 100) { at.push(Math.abs(l.x + 7.4) < 0.01 ? -8 : l.x, l.y - 0.4, Math.abs(l.x + 7.4) < 0.01 ? l.z : l.z - 0.6); size.push(2.6) } else if (l.power > 100) { at.push(l.x - 4.8, l.y + 1.25, l.z); size.push(4) }
    for (const m of masts) { at.push(m.x, m.y, m.z); size.push(8) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('size', new THREE.Float32BufferAttribute(size, 1))
    this.bulbs = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { glow: LIT.glow, tall: { value: 600 } },
      vertexShader: 'attribute float size; uniform float tall; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = min(size * tall * projectionMatrix[1][1] * .5 / max(-p.z, .5), 220.); }',
      fragmentShader: 'uniform float glow; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = pow(max(1. - d, 0.), 2.6) * .55 + (1. - smoothstep(.05, .16, d)) * .7; gl_FragColor = vec4(vec3(1., .78, .5) * a * glow, 1.); }',
    })
    const p = new THREE.Points(g, this.bulbs); p.frustumCulled = false; p.renderOrder = 3; this.group.add(p)
  }

  /** Warm light lines along the roof edges, the Block B portal and the library's centre panel. */
  private strips() {
    const at: [number, number, number, number, number, number][] = []
    const add = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => at.push([x0, x1, y0, y1, z0, z1])
    const H = STOREY * 5, zb = (wings[1].rect[2] + wings[1].rect[3]) / 2
    for (const w of wings) add(14.32, 14.4, H - 0.42, H - 0.34, w.rect[2] + 0.4, w.rect[3] - 0.4)
    for (const s of [-1, 1]) add(14.02, 14.09, 6, 15.6, zb + s * 5.66 - 0.04, zb + s * 5.66 + 0.04)
    add(13.68, 13.75, 15.74, 15.82, zb - 5.85, zb + 5.85)
    const zd = frontD + 1.95
    for (const x of [-57.05, -44.95]) add(x - 0.04, x + 0.04, 9, 16.3, zd, zd + 0.06)
    add(-57.05, -44.95, 16.3, 16.38, zd, zd + 0.06)
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.strip, at.length), o = new THREE.Object3D()
    at.forEach(([a, b, c, d, e, f], k) => { o.position.set((a + b) / 2, (c + d) / 2, (e + f) / 2); o.scale.set(b - a, d - c, f - e); o.updateMatrix(); m.setMatrixAt(k, o.matrix) })
    m.frustumCulled = false; this.group.add(m)
  }

  /** The CMR logo, over Block B and over the main gate. Both places are GUESSES. */
  private logo() {
    const W = 1024, H = 800, map = canvasTexture(W, H, (c, w) => drawLogo(c, w, false)), glow = canvasTexture(W, H, (c, w) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, H); drawLogo(c, w, true) })
    const cuts = [0, 0.49, 0.71, 1]
    // Flower, then letters, then the lines below, so they can light one after another
    const slices = cuts.slice(1).map((b, k) => {
      const a = cuts[k], g = new THREE.PlaneGeometry(1.28, b - a).translate(0, 1 - (a + b) / 2, 0), uv = g.attributes.uv
      for (let i = 0; i < 4; i++) uv.setY(i, uv.getY(i) ? 1 - a : 1 - b)
      const m = new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 0, alphaTest: 0.4, roughness: 0.45 })
      this.parts.push(m)
      return new THREE.Mesh(g, m)
    })
    this.halo = new THREE.MeshBasicMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false,
      map: canvasTexture(128, 100, (c, w, h) => {
        c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'lighter'
        for (const [x, y, r, rgb] of [[0.46, 0.38, 0.42, '255,120,40'], [0.5, 0.62, 0.46, '110,170,255']] as const) { const g = c.createRadialGradient(x * w, y * h, 0, x * w, y * h, r * w); g.addColorStop(0, `rgba(${rgb},.55)`); g.addColorStop(0.5, `rgba(${rgb},.18)`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.fillRect(0, 0, w, h) }
      }),
    })
    const air = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.8).translate(0, 0.5, -0.06), this.halo)
    const place = (x: number, y: number, z: number, ry: number, size: number, light: boolean) => {
      const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; g.scale.setScalar(size)
      for (const s of slices) { const m = s.clone(); m.castShadow = light; g.add(m) }
      if (light) g.add(air.clone())
      this.group.add(g)
    }
    const steel = this.mats.charcoal, bar = (w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), steel); b.position.set(x, y, z); b.rotation.z = tilt; b.castShadow = true; this.group.add(b) }
    place(14.7, 18.3, -71, -Math.PI / 2, 7.4, true)
    for (const z of [-74.4, -71, -67.6]) { bar(0.12, 7, 0.12, 14.95, 21, z); bar(0.1, 6, 0.1, 16.5, 20.4, z, 0.56) }
    for (const y of [18.6, 21.2, 23.6]) bar(0.1, 0.1, 8.6, 14.88, y, -71)
    for (const s of [0, Math.PI]) place(0, 6.5, s ? -0.09 : 0.09, s, 2.5, false)
    for (const x of [-1.2, 1.2]) bar(0.08, 1.6, 0.08, x, 7, 0)
    bar(2.9, 0.07, 0.07, 0, 7.6, 0); bar(2.9, 0.07, 0.07, 0, 6.72, 0)
  }

  private fireworks(lite: boolean) {
    const { shells, sparks } = planShow(); this.shells = shells
    const g = new THREE.BufferGeometry(), pick = (name: string, from: number, size: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(sparks.flatMap((s) => s.slice(from, from + size)), size))
    pick('position', 0, 3); pick('push', 3, 3); pick('when', 6, 4); pick('tone', 10, 4)
    if (lite) g.setDrawRange(0, Math.floor(sparks.length / 2))
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time: { value: -1 }, tall: { value: 600 }, bold: { value: lite ? 1.25 : 1 } },
      vertexShader: `attribute vec3 push; attribute vec4 when, tone; uniform float time, tall, bold; varying vec3 vC;
        float h(float a){ return fract(sin(a * 91.7) * 43758.5); }
        void main(){
          float kind = when.z, t = time - when.x - (kind > 3.5 ? 0. : when.w), life = when.y, q = t / life, a = 0.; vec3 p = position;
          if (t > 0. && q < 1.) {
            if (kind > 3.5) { float age = mod(t + when.w, 1.9); p += push * age - vec3(0., 4.6 * age * age, 0.); a = (1. - age / 1.9) * min(1., t * .7) * (1. - smoothstep(.94, 1., q)) * step(0., p.y - position.y + .2); }
            else if (kind > .5 && kind < 1.5) { float u = 1. - (1. - q) * (1. - q); p = position + push * (1. - u); a = (1. - when.w / .45) * .8; }
            else {
              float drag = kind > 1.5 && kind < 2.5 ? 1.5 : 2.1, fall = kind > 1.5 && kind < 2.5 ? 2.6 : 1.7;
              p += push * (1. - exp(-drag * t)) / drag * 1.25; p.y -= .5 * fall * t * t;
              a = pow(1. - q, 1.3) * smoothstep(0., .06, t);
              if (kind > 2.5) a *= q < .45 ? 1. : .35 + 1.3 * smoothstep(.55, .95, sin(time * (7. + 6. * h(push.x)) + push.y * 40.));
            }
          }
          vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = a > 0. ? projectionMatrix * v : vec4(2., 2., 2., 1.);
          float s = tone.w * bold * tall * projectionMatrix[1][1] * .5 / max(-v.z, 1.);
          // Sparks far away stay at least a dot, only dimmer
          gl_PointSize = clamp(s, 2.4, 200.); vC = mix(tone.rgb, vec3(1., .95, .85), (1. - smoothstep(0., .22, q)) * .7) * a * min(1., .45 + s * .25);
        }`,
      fragmentShader: 'varying vec3 vC; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * 1.45 * (pow(max(1. - d, 0.), 1.5) + (1. - smoothstep(.1, .45, d)) * .6), 1.); }',
    })
    this.show = new THREE.Points(g, m); this.show.frustumCulled = false; this.show.renderOrder = 4; this.show.visible = false
    this.group.add(this.show)
  }

  /** hour drives the lamps and the logo; serverMs drives the show. With quiet, the show stays off, as on the title screen. */
  frame(serverMs: number, hour: number, eye: THREE.Vector3, tall: number, fill: THREE.HemisphereLight, quiet: boolean, sound?: Sound, indoors = false) {
    const glow = (LIT.glow.value = lampsAt(hour))
    this.strip.emissiveIntensity = glow * 1.6
    for (const m of this.signs) m.emissiveIntensity = glow * 0.9
    this.mats.blueglass.emissive.setHex(0x2f8fa8); this.mats.blueglass.emissiveIntensity = glow * 0.42
    this.mats.darkglass.emissive.setHex(0xffc27a); this.mats.darkglass.emissiveIntensity = glow * 0.3
    // The logo comes on right at 6 PM: flower, letters, then the lines below, about three seconds in all
    const evening = hour >= 12
    this.parts.forEach((m, k) => { m.emissiveIntensity = evening ? THREE.MathUtils.smoothstep(hour, 18 + k * 0.025, 18.03 + k * 0.025) * 1.35 : glow * 1.35 })
    this.halo.opacity = this.parts[1].emissiveIntensity * 0.4
    this.bulbs.uniforms.tall.value = tall
    const t = quiet ? -99 : sinceMidnight(serverMs), on = t > 0 && t < SHOW
    this.show.visible = on
    if (on) {
      this.show.material.uniforms.time.value = t; this.show.material.uniforms.tall.value = tall
      // The campus takes on a little of each cracker's colour, rising and fading softly
      let sum = 0; this.tint.setRGB(0, 0, 0)
      for (const s of this.shells) { const d = t - s.burst; if (d > 0 && d < 2.4) { const e = Math.min(1, d / 0.35) * (1 - d / 2.4) ** 2; sum += e; this.tint.r += s.color.r * e; this.tint.g += s.color.g * e; this.tint.b += s.color.b * e } }
      if (sum > 0.001) { const e = Math.min(1, sum) * 0.55; this.tint.multiplyScalar(1 / sum); fill.color.lerp(this.tint, e * 0.6); fill.intensity += e }
    }
    if (sound && on && t > this.cue && t - this.cue < 1)
      for (const s of this.shells) {
        const far = s.at.distanceTo(eye), late = far / 343, loud = (indoors ? 0.3 : 1) * Math.min(1, 90 / far), hits = (at: number) => at > this.cue && at <= t
        if (hits(s.burst - RISE + late)) sound.rocket(loud)
        if (hits(s.burst + late)) sound.cracker(loud, s.crackle)
      }
    this.cue = t
  }
}
