'use client'
import { useState } from 'react'
import { colours, extras, styles, type CycleDesign } from './cycling'
import type { Riding } from './riding'
import css from './game.module.css'

const parts = [['frame', 'Frame'], ['trim', 'Wheels and trim'], ['seat', 'Seat and grips']] as const

/** The cycle workshop. The cycle itself stands in the campus behind it and changes with every choice. */
export default function CyclePanel({ riding, level, onClose }: { riding: Riding; level: number; onClose: () => void }) {
  const [d, set] = useState<CycleDesign>(riding.draft), [busy, wait] = useState(false), [error, fail] = useState('')
  const change = (c: Partial<CycleDesign>) => { const n = { ...d, ...c }; set(n); riding.try(n) }
  const cancel = () => { const mine = riding.cycles.mine(); if (mine) riding.try(mine.design); onClose() }
  const save = async () => {
    wait(true)
    fail('')
    try { await riding.save(); onClose() } catch (e) { fail((e as Error).message); wait(false) }
  }
  return (
    <section className={css.cycle} role="dialog" aria-label="Cycle workshop">
      <h2>Your cycle</h2>
      <button className={css.x} onClick={cancel} aria-label="Close">×</button>
      <div className={css.choices} role="group" aria-label="Style">
        {styles.map((s) => <button key={s.id} disabled={level < s.level} aria-pressed={d.style === s.id} onClick={() => change({ style: s.id })}>{s.name}{level < s.level && <small>Level {s.level}</small>}</button>)}
      </div>
      {parts.map(([k, name]) => (
        <div key={k} role="group" aria-label={name}>
          <b>{name}</b>
          <span className={css.swatches}>
            {colours.map((c) => <button key={c} aria-label={`${name} ${c}`} aria-pressed={d[k] === c} style={{ background: c }} onClick={() => change({ [k]: c })} />)}
            <input type="color" aria-label={`${name}, any colour`} value={d[k]} onChange={(e) => change({ [k]: e.target.value })} />
          </span>
        </div>
      ))}
      <div className={css.choices} role="group" aria-label="Extras">
        {extras.map((x) => {
          const has = d.extras.includes(x.id)
          return <button key={x.id} disabled={level < x.level} aria-pressed={has} onClick={() => change({ extras: has ? d.extras.filter((q) => q !== x.id) : [...d.extras, x.id] })}>{x.name}{level < x.level && <small>Level {x.level}</small>}</button>
        })}
      </div>
      {error && <p className={css.warn}>{error}</p>}
      <button className={css.main} disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save cycle'}</button>
    </section>
  )
}
