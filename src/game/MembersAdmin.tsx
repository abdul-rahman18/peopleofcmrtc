'use client'
import { useCallback, useEffect, useState } from 'react'
import type { AdminData } from './Admin'
import { call } from './client'
import css from './panel.module.css'
import hub from './hub.module.css'

type Member = { id: string; name: string; email: string; member: boolean; seat: number | null }

/** The dashboard tab for the CodeOHolics members room: who may write on a seat, and the names written so far. */
export default function MembersAdmin() {
  const [list, set] = useState<Member[]>(),
    [found, show] = useState<AdminData['players']>([]),
    [search, find] = useState(''),
    [error, fail] = useState(''),
    [asking, ask] = useState(''),
    [busy, wait] = useState(false)
  const load = useCallback(() => call<Member[]>('admin_members').then(set, (e) => fail((e as Error).message)), [])
  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => {
    let live = true
    const id = setTimeout(
      () =>
        search.trim()
          ? call<AdminData>('admin', { search: search.trim() }).then(
              (d) => live && show(d.players.filter((p) => p.status === 'active')),
              (e) => live && fail((e as Error).message),
            )
          : show([]),
      250,
    )
    return () => {
      live = false
      clearTimeout(id)
    }
  }, [search])
  async function act(name: string, args: Record<string, unknown>) {
    wait(true)
    fail('')
    try {
      await call(name, args)
    } catch (e) {
      fail((e as Error).message)
    }
    await load()
    ask('')
    wait(false)
  }
  const approve = (p: { id: string }, allow: boolean) => act('admin_member', { player: p.id, allow })
  return (
    <>
      <p>
        The room is behind the CodeOHolics stage in Block B. Anyone can walk in and read the names. Only members you
        approve here can write theirs, once, on one of the 40 seats.
      </p>
      {error && (
        <p className={css.warn} role="alert">
          {error}
        </p>
      )}
      <h2>Approve a member</h2>
      <input
        className={css.field}
        type="search"
        aria-label="Find a player to approve"
        placeholder="Player name or email"
        value={search}
        onChange={(e) => find(e.target.value)}
      />
      {found.map((p) => (
        <div key={p.id} className={hub.line}>
          <span>
            {p.name} <span className={css.quiet}>{p.email}</span>
          </span>
          {list?.some((m) => m.id === p.id && m.member) ? (
            <span className={hub.on}>Approved</span>
          ) : (
            <button className={css.main} disabled={busy || !list} onClick={() => approve(p, true)}>
              Approve
            </button>
          )}
        </div>
      ))}
      <h2>Members and seats</h2>
      {!list && !error && <p className={css.quiet}>Loading…</p>}
      {list && !list.length && <p className={css.quiet}>Nobody has been approved yet.</p>}
      {list?.map((m) => (
        <div key={m.id} className={hub.item}>
          <div className={css.row} style={{ justifyContent: 'space-between' }}>
            <span>
              {m.name} <span className={css.quiet}>{m.email}</span>
              <br />
              <span className={css.quiet}>
                {m.seat === null ? 'No seat yet' : 'Name on seat ' + (m.seat + 1)}
                {!m.member && ', no longer a member'}
              </span>
            </span>
            <span className={css.row}>
              <button disabled={busy} onClick={() => approve(m, !m.member)}>
                {m.member ? 'End membership' : 'Approve again'}
              </button>
              {m.seat !== null && asking !== m.id && (
                <button disabled={busy} onClick={() => ask(m.id)}>
                  Remove name
                </button>
              )}
            </span>
          </div>
          {m.seat !== null && asking === m.id && (
            <p>
              Take {m.name} off seat {m.seat + 1}? The seat becomes free for any member.{' '}
              <button disabled={busy} onClick={() => act('admin_clear_seat', { seat: m.seat, player: m.id })}>
                Remove name
              </button>{' '}
              <button onClick={() => ask('')}>Keep it</button>
            </p>
          )}
        </div>
      ))}
      <p className={css.quiet}>Ending a membership keeps a name that is already on a seat.</p>
    </>
  )
}
