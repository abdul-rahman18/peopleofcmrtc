'use client'
import { useEffect, useState, useSyncExternalStore } from 'react'
import css from './water.module.css'
import type { Water as Play, WaterUi } from './water/play'
import { online, type Face } from './water/net'
import { goalFor, PER_TEAM, TEAMS, type End, type Team } from './water/rules'

type Props = { water: Play; open: boolean; close: () => void; touch: boolean; locked: boolean; stick: { x: number; y: number } }

/** Invitations, the store room's team menu, and everything on screen during a match. */
export default function Water({ water, open, close, touch, locked, stick }: Props) {
  const ui = useSyncExternalStore(water.subscribe, () => water.ui, () => water.ui)
  if (ui.match) return <Match water={water} ui={ui} match={ui.match} touch={touch} locked={locked} stick={stick} />
  return (
    <>
      {ui.invite && !open && (
        <section className={css.invite} aria-label="Invitation">
          <p><b>{ui.invite.name}</b> calls you to a secret water gun match</p>
          <button className={css.go} onClick={() => water.answer(true)}>{!touch && <kbd>Y</kbd>} Join</button>
          <button onClick={() => water.answer(false)}>{!touch && <kbd>X</kbd>} Not now</button>
        </section>
      )}
      {open && <Menu water={water} ui={ui} close={close} />}
    </>
  )
}

function Menu({ water, ui, close }: { water: Play; ui: WaterUi; close: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [close])
  const { people, rooms, on } = ui.lobby, me = water.myself(), room = water.mine
  const face = (id: string) => people.find((p) => p.id === id)
  const busy = new Set(rooms.flatMap((r) => r.teams.flat())), free = people.filter((p) => p.id !== me && !room?.teams.flat().includes(p.id))
  const count = room ? room.teams[0].length + room.teams[1].length : 0, host = room?.host === me, ready = !!room?.teams[0].length && !!room.teams[1].length
  const open = rooms.filter((r) => r.id !== room?.id)
  return (
    <div className={css.shade}>
      <section className={css.menu} role="dialog" aria-label="Water guns">
        <button className={css.x} onClick={close} aria-label="Leave">×</button>
        <h2>{ui.result ? heading(ui.result, me) : 'The old pump room'}</h2>
        {ui.result ? <Result end={ui.result} me={me} /> : <p>Water guns, first person, from one against one up to four a side. Soak the other team, and fill up at the black water tanks.</p>}
        {room ? (
          <>
            <div className={css.teams}>
              {([0, 1] as Team[]).map((t) => (
                <div key={t} className={t ? css.orange : css.blue}>
                  <h3>{TEAMS[t]} team</h3>
                  <ul>{room.teams[t].map((id) => <li key={id}>{face(id)?.name ?? 'Player'}{id === me ? ' (you)' : ''}{id === room.host ? ', host' : ''}</li>)}</ul>
                  {!room.teams[t].includes(me) && <button disabled={room.playing || room.teams[t].length >= PER_TEAM} onClick={() => water.team(t)}>Switch to {TEAMS[t]}</button>}
                </div>
              ))}
            </div>
            <p>{room.playing ? 'This match is still going.' : `First to ${goalFor(count)} soakings, or the most after 3 minutes.`}</p>
            {host ? <button className={css.go} disabled={!ready || room.playing} onClick={() => water.start()}>{ready ? (ui.result ? 'Play again' : 'Start the match') : 'Waiting for the other team'}</button> : <p>{face(room.host)?.name ?? 'The host'} starts the match.</p>}
            <h3>Call someone who is on campus</h3>
            <Invites list={free} busy={busy} water={water} />
          </>
        ) : (
          <>
            {on && <button className={css.go} onClick={() => water.make()}>Make a team</button>}
            {on && open.length > 0 && (
              <>
                <h3>Teams waiting</h3>
                <ul className={css.list}>
                  {open.map((r) => <li key={r.id}><span>{r.teams.flat().map((id) => face(id)?.name ?? 'Player').join(', ')}</span><button disabled={r.playing || r.teams.flat().length >= PER_TEAM * 2} onClick={() => water.join(r.id)}>{r.playing ? 'Playing' : 'Join'}</button></li>)}
                </ul>
              </>
            )}
            {!on && <p>{online() ? 'Matches with other players are not reachable right now. You can still practise.' : 'You can play against the computer here. Matches with other players need the online game.'}</p>}
            <button className={on ? undefined : css.go} onClick={() => water.practise()}>{ui.result ? 'Practise again' : 'Practise against the computer'}</button>
          </>
        )}
      </section>
    </div>
  )
}

function Invites({ list, busy, water }: { list: Face[]; busy: Set<string>; water: Play }) {
  const [asked, ask] = useState<Record<string, boolean>>({})
  if (!list.length) return <p>Nobody else is free right now.</p>
  return (
    <ul className={css.list}>
      {list.map((p) => (
        <li key={p.id}>
          <span>{p.name}{busy.has(p.id) && <small> in another team</small>}</span>
          <button disabled={asked[p.id]} onClick={() => { water.invite(p.id); ask((a) => ({ ...a, [p.id]: true })); setTimeout(() => ask((a) => ({ ...a, [p.id]: false })), 8000) }}>{asked[p.id] ? 'Called' : 'Call'}</button>
        </li>
      ))}
    </ul>
  )
}

