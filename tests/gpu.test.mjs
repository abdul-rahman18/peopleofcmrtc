import test from 'node:test'
import assert from 'node:assert/strict'
import { isWeak } from '../src/game/gpu.ts'

test('built-in Intel graphics get the light profile', () => {
  for (const name of ['ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)', 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)', 'Mesa Intel(R) HD Graphics 520', 'ANGLE (Intel, Intel(R) Arc(TM) Graphics)'])
    assert.equal(isWeak(name), true, name)
})
test('separate graphics cards keep the full profile', () => {
  for (const name of ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3050)', 'ANGLE (AMD, AMD Radeon RX 6600)', 'Apple M2', 'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics)'])
    assert.equal(isWeak(name), false, name)
})
