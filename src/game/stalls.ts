import * as THREE from 'three'
import { clubs } from './clubs'
import type { Kit } from './kit'
import { canvasTexture } from './materials'
import { wings } from './plan'

/** Where a stall stands. face is the direction its counter looks, stand is where a visitor stops. */
export type Stall = { club: string; name: string; line: string; block: string; x: number; z: number; face: number; stand: [number, number]; host: [number, number] }
/** The club that has a whole block to itself. */
export const HOME = { club: 'codeoholics', block: 'block-b' }

// Ten places round a courtyard, from its centre line: four along the far side, three down each long side.
const SPOTS: [x: number, dz: number, face: number][] = [
  [45.9, -1.75, -Math.PI / 2], [45.9, 1.75, -Math.PI / 2], [41, -5.9, 0], [41, 5.9, Math.PI], [36.9, -5.9, 0], [36.9, 5.9, Math.PI],
  [32.8, -5.9, 0], [32.8, 5.9, Math.PI], [45.9, -5.25, -Math.PI / 2], [45.9, 5.25, -Math.PI / 2],
]
const middle = (id: string) => { const r = wings.find((w) => w.id === id)!.rect; return (r[2] + r[3]) / 2 }
const place = (club: (typeof clubs)[number], block: string, x: number, z: number, face: number, out = 1.5): Stall => ({
  club: club.id, name: club.name, line: club.line, block, x, z, face,
  stand: [x + Math.sin(face) * out, z + Math.cos(face) * out], host: [x - Math.sin(face) * 0.35, z - Math.cos(face) * 0.35],
})
/** Every club has one stall: CodeOHolics in Block B, the others by turns in Blocks A and C. */
export const stalls: Stall[] = [
  place(clubs.find((c) => c.id === HOME.club)!, HOME.block, 33.4, middle(HOME.block), -Math.PI / 2, 1.7),
  ...clubs.filter((c) => c.id !== HOME.club).slice(0, SPOTS.length * 2).map((c, k) => {
    const block = k % 2 ? 'block-c' : 'block-a', [x, dz, face] = SPOTS[Math.floor(k / 2)]
    return place(c, block, x, middle(block) + dz, face)
  }),
]

const CLOTH = ['maroon', 'blue', 'green', 'ochre', 'teal', 'redbrown', 'charcoal', 'orange', 'steelblue', 'rubyred']
const INK = ['#8f1f28', '#1f4f96', '#1c6b45', '#9a6716', '#1d5f7d', '#7d3b25', '#2b3036', '#a8431f', '#3f6f8a', '#7f2024']
const CELL = { w: 512, h: 320, cols: 2 }

/** Shrinks and wraps text to fit a box. */
export function fit(c: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number, size: number, weight = 700) {
  for (; size > 12; size -= 2) {
    c.font = `${weight} ${size}px Barlow, Arial, sans-serif`
    const rows: string[] = []
    let row = ''
    for (const word of text.split(' ')) { const next = row ? row + ' ' + word : word; if (row && c.measureText(next).width > w) { rows.push(row); row = word } else row = next }
    rows.push(row)
    if (rows.length * size * 1.08 > h || rows.some((r) => c.measureText(r).width > w)) continue
    rows.forEach((r, k) => c.fillText(r, x, y + (k - (rows.length - 1) / 2) * size * 1.08))
    return
  }
  // One very long word still has to show, so it is squeezed to the width
  c.fillText(text, x, y, w)
}

