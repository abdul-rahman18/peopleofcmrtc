import { cloud } from '../client'
import type { Saved } from './explore'
import type { Cycle, CycleDesign } from './cycling'
import type { Climb, Finisher, Step } from './parkour'

export type Activity =
  | 'cricket' | 'football' | 'basketball' | 'badminton' | 'weights' | 'treadmill' | 'spot' | 'study' | 'class'
export type Chore =
  | 'sweep-corridor' | 'water-plants' | 'pick-litter' | 'arrange-books' | 'wipe-boards' | 'straighten-benches'
  | 'clear-tables' | 'pin-notices' | 'rack-weights' | 'collect-balls' | 'set-chairs' | 'check-lamps'
export type Food = 'samosa' | 'chai' | 'dosa' | 'biryani'
export type Wall = 'wall-gate' | 'wall-east' | 'wall-court' | 'wall-block-a'
export type Character = {
  model: 'arjun' | 'ananya' | 'dev' | 'meera' | 'kabir' | 'sana' | 'rahul' | 'priya'
  /** Colours as '#rrggbb'. Left out for the character's own. accent is the cap and bag. */
  top?: string | null
  bottom?: string | null
  shoes?: string | null
  hair?: string | null
  skin?: string | null
  accent?: string | null
  /** Extras. Left out or 'none' for none. */
  glasses?: 'none' | 'round' | 'square' | 'sun'
  cap?: 'none' | 'cap' | 'beanie'
  bag?: 'none' | 'backpack' | 'sling'
  pattern?: 'none' | 'stripes' | 'checks'
  card?: 'none' | 'card'
}
export type Me = {
  id: string
  name: string | null
  character: Character | null
  level: number
  xp: number
  points: number
  tokens: number
  energy: number
  /** Energy ran out. Sport and gym pay nothing until the player eats or rests to 20 energy. */
  tired: boolean
  stats: { strength: number; stamina: number; agility: number }
  choresToday: Partial<Record<Chore, number>>
  /** The chores the server picked for this player. New ones come each campus day and once all are done. */
  chores?: { id: Chore; done: boolean; perDay: number }[]
  status: 'active' | 'pending' | 'kicked' | 'banned'
  reason: string
  admin: boolean
  serverTime: number
  /** The name on the Google or LinkedIn account, only before the player has joined. */
  suggested?: string | null
  /**
   * 'needed' until LinkedIn is connected, where that is required. After that the LinkedIn name is the player's name.
   * 'unnamed' when LinkedIn has no name in English letters: the player types it, and an admin checks it.
   */
  linkedin?: 'needed' | 'done' | 'unnamed' | null
  /** How many times the player can still change their character, from 3 to 0. */
  changesLeft?: number
}
export type Rank = {
  /** Missing in the practice version. */
  id?: string
  rank: number
  name: string
  level: number
  points: number
  tokens: number
  online: boolean
  /** When they last played, in milliseconds. */
  last?: number
  me: boolean
}
/** size is the brush width as a share of the wall's height, 0.002 to 0.1. Points run from 0 to 1. */
export type Art = { strokes: { color: string; size: number; points: [number, number][] }[] }
export type Drawing = { id: string; wall: Wall; art: Art; by: string; mine: boolean; painted: number }
/** A player's place on the remembrance board. Hidden marks reach only their player and admins. */
export type Mark = { slot: number; name: string; text: string; color: string; model: Character['model']; mine: boolean; hidden: boolean }

/** The members room. Everyone may read the names; only approved members may take a free seat. */
export type Seats = { member: boolean; seats: { seat: number; name: string; mine: boolean }[] }

/** False until the Supabase settings are filled in. Use the practice version then. */
export const configured = !!cloud
export const signedOut = 'Sign in first'

