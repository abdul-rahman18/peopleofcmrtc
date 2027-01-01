import { GRID, seats, type Explored } from './explore'
import { canteen, court, edge, garden, markWalls, MARKS, goal, ground, gym, hostel, library, liftAt, pitch, shed, wings, type Rect } from './plan'
import { pads } from './parkour'

/** Draws the campus from above, with everything the player has not explored dark, grey and blurred. */

/** The part of the world on the map, in metres. North, the gate side, is up. */
export const WORLD = { x0: -196, x1: 104, z0: -288, z1: 60 }
export type Tree = { kind: string; x: number; z: number; s: number }
const blank = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c }
const pen = (c: HTMLCanvasElement) => c.getContext('2d')!

export class Chart {
  readonly canvas: HTMLCanvasElement
  private colour: HTMLCanvasElement
  private dark: HTMLCanvasElement
  private lit: HTMLCanvasElement
  private seen = -1

  /** scale is in pixels for each metre. */
  constructor(private map: Explored, trees: Tree[], readonly scale: number) {
    const w = (WORLD.x1 - WORLD.x0) * scale, h = (WORLD.z1 - WORLD.z0) * scale
    this.canvas = blank(w, h); this.colour = blank(w, h); this.lit = blank(w, h); this.dark = blank(w, h)
    draw(this.world(pen(this.colour)), trees)
    const c = pen(this.dark)
    // Shrinking and growing the picture blurs it in every browser
    const small = blank(w / scale / 5, h / scale / 5), s = pen(small)
    s.imageSmoothingQuality = 'high'; s.drawImage(this.colour, 0, 0, small.width, small.height)
    c.imageSmoothingQuality = 'high'; c.drawImage(small, 0, 0, w, h)
    c.globalCompositeOperation = 'saturation'; c.fillStyle = '#808080'; c.fillRect(0, 0, w, h)
    c.globalCompositeOperation = 'multiply'; c.fillStyle = '#3c3e43'; c.fillRect(0, 0, w, h)
    c.globalCompositeOperation = 'source-over'
    outlines(this.world(c))
    // The picture melts into the plain dark around it
    c.setTransform(1, 0, 0, 1, 0, 0)
    for (const [x0, y0, x1, y1] of [[0, 0, w * 0.06, 0], [w, 0, w * 0.94, 0], [0, 0, 0, h * 0.06], [0, h, 0, h * 0.94]]) { const f = c.createLinearGradient(x0, y0, x1, y1); f.addColorStop(0, '#25272a'); f.addColorStop(1, 'rgba(37,39,42,0)'); c.fillStyle = f; c.fillRect(0, 0, w, h) }
  }
  private world(c: CanvasRenderingContext2D) { const s = this.scale; c.setTransform(-s, 0, 0, -s, WORLD.x1 * s, WORLD.z1 * s); return c }
  /** Where a spot is on the picture, in its pixels. */
  at(x: number, z: number): [number, number] { return [(WORLD.x1 - x) * this.scale, (WORLD.z1 - z) * this.scale] }

  /** Draws again only after something new was opened. */
  refresh() {
    if (this.seen === this.map.version) return this.canvas
    this.seen = this.map.version
    const c = pen(this.canvas), { width: w, height: h } = this.canvas
    c.globalCompositeOperation = 'source-over'
    if (this.map.whole) { c.drawImage(this.colour, 0, 0); return this.canvas }
    // One pixel for each square, stretched, gives the opened parts a soft edge. The outer ring stays dark, so the light fades there too
    const m = blank(GRID.w, GRID.h), g = pen(m), px = g.createImageData(GRID.w, GRID.h)
    for (let k = 0; k < this.map.cells.length; k++) if (this.map.cells[k] && k % GRID.w && (k + 1) % GRID.w && k >= GRID.w && k < this.map.cells.length - GRID.w) { const t = px.data.length - 4 - k * 4; px.data[t] = 255; px.data[t + 1] = 240; px.data[t + 2] = 190; px.data[t + 3] = 255 }
    g.putImageData(px, 0, 0)
    const [x, y] = this.at(GRID.x + GRID.w * GRID.size, GRID.z + GRID.h * GRID.size), mw = GRID.w * GRID.size * this.scale, mh = GRID.h * GRID.size * this.scale
    c.drawImage(this.dark, 0, 0)
    // A faint light spills past the edge
    const wide = blank(GRID.w / 2.5, GRID.h / 2.5), o = pen(wide)
    o.imageSmoothingQuality = 'high'; o.drawImage(m, 0, 0, wide.width, wide.height)
    c.imageSmoothingQuality = 'high'; c.globalAlpha = 0.22; c.drawImage(wide, x, y, mw, mh); c.globalAlpha = 1
    const l = pen(this.lit)
    l.globalCompositeOperation = 'copy'; l.imageSmoothingQuality = 'high'; l.drawImage(m, x, y, mw, mh)
    l.globalCompositeOperation = 'source-in'; l.drawImage(this.colour, 0, 0)
    c.drawImage(this.lit, 0, 0, w, h)
    return this.canvas
  }
}

