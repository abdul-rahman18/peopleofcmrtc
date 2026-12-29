import test from 'node:test'
import assert from 'node:assert/strict'
import { Voice, hall, inHall, onStage, NEAR } from '../live/voice.js'
import * as plan from '../src/game/plan.ts'
import { loudness, speech } from '../src/game/voice.ts'

/** Stands in for Cloudflare Realtime and notes every request. */
function room(env = { REALTIME_APP_ID: 'app', REALTIME_APP_SECRET: 'secret' }) {
  const calls = [], saved = {}, players = new Map()
  let n = 0
  globalThis.fetch = async (url, init) => {
    const path = String(url).split('/apps/app/')[1], body = init.body && JSON.parse(init.body)
    calls.push([path, body])
    if (saved.gone && path.endsWith('close')) return Response.json({ errorCode: 'session_error' }, { status: 410 })
    const reply = path === 'sessions/new' ? { sessionId: 's' + ++n }
      : path.endsWith('close') ? { tracks: body.tracks }
      : body.tracks?.[0].location === 'remote' ? { requiresImmediateRenegotiation: true, sessionDescription: { sdp: 'offer' }, tracks: body.tracks.map((t) => ({ ...t, mid: String(++n) })) }
      : { sessionDescription: { sdp: 'answer' }, tracks: body.tracks ?? [] }
    return Response.json(reply)
  }
  const voice = new Voice(players, env, { get: async (k) => saved[k], put: async (k, v) => void (saved[k] = v) })
  const add = (id, state, admin = false) => {
    const got = [], p = { id, name: id, admin, state, shown: true, got, ws: { send: (s) => got.push(JSON.parse(s)) } }
    voice.joined(p)
    players.set(id, p)
    p.last = (op) => got.filter((m) => m.op === op).at(-1)
    p.say = (op, m = {}) => { p.voice.next = {}; return voice.hear(p, { op, ...m }) }
    p.mic = async (to = 'near') => { await p.say('mic', { turn: 1, to, mid: '0', sdp: 'v=0\nm=audio 9\n' }); await p.say('live', { turn: 1 }); await rest() }
    p.hears = () => (p.last('state')?.hear ?? []).map((h) => h[0]).sort()
    return p
  }
  const rest = async () => { for (let i = 0; i < 3; i++) { await new Promise((r) => setTimeout(r)); for (const p of players.values()) if (p.voice.busy && p.voice.session) await voice.hear(p, { op: 'answer', turn: p.voice.turn, sdp: 'x' }) } voice.sync(); await new Promise((r) => setTimeout(r)) }
  return { voice, players, calls, saved, add, rest }
}
const seat = [hall.rect[0] + 1, hall.y0 + 1, hall.rect[2] + 1]
const stage = [(hall.stage[0] + hall.stage[1]) / 2, hall.y0 + 1, (hall.stage[2] + hall.stage[3]) / 2]

