'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  dayOf,
  settings,
  sites,
  social,
  span,
  username,
  type FriendAction,
  type People,
  type Person,
  type Post,
  type Site,
  type Social,
} from './social'
import Sheet from './Sheet'
import css from './panel.module.css'
import hub from './hub.module.css'

export type HubTab = 'events' | 'notices' | 'people'
const tabs: [HubTab, string][] = [
  ['events', "What's on"],
  ['notices', 'Notices'],
  ['people', 'People'],
]
const years = ['1st year', '2nd year', '3rd year', '4th year', 'Alumni', 'Staff']

/** What's on, notices and people. Pass api for the practice version, as a stable object. */
export default function Hub({
  open,
  onClose,
  tab: first = 'events',
  player,
  api = social,
}: {
  open: boolean
  onClose: () => void
  tab?: HubTab
  player?: string
  api?: Social
}) {
  const [tab, turn] = useState<HubTab>(first),
    [posts, set] = useState<Post[]>(),
    [at, stamp] = useState(0),
    [canPost, allow] = useState(false),
    [unsaved, mark] = useState(false),
    [error, fail] = useState('')
  useEffect(() => {
    if (!open) return
    turn(player ? 'people' : first)
    let live = true
    set(undefined)
    fail('')
    api.posts().then(
      (r) => {
        if (!live) return
        set(r.posts)
        stamp(r.at)
        allow(r.canPost)
      },
      (e: Error) => live && fail(e.message),
    )
    return () => {
      live = false
    }
  }, [open, first, player, api])
  // Only the list on screen counts as read. The "new" labels stay until the panel is closed.
  const loaded = !!posts
  useEffect(() => {
    if (open && loaded && tab !== 'people') api.seen(tab === 'events' ? 'event' : 'notice', at).catch(() => {})
  }, [open, loaded, tab, at, api])
  if (!open) return null
  const replace = (p: Post) => set((old) => old?.map((q) => (q.id === p.id ? { ...p, isNew: q.isNew } : q)))
  const fresh = (kind: Post['kind']) => posts?.filter((p) => p.kind === kind && p.isNew).length || 0
  return (
    <Sheet title={tab === 'people' ? 'People' : 'Notice board'} onClose={onClose} unsaved={unsaved}>
      <div className={hub.tabs} role="tablist">
        {tabs.map(([id, name]) => {
          const n = id === 'people' ? 0 : fresh(id === 'events' ? 'event' : 'notice')
          return (
            <button key={id} role="tab" className={hub.tab} aria-selected={tab === id} onClick={() => turn(id)}>
              {name}
              {n > 0 && (
                <span className={hub.new} aria-label={n + ' new'}>
                  {n}
                </span>
              )}
            </button>
          )
        })}
      </div>
      {/* Stays mounted once opened, so looking at another tab keeps a half-written profile. */}
      {(tab === 'people' || unsaved) && (
        <div hidden={tab !== 'people'}>
          <Meet api={api} player={player} onUnsaved={mark} />
        </div>
      )}
      {tab !== 'people' && (
        <>
          {error && <p className={css.warn}>{error}</p>}
          {!posts && !error && <p className={css.quiet}>Loading…</p>}
          {posts && tab === 'events' && <Events posts={posts} api={api} replace={replace} />}
          {posts && tab === 'notices' && <Notices posts={posts} />}
          {canPost && !api.practice && (
            <p>
              <a href="/play/admin" target="_blank" rel="noreferrer" style={{ color: '#f0c97d' }}>
                Post or manage events and notices
              </a>
            </p>
          )}
        </>
      )}
    </Sheet>
  )
}

export function Link({ href, name }: { href: string; name?: string }) {
  // The database only accepts https links. Checked again because this becomes a real link.
  if (!href.startsWith('https://')) return null
  return (
    <a href={href} target="_blank" rel="noreferrer noopener nofollow">
      {name || href.replace('https://', '').replace(/\/$/, '')}
    </a>
  )
}
export function Facts({ p }: { p: Post }) {
  return (
    <>
      <div className={css.quiet}>
        {p.by}
        {p.kind === 'event' && ' · ' + span(p)}
        {p.kind === 'notice' && ' · ' + dayOf(p.starts)}
      </div>
      {p.kind === 'event' && p.setting && (
        <div className={css.quiet}>
          {p.placeName} · {settings[p.setting]}
          {p.setting !== 'college' && p.level > 1 && ', from level ' + p.level}
        </div>
      )}
      {p.body && <p>{p.body}</p>}
      {p.link && <Link href={p.link} />}
    </>
  )
}
const count = (p: Post) =>
  (p.capacity ? p.going + ' of ' + p.capacity + ' places taken' : p.going + ' going') +
  (p.waitlist ? ', ' + p.waitlist + ' waiting' : '')
