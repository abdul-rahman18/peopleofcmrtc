import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { carry, checkpoints, padAt, padFloor, pads, parkourRect, TOP } from '../src/game/parkour.ts'
import { GROUND_Y, ground, inside } from '../src/game/plan.ts'

test('the course stands on the ground', () => {
  for (const p of pads) {
    assert.ok(inside(parkourRect, p.x, p.z))
    assert.ok(inside(ground, p.x, p.z))
  }
})

test('the server keeps the same checkpoints', () => {
  const sql = fs.readFileSync(new URL('../supabase/migrations/202612280019_parkour.sql', import.meta.url), 'utf8')
  for (const p of checkpoints)
    assert.ok(sql.includes(`(${p.cp},${p.x},${p.z},${+(p.w / 2).toFixed(2)},${+p.top.toFixed(2)},`), `checkpoint ${p.cp}`)
  assert.equal(TOP, 3)
})

// The same walking, jumping and falling as Game.move, on a keyboard
function jumps(a, b, speed, back, line) {
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, dt = 1 / 60
  let x = a.x - ux * back, z = a.z - uz * back, y = a.top, vx = 0, vz = 0, vy = 0, air = false, jumped = false
  for (let i = 0; i < 600; i++) {
    const tx = b.x - x, tz = b.z - z, d = Math.hypot(tx, tz) || 1, wx = (tx / d) * speed, wz = (tz / d) * speed
    const rate = 1 - Math.exp(-dt * (air ? 1.5 : Math.hypot(wx, wz) > Math.hypot(vx, vz) ? 5.5 : 8))
    vx += (wx - vx) * rate; vz += (wz - vz) * rate
    if (!jumped && !air && (x - a.x) * ux + (z - a.z) * uz >= line) { vy = 4.3; air = true; jumped = true }
    x += vx * dt; z += vz * dt
    const g = padFloor(x, z, y) ?? GROUND_Y
    if (air) { vy -= 12 * dt; y += vy * dt; if (y <= g) return Math.abs(g - b.top) < 0.01 }
    else if (y - g > 0.3) { air = true; vy = 0 }
    else y += (g - y) * Math.min(1, dt * 14)
  }
  return false
}

test('every jump can be made', () => {
  for (let i = 0; i + 1 < pads.length; i++) {
    const a = pads[i], b = pads[i + 1], half = Math.max(a.w, a.d) / 2
    let made = false
    for (const speed of [6, 3.2])
      for (let back = 0; back <= half && !made; back += 0.1)
        for (let line = -back; line <= half + 0.2 && !made; line += 0.05) made = jumps(a, b, speed, back, line)
    assert.ok(made, `pad ${i} to ${i + 1}`)
  }
})

test('a sliding pad carries whoever stands on it', () => {
  const p = pads.find((q) => q.move)
  const from = padAt(p, 10), to = padAt(p, 10.1)
  assert.deepEqual(carry(from.x, p.top, from.z, 10, 10.1), { x: to.x - from.x, z: to.z - from.z })
  assert.equal(carry(from.x, GROUND_Y, from.z, 10, 10.1), null)
  assert.equal(padFloor(from.x, from.z, p.top, 10), p.top)
})