/** Builds every stall. Name boards for one block share one picture, so a block costs one extra draw. */
export function buildStalls(k: Kit) {
  const boards: THREE.Mesh[] = []
  for (const wing of wings) {
    const own = stalls.filter((s) => s.block === wing.id)
    k.zone = wing.id + '-in'
    if (wing.id === HOME.block) { boards.push(...home(k, own[0], (wing.rect[2] + wing.rect[3]) / 2)); continue }
    const rows = Math.ceil(own.length / CELL.cols)
    const map = canvasTexture(CELL.w * CELL.cols, CELL.h * rows, (c) => own.forEach((s, q) => {
      const x = (q % CELL.cols) * CELL.w, y = Math.floor(q / CELL.cols) * CELL.h
      c.save(); c.translate(x, y); c.textAlign = 'center'; c.textBaseline = 'middle'
      // Name board across the front
      c.fillStyle = INK[q % INK.length]; c.fillRect(0, 0, CELL.w, 96); c.fillStyle = '#fff'; fit(c, s.name, CELL.w / 2, 49, CELL.w - 40, 84, 54)
      // Backdrop
      c.fillStyle = '#f7f3ea'; c.fillRect(0, 96, CELL.w, 224); c.fillStyle = INK[q % INK.length]; c.fillRect(0, 96, CELL.w, 14); c.fillRect(0, 306, CELL.w, 14)
      fit(c, s.name, CELL.w / 2, 172, CELL.w - 60, 84, 46); c.fillStyle = '#3b3f42'; fit(c, s.line, CELL.w / 2, 252, CELL.w - 70, 70, 30, 500)
      c.restore()
    }))
    const p: number[] = [], n: number[] = [], u: number[] = [], idx: number[] = []
    own.forEach((s, q) => {
      const at = frame(s), cloth = CLOTH[q % CLOTH.length], u0 = (q % CELL.cols) / CELL.cols, v1 = 1 - Math.floor(q / CELL.cols) / rows, vh = 1 / rows, f = [Math.sin(s.face), 0, Math.cos(s.face)]
      const card = (y0: number, y1: number, d: number, w: number, a: number, b: number, out = 1) => {
        const i = p.length / 3
        for (const [e, y, uu, vv] of [[-1, y0, 0, b], [1, y0, 1, b], [1, y1, 1, a], [-1, y1, 0, a]]) { p.push(...at(e * out * w / 2, y, d)); n.push(f[0] * out, 0, f[2] * out); u.push(u0 + uu / CELL.cols, v1 - vh * vv) }
        idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
      }
      card(2.12, 2.58, 0.96, 2.62, 0.004, 0.296)
      card(1, 2.05, -0.8, 2.3, 0.304, 0.996)
      tent(k, s, cloth)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx)
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 0.8 })); m.receiveShadow = true; m.name = k.zone + '|boards'
    boards.push(m)
  }
  return boards
}

/** Maps a stall's own left to right, height and depth to the campus. Depth grows towards the visitor. */
function frame(s: Stall) {
  const sin = Math.sin(s.face), cos = Math.cos(s.face)
  return (a: number, y: number, d: number): [number, number, number] => [s.x + cos * a + sin * d, y, s.z - sin * a + cos * d]
}
/** A box in a stall's own directions. Stalls only face along the axes. */
function boxes(k: Kit, s: Stall) {
  const at = frame(s)
  return (mat: string, a0: number, a1: number, y0: number, y1: number, d0: number, d1: number, solid = false) => {
    const p = at(a0, 0, d0), q = at(a1, 0, d1)
    k.box(mat, Math.min(p[0], q[0]), Math.max(p[0], q[0]), y0, y1, Math.min(p[2], q[2]), Math.max(p[2], q[2]), solid)
  }
}
function tent(k: Kit, s: Stall, cloth: string) {
  const at = frame(s), box = boxes(k, s), w = 1.4, d = 0.95
  for (const a of [-w + 0.05, w - 0.05]) for (const e of [-d + 0.05, d - 0.05]) box('steel', a - 0.025, a + 0.025, 0, 2.6, e - 0.025, e + 0.025)
  // Pitched canvas in stripes of the club's colour, seen from the galleries above as well
  for (let q = 0; q < 8; q++) {
    const a0 = -w - 0.08 + (q * (2 * w + 0.16)) / 8, a1 = a0 + (2 * w + 0.16) / 8, mat = q % 2 ? 'trim' : cloth
    for (const e of [-1, 1]) {
      const low0 = at(a0, 2.56, e * (d + 0.12)), low1 = at(a1, 2.56, e * (d + 0.12)), top0 = at(a0, 3.05, 0), top1 = at(a1, 3.05, 0)
      if (e > 0) { k.quad(mat, low0, low1, top1, top0); k.quad(mat, top0, top1, low1, low0) } else { k.quad(mat, low1, low0, top0, top1); k.quad(mat, top1, top0, low0, low1) }
    }
  }
  box(cloth, -w, w, 0.95, 2.1, -d + 0.02, -d + 0.05); box('trim', -w, w, 2.08, 2.12, d - 0.03, d)
  // Counter with a cloth, leaflets and a cash box for registrations
  box('counter', -1.15, 1.15, 0.9, 0.94, 0.25, 0.85); box(cloth, -1.13, 1.13, 0.06, 0.9, 0.8, 0.83, true); box(cloth, -1.13, -1.1, 0.06, 0.9, 0.27, 0.83); box(cloth, 1.1, 1.13, 0.06, 0.9, 0.27, 0.83)
  box('trim', -0.85, -0.55, 0.94, 0.97, 0.4, 0.62); box('ochre', -0.48, -0.2, 0.94, 0.96, 0.42, 0.64); box('charcoal', 0.3, 0.72, 0.94, 0.955, 0.38, 0.66); box('charcoal', 0.3, 0.72, 0.955, 1.2, 0.66, 0.675); box('tube', 0.32, 0.7, 0.975, 1.18, 0.655, 0.66)
  const lo = at(-w, 0, 0.2), hi = at(w, 0, 0.85)
  k.solid(Math.min(lo[0], hi[0]), Math.max(lo[0], hi[0]), 0, 1.1, Math.min(lo[2], hi[2]), Math.max(lo[2], hi[2]))
}

