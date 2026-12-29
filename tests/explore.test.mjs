import test from 'node:test'
import assert from 'node:assert/strict'
import { Explored, GRID, secrets, spots } from '../src/game/explore.ts'
import { edge, inside } from '../src/game/plan.ts'

const memory = new Map()
globalThis.localStorage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) }
/** A server that keeps what it is told, or refuses. */
const server = (down = false) => {
  const s = { cells: null, finds: [], down, explored: async () => { if (s.down) throw Error('off'); return { cells: s.cells, x: 5, z: -20, finds: s.finds } }, explore: async (c) => { if (s.down) throw Error('off'); return (s.cells = c) }, find: async (id) => { if (s.down) throw Error('off'); return (s.finds = [...new Set([...s.finds, id])]) } }
  return s
}

test('every named spot lies on the map', () => {
  assert.equal(GRID.w * GRID.h, 2112, 'the database expects 2112 squares')
  for (const s of [...spots, ...secrets]) assert.ok(inside(edge, s.x, s.z), s.name)
  assert.equal(new Set(spots.map((s) => s.id)).size, spots.length)
})
test('walking opens the map, and names appear only after going there', async () => {
  memory.clear()
  const m = new Explored(), s = server()
  await m.load('a', s)
  assert.equal(m.known().length, 0)
  assert.ok(m.walk(0, -4).found.some((f) => f.id === 'gate'))
  assert.ok(m.lit(5, -8) && !m.lit(-51, -160))
  assert.ok(!m.known().some((k) => k.id === 'library'))
  assert.equal(m.walk(0.5, -4), null)
  assert.equal(await m.save(), true)
  // Another computer: only the server's copy is there
  memory.clear()
  const again = new Explored(), last = await again.load('a', s)
  assert.ok(again.lit(5, -8) && again.saved)
  assert.deepEqual([last.x, last.z], [5, -20])
})
test('nothing is lost when the server cannot be reached', async () => {
  memory.clear()
  const m = new Explored(), s = server(true)
  await m.load('b', s)
  m.walk(0, -4)
  m.find('pump-room')
  assert.equal(await m.save(true), false)
  const later = new Explored()
  s.down = false
  await later.load('b', s)
  assert.ok(later.lit(0, -4) && later.has('pump-room') && !later.saved)
  assert.equal(await later.save(), true)
  assert.ok(s.cells.includes('1') && s.finds.includes('pump-room') && later.saved)
  const other = new Explored()
  await other.load('c', server())
  assert.ok(!other.lit(0, -4) && !other.has('pump-room'), 'another player on this browser starts dark')
})
test('secrets are shown only to those who found them, even on a finished map', async () => {
  memory.clear()
  const m = new Explored()
  await m.load('d', server())
  for (let x = edge[0] + 2; x < edge[1]; x += 5) for (let z = edge[2] + 2; z < edge[3]; z += 5) m.walk(x, z)
  assert.ok(m.whole && m.share === 1)
  assert.equal(m.known().length, spots.length)
  assert.ok(!m.known().some((k) => k.kind === 'secret') && !spots.some((k) => k.kind === 'secret'))
  m.find('pump-room')
  assert.ok(m.known().some((k) => k.id === 'pump-room'))
})
