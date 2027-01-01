'use client'
import { useCallback, useEffect, useState } from 'react'
import { adminClimbPaid, adminClimbs } from './client'
import { PARKOUR_PRIZE, type Finisher } from './parkour'
import css from './panel.module.css'
import hub from './hub.module.css'

const when = (t: number) =>
  new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** The dashboard tab for the parkour prize: who reached the top, and who has been paid. */
export default function ParkourAdmin() {
  const [list, set] = useState<Finisher[]>(),
    [error, fail] = useState(''),
    [busy, wait] = useState('')
  const load = useCallback(() => adminClimbs().then(set, (e) => fail((e as Error).message)), [])
  useEffect(() => {
    void load()
  }, [load])
  async function mark(id: string, paid: boolean) {
    wait(id)
    fail('')
    try {
      await adminClimbPaid(id, paid)
    } catch (e) {
      fail((e as Error).message)
    }
    await load()
    wait('')
  }
  const owed = list?.filter((f) => f.laptop && !f.paid).length ?? 0
  return (
    <>
      <p>
        Laptop players who reach the top get ₹{PARKOUR_PRIZE} once. Pay them yourself, then mark them paid. The game
        sends no money. A browser game can be cheated, so for a doubtful run ask them to climb it in front of you.
      </p>
      {error && (
        <p className={css.warn} role="alert">
          {error}
        </p>
      )}
      {!list && !error && <p className={css.quiet}>Loading…</p>}
      {list && !list.length && <p className={css.quiet}>Nobody has reached the top yet.</p>}
      {!!owed && <p>Waiting to be paid: {owed}.</p>}
      {list?.map((f) => (
        <div key={f.id} className={hub.item + ' ' + css.row}>
          <span>
            {f.laptop ? f.place + '. ' : ''}
            {f.name} ({f.email})
            <br />
            <span className={css.quiet}>
              {when(f.finished)}, {Math.round(f.seconds)} seconds between checkpoints
              {f.quick && '. Very fast, check this one'}
              {!f.laptop && '. On a phone, so no prize'}
              {f.paid && '. Paid ' + when(f.paid)}
              {f.paidBefore && '. This email was already paid once'}
            </span>
          </span>
          {f.laptop && !f.paidBefore && (
            <button disabled={busy === f.id} onClick={() => mark(f.id, !f.paid)}>
              {f.paid ? 'Undo paid' : 'Mark paid'}
            </button>
          )}
        </div>
      ))}
    </>
  )
}
