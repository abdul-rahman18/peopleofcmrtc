import type { Activity, Me } from './client'
import { chores, foods, places, xpFor } from './plan'

/** Pay a minute, as in game.activities in the database. tests/tips.test.mjs checks that the two agree. */
export const pay: Record<Activity | 'campus', { xp: number; tokens: number; energy: number }> = {
  campus: { xp: 1, tokens: 0, energy: 1 },
  cricket: { xp: 4, tokens: 5, energy: -2 },
  football: { xp: 4, tokens: 5, energy: -2 },
  basketball: { xp: 4, tokens: 5, energy: -2 },
  badminton: { xp: 4, tokens: 5, energy: -2 },
  weights: { xp: 6, tokens: 0, energy: -2 },
  treadmill: { xp: 6, tokens: 0, energy: -2 },
  spot: { xp: 6, tokens: 0, energy: 0 },
  study: { xp: 5, tokens: 0, energy: 1 },
  class: { xp: 5, tokens: 0, energy: 1 },
}
/** A football goal, on top of the minutes. As in public.game_goal in the database. */
export const GOAL = { tokens: 10, points: 3, perDay: 15, wait: 10 }
/** Doing the same thing beside another player pays this many times the XP. */
export const TOGETHER = 1.5
/** A worn-out player earns nothing from sport or the gym until their energy is back here. */
export const RESTED = 20

const opensAt = (id: string) => places.find((p) => p.id === id)?.level ?? 1
export const gymLevel = opensAt('gym')
export const libraryLevel = opensAt('library')

export const xpLeft = (me: Pick<Me, 'level' | 'xp'>) => Math.max(1, Math.ceil(xpFor(me.level + 1) - me.xp))
export const opening = (level: number) => places.filter((p) => p.level === level && level > 1).map((p) => p.name.toLowerCase())
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0])
export const opens = (level: number) => {
  const names = opening(level)
  return names.length ? `The ${list(names)} ${names.length > 1 ? 'open' : 'opens'} at level ${level}.` : ''
}

export type Way = { name: string; where: string; xp: number; energy: number; tokens: number; level: number }
/** Everything that pays by the minute, best XP first, with what the player can already do on top. */
export function ways(level: number): Way[] {
  const all: Way[] = [
    { name: 'Weights or treadmill', where: 'Gym', ...pay.weights, level: gymLevel },
    { name: 'Class', where: 'Blocks A, B and C', ...pay.class, level: 1 },
    { name: 'Study', where: 'Library', ...pay.study, level: libraryLevel },
    { name: 'Cricket or football', where: 'Ground', ...pay.cricket, level: 1 },
    { name: 'Basketball', where: 'Basketball court', ...pay.basketball, level: 1 },
    { name: 'Badminton', where: 'Gym', ...pay.badminton, level: gymLevel },
    { name: 'Walking around', where: 'Anywhere on campus', ...pay.campus, level: 1 },
  ]
  return all.sort((a, b) => Number(a.level > level) - Number(b.level > level) || b.xp - a.xp)
}

export type Tip = { id: string; text: string; panel: 'jobs' | 'level'; action: string }
const cheapest = foods.reduce((a, b) => (b.price < a.price ? b : a))
const least = Math.min(...chores.map((c) => c.xp)), most = Math.max(...chores.map((c) => c.xp))

/** The next thing worth telling this player, or nothing. Each tip is shown once. */
export function tipFor(me: Me, seen: ReadonlySet<string>): Tip | undefined {
  const next = me.level + 1, left = xpLeft(me), worked = Object.values(me.choresToday).some((n) => (n ?? 0) > 0)
  const all: (Tip & { when: boolean })[] = [
    {
      id: 'energy', panel: 'level', action: 'How to level up', when: me.energy < 30 && !me.tired,
      text: me.tokens >= cheapest.price
        ? `Your energy is low. Food in the canteen brings it back, from ${cheapest.price} tokens.`
        : 'Your energy is low. Attend a class or rest for a while to get it back.',
    },
    {
      id: 'gym', panel: 'level', action: 'How to level up', when: me.level === gymLevel,
      text: `The gym is open to you. Training pays ${pay.weights.xp} XP a minute, or ${pay.weights.xp * TOGETHER} beside another player.`,
    },
    {
      id: 'library', panel: 'level', action: 'How to level up', when: me.level === libraryLevel,
      text: `The library is open to you. Studying pays ${pay.study.xp} XP a minute and gives you energy.`,
    },
    {
      id: 'chore', panel: 'jobs', action: 'See your chores', when: me.level <= 2 && !worked,
      text: `You need ${left} XP for level ${next}. Chores are the quickest start, with ${least} to ${most} XP each.`,
    },
    {
      id: 'class', panel: 'level', action: 'How to level up', when: me.level <= 2 && worked,
      text: `Between chores, attend a class in Blocks A, B or C. It pays ${pay.class.xp} XP a minute and gives you energy.`,
    },
    {
      id: 'sport', panel: 'level', action: 'How to level up', when: me.level <= 3 && worked && me.tokens < cheapest.price,
      text: `Sport pays ${pay.cricket.tokens} tokens a minute for food, and ${pay.cricket.xp} XP. Play with someone for ${pay.cricket.xp * TOGETHER} XP.`,
    },
  ]
  return all.find((t) => t.when && !seen.has(t.id))
}