export async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!cloud) throw Error('Player accounts are not set up yet')
  const { data: auth } = await cloud.auth.getSession()
  if (!auth.session) throw Error(signedOut)
  const { data, error } = await cloud.rpc('game_' + name, args)
  // P0001 is a message the game rules wrote for the player. Anything else is technical.
  if (error) throw Error(error.code === 'P0001' ? error.message : 'Could not reach the game. Try again.')
  return data as T
}

export async function signIn(email: string) {
  if (!cloud) throw Error('Player accounts are not set up yet')
  const { error } = await cloud.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: location.origin + location.pathname },
  })
  if (error) throw error
}
/** Opens LinkedIn and comes back to this page with it added to the same account. */
export async function connectLinkedIn() {
  if (!cloud) throw Error('Player accounts are not set up yet')
  const { error } = await cloud.auth.linkIdentity({
    provider: 'linkedin_oidc',
    options: { redirectTo: location.origin + location.pathname },
  })
  if (error) throw Error('Could not open LinkedIn. Please try again.')
}
export async function signOut() {
  await cloud?.auth.signOut()
}
export const me = () => call<Me>('me')
/** The name is fixed after the first join. Later calls only change the character. */
export const join = (name: string, character: Character) => call<Me>('join', { name, looks: character })
export const beat = (b: { x: number; z: number; activity: Activity | null; inputs: number; partners?: string[] }) =>
  call<Me>('beat', b)
/** Call at the right place, do the work, then call completeChore. */
export const startChore = (id: Chore) => call<Me>('chore_start', { chore: id })
export const completeChore = (id: Chore) => call<Me>('chore', { chore: id })
export const buyFood = (id: Food) => call<Me>('buy', { food: id })
/** Pays for a football goal, within the server's daily limit. */
export const scoreGoal = () => call<Me>('goal')
export const leaderboard = () => call<Rank[]>('leaderboard')
/** Drawings on one wall. Pass since (a serverTime) to get only newer ones. */
export const graffiti = (wall: Wall, since = 0) => call<Drawing[]>('graffiti', { wall, since })
export const paint = (wall: Wall, art: Art) => call<{ id: string }>('paint', { wall, art })
export const reportGraffiti = (id: string, reason: string) => call<null>('report', { id, reason })
/** Uses one of the player's three changes, unless the look is the same. */
export const setLook = (looks: Character) => call<Me>('look', { looks })
/** The remembrance board. Each player leaves one mark, for good. Text is 1 to 60 letters, color '#rrggbb'. */
export const marks = () => call<Mark[]>('marks')
export const leaveMark = (m: { text: string; color: string }) => call<Mark>('leave_mark', m)
/** Admins only. keep false takes a mark down, true puts it back. */
export const adminMark = (slot: number, keep: boolean) => call<null>('admin_mark', { slot, keep })
/** The opened part of the map, the last spot, and the secrets found. src/game/explore.ts uses these. */
export const explored = () => call<Saved>('explored')
/** Adds squares and returns all that are open. Nothing can close one. */
export const explore = (cells: string) => call<string>('explore', { cells })
/** Records a secret the player is standing at, for good. Returns all they have found. */
export const find = (id: string) => call<string[]>('find', { secret: id })
export const seats = () => call<Seats>('seats')
/** Writes the player's own name on a seat from 0 to 39, for good. */
export const takeSeat = (seat: number) => call<Seats>('take_seat', { seat })
/** Everyone's cycles, with their places in the stand. */
export const cycles = () => call<Cycle[]>('cycles')
/** Saves the player's design from level 2, and keeps a place for it the first time. */
export const saveCycle = (design: CycleDesign) => call<Cycle[]>('save_cycle', { design })
export const climb = () => call<Climb>('climb')
export const climbStart = () => call<Climb>('climb_start')
export const climbPoint = (point: number, path: Step[], touch: boolean) => call<Climb>('climb_point', { point, path, touch })
/** Admins only. */
export const adminClimbs = () => call<Finisher[]>('admin_climbs')
export const adminClimbPaid = (player: string, paid: boolean) => call<null>('admin_climb_paid', { player, paid })
