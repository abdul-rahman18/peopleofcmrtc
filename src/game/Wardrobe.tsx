'use client'
import { useEffect, useState } from 'react'
import type { Game, Ui } from './engine'
import { colours, sameLook, styles, tidyLook, type Look, type Part, type Style } from './looks'
import { people } from './plan'
import css from './game.module.css'

const tabs: [string, Part[], Style[]][] = [['Who', [], []], ['Top', ['top'], ['pattern']], ['Legs', ['bottom', 'shoes'], []], ['Head', ['hair', 'skin'], ['glasses']], ['Extras', ['accent'], ['cap', 'bag', 'card']]]
const names: Record<string, string> = { top: 'Top', bottom: 'Trousers or skirt', shoes: 'Shoes', hair: 'Hair', skin: 'Skin', accent: 'Cap and bag colour', pattern: 'Pattern', glasses: 'Glasses', cap: 'Cap', bag: 'Bag', card: 'College ID card' }

/** Change how you look. Try anything on for free; saving uses up one of your three changes. */
export default function Wardrobe({ game, ui }: { game: Game; ui: Ui }) {
  const [was] = useState(() => tidyLook(ui.me?.character))
  const [look, set] = useState<Look>(was)
  const [tab, show] = useState(0), [asking, ask] = useState(false), [busy, wait] = useState(false), [error, fail] = useState('')
  const left = (ui.me as { changesLeft?: number } | null)?.changesLeft
  const changed = !sameLook(look, was), none = left === 0
  const cancel = () => { void game.tryLook(was); game.open(null) }
  const put = (more: Look) => { const next = { ...look, ...more }; set(next); ask(false); void game.tryLook(next) }
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && cancel()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const save = async () => {
    wait(true); fail('')
    try { await game.saveLook(look) } catch (e) { fail((e as Error).message); wait(false); ask(false) }
  }
  const [, parts, kinds] = tabs[tab]
  return (
    <section className={css.wardrobe} role="dialog" aria-label="Change your look">
      <h2>Your look</h2>
      <button className={css.x} onClick={cancel} aria-label="Close">×</button>
      <nav>{tabs.map(([t], k) => <button key={t} aria-pressed={k === tab} onClick={() => show(k)}>{t}</button>)}</nav>
      {tab === 0 && <div className={css.people}>{people.map((p) => <button key={p.id} aria-pressed={(look.model ?? 'arjun') === p.id} onClick={() => put({ model: p.id })}>{p.name}</button>)}</div>}
      {parts.map((part) => (
        <fieldset key={part}>
          <legend>{names[part]}</legend>
          <button className={css.own} aria-pressed={!look[part]} onClick={() => put({ [part]: null })}>Original</button>
          {colours[part].map((c) => <button key={c} className={css.dot} style={{ background: c }} aria-label={`${names[part]} ${c}`} aria-pressed={look[part] === c} onClick={() => put({ [part]: c })} />)}
        </fieldset>
      ))}
      {kinds.map((kind) => (
        <fieldset key={kind}>
          <legend>{names[kind]}</legend>
          {styles[kind].map(([id, name]) => <button key={id} aria-pressed={(look[kind] ?? 'none') === id} onClick={() => put({ [kind]: id })}>{name}</button>)}
        </fieldset>
      ))}
      <p>{none ? 'You have used all three changes. You can still try things on.' : left === undefined ? 'You can save a change three times in all.' : `You have ${left} of 3 changes left.`}</p>
      {asking ? (
        <div className={css.ends}>
          <button className={css.main} disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Yes, use one change'}</button>
          <button onClick={() => ask(false)}>Not yet</button>
        </div>
      ) : (
        <button className={css.main} disabled={!changed || none} onClick={() => ask(true)}>Save this look</button>
      )}
      {error && <p className={css.warn}>{error}</p>}
    </section>
  )
}