const buildings: Rect[] = [...wings.map((w) => w.rect), library, gym, canteen, hostel, shed]
/** The open courtyard in the middle of each block. */
const yards: Rect[] = wings.map((w) => { const z = (w.rect[2] + w.rect[3]) / 2; return [29, 47, z - 7, z + 7] })
const lanes: Rect[] = [[-7, 10.6, -212, 42], [-145, -7, -158.6, -152.6], [-7, 14, -206, -136], [-24, -7, -236, -152.6], [-56, -24, -205.6, -189], [-163, -154, -11, 42], [-154, -7, -10.6, -4.4], [-154, -144.4, -14, -10.6], [-148.4, -144.4, -158, -14]]
const path = (c: CanvasRenderingContext2D, r: Rect) => c.rect(r[0], r[2], r[1] - r[0], r[3] - r[2])

function outlines(c: CanvasRenderingContext2D) {
  c.strokeStyle = 'rgba(214,218,224,.2)'; c.lineWidth = 0.55
  c.beginPath(); for (const r of [...buildings, ...yards, ground, garden]) path(c, r); c.stroke()
  c.strokeStyle = 'rgba(214,218,224,.09)'; c.beginPath(); for (const r of lanes) path(c, r); c.stroke()
  c.strokeStyle = 'rgba(214,218,224,.32)'; c.lineWidth = 0.8; c.strokeRect(edge[0], edge[2], edge[1] - edge[0], edge[3] - edge[2])
}

