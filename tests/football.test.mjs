import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Vector3 } from 'three'
import { Football } from '../src/game/sports.ts'
import { footballField, footballGoals, heightAt } from '../src/game/plan.ts'

const floor = heightAt(footballField.x, footballField.z)
const spectator = new Vector3(footballField.x + 15, floor, footballField.z)
const stationary = new Vector3()
const make = () => new Football(new Object3D())
function advance(game, seconds, { me = spectator, step = 1 / 60, keeper = false, yaw = 0 } = {}) {
  for (let left = seconds; left > 1e-7; left -= step)
    game.update(Math.min(left, step), me, stationary, yaw, true, keeper)
}
function penalty(g, offset, power = 0.85) {
  const f = make()
  f.start(g.z, true)
  const player = new Vector3(g.x, floor, f.spot(g) - g.out * 0.5)
  const yaw = Math.atan2(offset, 10 * g.out)
  f.beginCharge(player)
  f.charge = power
  assert.ok(f.kick(player, yaw, 0.07))
  return f
}

test('dribble at sprint speed, turn into the other half and stop with the ball at the feet', () => {
  const f = make(), me = f.ball.p.clone().add(new Vector3(0, -f.ball.r, -0.53))
  let syncs = 0
  function run(vel, ticks, yaw) {
    for (let n = 0; n < ticks; n++) {
      me.addScaledVector(vel, 1/60)
      if (f.update(1/60, me, vel, yaw, true, false)) syncs++
      assert.ok(f.controlled)
      assert.ok(f.ball.p.distanceTo(me) < 1.05)
    }
  }
  run(new Vector3(0, 0, -6), 150, Math.PI)
  assert.ok(f.ball.p.z < footballField.z)
  run(new Vector3(4, 0, 0), 50, Math.PI / 2)
  run(stationary, 80, Math.PI / 2)
  assert.ok(Math.abs(f.ball.p.x - me.x - 0.53) < 0.04)
  assert.ok(syncs > 10 && syncs < 34)
})

test('shot preview agrees exactly with the kick, with independent direction, lift and strength', () => {
  const f = make(), p = f.ball.p.clone()
  f.beginCharge(spectator); assert.equal(f.charging, false)
  assert.equal(f.previewShot(spectator, 0, 0), undefined)
  f.beginCharge(p)
  const tap = f.previewShot(p, 0, -0.35)
  advance(f, 0.8, { me: p })
  const drive = f.previewShot(p, Math.PI/2, -0.35), chip = f.previewShot(p, Math.PI/2, 0.55)
  assert.ok(drive.vx > 3 * tap.vz)
  assert.ok(chip.vy > drive.vy + 6)
  assert.ok(Math.abs(chip.vz) < 1e-7)
  assert.deepEqual(f.kick(p, Math.PI/2, 0.55), { sport: 'football', ...chip })
  assert.equal(f.shots, 1)
  assert.equal(f.charging, false)
})

for (const g of footballGoals) {
  const end = g.out > 0 ? 'north' : 'south'
  test(`${end} goal requires the entire ball to cross, catches it in the sloped net and restarts once`, () => {
    for (const step of [1/24, 1/120]) {
      const f = penalty(g, 1.2), r = f.ball.r
      const impacts = []
      f.onNet = (end, point, speed) => impacts.push({ end, position: point.clone(), speed })
      let maxDepth = 0, previous = -10
      for (let n = 0; n < 1.4 / step; n++) {
        advance(f, step, { step })
        const depth = (f.ball.p.z - g.z) * g.out
        if (depth < r && previous < r && maxDepth < r) assert.equal(f.goals, 0)
        if (depth >= r) assert.equal(f.goals, 1)
        maxDepth = Math.max(maxDepth, depth)
        previous = depth
        assert.ok(depth <= g.depth - r + 0.02, 'ball escaped the back net')
      }
      assert.ok(maxDepth > 0.45)
      assert.ok(impacts.some(hit => hit.end === footballGoals.indexOf(g) && hit.speed > 2 && (hit.position.z - g.z) * g.out > 0))
      assert.equal(f.goals, 1)
      advance(f, 2)
      assert.ok(Math.abs(f.ball.p.z - f.spot(g)) < 1e-6)
      assert.equal(f.goals, 1)
    }
  })
  test(`${end} goalkeeper parries a central drive and leaves the rebound in play`, () => {
    const f = penalty(g, 0)
    advance(f, 0.70, { keeper: true })
    assert.equal(f.goals, 0)
    assert.match(f.note, /Saved/)
    assert.ok(f.ball.v.z * g.out < 0)
    assert.ok((f.ball.p.z - g.z) * g.out < 0)
    assert.ok(f.near(f.ball.p))
  })
  test(`${end} frame deflects fast shots off both uprights and the crossbar`, () => {
    const frameX = g.w/2 + g.postRadius
    for (const [offset, y, note] of [[frameX, 0.85, /post/], [-frameX, 0.85, /post/], [0, g.h + g.postRadius + 0.005, /bar/]]) {
      const f = make()
      f.receive({ x: g.x + offset, y: floor + y, z: g.z - 0.6 * g.out, vx: 0, vy: 0, vz: 25 * g.out })
      advance(f, 0.05, { step: 0.05 })
      assert.equal(f.goals, 0)
      assert.match(f.note, note)
      assert.ok(f.ball.v.z * g.out < 0)
    }
  })
}
test('opponent goals, reverse crossings, overhit shots and touchline restarts are distinct', () => {
  const g = footballGoals[0]
  for (const [x,y,z,vz,note] of [
    [g.x, 0.8, g.z-1, 15, /other player/],
    [g.x, 0.8, g.z+0.5, -15, /Move onto|Goal kick/],
    [g.x, 2.6, g.z-1, 15, /Over/], [g.x+2, 0.6, g.z-1, 15, /Wide/]
  ]) {
    const f=make()
    f.receive({ x, y: floor+y, z, vx:0, vy:0, vz })
    advance(f, .18)
    assert.equal(f.goals,0)
    assert.match(f.note,note)
  }
  const f=make(), line=footballField.x+footballField.w/2
  f.receive({ x:line-0.2, y:floor+0.3, z:footballField.z, vx:12, vy:0, vz:0 })
  advance(f,0.25)
  assert.match(f.note,/sideline/)
  advance(f,1)
  assert.ok(Math.abs(f.ball.p.x-(line-0.75)) < 1e-6)
  assert.equal(f.ball.p.z, footballField.z)
})

test('a kick after a dribble sends a corrective ball state beyond the live broadcast interval', () => {
  const f = make(), g = footballGoals[0], me = new Vector3(g.x, floor, f.spot(g) - 0.6)
  f.update(1 / 60, me, stationary, 0, true, false)
  f.beginCharge(me)
  const kick = f.kick(me, 0, 0.1)
  assert.ok(kick)
  let confirmation
  for (let tick = 1; tick < 15; tick++) {
    const message = f.update(1 / 60, spectator, stationary, 0, true, false)
    if (message) { assert.ok(tick / 60 > 0.1); confirmation = message }
  }
  assert.ok(confirmation)
  assert.equal(confirmation.sport, 'football')
  assert.ok(confirmation.z > kick.z && confirmation.vz > 0)
})
