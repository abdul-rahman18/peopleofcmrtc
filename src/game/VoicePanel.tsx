import { useSyncExternalStore } from 'react'
import type { Game } from './engine'
import type { Voice } from './voice'
import css from './voice.module.css'

const useVoice = (v: Voice) => useSyncExternalStore(v.subscribe, () => v.ui, () => v.ui)
const Mic = ({ off }: { off: boolean }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />{off && <path d="M4 4l16 16" />}
  </svg>
)

/** The mic button and the names of whoever is speaking. */
export function MicButton({ game, voice }: { game: Game; voice: Voice }) {
  const v = useVoice(voice)
  if (!v.ready) return null
  const waits = v.mic === 'on' && v.to === 'near' && v.hall?.host && v.hall.host.id !== game.ui.me?.id && (!v.hall.open || v.hall.quiet.includes(game.ui.me?.id ?? ''))
  return (
    <>
      <div className={css.dock}>
        <button className={css.mic} data-on={v.mic === 'on'} data-loud={v.loud} aria-pressed={v.mic !== 'off'} onClick={() => voice.toggle()}>
          <Mic off={v.mic === 'off'} />
          <span>{v.mic === 'off' ? 'Mic off' : v.mic === 'starting' ? 'Starting' : v.to === 'team' ? 'Team' : 'Mic on'}</span>
          <kbd>V</kbd>
        </button>
        {v.mic === 'on' && <small className={css.heard}>{waits ? 'The host has the floor' : v.heard === 1 ? '1 person hears you' : `${v.heard} people hear you`}</small>}
      </div>
      {v.talking.length > 0 && <p className={css.talking} aria-label="Speaking now">{v.talking.slice(0, 4).map((id) => <span key={id}><i />{game.nameOf(id)}</span>)}</p>}
      {v.invite && (
        <div className={css.invite} role="alertdialog" aria-label="Team invitation">
          <span><b>{v.invite.name}</b> asks you to join their team</span>
          <button onClick={() => voice.answer(true)}><kbd>Y</kbd> Join</button>
          <button onClick={() => voice.answer(false)}>No</button>
        </div>
      )}
    </>
  )
}

/** Everything about voice: who hears you, your team, the auditorium and who to mute. */
export function VoicePanel({ game, voice }: { game: Game; voice: Voice }) {
  const v = useVoice(voice), me = game.ui.me?.id, hosting = !!v.hall?.host && v.hall.host.id === me
  if (!v.ready) return <p>Voice is not connected. It comes back by itself when the live campus does.</p>
  const team = new Set(v.team.map((p) => p.id)), hearing = new Set(v.hear.map(([id]) => id))
  const people = game.around().sort((a, b) => Number(hearing.has(b.id)) - Number(hearing.has(a.id)) || a.metres - b.metres).slice(0, 40)
  return (
    <div className={css.panel}>
      {v.hushed && <p className={css.warn}>An admin muted you. You can still listen.</p>}
      <div className={css.row}>
        <button className={css.mic} data-on={v.mic === 'on'} data-loud={v.loud} disabled={v.hushed} aria-pressed={v.mic !== 'off'} onClick={() => voice.toggle()}><Mic off={v.mic === 'off'} />{v.mic === 'off' ? 'Turn mic on' : 'Turn mic off'}</button>
        <span className={css.choice} role="group" aria-label="Who hears you">
          <button aria-pressed={v.to === 'near'} onClick={() => voice.aim('near')}>{v.hall ? 'Auditorium' : 'People nearby'}</button>
          <button aria-pressed={v.to === 'team'} disabled={!v.team.length} onClick={() => voice.aim('team')}>My team</button>
        </span>
      </div>
      <p className={css.quiet}>{v.to === 'team' ? 'Only your team hears you, anywhere on campus.' : v.hall ? 'Everyone in the auditorium hears whoever has the floor.' : 'People within about 20 metres hear you.'} Voice is never recorded by the game.</p>

      {v.hall && (
        <section>
          <h3>Auditorium</h3>
          <p>{hosting ? 'You are the host. Everyone here hears you when your mic is on.' : v.hall.host ? `${v.hall.host.name ?? 'Someone'} is hosting. ${v.hall.open ? 'All mics are open.' : 'Only the host’s mic is heard.'}` : v.hall.stage ? 'The stage is free.' : 'Nobody is hosting. Walk onto the stage to host.'}</p>
          <div className={css.row}>
            {!hosting && v.hall.stage && (!v.hall.host || v.admin) && <button onClick={() => { voice.aim('near'); voice.host(true) }}>Host from the stage</button>}
            {hosting && <button aria-pressed={v.hall.open} onClick={() => voice.openFloor(!v.hall!.open)}>{v.hall.open ? 'Close all mics' : 'Open all mics'}</button>}
            {v.hall.host && (hosting || v.admin) && <button onClick={() => voice.host(false)}>End hosting</button>}
          </div>
        </section>
      )}

      <section>
        <h3>My team</h3>
        <p>{v.team.length ? `You and ${v.team.map((p) => p.name ?? 'a player').join(', ')}.` : 'Invite people below. A team has its own private voice.'}</p>
        {v.team.length > 0 && <button onClick={() => voice.leaveTeam()}>Leave team</button>}
      </section>

      <section>
        <h3>People on campus</h3>
        {!people.length && <p>Nobody else is here right now.</p>}
        <ul className={css.people}>
          {people.map((p) => {
            const muted = v.muted.includes(p.id), hush = v.silent?.includes(p.id), held = v.hall?.quiet.includes(p.id)
            return (
              <li key={p.id}>
                <span className={css.who}><b>{p.name}</b><small>{v.talking.includes(p.id) ? 'Speaking' : muted ? 'Muted by you' : team.has(p.id) ? 'In your team' : `${Math.round(p.metres)} m away`}</small></span>
                <button aria-pressed={muted} onClick={() => voice.mute(p.id, !muted)}>{muted ? 'Unmute' : 'Mute'}</button>
                {!team.has(p.id) && <button onClick={() => voice.invite(p.id, p.name)}>Invite</button>}
                {hosting && <button aria-pressed={held} onClick={() => voice.hostMute(p.id, !held)}>{held ? 'Allow in hall' : 'Mute in hall'}</button>}
                {v.admin && <button aria-pressed={hush} onClick={() => voice.hush(p.id, !hush)}>{hush ? 'Unmute for all' : 'Mute for all'}</button>}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
