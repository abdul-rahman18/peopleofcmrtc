import { cloud } from '../../client'
import type { Character } from '../client'
import { Bot } from './bot'
import { Match, TICK, type End, type Input, type Spawn, type Team, type Tick } from './rules'

export type Face = { id: string; name: string; character: Character }
export type Soaker = Face & { team: Team }
/** teams holds player ids, Blue first. */
export type Room = { id: string; host: string; playing: boolean; teams: [string[], string[]] }
export type Lobby = { on: boolean; people: Face[]; rooms: Room[] }
export type Invite = { from: string; name: string; room: string }
export type Handlers = {
  onLobby(lobby: Lobby): void
  onInvite(invite: Invite): void
  onSay(text: string): void
  onMatch(players: Soaker[]): void
  onTick(tick: Tick): void
  onSpawn(spawn: Spawn): void
  onEnd(end: End): void
  /** The server took this player out of the match. */
  onOut(): void
}
export type Link = {
  make(): void; join(room: string): void; invite(id: string): void; team(team: Team): void; start(): void; quit(): void
  report(input: Input): void
  leave(): void
}
type Message =
  | { k: 'ready' } | ({ k: 'lobby' } & Omit<Lobby, 'on'>) | ({ k: 'invite' } & Invite) | { k: 'say'; text: string }
  | { k: 'match'; players: Soaker[] } | Tick | Spawn | End | { k: 'out' }

/** False when the site has no matches server. Practice against the computer still works then. */
export const online = () => !!(process.env.NEXT_PUBLIC_WATER_URL && cloud)

/** Joins the matches server, which carries invitations, teams and matches. */
export function joinWater(h: Handlers): Link {
  const url = process.env.NEXT_PUBLIC_WATER_URL, auth = cloud?.auth
  if (!url || !auth) return { make() {}, join() {}, invite() {}, team() {}, start() {}, quit() {}, report() {}, leave() {} }
  let socket: WebSocket | undefined, ready = false, done = false, opening = false, tries = 0, retry: ReturnType<typeof setTimeout> | undefined
  const post = (data: unknown) => { if (ready && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data)) }
  function receive(raw: string) {
    const m = JSON.parse(raw) as Message
    if (m.k === 'ready') { ready = true; tries = 0 }
    else if (m.k === 'lobby') h.onLobby({ on: true, people: m.people, rooms: m.rooms })
    else if (m.k === 'invite') h.onInvite(m)
    else if (m.k === 'say') h.onSay(m.text)
    else if (m.k === 'match') h.onMatch(m.players)
    else if (m.k === 't') h.onTick(m)
    else if (m.k === 'spawn') h.onSpawn(m)
    else if (m.k === 'end') h.onEnd(m)
    else if (m.k === 'out') h.onOut()
  }
  const again = (ms: number) => { clearTimeout(retry); if (!done) retry = setTimeout(() => void open(), ms) }
  const backoff = () => Math.min(60000, 2000 * 2 ** tries++) * (0.7 + Math.random() * 0.6)
  async function open() {
    if (done || opening || (socket && socket.readyState <= WebSocket.OPEN)) return
    opening = true
    const session = await auth!.getSession().catch(() => null)
    opening = false
    if (done) return
    const token = session?.data.session?.access_token
    if (!token) return again(backoff())
    const ws = (socket = new WebSocket(url!))
    ws.onopen = () => ws.send(JSON.stringify({ k: 'hello', token }))
    ws.onmessage = (e) => { if (socket === ws) receive(String(e.data)) }
    ws.onclose = (e) => {
      if (socket !== ws || done) return
      ready = false
      h.onLobby({ on: false, people: [], rooms: [] })
      h.onOut()
      if (e.code !== 4002) again(e.code === 4001 ? 60000 : backoff())
    }
  }
  const sub = auth.onAuthStateChange((_, session) => { if (session) post({ k: 'token', token: session.access_token }) }).data.subscription
  void open()
  return {
    make: () => post({ k: 'make' }),
    join: (room) => post({ k: 'join', room }),
    invite: (to) => post({ k: 'invite', to }),
    team: (team) => post({ k: 'team', team }),
    start: () => post({ k: 'start' }),
    quit: () => post({ k: 'quit' }),
    report: (s) => post({ k: 's', s }),
    leave() { done = true; clearTimeout(retry); sub.unsubscribe(); socket?.close(1000) },
  }
}

/** A match against the computer that runs in the browser, by the same rules. */
export function practiseWater(me: Face, h: Handlers): Link {
  const model = (['kabir', 'priya'] as const)[Math.random() < 0.5 ? 0 : 1]
  const list: Soaker[] = [{ ...me, team: 0 }, { id: 'bot', name: `${model[0].toUpperCase()}${model.slice(1)} (computer)`, character: { model }, team: 1 }]
  const match = new Match(list, Date.now()), bot = new Bot('bot')
  // Starts after the caller has this link
  const start = setTimeout(() => h.onMatch(list))
  const timer = setInterval(() => {
    const now = Date.now()
    match.input('bot', bot.think(match, now), now)
    const { tick, spawns } = match.step(now), s = spawns.get(me.id)
    if (s) h.onSpawn(s)
    h.onTick(tick)
    if (match.end) { clearInterval(timer); h.onEnd(match.end) }
  }, TICK)
  const stop = () => { clearTimeout(start); clearInterval(timer) }
  return { make() {}, join() {}, invite() {}, team() {}, start() {}, quit: stop, leave: stop, report: (s) => match.input(me.id, s, Date.now()) }
}
