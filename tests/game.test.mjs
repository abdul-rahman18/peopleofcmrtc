import test from 'node:test'
import assert from 'node:assert/strict'
import { MARKS, classDoors, markAt, canteen, chores, edge, floorAt, foods, ground, hall, hallFloor, gym, inside, levelFor, library, GROUND_Y, heightAt, liftAt, noticeBoards, paintWalls, places, placeAt, roundOf, wings, xpFor } from '../src/game/plan.ts'
import { sameLook, tidyLook } from '../src/game/looks.ts'
import { clubs } from '../src/game/clubs.ts'
import { COLLEGE, glide, keepOut, SLOTS, slotAt, SPEED, standRect, STARTER, tidy } from '../src/game/cycling.ts'
import { practice } from '../src/game/practice.ts'
import { hourAt, sunAt } from '../src/game/sky.ts'

test('every place is inside the campus boundary', () => {
  for (const r of [...wings.map((w) => w.rect), library, gym, canteen, ground]) {
    assert.ok(r[0] >= edge[0] && r[1] <= edge[1] && r[2] >= edge[2] && r[3] <= edge[3], String(r))
  }
  for (const p of [...chores.flatMap((c) => c.spots), ...noticeBoards]) assert.ok(inside(edge, p[0], p[1]))
  assert.equal(new Set(paintWalls.map((w) => w.id)).size, 4)
})
test('blocks A, B and C follow one another from the gate', () => {
  assert.deepEqual(wings.map((w) => w.id), ['block-a', 'block-b', 'block-c'])
  assert.ok(wings[0].rect[3] > wings[1].rect[3] && wings[1].rect[3] > wings[2].rect[3])
})
test('the auditorium sits above the library and its stairs meet the hall', () => {
  assert.equal(placeAt(-50, -170, 0.75).id, 'library')
  assert.equal(placeAt(-50, -170, 7).id, 'auditorium')
  assert.equal(placeAt(-76, -165).id, 'auditorium')
  let y = 0
  for (let z = -160; z >= -186; z -= 0.1) { const h = floorAt(-76.3, z, y); assert.ok(h >= y - 1e-9 && h - y < 0.2, `step at ${z}`); y = h }
  assert.equal(y, 9)
  assert.equal(floorAt(-68, -183.4, y), 9)
  for (let x = -68; x < -33.5; x += 0.1) { const h = floorAt(x, -179.2, y); assert.ok(Math.abs(h - y) < 0.2); y = h }
  assert.ok(y > hall.y0 && hallFloor(-30, -173) < hall.y1)
  assert.ok(floorAt(-50, -170, 0.75) < 1)
})

