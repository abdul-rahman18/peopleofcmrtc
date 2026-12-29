'use client'
import { useEffect, useState } from 'react'
import { leaderboard, type Rank } from './client'
import css from './panel.module.css'

const ago = (ms?: number) => {
  if (!ms) return ''
  const min = Math.max(1, Math.round((Date.now() - ms) / 60000))
  const [n, unit] = min < 60 ? [min, 'minute'] : min < 1440 ? [Math.round(min / 60), 'hour'] : [Math.round(min / 1440), 'day']
  return `${n} ${unit}${n > 1 ? 's' : ''} ago`
}
const section = (title: string, rows: Rank[], none: string, onPerson?: (id: string) => void) => (
  <tbody>
    <tr>
      <th colSpan={5} scope="rowgroup" className={css.section}>
        {title} <span className={css.quiet}>{rows.length}</span>
      </th>
    </tr>
    {!rows.length && (
      <tr>
        <td colSpan={5} className={css.quiet}>
          {none}
        </td>
      </tr>
    )}
    {rows.map((r) => (
      <tr key={r.rank} className={r.me ? css.mine : undefined}>
        <td className={css.num}>{r.rank}</td>
        <td className={css.name}>
          {r.id && !r.me && onPerson ? (
            <button className={css.link} title={`See ${r.name}'s profile`} onClick={() => onPerson(r.id!)}>
              {r.name}
            </button>
          ) : (
            r.name
          )}
          {r.me && ' (you)'}
          {!r.online && <div className={css.quiet}>{ago(r.last)}</div>}
        </td>
        <td className={css.num}>{r.level}</td>
        <td className={css.num}>{r.points}</td>
        <td className={css.num}>{r.tokens}</td>
      </tr>
    ))}
  </tbody>
)

export default function Leaderboard({
  open,
  onClose,
  load = leaderboard,
  onPerson,
}: {
  open: boolean
  onClose: () => void
  load?: () => Promise<Rank[]>
  /** Opens a player's profile. */
  onPerson?: (id: string) => void
}) {
  const [rows, set] = useState<Rank[]>(),
    [error, fail] = useState('')
  useEffect(() => {
    if (!open) return
    let live = true
    const get = () =>
      load().then(
        (r) => {
          if (live) {
            set(r)
            fail('')
          }
        },
        (e: Error) => live && fail(e.message),
      )
    void get()
    const id = setInterval(get, 15000)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    return () => {
      live = false
      clearInterval(id)
      window.removeEventListener('keydown', key)
    }
  }, [open, load, onClose])
  if (!open) return null
  return (
    <div className={css.back} onClick={onClose}>
      <section className={css.panel} role="dialog" aria-label="Leaderboard" onClick={(e) => e.stopPropagation()}>
        <h1>Leaderboard</h1>
        {error && <p className={css.warn}>{error}</p>}
        {!rows && !error && <p className={css.quiet}>Loading…</p>}
        {rows && (
          <table className={css.table}>
            <thead>
              <tr>
                <th className={css.num}>Rank</th>
                <th>Player</th>
                <th className={css.num}>Level</th>
                <th className={css.num}>Points</th>
                <th className={css.num}>Tokens</th>
              </tr>
            </thead>
            {section('On campus now', rows.filter((r) => r.online), 'Nobody is on campus right now.', onPerson)}
            {section('Visited before', rows.filter((r) => !r.online), 'Everyone who has joined is on campus.', onPerson)}
          </table>
        )}
      </section>
    </div>
  )
}
