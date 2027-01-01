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

/** Where the eyeball sits on each head texture: centre across, centre down and radius. */
const EYES = { usual: [0.265, 0.93, 0.085], kabir: [0.185, 0.715, 0.085] }

/**
 * Shading for skin, cloth, hair and eyes, added to a character's own material. It changes only how the
 * light already in the scene falls on people: no extra lights, textures or drawing passes.
 */
export function lifelike(m: THREE.MeshStandardMaterial, id: string) {
  const head = m.name === 'head', eye = id === 'kabir' ? EYES.kabir : EYES.usual
  // Skin has a soft sheen on the forehead and nose. Cloth stays matte and shows its folds more
  m.roughness = head ? 0.68 : 0.86
  if (!head) m.normalScale.multiplyScalar(1.35)
  m.onBeforeCompile = (h) => {
    h.uniforms.eyeSpot = { value: new THREE.Vector3(...(eye as [number, number, number])) }
    h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHigh;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHigh = position.z;')
    let f = h.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHigh; uniform vec3 eyeSpot; float eyeball = 0.;')
    // Skin lets light through: the edge of the shade is soft and a little red, not a hard line. Red flesh tones only, so cloth is untouched
    f = f.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
      void RE_Direct_Person( const in IncidentLight light, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial material, inout ReflectedLight r ) {
        RE_Direct_Physical( light, p, n, v, cn, material, r );
        vec3 c = material.diffuseContribution;
        float flesh = smoothstep(1.25, 1.7, c.r / max(c.g, .004)) * smoothstep(1.05, 1.3, c.g / max(c.b, .004)) * (1. - eyeball);
        float d = dot(n, light.direction), wrap = max((d + .45) / 1.45, 0.) - saturate(d);
        r.directDiffuse += flesh * wrap * light.color * BRDF_Lambert(c) * vec3(.85, .34, .2);
      }
      #undef RE_Direct
      #define RE_Direct RE_Direct_Person`)
    // Whites of the eyes sit back under the lids instead of glaring
    if (head) f = f.replace('#include <map_fragment>', `#include <map_fragment>
      eyeball = 1. - smoothstep(eyeSpot.z * .8, eyeSpot.z, distance(vMapUv, eyeSpot.xy));
      diffuseColor.rgb *= mix(1., .82, eyeball);`)
      // Eyes are wet
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .12, eyeball);')
    // A soft fill from the viewer's side keeps faces readable in shade, the sky catches the edges of hair and
    // shoulders, and the legs pick up less light near the ground
    f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        float facing = saturate(dot(normal, geometryViewDir)), upward = saturate(inverseTransformDirection(normal, viewMatrix).y * .6 + .5);
        float edge = pow(1. - facing, 3.) * upward;
        reflectedLight.indirectDiffuse *= (1. + .16 * facing + 1.1 * edge) * mix(.72, 1., smoothstep(0., 1., vHigh));
        vec3 around = reflectedLight.indirectDiffuse / max(material.diffuseContribution, vec3(.04));
        // The upper lid shades the eyeball, and a small catchlight brings it to life
        if (eyeball > 0.) {
          reflectedLight.directDiffuse *= 1. - .45 * eyeball * saturate(inverseTransformDirection(normal, viewMatrix).y * 2. + .2);
          float glint = pow(saturate(dot(reflect(-geometryViewDir, nonPerturbedNormal), normalize(vec3(.3, .35, 1.)))), 260.);
          reflectedLight.indirectSpecular += eyeball * glint * (dot(around, vec3(.333)) * 1.6 + .08);
        }
      }`)
    h.fragmentShader = f
  }
  m.customProgramCacheKey = () => 'person-' + m.name
}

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
  m.customProgramCacheKey = () => 'look-' + kind + from.name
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

/** How far the clothes and neck reach along a ray, in the standing frame. */
function surface(parts: THREE.BufferGeometry[]) {
  const meshes = parts.map((g) => new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))), ray = new THREE.Raycaster()
  const from = new THREE.Vector3(), to = new THREE.Vector3()
  const above = (x: number, z: number) => {
    ray.set(from.set(x, -z, 3), to.set(0, 0, -1))
    return ray.intersectObjects(meshes, false)[0]?.point.z ?? null
  }
  /** The z of the front (way 1) or back (way -1) at x and height y. */
  const side = (x: number, y: number, way: 1 | -1 = 1) => {
    ray.set(from.set(x, -way, y), to.set(0, way, 0))
    const hit = ray.intersectObjects(meshes, false)[0]
    return hit ? -hit.point.y : null
  }
  return Object.assign(side, { above })
}

/**
 * Lets a hat out wherever the head and its painted hair would show through it. The hat is measured from its
 * own middle, and its points lie in rows of `around` + 1. Each point takes the most its neighbours need, then
 * their average, so the cloth stays smooth and still clears the head.
 */
function clear(key: string, hat: THREE.BufferGeometry, around: number, head: THREE.BufferGeometry, x: number, y: number, z: number, gap = 0.007) {
  const p = hat.attributes.position, known = hats.get(key)
  const grow = (fit: number[]) => { for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) * fit[k], p.getY(k) * fit[k], p.getZ(k) * fit[k]); hat.computeVertexNormals() }
  if (known) return grow(known)
  const all = head.index!, upper: number[] = []
  for (let i = 0; i < all.count; i += 3) {
    const a = all.getX(i), b = all.getX(i + 1), c = all.getX(i + 2)
    if (Math.max(head.attributes.position.getZ(a), head.attributes.position.getZ(b), head.attributes.position.getZ(c)) > y - 0.03) upper.push(a, b, c)
  }
  const top = new THREE.BufferGeometry().setAttribute('position', head.attributes.position).setIndex(upper)
  const m = new THREE.Mesh(top, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), ray = new THREE.Raycaster()
  const rows = p.count / (around + 1), out = new THREE.Vector3(), from = new THREE.Vector3(), back = new THREE.Vector3()
  ray.far = 0.4
  const need = Array.from({ length: p.count }, (_, k) => {
    const r = out.fromBufferAttribute(p, k).length()
    if (r < 1e-4) return 1
    out.divideScalar(r)
    // The model lies on its back: its z is up and -y is forward
    ray.set(from.set(x + out.x * 0.4, -z - out.z * 0.4, y + out.y * 0.4), back.set(-out.x, out.z, -out.y))
    const hit = ray.intersectObject(m, false)[0]
    return hit ? Math.max(1, (0.4 - hit.distance + gap) / r) : 1
  })
  // A sharp tip of hair can slip between those rays, so every point of the head counts too
  const way = Array.from({ length: p.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(p, k)), far = way.map((v) => v.length())
  for (const v of way) v.normalize()
  const skin = head.attributes.position, index = top.index!
  for (let i = 0; i < index.count; i++) {
    const v = index.getX(i)
    out.set(skin.getX(v) - x, skin.getZ(v) - y, -skin.getY(v) - z)
    const r = out.length()
    if (out.y < 0 || r > 0.2) continue
    out.divideScalar(r)
    let best = 0
    for (let k = 1; k < way.length; k++) if (far[k] > 1e-4 && way[k].dot(out) > way[best].dot(out)) best = k
    need[best] = Math.max(need[best], (r + gap) / far[best])
  }
  const near = (v: number[], f: (n: number[]) => number) => v.map((_, k) => {
    const row = Math.floor(k / (around + 1)), col = k % (around + 1), n: number[] = []
    for (let i = Math.max(0, row - 1); i <= Math.min(rows - 1, row + 1); i++) for (const j of [-1, 0, 1]) n.push(v[i * (around + 1) + ((col + j + around) % around)])
    return f(n)
  })
  const fit = near(near(need, (n) => Math.max(...n)), (n) => n.reduce((a, b) => a + b, 0) / n.length)
  m.material.dispose()
  hats.set(key, fit)
  grow(fit)
}
const hats = new Map<string, number[]>()

let face: THREE.CanvasTexture | undefined
/** The front of the ID card, drawn once. No real name or number is on it. */
function cardFace() {
  if (face) return face
  const c = document.createElement('canvas'), w = (c.width = 216), h = (c.height = 344), p = c.getContext('2d')!
  const text = (t: string, y: number, size: number, colour: string) => { p.fillStyle = colour; p.font = `bold ${size}px Arial, sans-serif`; p.textAlign = 'center'; p.fillText(t, w / 2, y, w - 16) }
  p.fillStyle = '#f4f3ef'; p.fillRect(0, 0, w, h)
  p.fillStyle = '#9d1f2b'; p.fillRect(0, 0, w, 74)
  text('CMR', 36, 34, '#ffffff'); text('TECHNICAL CAMPUS', 62, 19, '#ffffff')
  p.fillStyle = '#b9c6d3'; p.fillRect(58, 92, 100, 124)
  p.fillStyle = '#5c6d80'; p.beginPath(); p.arc(108, 140, 26, 0, 7); p.fill(); p.beginPath(); p.ellipse(108, 216, 44, 44, 0, Math.PI, 0); p.fill()
  text('STUDENT', 250, 28, '#1f2a44')
  p.fillStyle = '#3c414a'; p.fillRect(40, 266, 136, 8); p.fillRect(56, 284, 104, 6)
  p.fillStyle = '#17181b'; for (let x = 34, k = 0; x < 182; k++) { const bar = 2 + ((k * 7) % 5); p.fillRect(x, 304, bar, 28); x += bar + 3 }
  face = new THREE.CanvasTexture(c); face.colorSpace = THREE.SRGBColorSpace; face.anisotropy = 4
  return face
}

/** A flat woven strap through the points, lying on the chest. */
function ribbon(points: THREE.Vector3[], width: number, m: THREE.Material) {
  const pos: number[] = [], idx: number[] = [], line = new THREE.CatmullRomCurve3(points).getSpacedPoints(48)
  const side = new THREE.Vector3(), along = new THREE.Vector3(), out = new THREE.Vector3(0, 0, 1)
  line.forEach((q, k) => {
    along.subVectors(line[Math.min(k + 1, line.length - 1)], line[Math.max(k - 1, 0)]).normalize()
    side.crossVectors(along, out)
    if (side.lengthSq() < 0.05) side.set(1, 0, 0)
    side.normalize().multiplyScalar(width / 2)
    pos.push(q.x - side.x, q.y - side.y, q.z - side.z, q.x + side.x, q.y + side.y, q.z + side.z)
    if (k) { const a = k * 2 - 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals()
  return mesh(g, m)
}

/** A hanging strap stays taut: it rests on what sticks out and does not dip into the folds between. Points run from the top down; way is 1 on the front, -1 on the back. */
function taut(path: THREE.Vector3[], way: 1 | -1 = 1) {
  const hull: THREE.Vector3[] = []
  for (const q of path) {
    while (hull.length > 1) { const a = hull[hull.length - 2], b = hull[hull.length - 1]; if ((b.z - a.z) * way * (a.y - q.y) <= (q.z - a.z) * way * (a.y - b.y)) hull.pop(); else break }
    hull.push(q.clone())
  }
  for (const q of path) { const k = hull.findIndex((h) => h.y <= q.y), b = hull[k], a = hull[k - 1] ?? b; q.z = a === b ? b.z : a.z + ((b.z - a.z) * (a.y - q.y)) / (a.y - b.y) }
}

/** The college lanyard: it goes round the neck, lies on the clothes and carries the card flat on the chest. */
function lanyard(f: Fit, body: THREE.BufferGeometry, head: THREE.BufferGeometry) {
  const at = surface([body, head]), chest = surface([body]), cloth = mat('#16305c', 0.85, { side: THREE.DoubleSide })
  const clipY = f.eye.y - 0.43, neckY = Math.min(f.neck + 0.004, f.eye.y - 0.19), bits: THREE.Object3D[] = []
  // Bare skin belongs to the head mesh, so take whichever is further out
  const front = (x: number, y: number) => Math.max(chest(x, y) ?? -9, at(x, y) ?? -9, -9) + 0.004
  for (const s of [-1, 1]) {
    const n = 12, path = Array.from({ length: n + 1 }, (_, k) => {
      const t = k / n, x = s * (0.007 + 0.057 * (1 - t) ** 0.8), y = neckY - (neckY - clipY) * t
      return new THREE.Vector3(x, y, front(x, y) + 0.009 * (1 - t)) // the neck and shoulders move a little against the chest
    }).filter((q) => q.z > -1) // heights above the shoulder have nothing to lie on
    taut(path)
    // Over the shoulder, resting on the clothes, and out of sight behind the neck
    const top = path[0] ?? new THREE.Vector3(s * 0.05, neckY, f.chest.front), behind = Math.max(at(0, neckY, -1) ?? top.z - 0.12, top.z - 0.14), mid = (behind + top.z) / 2
    const rest = (x: number, z: number) => THREE.MathUtils.clamp((chest.above(x, z) ?? neckY) + 0.004, neckY - 0.03, neckY + 0.025)
    const round = [new THREE.Vector3(s * 0.035, rest(s * 0.035, behind + 0.01), behind + 0.01), new THREE.Vector3(s * 0.062, rest(s * 0.062, mid), mid)]
    bits.push(ribbon([...round, ...path], 0.013, cloth))
  }
  const w = 0.054, h = 0.086, high = clipY - 0.018, low = high - h
  // The card rests on whatever sticks out furthest under its top and bottom halves
  const out = (y: number) => Math.max(f.chest.low - 0.06, ...[-0.022, 0, 0.022].flatMap((x) => [front(x, y), front(x, y - 0.02)]))
  const zt = out(high) + 0.002, zb = Math.max(out(low + 0.02) + 0.002, zt - 0.03)
  const card = new THREE.Group()
  card.position.set(0, (high + low) / 2, (zt + zb) / 2); card.rotation.x = Math.atan2(zt - zb, h)
  const holder = mesh(new RoundedBoxGeometry(w + 0.006, h + 0.008, 0.004, 2, 0.002), mat('#c9d2dc', 0.25, { metalness: 0.1 }))
  const print = mesh(new THREE.PlaneGeometry(w, h), mat('#ffffff', 0.45, { map: cardFace() }), 0, 0, 0.0023); print.castShadow = false
  const clip = mesh(new THREE.BoxGeometry(0.012, 0.022, 0.005), mat('#a9adb3', 0.3, { metalness: 0.8 }), 0, h / 2 + 0.012, 0)
  card.add(holder, print, clip); bits.push(card)
  return bits
}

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
    const s = f.skull, cx = (s.min.x + s.max.x) / 2, cz = (s.min.z + s.max.z) / 2, beanie = look.cap === 'beanie', base = f.eye.y + (beanie ? 0.034 : 0.042), rx = (s.max.x - s.min.x) / 2 + 0.005, rz = (s.max.z - s.min.z) / 2 + 0.008, tall = s.max.y - base + (beanie ? 0.02 : 0.006), cloth = mat(accent, 0.95, { side: THREE.DoubleSide })
    // Straight at the sides and flat on top like cloth over a head. A beanie is ribbed, a cap has six panels
    const dome = new THREE.SphereGeometry(1, beanie ? 96 : 48, 18, 0, Math.PI * 2, 0, Math.PI / 2), p = dome.attributes.position
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k), a = Math.atan2(z, x), out = Math.hypot(x, z) ** (beanie ? 0.8 : 0.45), rib = beanie ? 1 + 0.014 * Math.cos(a * 32) * out : 1 - 0.02 * Math.max(0, 1 - Math.abs(Math.sin(a * 3)) * 9) * Math.min(1, y * 5)
      p.setXYZ(k, Math.cos(a) * out * rib * rx, y ** (beanie ? 0.92 : 0.6) * tall, Math.sin(a) * out * rib * rz)
    }
    clear(id + look.cap, dome, beanie ? 96 : 48, head, cx, base, cz)
    const hat = mesh(dome, cloth, cx, base, cz)
    if (beanie) {
      const fold = new THREE.CylinderGeometry(1, 1, 0.042, 96, 4, true), q = fold.attributes.position
      for (let k = 0; k < q.count; k++) { const a = Math.atan2(q.getZ(k), q.getX(k)), o = 1.035 + 0.014 * Math.cos(a * 32) + (Math.abs(q.getY(k)) < 0.01 ? 0.02 : 0); q.setXYZ(k, Math.cos(a) * rx * o, q.getY(k), Math.sin(a) * rz * o) }
      fold.translate(0, 0.015, 0); clear(id + 'fold', fold, 96, head, cx, base, cz, 0.012); fold.translate(0, -0.015, 0); add('Head', hat, mesh(fold, cloth, cx, base + 0.015, cz))
    } else {
      let fz = rz
      const d = dome.attributes.position
      for (let k = 0; k < d.count; k++) if (d.getY(k) < 0.01 && Math.abs(d.getX(k)) < 0.02) fz = Math.max(fz, d.getZ(k))
      const w = rx * 0.86, peak = new THREE.PlaneGeometry(1, 1, 20, 8), q = peak.attributes.position
      for (let k = 0; k < q.count; k++) { const u = q.getX(k) * 2, v = q.getY(k) + 0.5, edge = Math.sqrt(1 - Math.min(1, u * u * 0.97)); q.setXYZ(k, u * w, -v * (0.016 + 0.022 * u * u), fz * (0.985 * Math.sqrt(1 - Math.min(0.99, (u * w / rx) ** 2)) - 0.03) + v * 0.072 * Math.sqrt(edge)) }
      peak.computeVertexNormals(); add('Head', hat, mesh(peak, cloth, cx, base + 0.003, cz), mesh(new THREE.SphereGeometry(0.007, 10, 8), cloth, cx, base + tall, cz))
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
    const cloth = mat(accent, 0.9), dark = mat(new THREE.Color(accent).lerp(new THREE.Color('#0c0d10'), 0.55), 0.9), mid = (front + back) / 2, hip = top - 0.46
    // The pouch rests against the side of the hip, wherever this character's clothes end
    let side = 0.12
    for (let k = 0; k < f.points.length; k += 3) if (Math.abs(f.points[k + 1] - (hip - 0.07)) < 0.07 && Math.abs(f.points[k + 2] - mid) < 0.09 && f.points[k] < 0.23) side = Math.max(side, f.points[k])
    const x = side + 0.022
    // A flat strap from the left shoulder across the chest and the back down to the pouch
    const at = surface([body, head]), start = crest(-0.085, 0.004)
    const down = (way: 1 | -1) => {
      const path = Array.from({ length: 17 }, (_, k) => {
        const t = k / 16, px = -0.085 + (x + 0.085) * t, y = start[1] - 0.012 - (start[1] - 0.012 - hip) * t, z = at(px, y, way)
        return z === null ? null : new THREE.Vector3(px, y, z + way * 0.007)
      }).filter((q): q is THREE.Vector3 => !!q)
      taut(path, way)
      return path
    }
    const over = new THREE.Vector3(...(start as [number, number, number])), end = new THREE.Vector3(x, hip - 0.02, mid)
    const band = mat(accent, 0.9, { side: THREE.DoubleSide })
    add('Spine2', ribbon([over, ...down(1), end], 0.026, band), ribbon([over, ...down(-1), end], 0.026, band), mesh(new RoundedBoxGeometry(0.05, 0.14, 0.2, 4, 0.024), cloth, x + 0.004, hip - 0.065, mid), mesh(new RoundedBoxGeometry(0.056, 0.06, 0.204, 3, 0.012), dark, x + 0.005, hip - 0.025, mid), mesh(new RoundedBoxGeometry(0.004, 0.006, 0.16, 1, 0.002), mat('#a9adb3', 0.3, { metalness: 0.8 }), x + 0.031, hip - 0.085, mid))
  }
  if (look.card === 'card') add('Spine2', ...lanyard(f, body, head))
  for (const e of out) { e.at.applyMatrix4(LAID); e.at.updateMatrix() }
  return out
}
