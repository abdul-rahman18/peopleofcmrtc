'use client'
import { useCallback, useEffect, useState } from 'react'
import Admin, { type AdminData } from './Admin'
import { call, configured, signedOut } from './client'
import Members from './MembersAdmin'
import Parkour from './ParkourAdmin'
import SignIn from './SignIn'
import Posts, { type Act } from './Posts'
import type { Desk } from './social'
import css from './panel.module.css'
import hub from './hub.module.css'

type Tab = 'posts' | 'posters' | 'members' | 'parkour' | 'reports' | 'players'

/** The one page for running the game: admins get every tab, club and department posters get the first. */
export default function Dashboard() {
  const [desk, set] = useState<Desk>(),
    [error, fail] = useState(''),
    [todo, count] = useState({ players: 0, drawings: 0 }),
    [tab, turn] = useState<Tab>('posts')
  const load = useCallback(async () => {
    try {
      const got = await call<Desk>('desk')
      set(got)
      if (got.admin) {
        const all = await call<AdminData>('admin')
        count({ players: all.players.filter((p) => p.status === 'pending').length, drawings: all.graffiti.length })
      }
      fail('')
    } catch (e) {
      const text = (e as Error).message
      // Keep what is on screen through a dropped connection, but not after losing access.
      if (!text.startsWith('Could not reach')) set(undefined)
      fail(text)
    }
  }, [])
  useEffect(() => {
    void load()
    const id = setInterval(load, 30000)
    return () => clearInterval(id)
  }, [load])
  const act: Act = async (name, args) => {
    try {
      await call(name, args)
      await load()
      return true
    } catch (e) {
      const text = (e as Error).message
      await load()
      fail(text)
      return false
    }
  }
  if (!configured) return <main className={css.page}>Player accounts are not set up yet.</main>
  if (error === signedOut) return <SignIn onDone={load} />
  const waiting = desk?.posts.filter((p) => p.state === 'waiting' && p.ends > Date.now()).length || 0
  const tabs: [Tab, string][] = [
    ['posts', 'Events and notices' + (desk?.admin && waiting ? ' (' + waiting + ' to approve)' : '')],
    ['posters', 'Clubs and posting'],
    ['members', 'Members room'],
    ['parkour', 'Parkour prizes'],
    ['reports', 'Reported people' + (desk?.reports.length ? ' (' + desk.reports.length + ')' : '')],
    [
      'players',
      'Players and graffiti' +
        (todo.players ? ' (' + todo.players + ' to let in)' : '') +
        (todo.drawings ? ' (' + todo.drawings + ' reported)' : ''),
    ],
  ]
  return (
    <main className={css.page}>
      <div className={hub.head}>
        <h1>Campus dashboard</h1>
        <a href="/play" style={{ color: '#f0c97d' }}>
          Back to the game
        </a>
      </div>
      {error && (
        <p className={css.warn} role="alert">
          {error}
        </p>
      )}
      {!desk && !error && <p className={css.quiet}>Loading…</p>}
      {desk?.admin && (
        <div className={hub.tabs} role="tablist">
          {tabs.map(([id, name]) => (
            <button key={id} role="tab" className={hub.tab} aria-selected={tab === id} onClick={() => turn(id)}>
              {name}
            </button>
          ))}
        </div>
      )}
      {desk && (tab === 'posts' || !desk.admin) && <Posts desk={desk} act={act} error={error} />}
      {desk?.admin && tab === 'posters' && <Posters desk={desk} act={act} />}
      {desk?.admin && tab === 'members' && <Members />}
      {desk?.admin && tab === 'parkour' && <Parkour />}
      {desk?.admin && tab === 'reports' && <Reports desk={desk} act={act} />}
      {desk?.admin && tab === 'players' && <Admin inside />}
    </main>
  )
}

