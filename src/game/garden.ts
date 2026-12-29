import * as THREE from 'three'
import type { Mark } from './client'
import type { Lamp } from './campus'
import type { Kit } from './kit'
import { garden, MARKS, markAt, markWalls } from './plan'
import { sign } from './materials'

type Tree = { kind: string; x: number; z: number; s: number; r: number }

/** The remembrance garden at the end of the campus: a paved court with two long walls of name plates. */
export function buildGarden(k: Kit, put: (s: THREE.Object3D, x: number, y: number, z: number, ry: number) => void, lamps: Lamp[], trees: Tree[], bench: (x: number, z: number, r: number) => void) {
  k.zone = 'garden'
  const [x0, x1, z0, z1] = garden, xc = (x0 + x1) / 2, zc = (z0 + z1) / 2
  // Paving, a brick path from the drive, and a low kerb
  k.quad('granite', [x0 + 1, 0.03, z1], [x1, 0.03, z1], [x1, 0.03, z0], [x0 + 1, 0.03, z0])
  k.quad('brick', [3.5, 0.035, zc + 1.8], [x0 + 1, 0.035, zc + 1.8], [x0 + 1, 0.035, zc - 1.8], [3.5, 0.035, zc - 1.8])
  for (const [a, b, c, d] of [[x0 + 1, x1, z1, z1 + 0.2], [x0 + 0.8, x0 + 1, z0, zc - 2.2], [x0 + 0.8, x0 + 1, zc + 2.2, z1 + 0.2]]) k.box('white', a, b, 0, 0.16, c, d)
  // Gateway on the path
  for (const s of [-1, 1]) { k.box('stagewood', x0 + 0.7, x0 + 1.3, 0, 3.2, zc + s * 2.6 - 0.3, zc + s * 2.6 + 0.3, true); k.box('charcoal', x0 + 0.62, x0 + 1.38, 0, 0.3, zc + s * 2.6 - 0.38, zc + s * 2.6 + 0.38) }
  k.box('charcoal', x0 + 0.6, x0 + 1.4, 3.2, 3.75, zc - 3.3, zc + 3.3, false, true)
  put(sign('REMEMBRANCE GARDEN', 5.8, 0.42, { fg: '#f3dfae' }), x0 + 0.59, 3.47, zc, -Math.PI / 2)
  put(sign('YOU ARE ALWAYS PART OF CMRTC', 5.8, 0.36, { fg: '#f3dfae' }), x0 + 1.41, 3.47, zc, Math.PI / 2)
  // The two walls: dark granite between pale posts, with a lit cap
  for (const w of markWalls) {
    const along = w.ry === 0, wide = w.panels * MARKS.panel, a = along ? w.x : w.z, b = along ? a + wide : a + wide
    const slab = (mat: string, p: number, q: number, y0: number, y1: number, near: number, far: number, solid = false) => (along ? k.box(mat, p, q, y0, y1, w.z - far, w.z - near, solid) : k.box(mat, w.x + near, w.x + far, y0, y1, p, q, solid))
    slab('black', a - 0.4, b + 0.4, 0, 3.05, 0.02, 0.4, true); slab('white', a - 0.5, b + 0.5, 3.05, 3.2, -0.3, 0.5); slab('warmlight', a, b, 3.0, 3.045, -0.24, -0.18); slab('granite', a - 0.4, b + 0.4, 0, 0.34, -0.22, 0.02)
    for (let q = 0; q <= w.panels; q++) { const p = a + q * MARKS.panel; slab('white', p - 0.1, p + 0.1, 0, 3.05, -0.08, 0.42) }
    for (let q = 0.5; q < w.panels; q += 1.5) { const p = a + q * MARKS.panel; lamps.push({ x: along ? p : w.x - 2, y: 3, z: along ? w.z + 2 : p, color: 0xffdfae, power: 16, always: false }) }
  }
  put(sign('WALL OF REMEMBRANCE', 8, 0.62, { fg: '#f3dfae' }), xc, 3.62, markWalls[0].z + 0.02, 0); k.box('charcoal', xc - 4.4, xc + 4.4, 3.2, 4, markWalls[0].z - 0.3, markWalls[0].z)
  // A tree in a round bed, flower beds and benches that look at the walls
  k.cylinder('white', xc, zc, 0, 0.5, 2.6, 2.6, 28); k.cylinder('soil', xc, zc, 0.5, 0.52, 2.35, 2.35, 28); k.solid(xc - 2, xc + 2, 0, 0.5, zc - 2.4, zc + 2.4); k.solid(xc - 2.5, xc + 2.5, 0, 0.5, zc - 1.6, zc + 1.6); k.solid(xc - 0.3, xc + 0.3, 0, 4, zc - 0.3, zc + 0.3)
  trees.push({ kind: 'tree-a', x: xc, z: zc, s: 0.95, r: 1 }); for (let q = 0; q < 7; q++) trees.push({ kind: 'bush', x: xc + Math.cos(q * 0.9) * 1.6, z: zc + Math.sin(q * 0.9) * 1.6, s: 0.55, r: q })
  for (const x of [x0 + 8, x1 - 9]) {
    k.box('white', x - 3, x + 3, 0, 0.42, z1 - 2, z1 - 0.8, true); k.box('soil', x - 2.85, x + 2.85, 0.42, 0.44, z1 - 1.85, z1 - 0.95)
    for (let q = -2.4; q <= 2.4; q += 0.8) trees.push({ kind: 'bush', x: x + q, z: z1 - 1.4, s: 0.5, r: q })
  }
  for (const x of [xc - 11, xc + 11]) for (const z of [zc - 5, zc + 5]) bench(x, z, Math.PI)
}