function draw(c: CanvasRenderingContext2D, trees: Tree[]) {
  const box = (r: Rect, f: string) => { c.fillStyle = f; c.fillRect(r[0], r[2], r[1] - r[0], r[3] - r[2]) }
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  box([WORLD.x0, WORLD.x1, WORLD.z0, WORLD.z1], '#8fae62')
  for (let q = 0; q < 260; q++) { c.fillStyle = q % 2 ? 'rgba(120,152,78,.35)' : 'rgba(196,188,120,.28)'; c.beginPath(); c.ellipse(WORLD.x0 + rnd() * 300, WORLD.z0 + rnd() * 348, 5 + rnd() * 18, 4 + rnd() * 10, rnd() * 3, 0, 7); c.fill() }
  // The road outside, with its centre line
  box([WORLD.x0, WORLD.x1, 41, 53], '#f6efe0'); box([WORLD.x0, WORLD.x1, 42, 52], '#6d7178'); for (let x = WORLD.x0; x < WORLD.x1; x += 9) box([x, x + 4, 46.8, 47.2], '#f7e9b4')
  box(edge, '#a5cc6b')
  // The ground: grass at the rim, clay in the middle
  box(ground, '#c79a63')
  for (let q = 0; q < 150; q++) {
    const x = ground[0] + rnd() * (ground[1] - ground[0]), z = ground[2] + rnd() * (ground[3] - ground[2])
    c.fillStyle = Math.hypot(x - pitch.x, z - pitch.z) > 40 ? 'rgba(158,190,96,.4)' : 'rgba(224,176,120,.35)'
    c.beginPath(); c.ellipse(x, z, 3 + rnd() * 9, 2 + rnd() * 6, rnd() * 3, 0, 7); c.fill()
  }
  c.strokeStyle = '#efe3cb'; c.lineWidth = 0.5; for (const d of [0, 0.9, 1.8]) { c.beginPath(); c.moveTo(-14.4 - d, -16.6); c.lineTo(-14.4 - d, -152.6 + d); c.lineTo(-139.5, -152.6 + d); c.stroke() }
  for (const r of lanes) box([r[0] - 0.4, r[1] + 0.4, r[2] - 0.4, r[3] + 0.4], '#cfc4ae')
  for (const r of lanes) box(r, '#f3ead8')
  // Courts and pitches
  const lines = (r: Rect, f: string) => { box(r, f); c.strokeStyle = '#fff'; c.lineWidth = 0.35; c.strokeRect(r[0] + 0.5, r[2] + 0.5, r[1] - r[0] - 1, r[3] - r[2] - 1) }
  const round = (x: number, z: number, d: number) => { c.beginPath(); c.arc(x, z, d, 0, 7); c.stroke() }
  c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 0.4; round(pitch.x, pitch.z, 30)
  box([pitch.x - 1.6, pitch.x + 1.6, pitch.z - 11, pitch.z + 11], '#efdca6')
  lines([court.x - court.w / 2 - 1, court.x + court.w / 2 + 1, court.z - court.l / 2 - 1, court.z + court.l / 2 + 1], '#2f9c86'); round(court.x, court.z, 1.8)
  for (const [x, z, w, l] of [[-55, -139.5, 9, 18], [-70, -139.5, 9, 18], [-85, -139.5, 10, 16], [-104, -140, 20, 15], [-31, -112, 9, 7.5]]) lines([x - w / 2, x + w / 2, z - l / 2, z + l / 2], '#d2734f')
  for (const [x, z] of [[goal.x, goal.z], [-130, -30], [-112, -128]]) { c.strokeStyle = '#fff'; c.lineWidth = 0.6; c.strokeRect(x - 1.6, z - 0.8, 3.2, 1.6) }
  // The parkour course
  for (const p of pads) box([p.x - p.w / 2, p.x + p.w / 2, p.z - p.d / 2, p.z + p.d / 2], '#7a2226')
  // Buildings: a shadow, the roof, and a lighter rim
  const roof = (r: Rect, f: string, rim: string) => { c.fillStyle = 'rgba(40,50,40,.32)'; c.fillRect(r[0] - 2.4, r[2] - 2.4, r[1] - r[0], r[3] - r[2]); box(r, f); c.strokeStyle = rim; c.lineWidth = 1; c.strokeRect(r[0] + 0.7, r[2] + 0.7, r[1] - r[0] - 1.4, r[3] - r[2] - 1.4) }
  for (let q = 0; q < 26; q++) { const x = 74 + rnd() * 22, z = -285 + rnd() * 205; roof([x, x + 8 + rnd() * 6, z, z + 8 + rnd() * 6], ['#ded6c6', '#cfc7ba', '#e7e1d5'][q % 3], '#f7f3ea') }
  roof([95, 145, -60, 10], '#c9ccd0', '#e2e4e6'); roof(hostel, '#d9c7b8', '#f2e7dc'); roof(shed, '#c96f50', '#e39a7d')
  for (const w of wings) {
    roof(w.rect, '#dfe4e0', '#ffffff')
    const l = liftAt(w.id)
    if (l) box([l.x - 2, l.x + 2, l.z - 3, l.z], '#b8c2c0')
  }
  yards.forEach((r, k) => { box(r, wings[k].id === 'block-b' ? '#d8cbb2' : '#93c063'); c.strokeStyle = '#a9b5ae'; c.lineWidth = 0.5; c.strokeRect(r[0], r[2], r[1] - r[0], r[3] - r[2]) })
  roof(library, '#4b8fdc', '#8fc0f5'); roof(gym, '#b5573d', '#dd8a6e'); roof(canteen, '#f0c35c', '#fbe2a4')
  // The remembrance garden and its two walls of names
  box(garden, '#9fd07a'); c.strokeStyle = '#e9e2cf'; c.lineWidth = 0.8; c.strokeRect(garden[0], garden[2], garden[1] - garden[0], garden[3] - garden[2])
  for (const w of markWalls) { const long = w.panels * MARKS.panel; box(w.ry === 0 ? [w.x, w.x + long, w.z - 0.6, w.z + 0.6] : [w.x - 0.6, w.x + 0.6, w.z, w.z + long], '#7d6a58') }
  for (const [x, z] of seats) box([x - 0.5, x + 0.5, z - 1.1, z + 1.1], '#8a5a34')
  c.strokeStyle = '#7b5b46'; c.lineWidth = 1; c.strokeRect(edge[0], edge[2], edge[1] - edge[0], edge[3] - edge[2])
  box([-7.4, 7.4, -1.6, 1.6], '#3a3d42'); box([-163, -154, -0.8, 0.8], '#3a3d42')
  for (const t of trees) {
    if (t.x < WORLD.x0 || t.x > WORLD.x1 || t.z < WORLD.z0 || t.z > WORLD.z1) continue
    const r = t.kind === 'bush' ? 0.7 * t.s : t.kind === 'palm' ? 1.7 * t.s : 2.7 * t.s
    c.fillStyle = 'rgba(38,66,30,.3)'; c.beginPath(); c.arc(t.x - 0.7, t.z - 0.7, r, 0, 7); c.fill()
    c.fillStyle = t.kind === 'bush' ? '#6ea449' : t.kind === 'palm' ? '#7cb450' : '#5b9440'; c.beginPath(); c.arc(t.x, t.z, r, 0, 7); c.fill()
  }
}