function Posters({ desk, act }: { desk: Desk; act: Act }) {
  const [search, find] = useState(''),
    [players, set] = useState<AdminData['players']>([]),
    [who, pick] = useState(''),
    [grp, choose] = useState(''),
    [log, tell] = useState<{ at: number; action: string; target: string; reason: string; by: string }[]>([])
  useEffect(() => {
    call<typeof log>('admin_post_log').then(tell, () => {})
  }, [])
  useEffect(() => {
    let live = true
    const id = setTimeout(
      () =>
        call<AdminData>('admin', { search }).then(
          (d) => live && set(d.players.filter((p) => p.status === 'active')),
          () => {},
        ),
      250,
    )
    return () => {
      live = false
      clearTimeout(id)
    }
  }, [search])
  const held = desk.posts.filter((p) => p.state === 'waiting' && p.ends > Date.now()).length
  return (
    <>
      <label className={css.row}>
        <input
          type="checkbox"
          checked={desk.clubApproval}
          onChange={(e) => act('admin_club_approval', { needed: e.target.checked })}
        />
        Club posts need an admin&apos;s approval before players see them
      </label>
      <p className={css.quiet}>
        {desk.clubApproval
          ? 'Clubs send you their events and notices to publish.'
          : 'Clubs publish and change their own events and notices at once.'}{' '}
        Department and college posts always go out at once.
      </p>
      {!desk.clubApproval && held > 0 && (
        <p className={css.warn}>
          Still waiting from before: {held}. Approve or send back each one under Events and notices.
        </p>
      )}
      <h2 className={hub.section}>Club and department emails</h2>
      <p>
        Whoever signs in to the game with this address runs that club&apos;s stall, events and sign-ups. Only admins see
        the addresses.
      </p>
      {desk.groups.map((g) => (
        <Email
          key={g.id + (desk.emails[g.id] || '')}
          name={g.name}
          saved={desk.emails[g.id] || ''}
          save={(email) => act('admin_group_email', { grp: g.id, email })}
        />
      ))}
      <h2>Let a player post</h2>
      <p>For someone who helps a club or department with their own account. They have to join the game first.</p>
      <form
        className={hub.form}
        onSubmit={async (e) => {
          e.preventDefault()
          if (await act('admin_poster', { player: who, grp, allow: true })) pick('')
        }}
      >
        <label>
          Find a player
          <input
            className={css.field}
            type="search"
            placeholder="Name or email"
            value={search}
            onChange={(e) => {
              find(e.target.value)
              pick('')
            }}
          />
        </label>
        <div className={hub.two}>
          <label>
            Player
            <select className={css.field} required value={who} onChange={(e) => pick(e.target.value)}>
              <option value="">Choose a player</option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.email})
                </option>
              ))}
            </select>
          </label>
          <label>
            Can post for
            <select className={css.field} required value={grp} onChange={(e) => choose(e.target.value)}>
              <option value="">Choose a club or department</option>
              {desk.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button className={css.main}>Let them post</button>
      </form>
      <h2>Players who can post</h2>
      {!desk.posters.length && <p className={css.quiet}>Nobody yet, apart from admins and the addresses above.</p>}
      {desk.posters.map((p) => (
        <div key={p.player + p.group} className={hub.item + ' ' + css.row}>
          <span>
            {p.name}, for {p.groupName}
          </span>
          <button onClick={() => act('admin_poster', { player: p.player, grp: p.group, allow: false })}>Remove</button>
        </div>
      ))}
      <h2>What they posted lately</h2>
      {!log.length && <p className={css.quiet}>Nothing yet.</p>}
      {log.map((l) => (
        <p key={l.by + l.action + l.target}>
          {l.by}: {l.action} {l.target} {l.reason && '(' + l.reason + ')'}{' '}
          <span className={css.quiet}>
            {new Date(l.at).toLocaleString('en-IN', {
              day: 'numeric',
              month: 'short',
              hour: 'numeric',
              minute: '2-digit',
            })}
          </span>
        </p>
      ))}
    </>
  )
}

function Email({ name, saved, save }: { name: string; saved: string; save: (email: string) => Promise<boolean> }) {
  const [email, set] = useState(saved)
  return (
    <form
      className={hub.email}
      onSubmit={(e) => {
        e.preventDefault()
        void save(email)
      }}
    >
      <label>
        {name}
        <input
          className={css.field}
          type="email"
          maxLength={254}
          placeholder="No address yet"
          value={email}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <button className={email.trim() !== saved ? css.main : undefined} disabled={email.trim() === saved}>
        {email.trim() || !saved ? 'Save' : 'Remove'}
      </button>
    </form>
  )
}

function Reports({ desk, act }: { desk: Desk; act: Act }) {
  if (!desk.reports.length) return <p className={css.quiet}>Nobody has been reported.</p>
  return (
    <>
      <p>To kick or ban someone, find them under Players and graffiti.</p>
      {desk.reports.map((p) => (
        <div role="article" key={p.player} className={hub.item}>
          <h3>
            {p.name}
            {p.status === 'banned' && ' (banned)'}
          </h3>
          {p.reports.map((r) => (
            <p key={r.by}>
              {r.reason} <span className={css.quiet}>Reported by {r.by}</span>
            </p>
          ))}
          <button onClick={() => act('admin_reports_done', { player: p.player })}>Close these reports</button>
        </div>
      ))}
    </>
  )
}