const PX = 230
/** Draws everyone's plates, a panel at a time. */
export class MarkWall {
  group = new THREE.Group()
  private panels = new Map<number, { key: string; mesh: THREE.Mesh; map: THREE.CanvasTexture }>()
  private blank?: THREE.Texture
  constructor() {
    for (let p = 0; p < MARKS.panels; p++) this.panel(p, [])
  }
  show(marks: Mark[]) {
    const by = new Map<number, Mark[]>()
    for (const m of marks) if (m.slot < MARKS.count) { const p = Math.floor(m.slot / MARKS.each); by.set(p, [...(by.get(p) ?? []), m]) }
    for (const [p, list] of by) this.panel(p, list)
    for (const [p, was] of this.panels) if (!by.has(p) && was.key !== '[]') this.panel(p, [])
  }
  private panel(p: number, list: Mark[]) {
    const key = JSON.stringify(list), was = this.panels.get(p)
    if (was?.key === key) return
    const map = list.length ? this.draw(list) : (this.blank ??= this.draw([]))
    if (was) { if (was.map !== this.blank) was.map.dispose(); (was.mesh.material as THREE.MeshStandardMaterial).map = map; was.map = map as THREE.CanvasTexture; was.key = key; return }
    const { x, z, ry } = markAt(p * MARKS.each), w = markWalls.find((q) => q.ry === ry)!, first = markWalls[0].panels, n = p < first ? p : p - first
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(MARKS.panel - 0.2, MARKS.rows * MARKS.h), new THREE.MeshStandardMaterial({ map, roughness: 0.42, metalness: 0.15 }))
    const mid = (n + 0.5) * MARKS.panel
    mesh.position.set(ry === 0 ? w.x + mid : x, MARKS.y + (MARKS.rows * MARKS.h) / 2, ry === 0 ? z : w.z + mid); mesh.rotation.y = ry; mesh.receiveShadow = true
    this.group.add(mesh); this.panels.set(p, { key, mesh, map: map as THREE.CanvasTexture })
  }
  private draw(list: Mark[]) {
    const c = document.createElement('canvas'), w = MARKS.panel - 0.2, h = MARKS.rows * MARKS.h
    c.width = Math.round(w * PX); c.height = Math.round(h * PX)
    const g = c.getContext('2d')!, cw = c.width / MARKS.cols, ch = c.height / MARKS.rows
    g.fillStyle = '#1b1c20'; g.fillRect(0, 0, c.width, c.height)
    for (let k = 0; k < 2600; k++) { g.fillStyle = `rgba(${k % 2 ? '255,255,255' : '0,0,0'},.07)`; g.fillRect(Math.random() * c.width, Math.random() * c.height, 2, 2) }
    g.strokeStyle = 'rgba(214,186,124,.22)'; g.lineWidth = 1.5
    for (let q = 0; q < MARKS.each; q++) g.strokeRect((q % MARKS.cols) * cw + 8, Math.floor(q / MARKS.cols) * ch + 7, cw - 16, ch - 14)
    for (const m of list) {
      const q = m.slot % MARKS.each, x = (q % MARKS.cols) * cw + 8, y = Math.floor(q / MARKS.cols) * ch + 7, W = cw - 16, H = ch - 14
      g.globalAlpha = m.hidden ? 0.3 : 1
      const metal = g.createLinearGradient(x, y, x + W, y + H); metal.addColorStop(0, '#d9bd7c'); metal.addColorStop(0.45, '#f4e3b4'); metal.addColorStop(1, '#b8954f')
      g.fillStyle = metal; g.fillRect(x, y, W, H)
      g.fillStyle = /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#7a1f2b'; g.fillRect(x, y, 9, H)
      g.fillStyle = '#5b4a26'; for (const sx of [18, W - 9]) for (const sy of [9, H - 9]) { g.beginPath(); g.arc(x + sx, y + sy, 2.6, 0, 7); g.fill() }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#2a1e0b'
      const mid = x + 9 + (W - 9) / 2, room = W - 44
      let size = 25; const face = () => (g.font = `700 ${size}px Georgia, serif`); face()
      while (g.measureText(m.name).width > room && size > 12) { size--; face() }
      g.fillText(m.name, mid, y + 20, room)
      g.font = 'italic 17px Georgia, serif'
      const lines: string[] = ['']
      for (const word of m.text.split(/\s+/)) { const next = (lines[lines.length - 1] + ' ' + word).trim(); if (g.measureText(next).width > room && lines[lines.length - 1]) lines.push(word); else lines[lines.length - 1] = next }
      lines.slice(0, 2).forEach((t, k) => g.fillText(t, mid, y + (lines.length > 1 ? 45 + k * 19 : 54), room))
    }
    g.globalAlpha = 1
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
    return t
  }
}
