import type { Activity, Art, Character, Chore, Drawing, Food, Mark, Me, Rank, Seats, Wall } from './client'
import type { Saved } from './explore'
import { extras, OWN_LEVEL, styles, tidy, type Cycle, type CycleDesign } from './cycling'
import { chores, foods, levelFor, placeAt } from './plan'
import { TOP, type Climb, type ParkourBackend } from './parkour'

/** The calls the game makes for saved data. client.ts and the practice version both fit it. */
export type Backend = ParkourBackend & {
  me(): Promise<Me>
  join(name: string, character: Character): Promise<Me>
  beat(b: { x: number; z: number; activity: Activity | null; inputs: number; partners?: string[] }): Promise<Me>
  startChore(id: Chore): Promise<Me>
  completeChore(id: Chore): Promise<Me>
  buyFood(id: Food): Promise<Me>
  leaderboard(): Promise<Rank[]>
  scoreGoal(): Promise<Me>
  graffiti(wall: Wall, since?: number): Promise<Drawing[]>
  paint(wall: Wall, art: Art): Promise<{ id: string }>
  reportGraffiti(id: string, reason: string): Promise<null>
  setLook(looks: Character): Promise<Me>
  marks(): Promise<Mark[]>
  leaveMark(m: { text: string; color: string }): Promise<Mark>
  adminMark(slot: number, keep: boolean): Promise<null>
  explored(): Promise<Saved>
  explore(cells: string): Promise<string>
  find(id: string): Promise<string[]>
  seats(): Promise<Seats>
  takeSeat(seat: number): Promise<Seats>
  cycles(): Promise<Cycle[]>
  saveCycle(design: CycleDesign): Promise<Cycle[]>
}

import { GOAL } from './tips'

const KEY = 'cmrtc-campus-practice'
const WEEK = 7 * 864e5
export type Player = Me
type Save = Player & { beatAt: number; day: string; art: Drawing[]; mark?: Mark; map?: Saved; seat?: number; cycle?: CycleDesign; goals?: number; goalAt?: number; climb?: Climb }

