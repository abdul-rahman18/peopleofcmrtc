import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

/** What a player can change about their character. Colours are '#rrggbb', or null for the character's own. */
export type Look = {
  model?: string
  top?: string | null; bottom?: string | null; shoes?: string | null; hair?: string | null; skin?: string | null; accent?: string | null
  glasses?: string | null; cap?: string | null; bag?: string | null; pattern?: string | null; card?: string | null
}
export const colours = {
  top: ['#f4f4f2', '#1c1e22', '#7d838c', '#b3202c', '#e2673a', '#e8b62c', '#2f7d4f', '#1f8a8c', '#2f66c4', '#1f2f63', '#6a3fa0', '#d76a96', '#6b4a32', '#d9c7a3'],
  bottom: ['#1a1c20', '#2b3a55', '#4a6a94', '#8fa9c4', '#6d7178', '#c9b38a', '#7a5a3c', '#4d5a3a', '#6b2028', '#ececea'],
  shoes: ['#f2f2f0', '#17181b', '#6b4329', '#b3202c', '#2f66c4', '#2f7d4f', '#e8b62c', '#8b8f96'],
  hair: ['#0f0d0c', '#2a1a12', '#4a2c1a', '#7a4a26', '#a86f3a', '#8a2f22', '#5b5d63', '#2b3f7a', '#6a2f6e'],
  skin: ['#f0c8a4', '#dba97e', '#c68a5c', '#a86d43', '#875334', '#643b26', '#452818'],
  accent: ['#17181b', '#f2f2f0', '#b3202c', '#2f66c4', '#2f7d4f', '#e8b62c', '#6a3fa0', '#e2673a', '#d76a96', '#6b7078'],
} as const
export const styles = {
  glasses: [['none', 'None'], ['round', 'Round'], ['square', 'Square'], ['sun', 'Sunglasses']],
  cap: [['none', 'None'], ['cap', 'Cap'], ['beanie', 'Beanie']],
  bag: [['none', 'None'], ['backpack', 'Backpack'], ['sling', 'Sling bag']],
  pattern: [['none', 'Plain'], ['stripes', 'Stripes'], ['checks', 'Checks']],
  card: [['none', 'None'], ['card', 'College ID']],
} as const
export type Part = keyof typeof colours
export type Style = keyof typeof styles
const HEX = /^#[0-9a-f]{6}$/i
/** Keeps only what this version can draw, whatever the server or another player sent. */
export function tidyLook(from: unknown): Look {
  const o = (from ?? {}) as Record<string, unknown>, out: Record<string, string | null> = {}
  for (const k of Object.keys(colours)) out[k] = typeof o[k] === 'string' && HEX.test(o[k] as string) ? (o[k] as string).toLowerCase() : null
  for (const [k, list] of Object.entries(styles)) out[k] = list.some((s) => s[0] === o[k]) ? (o[k] as string) : 'none'
  return { ...out, model: typeof o.model === 'string' ? o.model : undefined }
}
export const sameLook = (a: unknown, b: unknown) => JSON.stringify(tidyLook(a)) === JSON.stringify(tidyLook(b))

/** Average brightness of each part in the original textures, and the average skin colour of the face and hands. */
const AVERAGE: Record<string, { top: number; bottom: number; shoes: number; hair: number; skin: number[]; hands: number[] }> = {
  arjun: { top: 0.3148, bottom: 0.0207, shoes: 0.016, hair: 0.0449, skin: [0.5543, 0.2596, 0.1503], hands: [0.5017, 0.2394, 0.1572] },
  dev: { top: 0.0519, bottom: 0.1459, shoes: 0.3884, hair: 0.0076, skin: [0.1394, 0.0585, 0.031], hands: [0.2465, 0.1135, 0.0681] },
  kabir: { top: 0.1402, bottom: 0.0364, shoes: 0.2542, hair: 0.0084, skin: [0.2543, 0.1078, 0.0418], hands: [0.3505, 0.1546, 0.0805] },
  rahul: { top: 0.0218, bottom: 0.0231, shoes: 0.1765, hair: 0.023, skin: [0.5092, 0.2452, 0.1773], hands: [0.5154, 0.2263, 0.1466] },
  ananya: { top: 0.1986, bottom: 0.073, shoes: 0.0219, hair: 0.2019, skin: [0.5793, 0.2963, 0.1792], hands: [0.6676, 0.365, 0.2571] },
  meera: { top: 0.0718, bottom: 0.0129, shoes: 0.0319, hair: 0.0113, skin: [0.4143, 0.184, 0.1146], hands: [0.6184, 0.3236, 0.2275] },
  sana: { top: 0.1809, bottom: 0.0167, shoes: 0.0267, hair: 0.033, skin: [0.5211, 0.2481, 0.1364], hands: [0.6027, 0.3069, 0.1867] },
  priya: { top: 0.0651, bottom: 0.0224, shoes: 0.0159, hair: 0.0635, skin: [0.5447, 0.2478, 0.1444], hands: [0.6269, 0.3274, 0.2238] },
}

