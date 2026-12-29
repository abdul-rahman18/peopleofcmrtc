import { call, type Character } from './client'

export type VenueId =
  'gate' | 'block-a' | 'block-b' | 'block-c' | 'auditorium' | 'library' | 'gym' | 'canteen' | 'ground' | 'court'
export type Setting = 'game' | 'college' | 'both'
/** An event or a notice. Times are in milliseconds. A notice is shown from starts to ends. */
export type Post = {
  id: string
  kind: 'event' | 'notice'
  title: string
  body: string
  link: string
  group: string
  by: string
  from: 'college' | 'department' | 'club'
  starts: number
  ends: number
  place: VenueId | null
  placeName: string | null
  /** Level needed to enter the place in the game. */
  level: number
  setting: Setting | null
  capacity: number | null
  pinned: boolean
  state: 'waiting' | 'returned' | 'published' | 'cancelled'
  reason: string
  /** No new sign-ups. */
  closed: boolean
  /** The organisers took this player off the event. */
  removed: boolean
  changed: number
  going: number
  waitlist: number
  mine: 'going' | 'waiting' | null
  position: number | null
  friends: string[]
  isNew?: boolean
  /** The player just moved from the waitlist to a place. */
  gotPlace?: boolean
}
export type News = {
  /** Events and notices the player has not opened yet. */
  unread: number
  /** Friend requests waiting for an answer. */
  requests: number
  /** Ids of players this player blocked. Drop their chat messages. */
  blocked: string[]
  /** Up to 6 current items for the notice boards, most important first. */
  board: Pick<Post, 'id' | 'kind' | 'title' | 'by' | 'starts' | 'ends' | 'place'>[]
  /** Events happening now. x and z are null for places the game does not have yet. */
  live: {
    id: string
    title: string
    by: string
    place: VenueId
    x: number | null
    z: number | null
    setting: Setting
    ends: number
  }[]
}
export type Person = {
  id: string
  name: string
  character: Character
  level: number
  about: string
  department: string | null
  year: string
  /** Their website. Empty here, like the usernames below, when they show those to friends only. */
  link: string
  /** Usernames the player typed. Nobody has checked them. */
  linkedin: string
  instagram: string
  github: string
  x: string
  /** They show their website and socials to friends only. */
  private: boolean
  online: boolean
  /** Clubs and departments they post for. */
  posts: string[]
  friend: 'none' | 'asked' | 'asks' | 'friends'
  /** Where they are now. Only friends get this. */
  place: string | null
  /** They blocked this player, or the other way round: only the name is real. */
  hidden?: boolean
}
export type People = {
  me: Person & { group: string | null }
  departments: { id: string; name: string }[]
  friends: Person[]
  requests: Person[]
  asked: Person[]
  blocked: { id: string; name: string }[]
  found: Person[]
}
export type DeskPost = Post & {
  author: string
  signups: { id: string; name: string; waiting: boolean; came: boolean; department: string | null; year: string }[]
  turnedAway: { id: string; name: string }[]
}
/** What someone who may post works with. */
export type Desk = {
  admin: boolean
  /** Club posts wait for an admin. */
  clubApproval: boolean
  /** The address of each club or department, by group id. Empty unless this is an admin. */
  emails: Record<string, string>
  groups: { id: string; name: string; kind: Post['from'] }[]
  venues: { id: string; name: string; level: number; built: boolean }[]
  posts: DeskPost[]
  posters: { player: string; name: string; group: string; groupName: string }[]
  reports: { player: string; name: string; status: string; reports: { by: string; reason: string; at: number }[] }[]
}
export type FriendAction = 'add' | 'remove' | 'block' | 'unblock'
/** Socials the player can add. Only the username is saved. */
export const sites = {
  linkedin: { name: 'LinkedIn', at: 'https://www.linkedin.com/in/', hosts: /^linkedin\.com$/ },
  instagram: { name: 'Instagram', at: 'https://www.instagram.com/', hosts: /^instagram\.com$/ },
  github: { name: 'GitHub', at: 'https://github.com/', hosts: /^github\.com$/ },
  x: { name: 'X', at: 'https://x.com/', hosts: /^(x|twitter)\.com$/ },
}
export type Site = keyof typeof sites
/** The username in what someone typed or pasted: a name, an @name or a link to their page. */
export function username(site: Site, text: string) {
  const typed = text.trim(),
    link = /^(?:https?:\/\/)?(?:[a-z]+\.)?([a-z]+\.com)\/(?:in\/)?([^/?#]*)/i.exec(typed)
  if (!link) return typed.replace(/^@/, '')
  if (!sites[site].hosts.test(link[1].toLowerCase())) throw Error('That is not a link to ' + sites[site].name)
  return link[2].replace(/^@/, '')
}
export type Profile = {
  about: string
  department: string
  year: string
  link: string
  socials: Record<Site, string> & { private: boolean }
}

/** Small. Call it about once a minute. */
export const news = () => call<News>('news')

/** Everything the Hub needs, so the practice version can pass its own. */
export type Social = {
  /** Set by the practice version, which has no server and no dashboard. */
  practice?: boolean
  desk(): Promise<Desk>
  /** Changes to posts and sign-ups: post, post_state, post_signups or signup. */
  manage(name: string, args: Record<string, unknown>): Promise<unknown>
  posts(): Promise<{ posts: Post[]; canPost: boolean; at: number }>
  /** Marks one list as read. at is what posts() returned with it. */
  seen(kind: Post['kind'], at: number): Promise<unknown>
  go(id: string, going: boolean): Promise<Post>
  people(search: string): Promise<People>
  person(id: string): Promise<Person>
  profile(p: Profile): Promise<unknown>
  friend(id: string, action: FriendAction): Promise<unknown>
  report(id: string, reason: string): Promise<unknown>
}
export const social: Social = {
  desk: () => call('desk'),
  manage: (name, args) => call(name, args),
  posts: () => call('posts'),
  seen: (kind, at) => call('seen', { kind, at }),
  go: (post, going) => call('go', { post, going }),
  people: (search) => call('people', { search }),
  person: (id) => call('person', { id }),
  profile: (p) => call('profile', p),
  friend: (id, action) => call('friend', { id, action }),
  report: (id, reason) => call('report_person', { id, reason }),
}

const zone = { hour: 'numeric', minute: '2-digit' } as const
const day = (t: number) => new Date(t).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
const clock = (t: number) => new Date(t).toLocaleTimeString('en-IN', zone)
export const dayOf = (t: number, now = Date.now()) =>
  day(t) === day(now) ? 'Today' : day(t) === day(now + 86400000) ? 'Tomorrow' : day(t)
export const span = (p: { starts: number; ends: number }) =>
  dayOf(p.starts) +
  ', ' +
  clock(p.starts) +
  ' to ' +
  (day(p.starts) === day(p.ends) ? '' : day(p.ends) + ', ') +
  clock(p.ends)
export const settings: Record<Setting, string> = {
  game: 'In the game',
  college: 'At the real college',
  both: 'In the game and at the real college',
}
