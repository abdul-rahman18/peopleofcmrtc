import { clubs } from './clubs'
import type { Desk, DeskPost, News, People, Person, Post, Profile, Setting, Social, VenueId } from './social'

// Sample content for the practice version, which has no server. Nothing here is a real event,
// and everything is forgotten when the page reloads.
const hour = 3600000
const blank = {
  link: '',
  level: 1,
  capacity: null,
  pinned: false,
  state: 'published',
  reason: '',
  changed: 0,
  closed: false,
  removed: false,
  going: 0,
  waitlist: 0,
  mine: null,
  position: null,
  author: 'Sample',
} as const
const guests = (names: string[]) =>
  names.map((name) => ({ id: name, name, waiting: false, came: false, department: null, year: '' }))
const places: Desk['venues'] = [
  { id: 'court', name: 'Basketball court', level: 1, built: true },
  { id: 'block-a', name: 'Block A', level: 1, built: true },
  { id: 'block-b', name: 'Block B', level: 1, built: true },
  { id: 'block-c', name: 'Block C', level: 1, built: true },
  { id: 'canteen', name: 'Canteen', level: 1, built: true },
  { id: 'ground', name: 'Playground', level: 1, built: true },
]
let posts: DeskPost[] | undefined
const all = (): DeskPost[] =>
  (posts ??= [
    {
      ...blank,
      friends: [],
      turnedAway: [],
      signups: guests(['Sample guest 1', 'Sample guest 2', 'Sample guest 3']),
      id: 'sample-1',
      kind: 'event',
      title: 'Sample: evening cricket match',
      group: 'sports',
      by: 'Sports Club',
      from: 'club',
      body: 'A sample event. Clubs will post real ones once player accounts are switched on.',
      starts: Date.now() - hour / 2,
      ends: Date.now() + 2 * hour,
      place: 'ground',
      placeName: 'Playground',
      setting: 'game',
      capacity: 22,
      isNew: true,
    },
    {
      ...blank,
      friends: [],
      turnedAway: [],
      signups: guests(['Sample guest 1', 'Sample guest 2']),
      id: 'sample-2',
      kind: 'event',
      title: 'Sample: coding contest',
      group: 'codeoholics',
      by: 'CodeOHolics Club',
      from: 'club',
      body: 'A sample event.',
      starts: Date.now() + 26 * hour,
      ends: Date.now() + 28 * hour,
      place: 'block-b',
      placeName: 'Block B',
      setting: 'both',
      isNew: true,
    },
    {
      ...blank,
      friends: [],
      turnedAway: [],
      signups: [],
      id: 'sample-3',
      kind: 'notice',
      title: 'Sample: college notice',
      group: 'college',
      by: 'CMR Technical Campus',
      from: 'college',
      body: 'Notices from the college, departments and clubs appear here.',
      starts: Date.now() - hour,
      ends: Date.now() + 72 * hour,
      place: null,
      placeName: null,
      setting: null,
      pinned: true,
      isNew: true,
    },
  ])
const me = { id: 'me', name: 'You', department: null, year: '', came: false, waiting: false }
/** Works out places and the waitlist from the sign-up list, the way the database does. */
function view(p: DeskPost): DeskPost {
  const max = p.capacity ?? Infinity,
    signups = p.signups.map((s, i) => ({ ...s, waiting: i >= max })),
    at = signups.findIndex((s) => s.id === me.id)
  return {
    ...p,
    signups,
    going: Math.min(signups.length, max),
    waitlist: Math.max(0, signups.length - max),
    mine: at < 0 ? null : at < max ? 'going' : 'waiting',
    position: at < 0 ? null : Math.max(0, at + 1 - max),
    removed: p.turnedAway.some((s) => s.id === me.id),
  }
}
const find = (id: unknown) => {
  const p = all().find((q) => q.id === id)
  if (!p) throw Error('Post not found')
  return p
}
const shown = () =>
  all().filter(
    (p) =>
      p.ends > Date.now() &&
      (p.kind === 'event' || p.starts <= Date.now()) &&
      (p.state === 'published' || view(p).mine),
  )
const nobody = () => Promise.reject(Error('Other players need an account. This is the practice version.'))
let mine: Profile = {
  about: '',
  department: '',
  year: '',
  link: '',
  socials: { linkedin: '', instagram: '', github: '', x: '', private: false },
}
type Draft = Pick<Post, 'kind' | 'group' | 'title' | 'body' | 'link' | 'starts' | 'ends' | 'capacity'> & {
  place?: VenueId
  setting?: Setting
}

