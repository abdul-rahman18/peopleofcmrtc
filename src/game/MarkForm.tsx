'use client'
import { useState } from 'react'
import type { Game, Ui } from './engine'
import { colours } from './looks'
import css from './game.module.css'

/** Writes the player's name plate on the wall of remembrance. It can't be changed later, so it asks twice. */
export default function MarkForm({ game, ui, close }: { game: Game; ui: Ui; close: () => void }) {
  const [text, set] = useState(''), [color, paint] = useState<string>(colours.accent[2]), [asking, ask] = useState(false), [busy, wait] = useState(false), [error, fail] = useState('')
  return (
    <div className={css.center} onClick={close}>
      <form
        className={css.card}
        aria-label="Leave your name"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault()
          if (!asking) return ask(true)
          wait(true); fail('')
          try { await game.leaveMark(text.trim(), color) } catch (err) { fail((err as Error).message); wait(false); ask(false) }
        }}
      >
        <h2>Leave your name on the wall</h2>
        <button type="button" className={css.x} onClick={close} aria-label="Close">×</button>
        <p>Your plate will carry <b>{ui.me?.name ?? 'your name'}</b> and one line from you. You get one, and it stays for good.</p>
        <label>
          Your line, up to 60 characters
          <input autoFocus required maxLength={60} value={text} onChange={(e) => { set(e.target.value); ask(false) }} onKeyDown={(e) => e.key === 'Escape' && close()} placeholder="Batch of 2027, CSE. Best years." />
        </label>
        <fieldset>
          <legend>Edge colour</legend>
          {colours.accent.map((c) => <button type="button" key={c} className={css.dot} style={{ background: c }} aria-label={`Colour ${c}`} aria-pressed={color === c} onClick={() => paint(c)} />)}
        </fieldset>
        <button className={css.main} disabled={busy || !text.trim()}>{busy ? 'Engraving…' : asking ? 'Yes, put it there for good' : 'Put it on the wall'}</button>
        {error && <p className={css.warn}>{error}</p>}
      </form>
    </div>
  )
}
