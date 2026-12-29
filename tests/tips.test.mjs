import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { chores, xpFor } from '../src/game/plan.ts'
import { opens, pay, tipFor, ways, xpLeft } from '../src/game/tips.ts'

const sql = readdirSync('supabase/migrations').sort().map((f) => readFileSync(`supabase/migrations/${f}`, 'utf8')).join('\n')
const me = (o = {}) => ({ level: 1, xp: 0, tokens: 0, energy: 100, tired: false, choresToday: {}, ...o })

test('the pay shown to players is the pay in the database', () => {
  const rows = [...sql.matchAll(/\('([a-z]+)','(?:campus|sport|gym|study)','\{[^}]*\}',(\d+),(\d+),(-?\d+)/g)]
  assert.equal(rows.length, Object.keys(pay).length)
  for (const [, id, tokens, xp, energy] of rows) assert.deepEqual(pay[id], { xp: +xp, tokens: +tokens, energy: +energy }, id)
  for (const c of chores) assert.ok(sql.includes(`${c.points},${c.xp},${c.perDay},`) && new RegExp(`\\('${c.id}','[^']*',${c.points},${c.xp},${c.perDay},`).test(sql), c.id)
})
test('the page knows what is left and what opens', () => {
  assert.equal(xpLeft(me()), 50)
  assert.equal(xpLeft(me({ level: 2, xp: 60.4 })), Math.ceil(xpFor(3) - 60.4))
  assert.equal(opens(2), 'The library opens at level 2.')
  assert.equal(opens(9), '')
  assert.equal(ways(1)[0].name, 'Class')
  assert.equal(ways(3)[0].name, 'Weights or treadmill')
})
test('tips follow what a new player does, once each', () => {
  const seen = new Set(), next = (o) => { const t = tipFor(me(o), seen); if (t) seen.add(t.id); return t?.id }
  assert.equal(next(), 'chore')
  assert.equal(next(), undefined)
  const worked = { choresToday: { 'pick-litter': 1 } }
  assert.equal(next({ ...worked, xp: 5 }), 'class')
  assert.equal(next({ ...worked, xp: 9 }), 'sport')
  assert.equal(next({ ...worked, energy: 20, tokens: 10 }), 'energy')
  assert.equal(next({ ...worked, level: 2, xp: 60, tokens: 10 }), 'library')
  assert.equal(next({ ...worked, level: 3, xp: 210, tokens: 10 }), 'gym')
  assert.equal(tipFor(me({ level: 18, xp: 15000, energy: 80 }), new Set()), undefined)
})

test('a football goal pays what the database pays', async () => {
  const { GOAL } = await import('../src/game/tips.ts')
  assert.match(sql, new RegExp(`game\\.pay\\(p\\.id,'goal','football',1,${GOAL.tokens},${GOAL.points},0\\)`))
  assert.match(sql, new RegExp(`interval '${GOAL.wait} seconds' then raise exception 'Goal rewards`))
  assert.match(sql, new RegExp(`kind='goal' and ref='football'\\)>=${GOAL.perDay} then`))
})