test('the library, gym and auditorium need levels and the rest of the campus does not', () => {
  const level = Object.fromEntries(places.map((p) => [p.id, p.level]))
  assert.equal(level.library, 2)
  assert.equal(level.gym, 3)
  assert.equal(level.auditorium, 3)
  assert.ok(places.filter((p) => !['library', 'gym', 'auditorium'].includes(p.id)).every((p) => p.level <= 1))
  assert.equal(placeAt(-51, -170).id, 'library')
  assert.equal(levelFor(xpFor(3)), 3)
  assert.equal(levelFor(xpFor(3) - 1), 2)
})
test('each chore round picks different spots, in one block where the work is in rooms', () => {
  for (const c of chores) {
    const seen = new Set()
    for (let i = 0; i < 40; i++) {
      const r = roundOf(c)
      assert.equal(r.length, c.pick, c.id)
      assert.equal(new Set(r.map(String)).size, c.pick)
      if (c.near) assert.equal(new Set(r.map(([x, z]) => placeAt(x, z).id)).size, 1)
      seen.add(r.map(String).join())
    }
    assert.ok(seen.size > 1)
  }
})
test('a campus day is 15 real minutes with the sun up at noon and down at midnight', () => {
  assert.ok(Math.abs(hourAt(0) - hourAt(900000)) < 1e-9)
  assert.ok(sunAt(12).y > 0.7)
  assert.ok(sunAt(0).y < -0.7)
})
test('practice play charges for food and caps chores each day', async () => {
  const b = practice(), food = foods[0]
  await assert.rejects(b.buyFood(food.id))
  for (let k = 0; k < 5; k++) await b.completeChore('pick-litter')
  await assert.rejects(b.completeChore('pick-litter'))
  assert.equal((await b.me()).points, 25)
})
test('the seating steps go down to the ground one step at a time', () => {
  let last = heightAt(-14, -60), drops = 0
  assert.equal(last, 0)
  for (let x = -14; x > -20; x -= 0.05) {
    const y = heightAt(x, -60)
    assert.ok(y <= last + 1e-9 && last - y < 0.4, `${last} to ${y} at ${x}`)
    if (last - y > 0.05) drops++
    last = y
  }
  assert.equal(drops, 6)
  assert.ok(Math.abs(last - GROUND_Y) < 1e-9)
})
test('every block has a lift inside it, and nothing else does', () => {
  for (const w of wings) { const l = liftAt(w.id); assert.ok(l && inside(w.rect, l.x, l.z)) }
  assert.ok(!liftAt('library'))
})
test('each club has its own id', () => {
  assert.equal(clubs[0].id, 'codeoholics')
  assert.equal(new Set(clubs.map((c) => c.id)).size, clubs.length)
})
test('the cycle stand has 50 separate places on open, flat ground beside the gate', () => {
  const at = Array.from({ length: SLOTS }, (_, k) => slotAt(k))
  assert.equal(at.length, 50)
  assert.equal(new Set(at.map((s) => s.x.toFixed(2))).size, 50)
  for (const s of at) {
    assert.ok(inside(standRect, s.x, s.z) && inside(edge, s.x, s.z) && heightAt(s.x, s.z) === 0)
    for (const t of [-16, -30, -44, -58]) assert.ok(Math.abs(s.x - t) > 0.6, 'clear of the trees')
  }
})
test('a cycle never outruns the speed limit, turns only as tightly as it can, and brakes to a stop', () => {
  const r = { yaw: 0, v: 0, steer: 0, lean: 0, pedal: false, brake: false }
  for (let k = 0; k < 600; k++) { glide(r, { yaw: 0, speed: SPEED.fast }, 1 / 60); assert.ok(r.v <= SPEED.fast + 1e-9 && r.v < 9) }
  assert.ok(r.v > 7.5)
  const before = r.yaw
  glide(r, { yaw: 1.5, speed: SPEED.fast }, 1 / 60)
  assert.ok(Math.abs(r.yaw - before) < 0.03)
  for (let k = 0; k < 240; k++) glide(r, null, 1 / 60, true)
  assert.equal(r.v, 0)
})
test('cycles stay out of buildings and off the seating steps', () => {
  for (const [x, z] of [[40, -30], [-50, -170], [-100, -170], [-15.5, -80], [-60, -151]]) { const p = { x, z }; assert.ok(keepOut(p)); assert.ok(!keepOut({ ...p }, 0.44)) }
  for (const [x, z] of [[0, -40], [-60, -80], [-50, -8]]) assert.ok(!keepOut({ x, z }))
})
test('cycle designs need their level, and anything unknown is dropped', async () => {
  const b = practice()
  await b.join('Test Player', { model: 'arjun' })
  await assert.rejects(b.saveCycle(STARTER), /level 2/)
  const d = tidy({ style: 'tank', frame: 'red', trim: '#ABCDEF', extras: ['glow', 'rocket'] })
  assert.deepEqual([d.style, d.frame, d.trim, d.extras], [COLLEGE.style, COLLEGE.frame, '#abcdef', ['glow']])

})

test('name plates have their own place on the two walls of the garden', () => {
  const seen = new Set()
  for (let s = 0; s < MARKS.count; s++) {
    const p = markAt(s)
    assert.equal(placeAt(p.x, p.z).id, 'garden', `slot ${s}`)
    seen.add([p.x.toFixed(2), p.y.toFixed(2), p.z.toFixed(2)].join())
  }
  assert.equal(seen.size, MARKS.count)
  assert.equal(classDoors.length, 6)
})

test('a look keeps only what the game can draw', () => {
  const look = tidyLook({ model: 'dev', top: '#AA0000', hair: 'red', glasses: 'sun', cap: 'crown' })
  assert.deepEqual([look.top, look.hair, look.glasses, look.cap, look.bag], ['#aa0000', null, 'sun', 'none', 'none'])
  assert.ok(sameLook({ model: 'dev' }, { model: 'dev', cap: 'none', top: null }))
  assert.ok(!sameLook({ model: 'dev' }, { model: 'dev', top: '#000000' }))
})