test('an open mic reaches people nearby on the same floor only', async () => {
  const r = room(), a = r.add('a', [0, 0, -50])
  const near = r.add('near', [NEAR - 1, 0, -50]), far = r.add('far', [NEAR + 1, 0, -50]), up = r.add('up', [0, 3.5, -50])
  await r.rest()
  assert.deepEqual(near.hears(), [])
  await a.mic()
  assert.deepEqual([near.hears(), far.hears(), up.hears()], [['a'], [], []])
  assert.equal(a.last('state').heard, 1)
  near.state = [NEAR + 10, 0, -50]
  await r.rest()
  assert.deepEqual(near.hears(), [])
  assert.equal(r.calls.at(-1)[0].endsWith('tracks/close'), true, 'the stream itself is closed')
})
test('a team mic reaches the team and nobody else', async () => {
  const r = room(), a = r.add('a', [0, 0, -50]), b = r.add('b', [60, 0, -200]), c = r.add('c', [1, 0, -50])
  await a.mic('team')
  assert.equal(a.last('off').why, 'Invite someone to your team first')
  await c.say('join')
  await a.say('invite', { to: 'b' })
  await c.say('join')
  assert.equal(c.last('state').team.length, 0, 'an invitation is for one person')
  await b.say('join')
  await a.mic('team')
  assert.deepEqual([b.hears(), c.hears()], [['a'], []])
  await b.say('leave')
  await r.rest()
  assert.deepEqual(b.hears(), [])
})
test('the host decides who is heard in the auditorium', async () => {
  const r = room(), host = r.add('host', seat), b = r.add('b', seat), c = r.add('c', seat), out = r.add('out', [seat[0], 0.75, seat[2]])
  await host.say('host')
  assert.equal(r.voice.host, null)
  host.state = stage
  await host.say('host')
  await b.say('open', { on: true })
  await b.say('end')
  await host.mic()
  await b.mic()
  assert.deepEqual([b.hears(), c.hears(), out.hears()], [['host'], ['host'], []])
  await host.say('open', { on: true })
  await r.rest()
  assert.deepEqual(c.hears(), ['b', 'host'])
  await host.say('quiet', { to: 'b', on: true })
  await r.rest()
  assert.deepEqual(c.hears(), ['host'])
  r.players.delete('host')
  r.voice.left(host)
  assert.equal(r.voice.host, null)
})
test('only admins mute for everyone, and it survives a restart', async () => {
  const r = room(), a = r.add('a', [0, 0, -50]), b = r.add('b', [1, 0, -50]), admin = r.add('admin', [0, 0, -200], true)
  await a.mic()
  await b.say('hush', { to: 'a', on: true })
  assert.deepEqual(b.hears(), ['a'])
  await admin.say('hush', { to: 'a', on: true })
  await r.rest()
  assert.deepEqual(b.hears(), [])
  await a.mic()
  assert.equal(a.last('off').why, 'An admin muted you')
  assert.ok(r.saved.hushed.a > Date.now())
})
test('a muted person is not even sent', async () => {
  const r = room(), a = r.add('a', [0, 0, -50]), b = r.add('b', [1, 0, -50])
  await b.say('mute', { ids: ['a', 5] })
  await a.mic()
  assert.deepEqual(b.hears(), [])
  assert.equal(b.voice.pulls.size, 0)
})
test('voice stops before the free allowance ends, and never carries video', async () => {
  const r = room(), a = r.add('a', [0, 0, -50]), b = r.add('b', [1, 0, -50])
  await a.say('mic', { turn: 1, to: 'near', mid: '0', sdp: 'v=0\nm=audio 9\nm=video 9\n' })
  assert.equal(r.calls.length, 0)
  r.voice.used = { month: new Date().toISOString().slice(0, 7), bytes: 700e9 }
  await a.mic()
  assert.match(a.last('off').why, /used up/)
  assert.deepEqual(b.hears(), [])
})
test('one player hears at most eight voices, the closest', async () => {
  const r = room(), me = r.add('me', [0, 0, -50])
  for (let i = 1; i <= 12; i++) await r.add('p' + i, [i, 0, -50]).mic()
  await r.rest()
  await r.rest()
  assert.equal(me.hears().length, 8)
  assert.ok(!me.hears().includes('p12'))
})
test('a listener whose connection died starts a new one', async () => {
  const r = room(), a = r.add('a', [0, 0, -50]), b = r.add('b', [1, 0, -50])
  await a.mic()
  const old = b.voice.session
  r.saved.gone = true
  a.voice.out.live = false
  await r.rest()
  assert.ok(b.last('reset'))
  r.saved.gone = false
  a.voice.out.live = true
  await r.rest()
  await r.rest()
  assert.deepEqual(b.hears(), ['a'])
  assert.notEqual(b.voice.session, old)
})
test('without voice settings nothing is offered', async () => {
  const r = room({}), a = r.add('a', [0, 0, -50])
  await a.say('mic', { turn: 1, to: 'near', mid: '0', sdp: 'm=audio' })
  r.voice.tick(Date.now())
  assert.equal(a.got.length + r.calls.length, 0)
})
test('the live room and the game agree on the auditorium', { skip: !plan.hall && 'the auditorium is not built yet' }, () => {
  assert.deepEqual(hall, plan.hall)
})
test('voice helpers', () => {
  assert.ok(inHall(seat) && !onStage(seat) && onStage(stage))
  assert.equal(loudness(50, 2), 1)
  assert.ok(loudness(2, 1) === 1 && loudness(15, 1) < 0.6)
  assert.match(speech('a=fmtp:111 minptime=10;useinbandfec=1\r\nb'), /usedtx=1;maxaveragebitrate=32000\r\nb$/)
})