function heading(e: End, me: string) {
  const mine = e.rows.find((r) => r.id === me)?.team
  if (e.why === 'left') return 'The other team left'
  return e.winner === null ? 'A draw' : e.winner === mine ? 'Your team wins' : `${TEAMS[e.winner]} team wins`
}
function Result({ end, me }: { end: End; me: string }) {
  return (
    <>
      <p className={css.final}><b className={css.blueText}>{end.score[0]}</b> to <b className={css.orangeText}>{end.score[1]}</b></p>
      <table className={css.table}>
        <thead><tr><th>Player</th><th>Soaked others</th><th>Got soaked</th><th>Aim</th></tr></thead>
        <tbody>{end.rows.map((r) => <tr key={r.id}><td className={r.team ? css.orangeText : css.blueText}>{r.name}{r.id === me ? ' (you)' : ''}</td><td>{r.soaks}</td><td>{r.soaked}</td><td>{r.shots ? Math.round((r.hits / r.shots) * 100) : 0}%</td></tr>)}</tbody>
      </table>
    </>
  )
}

function Match({ water, ui, match: m, touch, locked, stick }: { water: Play; ui: WaterUi; match: NonNullable<WaterUi['match']>; touch: boolean; locked: boolean; stick: { x: number; y: number } }) {
  const secs = m.left / 1000, dry = m.tank < 4
  return (
    <div className={css.match}>
      <div className={css.soak} style={{ opacity: m.out ? 1 : m.wet / 130 }} />
      {ui.splashed > 0 && !m.out && <div key={`s${ui.splashed}`} className={css.splash} style={{ left: `${(ui.splashed * 37) % 80}%`, top: `${(ui.splashed * 53) % 70}%` }} />}
      <p className={css.score} aria-label={`Blue ${m.score[0]}, Orange ${m.score[1]}`}>
        <b className={css.blueBox}>{m.score[0]}</b><span>{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span><b className={css.orangeBox}>{m.score[1]}</b>
      </p>
      <ul className={css.feed}>{m.feed.map((f) => <li key={f.id}>{f.text}</li>)}</ul>
      {!m.out && m.ready <= 0 && <div className={css.cross}>{ui.landed > 0 && <i key={ui.landed} />}</div>}
      {m.ready > 0 && <div className={css.big}><b>{m.ready / 1000}</b><p>You are on the <span className={m.team ? css.orangeText : css.blueText}>{TEAMS[m.team]} team</span>{m.mates.length ? ` with ${m.mates.join(' and ')}` : ''}</p>{!touch && <p>Hold the left mouse button to spray</p>}</div>}
      {m.out > 0 && <div className={css.big}><b>Soaked!</b><p>Back in {m.out}</p></div>}
      <div className={css.gauges}>
        <label>Water<span className={css.gauge}><i style={{ width: `${m.tank}%` }} /></span></label>
        <label>How wet you are<span className={css.gauge}><i className={css.wet} style={{ width: `${m.wet}%` }} /></span></label>
      </div>
      {!m.out && m.ready <= 0 && (m.filling ? <p className={css.hint}>Filling up</p> : dry ? <p className={css.hint}>Empty. Stand beside a black water tank</p> : m.safe ? <p className={css.hint}>You are dry and safe for a moment</p> : !touch && !locked && <p className={css.hint}>Click to aim with the mouse</p>)}
      {(touch || !locked) && <button className={css.quit} onClick={() => water.leave()}>Leave match</button>}
      {touch && <Pads water={water} stick={stick} />}
    </div>
  )
}

/** Stick on the left. The spray button also aims while it is held, so one thumb does both. */
function Pads({ water, stick }: { water: Play; stick: { x: number; y: number } }) {
  const [at, move] = useState([0, 0])
  const go = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 2 - 1, y = ((e.clientY - r.top) / r.height) * 2 - 1, d = Math.max(1, Math.hypot(x, y))
    stick.x = x / d; stick.y = -y / d; move([x / d, y / d])
  }
  const end = () => { stick.x = stick.y = 0; move([0, 0]) }
  const last = useState(() => ({ x: 0, y: 0 }))[0]
  useEffect(() => () => { stick.x = stick.y = 0; water.trigger = false }, [stick, water])
  const up = () => { water.trigger = false }
  return (
    <>
      <div role="application" aria-label="Move" className={css.pad} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); go(e) }} onPointerMove={(e) => e.buttons && go(e)} onPointerUp={end} onPointerCancel={end}><i style={{ transform: `translate(${at[0] * 75}%, ${at[1] * 75}%)` }} /></div>
      <button className={css.fire} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); last.x = e.clientX; last.y = e.clientY; water.trigger = true }} onPointerMove={(e) => { if (!e.buttons) return; water.aim((e.clientX - last.x) * 1.5, (e.clientY - last.y) * 1.5); last.x = e.clientX; last.y = e.clientY }} onPointerUp={up} onPointerCancel={up}>Spray</button>
      <button className={css.hop} onPointerDown={() => water.jump()}>Jump</button>
    </>
  )
}