/** Browser-only version for trying the game without accounts. Nothing here is protected or shared. */
export function practice(): Backend {
  const fresh = (): Save => ({
    id: 'you', name: null, character: null, level: 1, xp: 0, points: 0, tokens: 0, energy: 100, stats: { strength: 0, stamina: 0, agility: 0 },
    choresToday: {}, changesLeft: 3, tired: false, status: 'active', reason: '', admin: false, serverTime: Date.now(), beatAt: 0, day: '', art: [],
  })
  let s = fresh()
  try { s = { ...s, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { /* storage is off, play without saving */ }
  s.beatAt = 0
  let campusDay = 0
  const deal = () => {
    const now = Math.floor(Date.now() / 9e5), last = s.chores ?? []
    if (campusDay === now && last.some((c) => !c.done)) return
    campusDay = now
    const left = chores.filter((c) => (s.choresToday[c.id] ?? 0) < c.perDay && !(c.where as string).includes('level'))
    s.chores = left.map((c) => ({ c, n: Math.random() + (last.some((q) => q.id === c.id) ? 1 : 0) })).sort((a, b) => a.n - b.n)
      .slice(0, 4).map(({ c }) => ({ id: c.id, done: false, perDay: c.perDay }))
  }
  const out = (): Me => {
    const day = new Date().toDateString()
    if (s.day !== day) { s.day = day; s.choresToday = {}; s.goals = 0 }
    deal()
    s.level = levelFor(s.xp); s.serverTime = Date.now()
    try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* as above */ }
    return { ...s, stats: { ...s.stats }, choresToday: { ...s.choresToday } }
  }
  // Everyone is a member here, to try the room
  const taken = (): Seats => ({ member: true, seats: s.seat === undefined ? [] : [{ seat: s.seat, name: s.name ?? 'You', mine: true }] })
  const parked = (): Cycle[] => (s.cycle ? [{ id: s.id, name: s.name ?? 'You', slot: 0, design: s.cycle, mine: true }] : [])
  const climbed = (): Climb => s.climb ?? { next: 0, done: null }
  return {
    climb: async () => climbed(),
    climbStart: async () => { if (!climbed().next) { s.climb = { next: 1, done: null }; out() } return climbed() },
    climbPoint: async (point, _path, touch) => {
      // The prize is for real accounts, so practice only remembers how far you got
      s.climb = point === TOP ? { next: TOP + 1, done: { place: 1, seconds: 0, paid: false, laptop: !touch } } : { next: point + 1, done: null }
      out()
      return s.climb
    },
    me: async () => out(),
    join: async (name, character) => { s.name = name.slice(0, 24); s.character = character; return out() },
    beat: async ({ x, z, activity, inputs, partners }) => {
      const now = Date.now(), min = s.beatAt ? Math.min(20, (now - s.beatAt) / 1000) / 60 : 0
      s.beatAt = now
      s.map = { cells: null, finds: [], ...s.map, x, z }
      if (!inputs || !min) return out()
      const place = placeAt(x, z).id, sport = ['cricket', 'football', 'basketball', 'badminton'].includes(activity ?? ''), gym = ['weights', 'treadmill', 'spot'].includes(activity ?? '')
      const tiring = sport || gym, able = !tiring || !s.tired, boost = partners?.length ? 1.5 : 1
      s.points += min * (partners?.length ? 2 : 1)
      s.xp += min * (!able ? 1 : gym ? 6 * boost : activity === 'study' || activity === 'class' ? 5 : sport ? 4 * boost : 1)
      if (sport && able) { s.tokens += 5 * min; s.stats.agility += min }
      if (gym && able && place === 'gym') { if (activity === 'treadmill') s.stats.stamina += min; else s.stats.strength += min }
      s.energy = Math.max(0, Math.min(100, s.energy + min * (tiring && activity !== 'spot' ? -2 : 1)))
      s.tired = s.energy <= 0 || (!!s.tired && s.energy < 20)
      return out()
    },
    startChore: async () => out(),
    completeChore: async (id) => {
      out()
      const done = s.choresToday[id] ?? 0, pay = chores.find((c) => c.id === id)!
      if (done >= pay.perDay) throw Error('You have done this chore enough for today')
      s.choresToday[id] = done + 1; s.chores = s.chores?.map((c) => (c.id === id ? { ...c, done: true } : c)); s.points += pay.points; s.xp += pay.xp
      return out()
    },
    buyFood: async (id) => {
      const f = foods.find((q) => q.id === id)!
      if (s.tokens < f.price) throw Error(`You need ${f.price} tokens for ${f.name.toLowerCase()}`)
      s.tokens -= f.price; s.energy = Math.min(100, s.energy + f.energy); s.tired = !!s.tired && s.energy < 20
      return out()
    },
    scoreGoal: async () => {
      out()
      if (s.tired) throw Error('You are too tired to earn. Eat something at the canteen')
      if (Date.now() - (s.goalAt ?? 0) < GOAL.wait * 1000) throw Error(`Goal rewards are at least ${GOAL.wait} seconds apart`)
      if ((s.goals ?? 0) >= GOAL.perDay) throw Error(`You have had all ${GOAL.perDay} goal rewards for today`)
      s.goals = (s.goals ?? 0) + 1; s.goalAt = Date.now(); s.tokens += GOAL.tokens; s.points += GOAL.points
      return out()
    },
    leaderboard: async () => [{ rank: 1, name: s.name ?? 'You', level: levelFor(s.xp), points: Math.floor(s.points), tokens: Math.floor(s.tokens), online: true, me: true }],
    graffiti: async (wall, since = 0) => {
      s.art = s.art.filter((d) => Date.now() - d.painted < WEEK)
      return s.art.filter((d) => d.wall === wall && d.painted > since)
    },
    paint: async (wall, art) => {
      const id = String(Date.now())
      s.art = [...s.art, { id, wall, art, by: s.name ?? 'You', mine: true, painted: Date.now() }].slice(-24)
      out()
      return { id }
    },
    reportGraffiti: async (id) => { s.art = s.art.filter((d) => d.id !== id); out(); return null },
    setLook: async (looks) => {
      const tidy = (c: Character | null) => JSON.stringify(Object.entries(c ?? {}).filter(([, v]) => v && v !== 'none').sort())
      if (tidy(looks) === tidy(s.character)) return out()
      const left = s.changesLeft ?? 3
      if (!left) throw Error('You have used all three character changes')
      s.character = looks; s.changesLeft = left - 1
      return out()
    },
    marks: async () => (s.mark ? [s.mark] : []),
    leaveMark: async ({ text, color }) => {
      if (s.mark) throw Error('You have already left your mark. It stays for good.')
      s.mark = { slot: 0, name: s.name ?? 'You', text: text.trim().slice(0, 60), color, model: s.character?.model ?? 'arjun', mine: true, hidden: false }
      out()
      return s.mark
    },
    adminMark: async () => null,
    explored: async () => s.map ?? { cells: null, x: null, z: null, finds: [] },
    explore: async (cells) => { s.map = { x: null, z: null, finds: [], ...s.map, cells }; out(); return cells },
    find: async (id) => { s.map = { cells: null, x: null, z: null, ...s.map, finds: [...new Set([...(s.map?.finds ?? []), id])] }; out(); return s.map.finds! },
    seats: async () => taken(),
    takeSeat: async (seat) => {
      if (s.seat !== undefined) throw Error('Your name is already on a seat. It stays for good.')
      s.seat = seat
      out()
      return taken()
    },
    cycles: async () => parked(),
    saveCycle: async (design) => {
      const d = tidy(design), level = levelFor(s.xp), need = Math.max(OWN_LEVEL, styles.find((q) => q.id === d.style)!.level, ...d.extras.map((e) => extras.find((q) => q.id === e)!.level))
      if (level < need) throw Error(`That opens at level ${need}`)
      s.cycle = d; out()
      return parked()
    },
  }
}
export const choreName = (id: string) => chores.find((c) => c.id === id)?.name ?? id