/** Block B: a stage with a big screen, coding tables, banners and lights, all for CodeOHolics. */
function home(k: Kit, s: Stall, zc: number) {
  const out: THREE.Mesh[] = [], zone = k.zone
  const show = (map: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry: number, glow = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.7, side: THREE.DoubleSide, ...(glow ? { emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow } : {}) }))
    m.position.set(x, y, z); m.rotation.y = ry; out.push(m)
    return m
  }
  const code = ['#include <campus>', 'int main() {', '  Club club("CodeOHolics");', '  while (club.meets()) {', '    learn(); build(); ship();', '  }', '  return friends;', '}']
  const write = (c: CanvasRenderingContext2D, x: number, y: number, size: number) => { c.textAlign = 'left'; c.font = `600 ${size}px Consolas, Menlo, monospace`; code.forEach((t, q) => { c.fillStyle = ['#7fd1ff', '#ffd479', '#e8eef2', '#ff9d7a', '#9be08f', '#e8eef2', '#ffd479', '#e8eef2'][q]; c.fillText(t, x, y + q * size * 1.45) }) }
  const screen = canvasTexture(1400, 560, (c, W, H) => {
    const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#0d1b2a'); g.addColorStop(1, '#173a44'); c.fillStyle = g; c.fillRect(0, 0, W, H)
    c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.textAlign = 'center'; fit(c, '{ CodeOHolics }', 370, 220, 660, 130, 100); c.fillStyle = '#ffd479'; fit(c, s.line, 370, 340, 600, 60, 40, 500)
    c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(750, 60, 590, 440); write(c, 785, 112, 31)
  })
  const desk = canvasTexture(512, 320, (c, W, H) => { c.fillStyle = '#0f1c26'; c.fillRect(0, 0, W, H); c.textBaseline = 'middle'; write(c, 24, 40, 23) })
  const banner = canvasTexture(256, 768, (c, W, H) => {
    c.fillStyle = '#12303c'; c.fillRect(0, 0, W, H); c.fillStyle = '#ffd479'; c.fillRect(0, 0, W, 16); c.fillRect(0, H - 16, W, 16)
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 150px Consolas, Menlo, monospace'; c.fillText('{ }', W / 2, 130)
    c.save(); c.translate(W / 2, 460); c.rotate(-Math.PI / 2); c.fillStyle = '#fff'; c.font = '700 84px Barlow, Arial, sans-serif'; c.fillText('CodeOHolics', 0, 0, 500); c.restore()
  })
  // Paved floor instead of turf, with a low stage at the far side
  k.box('tile', 29.05, 46.95, 0.03, 0.045, zc - 6.95, zc + 6.95)
  k.box('charcoal', 43.2, 46.9, 0.03, 0.34, zc - 4.6, zc + 4.6); k.box('panel', 43.2, 46.9, 0.34, 0.37, zc - 4.6, zc + 4.6); k.solid(43.2, 46.9, 0, 0.5, zc - 4.6, zc + 4.6)
  k.box('black', 46.5, 46.62, 0.95, 4.05, zc - 3.8, zc + 3.8); for (const z of [zc - 3.5, zc + 3.5]) k.box('charcoal', 46.45, 46.65, 0.37, 1, z - 0.08, z + 0.08)
  show(screen, 7.4, 2.96, 46.48, 2.5, zc, -Math.PI / 2, 0.55)
  k.box('panel', 44, 44.5, 0.37, 1.45, zc - 3.3, zc - 2.7); for (const z of [zc - 4.4, zc + 4.4]) k.box('black', 45.6, 46.1, 0.37, 1.9, z - 0.22, z + 0.22)
  // Four coding tables with two screens each
  const screens: [number, number][] = []
  for (const x of [36.6, 40.4]) for (const e of [-1, 1]) {
    const z = zc + e * 3.9
    k.box('panel', x - 0.45, x + 0.45, 0.72, 0.76, z - 1.5, z + 1.5); for (const q of [z - 1.4, z + 1.36]) k.box('charcoal', x - 0.4, x + 0.4, 0.045, 0.72, q, q + 0.04)
    k.solid(x - 0.45, x + 0.45, 0, 0.8, z - 1.5, z + 1.5)
    for (const q of [z - 0.72, z + 0.72]) {
      k.box('black', x + 0.12, x + 0.16, 0.86, 1.24, q - 0.33, q + 0.33); k.box('charcoal', x + 0.08, x + 0.26, 0.76, 0.78, q - 0.14, q + 0.14); k.box('charcoal', x + 0.16, x + 0.2, 0.78, 1, q - 0.03, q + 0.03)
      k.box('charcoal', x - 0.26, x - 0.08, 0.76, 0.785, q - 0.22, q + 0.22); k.cylinder('tealseat', x - 0.85, q, 0.44, 0.5, 0.19, 0.19, 14); k.cylinder('steel', x - 0.85, q, 0.045, 0.44, 0.03, 0.03, 8)
      screens.push([x + 0.115, q])
    }
  }
  const g = new THREE.PlaneGeometry(0.62, 0.35), glow = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ map: desk, emissive: 0xffffff, emissiveMap: desk, emissiveIntensity: 0.7 }), screens.length), o = new THREE.Object3D()
  screens.forEach(([x, z], q) => { o.position.set(x, 1.05, z); o.rotation.y = -Math.PI / 2; o.updateMatrix(); glow.setMatrixAt(q, o.matrix) })
  out.push(glow as unknown as THREE.Mesh)
  // The welcome desk under an arch
  const box = boxes(k, s)
  box('counter', -1.7, 1.7, 0.98, 1.03, 0.1, 0.85); box('teal', -1.66, 1.66, 0.045, 0.98, 0.76, 0.8); box('teal', -1.66, -1.62, 0.045, 0.98, 0.14, 0.8); box('teal', 1.62, 1.66, 0.045, 0.98, 0.14, 0.8)
  box('charcoal', 0.6, 1.1, 1.03, 1.045, 0.35, 0.65); box('charcoal', 0.6, 1.1, 1.045, 1.33, 0.65, 0.67); box('trim', -1.1, -0.75, 1.03, 1.06, 0.35, 0.6); box('ochre', -0.65, -0.35, 1.03, 1.05, 0.35, 0.6)
  for (const a of [-2.05, 1.93]) box('charcoal', a, a + 0.12, 0.045, 3.35, 0.4, 0.52, true)
  box('charcoal', -2.05, 2.05, 2.65, 3.35, 0.42, 0.5)
  const c0 = frame(s)(-1.7, 0, 0.1), c1 = frame(s)(1.7, 0, 0.85); k.solid(Math.min(c0[0], c1[0]), Math.max(c0[0], c1[0]), 0, 1.1, Math.min(c0[2], c1[2]), Math.max(c0[2], c1[2]))
  const name = canvasTexture(1024, 176, (c, W, H) => { c.fillStyle = '#12303c'; c.fillRect(0, 0, W, H); c.fillStyle = '#ffd479'; c.fillRect(0, H - 10, W, 10); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; fit(c, s.name, W / 2, H / 2 - 4, W - 80, H - 30, 118) })
  for (const [d, r] of [[0.53, s.face], [0.39, s.face + Math.PI]]) { const p = frame(s)(0, 3, d); show(name, 4.06, 0.68, p[0], p[1], p[2], r, 0.25) }
  // Banners from the first floor rail and strings of bulbs across the courtyard
  for (const x of [33.5, 38, 42.5]) for (const e of [-1, 1]) show(banner, 0.95, 2.85, x + (e > 0 ? 0 : 0.01), 5.3 - 1.75 + 0.6, zc + e * 6.86, e > 0 ? Math.PI : 0)
  for (const x of [31.5, 35.2, 38.9, 42.6]) for (let q = 0; q <= 14; q++) { const t = q / 14, y = 5.2 - Math.sin(t * Math.PI) * 0.75, z = zc - 6.9 + t * 13.8; k.box('tube', x - 0.045, x + 0.045, y - 0.1, y, z - 0.045, z + 0.045, false, true); if (q < 14) { const y2 = 5.2 - Math.sin(((q + 1) / 14) * Math.PI) * 0.75; const z2 = z + 13.8 / 14; k.quad('black', [x - 0.012, y, z], [x + 0.012, y, z], [x + 0.012, y2, z2], [x - 0.012, y2, z2]); k.quad('black', [x + 0.012, y, z], [x - 0.012, y, z], [x - 0.012, y2, z2], [x + 0.012, y2, z2]) } }
  for (const m of out) { m.name = zone + '|boards'; m.receiveShadow = true }
  // Two banners by the main door, seen from the drive
  const front = [show(banner, 1.2, 3.1, 14.9, 2.35, zc - 4.15, -Math.PI / 2), show(banner, 1.2, 3.1, 14.9, 2.35, zc + 4.15, -Math.PI / 2)]
  for (const m of front) m.name = HOME.block + '|banner'
  return out
}
