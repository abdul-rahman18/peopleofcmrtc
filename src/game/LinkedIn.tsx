'use client'
import { useState } from 'react'
import { arrival, trouble } from '../client'
import { connectLinkedIn } from './client'
import css from './panel.module.css'

/** Asks a signed-in player to connect LinkedIn, which gives them their name in the game. */
export default function LinkedIn({ playing }: { playing: boolean }) {
  const [busy, wait] = useState(false),
    [error, fail] = useState(
      trouble === 'identity_already_exists'
        ? 'That LinkedIn account already belongs to another player.'
        : arrival === 'failed'
          ? 'LinkedIn did not connect. Please try again.'
          : '',
    )
  return (
    <div className={css.back}>
      <section className={css.panel} style={{ maxWidth: 420 }}>
        <h1>Connect your LinkedIn</h1>
        <p>
          Your name in the game is the name on your LinkedIn profile. It is set once and stays the same.
          {playing && ' You keep your level, points and tokens.'}
        </p>
        {error && (
          <p className={css.warn} role="alert">
            {error}
          </p>
        )}
        <button
          type="button"
          className={css.main}
          disabled={busy}
          onClick={async () => {
            wait(true)
            fail('')
            try {
              await connectLinkedIn()
            } catch (e) {
              fail((e as Error).message)
            }
            setTimeout(wait, 4000, false)
          }}
        >
          {busy ? 'Opening LinkedIn…' : 'Connect LinkedIn'}
        </button>
        <p className={css.quiet}>
          We save the name, email and picture address LinkedIn sends us. Other players see only your name.
        </p>
      </section>
    </div>
  )
}