const HEAD = '#include <common>\nuniform sampler2D parts; uniform vec3 tint[4]; uniform vec4 worn; uniform vec4 usual; uniform vec3 usualSkin; uniform float pattern; varying vec3 vBind;\nvec3 dye(vec3 c, vec3 t, float u) { return t * clamp(mix(1., dot(c, vec3(.2126, .7152, .0722)) / u, .8), .22, 2.1); }\nvec3 flesh(vec3 c) { vec3 k = tint[3] / usualSkin; float u = dot(usualSkin, vec3(.2126, .7152, .0722)); return mix(c * k, tint[3] * clamp(mix(1., dot(c, vec3(.2126, .7152, .0722)) / u, .7), .2, 1.5), smoothstep(1.1, 1.9, k.g)); }'
const BODY = `
  vec3 pa = texture2D(parts, vec2(vMapUv.x * .5, vMapUv.y)).rgb; float ps = texture2D(parts, vec2(.5 + vMapUv.x * .5, vMapUv.y)).b;
  vec3 c0 = diffuseColor.rgb, c1 = c0;
  c1 = mix(c1, dye(c0, tint[0], usual.x), pa.r * worn.x); c1 = mix(c1, dye(c0, tint[1], usual.y), pa.g * worn.y); c1 = mix(c1, dye(c0, tint[2], usual.z), pa.b * worn.z);
  if (pattern > .5) {
    float s, t = pattern > 1.5 ? smoothstep(.4, .46, abs(fract(vBind.x * 14.) - .5)) : 0.;
    s = pattern > 1.5 ? smoothstep(.4, .46, abs(fract(vBind.z * 14.) - .5)) : smoothstep(.24, .27, abs(fract(vBind.z * 11.) - .5));
    float l = dot(c1, vec3(.2126, .7152, .0722)); vec3 other = l < .16 ? mix(c1 * 3., vec3(.62), .6) : c1 * .3;
    c1 = mix(c1, other, pa.r * (pattern > 1.5 ? .4 * (s + t) : s));
  }
  diffuseColor.rgb = mix(c1, flesh(c0), ps * worn.w);`
const FACE = `
  vec3 pa = texture2D(parts, vec2(.5 + vMapUv.x * .5, vMapUv.y)).rgb; vec3 c0 = diffuseColor.rgb;
  diffuseColor.rgb = mix(mix(c0, dye(c0, tint[0], usual.x), pa.r * worn.x), flesh(c0), pa.g * (1. - pa.r) * worn.w);`
const LOCKS = '\n  diffuseColor.rgb = mix(diffuseColor.rgb, dye(diffuseColor.rgb, tint[0], usual.x), worn.x);'

/** A copy of a character's material in the player's colours. */
export function dyed(from: THREE.MeshStandardMaterial, id: string, look: Look, parts: THREE.Texture) {
  const kind = from.name === 'body' ? 'body' : from.name === 'head' ? 'head' : 'opacity', use = AVERAGE[id], m = from.clone(), was = from.onBeforeCompile
  const own = kind === 'body' ? [look.top, look.bottom, look.shoes, look.skin] : [look.hair, null, null, look.skin]
  const uniforms = {
    parts: { value: parts }, tint: { value: own.map((c) => new THREE.Color(c ?? '#ffffff')) }, worn: { value: new THREE.Vector4(...own.map((c) => (c ? 1 : 0))) },
    usual: { value: kind === 'body' ? new THREE.Vector4(use.top, use.bottom, use.shoes, 1) : new THREE.Vector4(use.hair, 1, 1, 1) },
    usualSkin: { value: new THREE.Vector3(...(kind === 'body' ? use.hands : use.skin)) },
    pattern: { value: look.pattern === 'stripes' ? 1 : look.pattern === 'checks' ? 2 : 0 },
  }
  m.onBeforeCompile = (h, r) => {
    was.call(from, h, r); Object.assign(h.uniforms, uniforms)
    h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;')
    h.fragmentShader = h.fragmentShader.replace('#include <common>', HEAD).replace('#include <map_fragment>', '#include <map_fragment>' + (kind === 'body' ? BODY : kind === 'head' ? FACE : LOCKS))
  }
  m.customProgramCacheKey = () => 'look-' + kind
  return m
}