const names = (list: string[]) =>
  list.length > 3 ? list.slice(0, 3).join(', ') + ' and ' + (list.length - 3) + ' more friends' : list.join(', ')

export function Events({ posts, api, replace }: { posts: Post[]; api: Social; replace: (p: Post) => void }) {
  const [error, fail] = useState<{ id: string; text: string }>(),
    [busy, wait] = useState('')
  const now = Date.now(),
    events = posts.filter((p) => p.kind === 'event' && p.ends > now).sort((a, b) => a.starts - b.starts)
  const sections: [string, Post[]][] = [
    ['Happening now', events.filter((p) => p.starts <= now)],
    ['Coming up', events.filter((p) => p.starts > now)],
  ]
  if (!events.length) return <p className={css.quiet}>No events yet. Clubs and departments will post them here.</p>
  return (
    <>
      {sections.map(
        ([name, list]) =>
          list.length > 0 && (
            <div key={name}>
              <h2 className={hub.label}>{name}</h2>
              {list.map((p) => (
                <div role="article" key={p.id} className={hub.item}>
                  <h3>
                    {p.title}
                    {p.isNew && <span className={hub.new}>New</span>}
                  </h3>
                  <Facts p={p} />
                  {p.state === 'cancelled' ? (
                    <p className={css.warn}>Cancelled. {p.reason}</p>
                  ) : p.removed ? (
                    <p className={css.warn}>The organisers took you off this event.</p>
                  ) : (
                    <div className={hub.actions}>
                      {p.closed && !p.mine && <span>Sign-ups are closed.</span>}
                      {(!p.closed || p.mine) && (
                        <button
                          className={p.mine ? undefined : css.main}
                          disabled={busy === p.id}
                          onClick={async () => {
                            wait(p.id)
                            fail(undefined)
                            try {
                              replace(await api.go(p.id, !p.mine))
                            } catch (e) {
                              fail({ id: p.id, text: (e as Error).message })
                            }
                            wait('')
                          }}
                        >
                          {p.mine
                            ? "I can't go"
                            : p.capacity && p.going >= p.capacity
                              ? 'Join the waitlist'
                              : "I'm going"}
                        </button>
                      )}
                      {p.mine === 'going' && (
                        <span className={hub.on}>
                          {p.gotPlace ? "A place opened up. You're going." : "You're going."}
                        </span>
                      )}
                      {p.mine === 'waiting' && (
                        <span className={hub.on}>You&apos;re number {p.position} on the waitlist.</span>
                      )}
                      <span className={css.quiet}>{count(p)}</span>
                    </div>
                  )}
                  {p.friends.length > 0 && <div className={css.quiet}>Friends going: {names(p.friends)}</div>}
                  {error?.id === p.id && <p className={css.warn}>{error.text}</p>}
                </div>
              ))}
            </div>
          ),
      )}
    </>
  )
}
const sources = { all: 'Everyone', college: 'College', department: 'Departments', club: 'Clubs' }
export function Notices({ posts }: { posts: Post[] }) {
  const [from, pick] = useState<keyof typeof sources>('all')
  const list = posts.filter((p) => p.kind === 'notice' && p.ends > Date.now())
  const shown = list.filter((p) => from === 'all' || p.from === from)
  if (!list.length) return <p className={css.quiet}>No notices right now.</p>
  return (
    <>
      {new Set(list.map((p) => p.from)).size > 1 && (
        <label>
          From
          <select className={css.field} value={from} onChange={(e) => pick(e.target.value as keyof typeof sources)}>
            {Object.entries(sources).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {!shown.length && <p className={css.quiet}>Nothing from {sources[from].toLowerCase()} right now.</p>}
      {shown.map((p) => (
        <div role="article" key={p.id} className={hub.item}>
          <h3>
            {p.title}
            {p.isNew && <span className={hub.new}>New</span>}
          </h3>
          {p.pinned && <div className={hub.on}>Important</div>}
          <Facts p={p} />
        </div>
      ))}
    </>
  )
}

function Meet({ api, player, onUnsaved }: { api: Social; player?: string; onUnsaved: (unsaved: boolean) => void }) {
  const [data, set] = useState<People>(),
    [search, find] = useState(''),
    [error, fail] = useState(''),
    [who, look] = useState<Person>(),
    [editing, edit] = useState(false)
  const latest = useRef(0)
  const load = useCallback(async () => {
    const turn = ++latest.current
    try {
      const got = await api.people(search)
      // A slow answer to an older search must not replace a newer one.
      if (turn === latest.current) {
        set(got)
        fail('')
      }
    } catch (e) {
      if (turn === latest.current) fail((e as Error).message)
    }
  }, [api, search])
  useEffect(() => {
    const id = setTimeout(load, 250),
      again = setInterval(load, 20000)
    return () => {
      clearTimeout(id)
      clearInterval(again)
    }
  }, [load])
  const show = useCallback(
    async (id: string) => {
      try {
        look(await api.person(id))
        fail('')
      } catch (e) {
        look(undefined)
        fail((e as Error).message)
      }
    },
    [api],
  )
  useEffect(() => {
    if (player) void show(player)
  }, [player, show])
  async function act(id: string, action: FriendAction) {
    try {
      await api.friend(id, action)
      if (action === 'block') look(undefined)
      else if (who?.id === id) await show(id)
      await load()
    } catch (e) {
      fail((e as Error).message)
    }
  }
  // Someone here who sent a request is already at the top.
  const found = data?.found.filter((p) => search.trim() || p.friend !== 'asks') || []
  const row = (p: Person) => (
    <div key={p.id} className={hub.item}>
      <div className={hub.head}>
        <div>
          <h3>{p.name}</h3>
          <div className={css.quiet}>
            {!p.hidden && [p.department, p.year, 'Level ' + p.level].filter(Boolean).join(' · ')}
          </div>
          {p.online && <div className={hub.on}>{p.place ? 'Playing now, at ' + p.place : 'Playing now'}</div>}
        </div>
        <div className={css.row}>
          {p.friend === 'asks' && (
            <>
              <button className={css.main} onClick={() => act(p.id, 'add')}>
                Accept
              </button>
              <button onClick={() => act(p.id, 'remove')}>Decline</button>
            </>
          )}
          {p.friend === 'none' && !p.hidden && (
            <button className={css.main} onClick={() => act(p.id, 'add')}>
              Add friend
            </button>
          )}
          {p.friend === 'asked' && <span className={css.quiet}>Request sent</span>}
          <button onClick={() => show(p.id)}>Profile</button>
        </div>
      </div>
    </div>
  )
  if (who)
    return (
      <>
        {error && <p className={css.warn}>{error}</p>}
        <Card person={who} act={act} report={(why) => api.report(who.id, why)} back={() => look(undefined)} />
      </>
    )
  return (
    <>
      {error && <p className={css.warn}>{error}</p>}
      {!data && !error && <p className={css.quiet}>Loading…</p>}
      {data && (
        <>
          {editing ? (
            <Mine
              data={data}
              api={api}
              onUnsaved={onUnsaved}
              done={() => {
                edit(false)
                void load()
              }}
            />
          ) : (
            <div className={css.row}>
              <button onClick={() => edit(true)}>Edit my profile</button>
              {!(data.me.linkedin || data.me.instagram || data.me.github || data.me.x || data.me.link) && (
                <span className={css.quiet}>Add your socials so friends can find you outside the game.</span>
              )}
            </div>
          )}
          {data.requests.length > 0 && <h2 className={hub.label}>Friend requests</h2>}
          {data.requests.map(row)}
          <h2 className={hub.label}>{search.trim() ? 'Players' : 'On campus now'}</h2>
          <input
            className={css.field}
            type="search"
            aria-label="Find a player"
            placeholder="Find a player by name"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          {!found.length && (
            <p className={css.quiet}>{search.trim() ? 'No player has that name.' : 'Nobody else is here right now.'}</p>
          )}
          {found.map(row)}
          <h2 className={hub.label}>Friends</h2>
          {!data.friends.length && (
            <p className={css.quiet}>No friends yet. Add someone who is on campus, or search for a name.</p>
          )}
          {data.friends.map(row)}
          {data.asked.length > 0 && <h2 className={hub.label}>Waiting for their answer</h2>}
          {data.asked.map(row)}
          {data.blocked.length > 0 && <h2 className={hub.label}>Blocked</h2>}
          {data.blocked.map((p) => (
            <div key={p.id} className={css.row}>
              {p.name}
              <button onClick={() => act(p.id, 'unblock')}>Unblock</button>
            </div>
          ))}
        </>
      )}
    </>
  )
}
function Card({
  person: p,
  act,
  report,
  back,
}: {
  person: Person
  act: (id: string, action: FriendAction) => void
  report: (why: string) => Promise<unknown>
  back: () => void
}) {
  const [asking, ask] = useState(false),
    [why, write] = useState(''),
    [note, say] = useState('')
  return (
    <div role="article">
      <button onClick={back}>Back to people</button>
      <h2 style={{ margin: '16px 0 4px', fontSize: 20 }}>{p.name}</h2>
      <div className={css.quiet}>
        {p.hidden
          ? "You can't see this profile."
          : [p.department, p.year, 'Level ' + p.level].filter(Boolean).join(' · ')}
      </div>
      {p.posts.length > 0 && <div className={css.quiet}>Posts for {p.posts.join(', ')}</div>}
      {p.online && <div className={hub.on}>{p.place ? 'Playing now, at ' + p.place : 'Playing now'}</div>}
      <div className={hub.item} style={{ border: 0, padding: '8px 0' }}>
        {p.about && <p>{p.about}</p>}
        <div className={hub.links}>
          {(Object.keys(sites) as Site[]).map(
            (s) =>
              p[s] && (
                <Link key={s} href={sites[s].at + p[s]} name={sites[s].name + (s === 'linkedin' ? '' : ' @' + p[s])} />
              ),
          )}
          {p.link && <Link href={p.link} />}
        </div>
        {p.private && p.friend !== 'friends' && (
          <p className={css.quiet}>{p.name} shows their socials to friends only.</p>
        )}
      </div>
      <div className={hub.actions}>
        {p.friend === 'none' && !p.hidden && (
          <button className={css.main} onClick={() => act(p.id, 'add')}>
            Add friend
          </button>
        )}
        {p.friend === 'asks' && (
          <button className={css.main} onClick={() => act(p.id, 'add')}>
            Accept friend request
          </button>
        )}
        {p.friend === 'asked' && <button onClick={() => act(p.id, 'remove')}>Cancel friend request</button>}
        {p.friend === 'friends' && <button onClick={() => act(p.id, 'remove')}>Remove friend</button>}
        <button onClick={() => act(p.id, 'block')}>Block</button>
        <button onClick={() => ask(!asking)}>Report</button>
      </div>
      {asking && (
        <form
          className={hub.form}
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await report(why)
              say('Thanks. An admin will look at it.')
              write('')
              ask(false)
            } catch (err) {
              say((err as Error).message)
            }
          }}
        >
          <label>
            What happened? Only admins see this.
            <input className={css.field} required maxLength={300} value={why} onChange={(e) => write(e.target.value)} />
          </label>
          <button className={css.main}>Send report</button>
        </form>
      )}
      {note && <p role="status">{note}</p>}
    </div>
  )
}
function Mine({
  data,
  api,
  done,
  onUnsaved,
}: {
  data: People
  api: Social
  done: () => void
  onUnsaved: (unsaved: boolean) => void
}) {
  const [p, set] = useState({
      about: data.me.about,
      department: data.me.group || '',
      year: data.me.year,
      link: data.me.link,
      linkedin: data.me.linkedin,
      instagram: data.me.instagram,
      github: data.me.github,
      x: data.me.x,
      private: data.me.private,
    }),
    [first] = useState(p),
    [error, fail] = useState('')
  const unsaved = JSON.stringify(p) !== JSON.stringify(first)
  useEffect(() => {
    onUnsaved(unsaved)
    return () => onUnsaved(false)
  }, [unsaved, onUnsaved])
  return (
    <form
      className={hub.form}
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          await api.profile({
            about: p.about,
            department: p.department,
            year: p.year,
            link: p.link,
            socials: {
              linkedin: username('linkedin', p.linkedin),
              instagram: username('instagram', p.instagram),
              github: username('github', p.github),
              x: username('x', p.x),
              private: p.private,
            },
          })
          done()
        } catch (err) {
          fail((err as Error).message)
        }
      }}
    >
      <p className={css.quiet}>Every player can see this. All of it is optional.</p>
      <label>
        About you
        <input
          className={css.field}
          maxLength={200}
          value={p.about}
          onChange={(e) => set({ ...p, about: e.target.value })}
        />
      </label>
      <div className={hub.two}>
        <label>
          Department
          <select
            className={css.field}
            value={p.department}
            onChange={(e) => set({ ...p, department: e.target.value })}
          >
            <option value="">Not shown</option>
            {data.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Year
          <select className={css.field} value={p.year} onChange={(e) => set({ ...p, year: e.target.value })}>
            <option value="">Not shown</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
      </div>
      <div className={hub.two}>
        {(Object.keys(sites) as Site[]).map((s) => (
          <label key={s}>
            {sites[s].name}
            <input
              className={css.field}
              maxLength={200}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Username or link"
              value={p[s]}
              onChange={(e) => set({ ...p, [s]: e.target.value })}
            />
          </label>
        ))}
        <label>
          Website
          <input
            className={css.field}
            type="url"
            maxLength={300}
            placeholder="https://"
            value={p.link}
            onChange={(e) => set({ ...p, link: e.target.value })}
          />
        </label>
      </div>
      <label className={css.row} style={{ marginBottom: 12, flexWrap: 'nowrap' }}>
        <input type="checkbox" checked={p.private} onChange={(e) => set({ ...p, private: e.target.checked })} />
        Show my socials and website to friends only
      </label>
      {error && <p className={css.warn}>{error}</p>}
      <div className={css.row}>
        <button className={css.main}>Save profile</button>
        <button type="button" onClick={done}>
          Cancel
        </button>
      </div>
    </form>
  )
}