export const practiceNews = async (): Promise<News> => {
  const now = Date.now(),
    list = shown().filter((p) => p.state === 'published')
  return {
    unread: list.filter((p) => p.isNew).length,
    requests: 0,
    blocked: [],
    board: [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.starts - b.starts).slice(0, 6),
    live: list
      .filter((p) => p.kind === 'event' && p.starts <= now)
      .map((p) => {
        const at = spots[p.place!]
        return {
          id: p.id,
          title: p.title,
          by: p.by,
          place: p.place!,
          x: at?.[0] ?? null,
          z: at?.[1] ?? null,
          setting: p.setting!,
          ends: p.ends,
        }
      }),
  }
}
// The same points as game.venues.
const spots: Partial<Record<VenueId, [number, number]>> = {
  'block-a': [15, -27],
  'block-b': [15, -71],
  'block-c': [15, -113],
  canteen: [-37, -206],
  ground: [-81, -83],
  court: [-37, -138],
}
export const practiceSocial: Social = {
  practice: true,
  async posts() {
    return { posts: shown().map(view), canPost: true, at: Date.now() }
  },
  async seen(kind) {
    for (const p of all()) if (p.kind === kind) p.isNew = false
  },
  async go(id, going) {
    const p = find(id)
    p.signups = p.signups.filter((s) => s.id !== me.id || going)
    if (going && !p.signups.some((s) => s.id === me.id)) {
      if (p.closed) throw Error('Sign-ups are closed')
      p.signups.push({ ...me })
    }
    return view(p)
  },
  async desk() {
    return {
      admin: false,
      clubApproval: false,
      emails: {},
      posters: [],
      reports: [],
      venues: places,
      groups: clubs.map((c) => ({ id: c.id, name: c.name, kind: 'club' as const })),
      posts: all().map(view),
    }
  },
  async manage(name, args) {
    if (name === 'post') {
      const v = args.post as Draft
      if (v.title.trim().length < 3) throw Error('Use 3 to 80 characters for the title')
      if (v.ends <= v.starts) throw Error('The end has to be after the start')
      if (v.ends <= Date.now()) throw Error('The end is already in the past')
      const next = {
        title: v.title.trim(),
        body: v.body.trim(),
        link: v.link.trim(),
        starts: v.starts,
        ends: v.ends,
        capacity: v.capacity ?? null,
        place: v.place ?? null,
        placeName: places.find((p) => p.id === v.place)?.name ?? null,
        setting: v.setting ?? null,
        changed: Date.now(),
      }
      if (args.id) Object.assign(find(args.id), next)
      else {
        const by = clubs.find((c) => c.id === v.group)?.name ?? ''
        all().push({
          ...blank,
          ...next,
          friends: [],
          signups: [],
          turnedAway: [],
          id: 'practice-' + Date.now(),
          kind: v.kind,
          group: v.group,
          by,
          from: 'club',
          author: 'You',
        })
      }
      return
    }
    const p = find(args.id ?? args.post)
    if (name === 'post_state') Object.assign(p, { state: 'cancelled', reason: String(args.reason ?? '') })
    else if (name === 'post_signups') p.closed = !args.open
    else if (args.action === 'allow') p.turnedAway = p.turnedAway.filter((s) => s.id !== args.player)
    else {
      const who = p.signups.find((s) => s.id === args.player)
      if (!who) throw Error('They are not signed up any more')
      if (args.action === 'remove') {
        p.signups = p.signups.filter((s) => s !== who)
        p.turnedAway = [...p.turnedAway, { id: who.id, name: who.name }]
      } else who.came = args.action === 'came'
    }
  },
  async people() {
    const you: Person = {
      id: 'me',
      name: 'You',
      character: { model: 'arjun' },
      level: 1,
      about: mine.about,
      department: null,
      year: mine.year,
      link: mine.link,
      ...mine.socials,
      online: true,
      posts: [],
      friend: 'none',
      place: null,
    }
    return {
      me: { ...you, group: null },
      departments: [],
      friends: [],
      requests: [],
      asked: [],
      blocked: [],
      found: [],
    } satisfies People
  },
  person: nobody,
  async profile(p) {
    mine = p
  },
  friend: nobody,
  report: nobody,
}