type Fit = { points: Float32Array; eye: THREE.Vector3; gap: number; face: number; skull: THREE.Box3; chest: { front: number; back: number; low: number }; shoulder: number; neck: number }
const fits = new Map<string, Fit>()
/** Measures the standing character once: x across, y up, z forward. */
function measure(id: string, body: THREE.BufferGeometry, head: THREE.BufferGeometry): Fit {
  const known = fits.get(id)
  if (known) return known
  const each = (g: THREE.BufferGeometry, f: (x: number, y: number, z: number, u: number, v: number) => void) => { const p = g.attributes.position, t = g.attributes.uv; for (let k = 0; k < p.count; k++) f(p.getX(k), p.getZ(k), -p.getY(k), t.getX(k), t.getY(k)) }
  // Eyeballs have their own corner of the texture
  const [u0, u1, v0, v1] = id === 'kabir' ? [0.12, 0.26, 0.63, 0.8] : [0.18, 0.36, 0.84, 1]
  const L = new THREE.Vector3(), R = new THREE.Vector3(); let l = 0, r = 0
  each(head, (x, y, z, u, v) => { if (u > u0 && u < u1 && v > v0 && v < v1) { if (x > 0) { L.add(way.set(x, y, z)); l++ } else { R.add(way.set(x, y, z)); r++ } } })
  L.divideScalar(l || 1); R.divideScalar(r || 1)
  const eye = L.clone().add(R).multiplyScalar(0.5), skull = new THREE.Box3()
  let face = -9
  each(head, (x, y, z) => { if (Math.abs(x) < 0.02 && Math.abs(y - eye.y) < 0.02) face = Math.max(face, z); if (y > eye.y + 0.035) skull.expandByPoint(way.set(x, y, z)) })
  const chest = { front: -9, back: 9, low: -9 }; let shoulder = 0, neck = 0
  each(body, (x, y, z) => {
    if (Math.abs(x) < 0.13 && y > eye.y - 0.45 && y < eye.y - 0.3) { chest.front = Math.max(chest.front, z); chest.back = Math.min(chest.back, z) }
    if (Math.abs(x) < 0.05 && y > eye.y - 0.52 && y < eye.y - 0.4) chest.low = Math.max(chest.low, z)
    if (Math.abs(Math.abs(x) - 0.1) < 0.025) shoulder = Math.max(shoulder, y)
    if (Math.abs(Math.abs(x) - 0.065) < 0.02) neck = Math.max(neck, y)
  })
  const points = new Float32Array(body.attributes.position.count * 3); let n = 0
  each(body, (x, y, z) => { points[n++] = x; points[n++] = y; points[n++] = z })
  const fit = { points, eye, gap: Math.abs(L.x - R.x) / 2, face, skull, chest, shoulder, neck }
  fits.set(id, fit)
  return fit
}
const way = new THREE.Vector3()
/** The furthest the clothes reach near a point: forward, back or up. */
function reach(f: Fit, x: number, y: number, way: 1 | -1) { let best = -9; for (let k = 0; k < f.points.length; k += 3) if (Math.hypot(f.points[k] - x, f.points[k + 1] - y) < 0.032) best = Math.max(best, f.points[k + 2] * way); return best < -8 ? (way > 0 ? f.chest.front : f.chest.back) : best * way }
function over(f: Fit, x: number) { let best = -9, z = 0; for (let k = 0; k < f.points.length; k += 3) if (Math.abs(f.points[k] - x) < 0.02 && f.points[k + 1] > best && f.points[k + 2] < f.chest.front - 0.03) { best = f.points[k + 1]; z = f.points[k + 2] } return { y: best, z } }
/** From the standing frame (y up, z forward) to the model's own (z up, -y forward). */
const LAID = new THREE.Matrix4().makeRotationX(Math.PI / 2)

const mat = (color: THREE.ColorRepresentation, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more })
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o }
const strap = (points: number[][], m: THREE.Material, wide = 0.017) => { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 26, wide, 6); return mesh(g, m) }

