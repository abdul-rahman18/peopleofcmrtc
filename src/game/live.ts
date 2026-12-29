import { cloud } from '../client'
import type { Activity, Character, Wall } from './client'
import { Clock } from './track'
import type { VoiceMessage } from './voice'

export type Anim = 'idle' | 'walk' | 'run' | 'jump' | 'wave' | 'sit' | 'lift' | 'sweep' | 'throw' | 'clap' | 'cheer' | 'dance' | 'laugh' | 'stretch' | 'talk' | 'shake' | 'five' | 'bump' | 'ride'
/** Things two people do together. */
export type Greet = 'shake' | 'five' | 'bump' | 'dance'
export type LiveState = {
  x: number
  y: number
  z: number
  yaw: number
  anim: Anim
  activity: Activity | null
}
/** t is when they were there, on this browser's clock (performance.now) */
export type Peer = LiveState & { id: string; name: string; character: Character; t: number }
export type LiveEvent =
  | { type: 'ball'; sport: string; x: number; y: number; z: number; vx: number; vy: number; vz: number }
  | { type: 'paint'; wall: Wall }
  | { type: 'chat'; text: string }
  | { type: 'greet'; to: string; act: Greet; ok: boolean }
export type Live = { send(state: LiveState): void; event(event: LiveEvent): void; voice(message: Record<string, unknown>): void; leave(): void }

type Batch = {
  k: 'peers'
  t: number
  join?: { id: string; name: string; character: Character }[]
  left?: string[]
  s?: [string, number, number, number, number, Anim, Activity | null, number?][]
}
const HOLD = 6000 // a short break in the connection should not empty the campus
const GAP = 250 // four updates a second keeps 40 players inside the free daily allowance

/** Joins the shared campus. Without NEXT_PUBLIC_LIVE_URL the player is simply alone. */
export function joinLive({
  me,
  onPeers,
  onEvent,
  onVoice,
}: {
  me: { id: string; name: string; character: Character }
  onPeers(peers: Peer[]): void
  onEvent(event: LiveEvent & { from: string }): void
  /** null when the connection is lost */
  onVoice?(message: VoiceMessage | null): void
}): Live {
  const url = process.env.NEXT_PUBLIC_LIVE_URL
  if (!url || !cloud) return { send() {}, event() {}, voice() {}, leave() {} }
  const auth = cloud.auth
  const people = new Map<string, { name: string; character: Character }>()
  const peers = new Map<string, Peer>()
  let clock = new Clock()
  let socket: WebSocket | undefined,
    empty: ReturnType<typeof setTimeout> | undefined,
    ready = false,
    done = false,
    rides = false,
    opening = false,
    tries = 0,
    last = 0,
    waiting: LiveState | undefined,
    timer: ReturnType<typeof setTimeout> | undefined,
    retry: ReturnType<typeof setTimeout> | undefined
  const post = (data: unknown) => {
    if (ready && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data))
  }
  function flush() {
    timer = undefined
    if (!waiting) return
    last = Date.now()
    // A room from before cycles would refuse the whole message, so there a rider is seen running
    post({ k: 's', ...waiting, ...(waiting.anim === 'ride' && !rides ? { anim: 'run' } : {}) })
    waiting = undefined
  }
  function receive(raw: string) {
    const m = JSON.parse(raw) as Batch | { k: 'ready'; ride?: boolean } | { k: 'event'; event: LiveEvent & { from: string } } | ({ k: 'v' } & VoiceMessage)
    if (m.k === 'ready') {
      ready = true
      rides = m.ride === true
      tries = 0
      // The room now sends everyone again, so whoever left meanwhile is dropped
      clearTimeout(empty)
      clock = new Clock()
      people.clear()
      peers.clear()
    } else if (m.k === 'v') onVoice?.(m)
    else if (m.k === 'event') {
      if (m.event.from !== me.id) onEvent(m.event)
    } else if (m.k === 'peers') {
      for (const id of m.left || []) {
        people.delete(id)
        peers.delete(id)
      }
      for (const p of m.join || []) people.set(p.id, p)
      const t = clock.local(m.t, performance.now())
      for (const [id, x, y, z, yaw, anim, activity, age = 0] of m.s || []) {
        const who = people.get(id)
        if (who && id !== me.id)
          peers.set(id, { id, name: who.name, character: who.character, x, y, z, yaw, anim, activity, t: t - age })
      }
      onPeers([...peers.values()])
    }
  }
  function again(ms: number) {
    clearTimeout(retry)
    if (!done) retry = setTimeout(() => void open(), ms)
  }
  const backoff = () => Math.min(30000, 1000 * 2 ** tries++) * (0.7 + Math.random() * 0.6)
  async function open() {
    if (done || opening || (socket && socket.readyState <= WebSocket.OPEN)) return
    opening = true
    const session = await auth.getSession().catch(() => null)
    opening = false
    if (done) return
    if (!session || session.error) return again(backoff())
    const token = session.data.session?.access_token
    if (!token) return // signed out: signing in opens the connection
    const ws = (socket = new WebSocket(url!))
    ws.onopen = () => ws.send(JSON.stringify({ k: 'hello', token }))
    ws.onmessage = (e) => receive(String(e.data))
    ws.onclose = (e) => {
      if (socket !== ws) return
      if (ready) onVoice?.(null)
      ready = false
      const clear = () => {
        people.clear()
        peers.clear()
        onPeers([])
      }
      clearTimeout(empty)
      if (e.code === 4001 || e.code === 4002) clear()
      else empty = setTimeout(clear, HOLD)
      // 4002: the same player opened another tab, which now has the connection.
      if (e.code === 4002) return
      // 4001: not allowed in right now. A kick ends by itself, so keep asking slowly.
      again(e.code === 4001 ? 60000 : backoff())
    }
  }
  const sub = auth.onAuthStateChange((event, session) => {
    if (!session) return
    post({ k: 'token', token: session.access_token })
    if (event === 'SIGNED_IN' && !socket) again(0)
  }).data.subscription
  void open()
  return {
    send(state) {
      waiting = state
      timer ??= setTimeout(flush, Math.max(0, last + GAP - Date.now()))
    },
    event: (event) => post({ k: 'e', event }),
    voice: (message) => post({ k: 'v', ...message }),
    leave() {
      done = true
      clearTimeout(timer)
      clearTimeout(retry)
      clearTimeout(empty)
      sub.unsubscribe()
      socket?.close(1000)
    },
  }
}
