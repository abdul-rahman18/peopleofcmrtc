import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// The live room runs on Cloudflare, so its base class is stood in for here.
registerHooks({
  resolve: (name, context, next) =>
    name === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject {}', shortCircuit: true } : next(name, context),
})
const { readEvent, readState } = await import('../live/worker.js')

test('the live room passes on known greetings only', () => {
  assert.deepEqual(readEvent({ type: 'greet', to: 'a', act: 'five', ok: true, extra: 1 }), { type: 'greet', to: 'a', act: 'five', ok: true })
  assert.equal(readEvent({ type: 'greet', to: 'a', act: 'push', ok: true }), undefined)
  assert.equal(readEvent({ type: 'greet', to: 7, act: 'five' }), undefined)
})
test('the live room accepts the new emotes and refuses unknown ones', () => {
  const at = { x: 0, y: 0, z: -40, yaw: 0, activity: null }
  assert.ok(readState({ ...at, anim: 'shake' }))
  assert.ok(readState({ ...at, anim: 'ride' }))
  assert.equal(readState({ ...at, anim: 'fly' }), undefined)
})