/** Glasses, cap, bag and ID card, each with the bone that carries it. */
export function extras(id: string, look: Look, body: THREE.BufferGeometry, head: THREE.BufferGeometry) {
  const out: { bone: 'Head' | 'Spine2'; at: THREE.Object3D }[] = []
  const f = measure(id, body, head), accent = look.accent ?? '#1d2026'
  const add = (bone: 'Head' | 'Spine2', ...list: THREE.Object3D[]) => { const at = new THREE.Group(); at.add(...list); out.push({ bone, at }) }
  if (look.glasses && look.glasses !== 'none') {
    const sun = look.glasses === 'sun', square = look.glasses !== 'round', w = sun ? 0.0275 : 0.0245, h = sun ? 0.021 : square ? 0.0185 : 0.0235, z = f.eye.z + 0.026, frame = mat(sun ? '#0e0f11' : square ? '#1a1b1f' : '#8d744a', 0.35, { metalness: square ? 0 : 0.7 })
    const lens = mat(sun ? '#0b0d10' : '#dfe9f2', 0.08, { transparent: true, opacity: sun ? 0.92 : 0.16, metalness: 0.2 }), bits: THREE.Object3D[] = []
    for (const s of [-1, 1]) {
      const x = s * f.gap, shape = new THREE.CurvePath<THREE.Vector3>(), n = 28, p = Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), e = square ? 0.45 : 1; return new THREE.Vector3(Math.sign(c) * Math.abs(c) ** e * w, Math.sign(q) * Math.abs(q) ** e * h, 0) })
      shape.add(new THREE.CatmullRomCurve3(p, true))
      bits.push(mesh(new THREE.TubeGeometry(shape, 40, square ? 0.0021 : 0.0013, 6, true), frame, x, f.eye.y, z))
      const glass = mesh(new THREE.ShapeGeometry(new THREE.Shape(p.map((q) => new THREE.Vector2(q.x, q.y)))), lens, x, f.eye.y, z); glass.castShadow = false; bits.push(glass)
      bits.push(strap([[s * (f.gap + w), f.eye.y + 0.006, z], [s * (f.gap + w + 0.012), f.eye.y + 0.006, z - 0.02], [s * 0.078, f.eye.y + 0.004, z - 0.1]], frame, 0.0017))
    }
    bits.push(strap([[-(f.gap - w), f.eye.y + 0.003, z], [0, f.eye.y + 0.008, z + 0.003], [f.gap - w, f.eye.y + 0.003, z]], frame, 0.0017))
    add('Head', ...bits)
  }
  if (look.cap && look.cap !== 'none') {
    const s = f.skull, cx = (s.min.x + s.max.x) / 2, cz = (s.min.z + s.max.z) / 2, beanie = look.cap === 'beanie', base = f.eye.y + (beanie ? 0.034 : 0.042), rx = (s.max.x - s.min.x) / 2 + 0.003, rz = (s.max.z - s.min.z) / 2 + 0.004, tall = s.max.y - base + (beanie ? 0.02 : 0.006), cloth = mat(accent, 0.95, { side: THREE.DoubleSide })
    // Straight at the sides and flat on top like cloth over a head. A beanie is ribbed, a cap has six panels
    const dome = new THREE.SphereGeometry(1, beanie ? 96 : 48, 18, 0, Math.PI * 2, 0, Math.PI / 2), p = dome.attributes.position
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k), a = Math.atan2(z, x), out = Math.hypot(x, z) ** 0.8, rib = beanie ? 1 + 0.014 * Math.cos(a * 32) * out : 1 - 0.02 * Math.max(0, 1 - Math.abs(Math.sin(a * 3)) * 9) * Math.min(1, y * 5)
      p.setXYZ(k, Math.cos(a) * out * rib * rx, y ** 0.92 * tall, Math.sin(a) * out * rib * rz)
    }
    dome.computeVertexNormals()
    const hat = mesh(dome, cloth, cx, base, cz)
    if (beanie) {
      const fold = new THREE.CylinderGeometry(1, 1, 0.042, 96, 3, true), q = fold.attributes.position
      for (let k = 0; k < q.count; k++) { const a = Math.atan2(q.getZ(k), q.getX(k)), o = 1.035 + 0.014 * Math.cos(a * 32) + (Math.abs(q.getY(k)) < 0.01 ? 0.02 : 0); q.setXYZ(k, Math.cos(a) * rx * o, q.getY(k), Math.sin(a) * rz * o) }
      fold.computeVertexNormals(); add('Head', hat, mesh(fold, cloth, cx, base + 0.015, cz))
    } else {
      const w = rx * 0.86, peak = new THREE.PlaneGeometry(1, 1, 20, 8), q = peak.attributes.position
      for (let k = 0; k < q.count; k++) { const u = q.getX(k) * 2, v = q.getY(k) + 0.5, edge = Math.sqrt(1 - Math.min(1, u * u * 0.97)); q.setXYZ(k, u * w, -0.016 * v - 0.022 * u * u, rz * (0.985 * Math.sqrt(1 - Math.min(0.99, (u * w / rx) ** 2)) - 0.03) + v * 0.072 * Math.sqrt(edge)) }
      peak.computeVertexNormals(); add('Head', hat, mesh(peak, cloth, cx, base + 0.008, cz), mesh(new THREE.SphereGeometry(0.007, 10, 8), cloth, cx, base + tall, cz))
    }
  }
  const top = f.shoulder, front = f.chest.front, back = f.chest.back
  const hug = (x: number, y: number, way: 1 | -1, gap = 0.008) => [x, y, reach(f, x, y, way) + way * gap]
  const crest = (x: number, gap = 0.006) => { const o = over(f, x); return [x, o.y + gap, o.z] }
  if (look.bag === 'backpack') {
    const cloth = mat(accent, 0.9), dark = mat(new THREE.Color(accent).lerp(new THREE.Color('#15171a'), 0.6), 0.9), z = back - 0.068
    const bits: THREE.Object3D[] = [mesh(new RoundedBoxGeometry(0.28, 0.4, 0.13, 3, 0.05), cloth, 0, top - 0.25, z), mesh(new RoundedBoxGeometry(0.22, 0.19, 0.05, 3, 0.022), cloth, 0, top - 0.33, z - 0.07), mesh(new RoundedBoxGeometry(0.2, 0.008, 0.006, 1, 0.002), dark, 0, top - 0.262, z - 0.094), strap([[-0.03, top - 0.07, z + 0.02], [0, top - 0.03, z + 0.02], [0.03, top - 0.07, z + 0.02]], dark, 0.006)]
    for (const s of [-1, 1]) { const side = reach(f, s * 0.13, top - 0.3, 1); bits.push(strap([[s * 0.085, top - 0.1, back], crest(s * 0.105, 0.004), hug(s * 0.115, top - 0.07, 1), hug(s * 0.125, top - 0.15, 1), hug(s * 0.135, top - 0.23, 1), [s * 0.165, top - 0.32, (side + back) / 2], [s * 0.11, top - 0.4, back]], dark, 0.011)) }
    add('Spine2', ...bits)
  } else if (look.bag === 'sling') {
    const cloth = mat(accent, 0.9), mid = (front + back) / 2, hip = top - 0.46
    add('Spine2', strap([crest(-0.09, 0.004), hug(-0.06, top - 0.08, 1), hug(0, top - 0.17, 1), hug(0.06, top - 0.27, 1), hug(0.11, top - 0.36, 1), [0.185, hip, mid + 0.04], [0.185, hip, mid - 0.05], hug(0.1, top - 0.34, -1), hug(0.02, top - 0.2, -1), hug(-0.06, top - 0.08, -1), crest(-0.09, 0.004)], cloth, 0.009), mesh(new RoundedBoxGeometry(0.07, 0.17, 0.23, 3, 0.03), cloth, 0.205, hip - 0.08, mid))
  }
  if (look.card === 'card') {
    const ribbon = mat('#1f4fa0', 0.7), y = f.eye.y - 0.46, z = f.chest.low + 0.012
    const card = mesh(new RoundedBoxGeometry(0.056, 0.084, 0.004, 2, 0.002), mat('#f6f7f8', 0.4), 0, y - 0.05, z)
    const line = (h: number, c: string, w: number, at: number) => { const o = mesh(new THREE.PlaneGeometry(w, h), mat(c, 0.6), 0, y - 0.05 + at, z + 0.0026); o.castShadow = false; return o }
    const bits: THREE.Object3D[] = [card, line(0.018, '#b3202c', 0.056, 0.033), line(0.03, '#8aa3bd', 0.025, 0.004), line(0.004, '#33373d', 0.036, -0.02), line(0.003, '#7b828a', 0.03, -0.028)]
    for (const s of [-1, 1]) bits.push(strap([[s * 0.062, f.neck + 0.004, back + 0.05], [s * 0.068, f.neck + 0.003, (front + back) / 2 + 0.03], [s * 0.05, f.neck - 0.1, front + 0.004], [0, y - 0.005, z]], ribbon, 0.0045))
    add('Spine2', ...bits)
  }
  for (const e of out) { e.at.applyMatrix4(LAID); e.at.updateMatrix() }
  return out
}
