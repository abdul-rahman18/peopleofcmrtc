import test from 'node:test'
import assert from 'node:assert/strict'
import { covers, Match, meet, OUT_MS, push, READY_MS, room, spawnAt, squirt, TICK } from '../src/game/water/rules'
import { Bot } from '../src/game/water/bot'

const duel = () => new Match([{ id: 'a', name: 'A', character: null, team: 0 }, { id: 'b', name: 'B', character: null, team: 1 }], 0)
/** Puts two players four metres apart in the open and starts the match. */
function faceOff() {
  const m = duel(), a = m.players.get('a'), b = m.players.get('b')
  Object.assign(a, { x: 5.5, z: -1.5, yaw: 0 }); Object.assign(b, { x: 5.5, z: 1.9, yaw: Math.PI })
  return { m, a, b, now: READY_MS }
}
const report = (p, fire = 0, now = 0) => [p.x, 0, p.z, p.yaw, p.pitch, fire, now]

test('the arena treats both teams alike and nobody starts inside a wall', () => {
  for (const c of covers) assert.ok(covers.some((d) => Math.abs(d.x0 + c.x1) < 1e-9 && Math.abs(d.z0 + c.z1) < 1e-9 && d.h === c.h), JSON.stringify(c))
  for (const t of [0, 1]) for (let k = 0; k < 4; k++) { const s = spawnAt(t, k), p = { ...s }; push(p); assert.deepEqual([p.x, p.z], [s.x, s.z]) }
})
test('water is stopped by cover and passes over low cover', () => {
  assert.ok(meet({ x: -2.6, y: 0.8, z: -3.5 }, { x: -2.6, y: 0.8, z: -1.5 }))
  assert.equal(meet({ x: -2.6, y: 1.5, z: -3.5 }, { x: -2.6, y: 1.5, z: -1.5 }), null)
  assert.ok(meet({ x: 0, y: 1, z: -12 }, { x: 0, y: 1, z: -9 }))
  assert.ok(Math.abs(squirt({ x: 5.5, y: 0, z: 0 }, 0, 0, 3).at.z) < room.z)
})
test('a steady aim soaks the other player, scores once and sends them back to their side', () => {
  const { m, a, b } = faceOff()
  let now = READY_MS, soaked = 0, spawned
  while (now < READY_MS + 4000 && !soaked) {
    now += TICK
    m.input('a', report(a, 1, now), now); m.input('b', report(b, 0, now), now)
    for (const h of m.step(now).tick.h) if (h[5]) soaked++
  }
  assert.equal(soaked, 1)
  assert.deepEqual(m.score, [1, 0])
  assert.ok(now - READY_MS > 900, 'takes more than an instant')
  for (let end = now + OUT_MS + 200; now < end;) { now += TICK; spawned ??= m.step(now).spawns.get('b') }
  assert.deepEqual([spawned.x, spawned.z], [b.x, b.z])
  assert.ok(b.z > 10 && b.wet === 0)
})
test('nobody can fire early, run too fast, pass through walls or spray without water', () => {
  const m = duel(), a = m.players.get('a')
  m.input('a', report(a, 1, 1000), 1000); m.step(1000)
  assert.equal(a.shots, 0)
  let now = READY_MS + 50
  m.input('a', [a.x, 0, 13, 0, 0, 0, now], now)
  assert.notEqual(a.z, 13)
  // Tiny steps sent as fast as possible add up to a run and the four metres saved while standing still
  Object.assign(a, { x: 8, z: -13 }); const from = a.z
  for (let k = 0; k < 40; k++) { now += 25; m.input('a', [8, 0, a.z + 0.5, 0, 0, 0, now], now) }
  assert.ok(a.z - from < 9.6, `${a.z - from} metres in a second`)
  Object.assign(a, { x: 0, z: -11, stride: 4, at: now })
  m.input('a', [0, 0, -9, 0, 0, 0, now], now)
  assert.equal(a.z, -11)
  for (const bad of [null, [1], [NaN, 0, 0, 0, 0, 0, 0], ['1', 0, 0, 0, 0, 0, 0]]) m.input('a', bad, now)
  assert.equal(a.z, -11)
  Object.assign(a, { tank: 10 }); const shots = a.shots
  for (let k = 0; k < 40; k++) { now += TICK; m.input('a', report(a, 1, now), now); m.step(now) }
  assert.equal(a.shots - shots, 5)
})
test('leaving ends the match for the other team and keeps the scores', () => {
  const { m } = faceOff()
  m.remove('b'); m.step(READY_MS + 100)
  assert.equal(m.end.why, 'left'); assert.equal(m.end.winner, 0); assert.equal(m.end.rows.length, 2)
})
test('the computer finds its opponent and can finish a match', () => {
  const m = duel(), a = new Bot('a'), b = new Bot('b')
  let now = 0
  while (!m.end && now < 200000) { now += TICK; m.input('a', a.think(m, now), now); m.input('b', b.think(m, now), now); m.step(now) }
  console.log('score', m.score, 'after', Math.round((now - READY_MS) / 1000), 's', m.end.why)
  assert.ok(m.end && m.score[0] + m.score[1] >= 2)
})
