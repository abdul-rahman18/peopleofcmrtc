import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Vector3 } from 'three'
import { Basketball } from '../src/game/sports.ts'
import { court, heightAt } from '../src/game/plan.ts'

const floor = heightAt(court.x, court.z)

function lineUp(end, distance, side = 0, aim = 0, timing = 0) {
  const game = new Basketball(new Object3D()), hoop = game.hoops[end]
  const player = new Vector3(hoop.x + side, floor, hoop.z + (end === 0 ? distance : -distance))
  const yaw = Math.atan2(hoop.x - player.x, hoop.z - player.z) + aim
  const zone = game.zone(player, hoop, 0)
  game.charge = (zone.from + zone.to + timing * (zone.to - zone.from)) / 2
  return { game, player, yaw }
}

function play(shot, step = 1 / 60) {
  const { game, player, yaw } = shot, notes = new Set()
  for (let i = 0; i < 5 / step; i++) {
    game.update(step, player, yaw, false, false)
    notes.add(game.note)
  }
  return notes
}

test('shot preview is the actual release, preserving player direction even when aimed wide', () => {
  const { game, player, yaw } = lineUp(1, 4, 1, 0.25)
  const prediction = game.previewShot(player, yaw, 0)
  assert.equal(game.shots, 0)
  const { sport, ...launch } = game.shoot(player, yaw, 0)
  assert.deepEqual(launch, prediction)
  assert.ok(Math.abs(Math.atan2(launch.vx, launch.vz) - yaw) < 1e-8)
  assert.equal(sport, 'basketball')
  play({ game, player, yaw })
  assert.equal(game.score, 0)
})

test('both hoops score one basket from inside or beyond the arc, even on slow frames', () => {
  for (const end of [0, 1]) for (const [distance, worth] of [[4.2, 2], [7.5, 3]]) {
    const shot = lineUp(end, distance)
    shot.game.shoot(shot.player, shot.yaw, 0)
    const notes = play(shot, end ? 1 / 144 : 1 / 22)
    assert.ok(notes.has(`Swish +${worth}`))
    assert.equal(shot.game.makes, 1)
    assert.equal(shot.game.score, worth)
  }
})

test('an early release hits the rim and can be recovered, and an overpowered shot can bank in', () => {
  const shot = lineUp(1, 4.2, 0, 0, -1.5)
  shot.game.shoot(shot.player, shot.yaw, 0)
  assert.ok(play(shot).has('Off the rim'))
  assert.equal(shot.game.score, 0)
  const ball = shot.game.ball
  const rebound = new Vector3(ball.p.x, floor, ball.p.z)
  shot.game.update(1 / 60, rebound, shot.yaw, true, false)
  assert.equal(ball.held, true)
  const bank = lineUp(1, 4.2, 0, 0, 2)
  bank.game.shoot(bank.player, bank.yaw, 0)
  const notes = play(bank)
  assert.ok(notes.has('Off the glass'))
  assert.ok(notes.has('Bank shot +2'))
  assert.equal(bank.game.score, 2)
})

test('a ball returning through the hoop from underneath and a remote shot cannot score for the player', () => {
  const shot = lineUp(0, 1), { game, player, yaw } = shot, h = game.hoops[0]
  game.shoot(player, yaw, 0)
  game.ball.set({ x: h.x, y: h.y - 0.4, z: h.z, vx: 0, vy: 4.5, vz: 0 })
  play(shot)
  assert.equal(game.score, 0)
  game.shoot(player, yaw, 0)
  game.cancelAttempt()
  play(shot)
  assert.equal(game.score, 0)
})

test('corner shots use the straight sideline section of the three-point marking', () => {
  for (const end of [0, 1]) for (const [side, points] of [[6.55, 2], [6.65, 3]]) {
    const shot = lineUp(end, -0.5, side)
    shot.game.shoot(shot.player, shot.yaw, 0)
    play(shot)
    assert.equal(shot.game.score, points)
  }
})

test('an out-of-bounds miss returns to a reachable spot at the nearest sideline', () => {
  const shot = lineUp(1, 4.2, 0, Math.PI / 2)
  shot.game.shoot(shot.player, shot.yaw, 0)
  const ball = shot.game.ball
  ball.set({ x: court.x + court.w / 2 + 1, y: floor + 1, z: court.z + 3, vx: 9, vy: 0, vz: 0 })
  const notes = play(shot)
  assert.ok(notes.has('Out of bounds'))
  assert.ok(ball.p.x < court.x + court.w / 2 && ball.p.x > court.x + court.w / 2 - 1)
  assert.equal(ball.p.z, court.z + 3)
  assert.equal(ball.v.length(), 0)
})
