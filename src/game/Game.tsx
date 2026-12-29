'use client'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { gsap } from 'gsap'
import type { Food, Rank } from './client'
import { Game, greets, moves, type Options, type Ui } from './engine'
import ClubStall from './ClubStall'
import Hub from './Hub'
import Leaderboard from './Leaderboard'
import { chores, court, edge, foods, ground, library, gym, canteen, hostel, people, pitch, wings } from './plan'
import SignIn from './SignIn'
import { arrival, tidyAddress } from '../client'
import type { Social } from './social'
import css from './game.module.css'

type Props = Options & { social?: Social; onGame?: (g: Game) => void }

function sportAction(title?: string) {
  if (title === 'Basketball') return 'Shoot'
  if (title === 'Football') return 'Kick'
  return 'Play'
}

const loading: Ui['phase'] = 'loading'
const paints = ['#d7263d', '#f46036', '#f7c948', '#2e933c', '#1b98e0', '#3d348b', '#ffffff', '#111111']

export default function GameView({ social, onGame, ...opt }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const [game, set] = useState<Game>()
  const [failed, fail] = useState('')
  useEffect(() => {
    let g: Game
    try {
      g = new Game(host.current!, opt)
    } catch {
      fail('This browser could not start 3D graphics. Turn on hardware acceleration in its settings, or try Chrome or Edge.')
      return
    }
    set(g)
    onGame?.(g)
    g.load().then(
      () => g.ui.phase === loading && g.set({ phase: 'title', progress: 1 }),
      () => fail('Part of the campus could not be downloaded. Check your connection and reload the page.'),
    )
    return () => g.dispose()
    // The options never change while the page is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <main className={css.root}>
      <div ref={host} className={css.view} />
      {failed ? <div className={css.center}><p className={css.card}>{failed}</p></div> : game && <Overlay game={game} opt={opt} social={social} />}
    </main>
  )
}

function Overlay({ game, opt, social }: { game: Game; opt: Options; social?: Social }) {
  const ui = useSyncExternalStore(game.subscribe, () => game.ui, () => game.ui)
  const [signing, sign] = useState(false)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const close = useCallback(() => game.open(null), [game])
  const load = useCallback((): Promise<Rank[]> => opt.backend.leaderboard(), [opt.backend])
  const enter = useCallback(async () => {
    wait(true)
    fail('')
    try {
      game.begin(await opt.backend.me())
      sign(false)
    } catch (e) {
      if ((e as Error).message === 'Sign in first') sign(true)
      else fail((e as Error).message)
    }
    wait(false)
  }, [game, opt.backend])
  // Back from Google: carry on without a second press. Without a session this opens the sign-in again.
  const back = useRef(!!arrival && !opt.practice)
  useEffect(() => {
    if (ui.phase !== 'title' || !back.current) return
    back.current = false
    // Next.js puts the address it started with back while it loads, so clean it once more
    tidyAddress()
    enter()
  }, [ui.phase, enter])
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches

  const titleContent = useRef<HTMLDivElement>(null)
  const entry = useRef<HTMLButtonElement>(null)
  const showingTitle = ui.phase === 'loading' || ui.phase === 'title'
  useLayoutEffect(() => {
    if (!showingTitle || !titleContent.current) return
    const motion = gsap.matchMedia()
    motion.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.timeline({ defaults: { ease: 'power2.out' } })
        .from('[data-title-line]', { y: 14, opacity: 0, duration: 0.5, stagger: 0.1 })
        .from('[data-title-detail]', { y: 7, opacity: 0.15, duration: 0.4, stagger: 0.06 }, 0.18)
    }, titleContent)
    return () => motion.revert()
  }, [showingTitle])
  useLayoutEffect(() => {
    if (ui.phase !== 'title' || !entry.current) return
    const motion = gsap.matchMedia()
    motion.add('(prefers-reduced-motion: no-preference)', () => {
      game.animateTitleCamera()
      gsap.from(entry.current, { opacity: 0.35, duration: 0.3, ease: 'power1.out' })
    })
    return () => motion.revert()
  }, [ui.phase, game])

  if (showingTitle)
    return (
      <div className={css.title}>
        <div className={css.titleContent} ref={titleContent}>
          <h1><span className={css.titleLead} data-title-line>People of </span><span className={css.titleName} data-title-line>CMRTC</span></h1>
          <p className={css.titleDescription} data-title-detail>Walk the CMR Technical Campus, play for the leaderboard and meet whoever is there.</p>
          {ui.phase === 'loading' ? (
            <div className={css.load} role="progressbar" aria-label="Loading the campus" aria-valuenow={Math.round(ui.progress * 100)}>
              <i style={{ width: `${ui.progress * 100}%` }} />
            </div>
          ) : (
            <button ref={entry} className={css.main} disabled={busy} onClick={enter}>{busy ? 'Opening…' : 'Enter campus'}<span aria-hidden="true">→</span></button>
          )}
          {error && <p className={css.warn}>{error}</p>}
          <small data-title-detail>A student project by the CodeOHolics Community</small>
        </div>
        {signing && <SignIn onDone={enter} />}
      </div>
    )
  if (ui.phase === 'pick') return <Picker game={game} ui={ui} />
  if (ui.phase === 'removed')
    return (
      <div className={css.center}>
        <div className={css.card}>
          <h2>{ui.me?.status === 'pending' ? 'Waiting for an admin' : ui.me?.status === 'banned' ? 'You can no longer play here' : 'An admin removed you for now'}</h2>
          <p>{ui.me?.reason || (ui.me?.status === 'pending' ? 'An admin has to let you in. This page opens by itself once they do.' : 'Ask an admin if you think this is a mistake.')}</p>
          <button className={css.main} disabled={busy} onClick={enter}>Check again</button>
          {error && <p className={css.warn}>{error}</p>}
        </div>
      </div>
    )
  const me = ui.me
  if (!me) return null
  const s = ui.sport
  const touchShot = sportAction(s?.title)
  const links = [
    { panel: 'jobs' as const, key: 'J', name: 'Chores', count: 0 },
    { panel: 'news' as const, key: 'N', name: 'Events', count: ui.unread },
    { panel: 'board' as const, key: 'Tab', name: 'Leaderboard', count: 0 },
    ...(ui.practice ? [] : [{ panel: 'chat' as const, key: 'T', name: 'Chat', count: 0 }]),
    { panel: 'help' as const, key: 'H', name: 'Help', count: 0 },
  ]
  return (
    <>
      {!ui.paint && (
        <>
          <section className={css.me} aria-label="Your progress">
            <b>Level {me.level}</b>
            <span className={css.bar} title={`${Math.round(me.xp)} XP`}><i style={{ width: `${progress(me.xp, me.level) * 100}%` }} /></span>
            <span>{Math.floor(me.points)} points</span>
            <span className={css.token}>{Math.floor(me.tokens)} tokens</span>
          </section>
          {me.tired && <p className={css.tired}>Too tired to earn from sport or the gym. Eat in the canteen or rest</p>}
          <section className={css.map}>
            <Map game={game} />
            <span className={css.energy} title="Energy"><i style={{ width: `${me.energy}%`, background: me.energy < 25 ? '#d9573f' : undefined }} /></span>
            <span className={css.where}><b>{ui.place}</b> {ui.clock}</span>
          </section>
          {!s && <p className={css.corner}>
            {ui.practice ? 'Practice, saved only in this browser' : `${ui.players} on campus`} · {ui.fps} fps
          </p>}
          {ui.live && !s && <p className={css.live}>On now at {ui.live.place}: <b>{ui.live.title}</b></p>}
          <nav className={css.menu}>
            {touch ? <button onClick={() => game.open('menu')}>Menu{ui.unread > 0 && <span className={css.badge}>{ui.unread}</span>}</button> : links.map((l) => <button key={l.panel} onClick={() => game.open(l.panel)}><kbd>{l.key}</kbd> {l.name}{l.count > 0 && <span className={css.badge}>{l.count}</span>}</button>)}
          </nav>
          {ui.job && <p className={css.job}>{ui.job.name} <b>{ui.job.done} of {ui.job.total}</b></p>}
        </>
      )}
      {s && (
        <section className={css.sport}>
          <h2>{s.title} {s.score && <b>{s.score}</b>}</h2>
          <p className={css.note}>{touch ? s.note.replace(/the left mouse button|left mouse/gi, touchShot).replace('Click', 'Tap ' + touchShot) : s.note}</p>
          {s.meter && (
            <span className={css.meter} role="meter" aria-label={s.meter.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.meter.value * 100)}>
              <i style={{ left: `${s.meter.from * 100}%`, width: `${(s.meter.to - s.meter.from) * 100}%` }} />
              <u style={{ left: `${Math.min(1, s.meter.value) * 100}%` }} />
            </span>
          )}
          {touch && (s.title === 'Basketball' || s.title === 'Football')
            ? <small>{s.title === 'Basketball' ? 'Drag to aim. Hold Shoot and release in the green.' : 'Drag to aim. Tap Kick to pass or hold for power.'}</small>
            : !touch && <small>{s.help}</small>}
        </section>
      )}
      {ui.near && !ui.panel && !ui.paint && <p className={css.near}><kbd>F</kbd> {ui.near}</p>}
      {ui.prompt && !ui.panel && !ui.paint && (
        <p className={css.prompt}>
          {ui.prompt.key && <kbd>{ui.prompt.key}</kbd>} {ui.prompt.text}
          {ui.prompt.hold > 0 && <i style={{ width: `${ui.prompt.hold * 100}%` }} />}
        </p>
      )}
      <p className={css.toast} role="status">{ui.toast}</p>
      {!ui.locked && !ui.looked && !ui.panel && !ui.paint && !touch && <p className={css.click}>Click the campus to look around with the mouse</p>}
      {(ui.chat.length > 0 || ui.panel === 'chat') && !ui.practice && <Chat game={game} ui={ui} />}
      {ui.paint && <Paint game={game} ui={ui} />}
      {touch && !ui.panel && !ui.paint && <Touch game={game} ui={ui} />}
      <Leaderboard open={ui.panel === 'board'} onClose={close} load={load} />
      <Hub open={ui.panel === 'news' || ui.panel === 'people'} onClose={close} tab={ui.panel === 'people' ? 'people' : 'events'} player={ui.panel === 'people' ? game.met : undefined} api={social} />
      {ui.panel === 'club' && game.club && social && <ClubStall club={game.club} client={social} onClose={close} />}
      {ui.panel === 'menu' && (
        <Panel title="Menu" close={close}>
          <div className={css.moves}>{links.map((l) => <button key={l.panel} onClick={() => game.open(l.panel)}>{l.name}{l.count > 0 && <span className={css.badge}>{l.count}</span>}</button>)}</div>
        </Panel>
      )}
      {ui.panel === 'lift' && (
        <Panel title="Choose a floor" close={close}>
          <div className={css.floors}>{[4, 3, 2, 1, 0].map((f) => <button key={f} disabled={f === game.level()} onClick={() => game.goTo(f)}><b>{f || 'G'}</b> {f ? `Floor ${f}` : 'Ground floor'}{f === game.level() ? ', you are here' : ''}</button>)}</div>
        </Panel>
      )}
      {ui.panel === 'moves' && (
        <Panel title="Emotes" close={close}>
          <div className={css.moves}>{moves.map((m, k) => <button key={m.id} onClick={() => { close(); game.act(m.id) }}><kbd>{k + 1}</kbd> {m.name}</button>)}</div>
        </Panel>
      )}
      {ui.panel === 'person' && game.beside && (
        <Panel title={`Greet ${game.beside.name}`} close={close}>
          <div className={css.moves}>
            {greets.map((g) => <button key={g.id} onClick={() => game.greet(g.id)}>{g.name}</button>)}
            {(['wave', 'talk', 'laugh', 'clap'] as const).map((id) => <button key={id} onClick={() => game.greet(id)}>{id[0].toUpperCase() + id.slice(1)}</button>)}
            {!game.beside.npc && <button onClick={() => { game.met = game.beside!.id; game.open('people') }}>See profile</button>}
          </div>
        </Panel>
      )}
      {ui.panel === 'food' && <Menu game={game} ui={ui} close={close} />}
      {ui.panel === 'jobs' && (
        <Panel title="Chores" close={close}>
          <ul className={css.list}>
            {chores.filter((c) => !me.chores || me.chores.some((q) => q.id === c.id)).map((c) => {
              const done = me.chores?.find((q) => q.id === c.id)?.done, full = (me.choresToday[c.id] ?? 0) >= c.perDay
              return (
                <li key={c.id}>
                  <span><b>{c.name}</b><small>{c.where}. {c.xp} XP and {c.points} points</small></span>
                  <button disabled={done || full} onClick={() => game.takeJob(c.id)}>{done ? 'Done' : full ? 'Done for today' : 'Start'}</button>
                </li>
              )
            })}
          </ul>
          {me.chores && <p>These are picked for you. New ones come every campus day, or as soon as you finish all of them.</p>}
        </Panel>
      )}
      {ui.panel === 'help' && (
        <Panel title="How to play" close={close}>
          <ul className={css.keys}>
            {(touch ? [['Left circle', 'Move, push further to run'], ['Drag', 'Look around'], ['Use', 'Start what is beside you'], ['Greet', 'Greet someone beside you'], ['Emote', 'Wave, clap, dance'], ['Stop', 'End a sport or stand up']] : [['W A S D', 'Move'], ['Shift', 'Sprint'], ['C', 'Walk slowly'], ['Space', 'Jump'], ['Mouse', 'Look, click to play a shot'], ['E', 'Use or start'], ['Q', 'Stop or stand up'], ['F', 'Greet someone beside you'], ['B', 'Emotes, or press 1 to 6'], ['J', 'Chores'], ['Tab', 'Leaderboard'], ['N', 'Events and notices'], ['M', 'Sound'], ...(ui.practice ? [] : [['T', 'Chat']]), ['H', 'This help']]).map(([k, t]) => <li key={k}><kbd>{k}</kbd> {t}</li>)}
          </ul>
          <p>Time on campus earns points. Cricket, football, basketball and badminton pay 5 tokens a minute, which buy food in the canteen. Food restores energy.</p>
          <p>The library opens at level 2 and the gym at level 3. Blocks A, B and C have club stalls in their courtyards, and stairs and a lift to the upper floors. A campus day lasts 15 minutes.</p>
          {me.admin && <p><a href="/play/admin">Open the admin page</a></p>}
          <span className={css.ends}><button className={css.main} onClick={close}>Start walking</button>{opt.signOut && <button onClick={() => void opt.signOut!().then(() => location.reload())}>Sign out</button>}</span>
        </Panel>
      )}
    </>
  )
}

const progress = (xp: number, level: number) => { const a = 50 * (level - 1) ** 2, b = 50 * level ** 2; return Math.max(0, Math.min(1, (xp - a) / (b - a))) }

function Panel({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [close])
  return (
    <div className={css.center} onClick={close}>
      <section className={css.card} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        <button className={css.x} onClick={close} aria-label="Close">×</button>
        {children}
      </section>
    </div>
  )
}

function Picker({ game, ui }: { game: Game; ui: Ui }) {
  const [name, set] = useState(ui.me?.suggested ?? ''), [busy, wait] = useState(false), [error, fail] = useState('')
  return (
    <form
      className={css.pick}
      onSubmit={async (e) => {
        e.preventDefault()
        wait(true)
        try { await game.join(name.trim()) } catch (err) { fail((err as Error).message); wait(false) }
      }}
    >
      <h2>Choose your character</h2>
      <div className={css.people}>
        {people.map((p) => (
          <button type="button" key={p.id} aria-pressed={ui.model === p.id} onClick={() => void game.dress(p.id)}>{p.name}</button>
        ))}
      </div>
      <label>
        {ui.practice ? 'Your name' : 'Your real name. Other players see it, and you can’t change it later.'}
        <input value={name} onChange={(e) => set(e.target.value)} minLength={2} maxLength={60} pattern="[A-Za-z][A-Za-z .'’\-]+" title="English letters only, without numbers" required autoComplete="name" />
      </label>
      <button className={css.main} disabled={busy}>{busy ? 'Walking in…' : 'Walk in'}</button>
      {error && <p className={css.warn}>{error}</p>}
    </form>
  )
}

function Menu({ game, ui, close }: { game: Game; ui: Ui; close: () => void }) {
  const [busy, wait] = useState(false)
  const buy = async (id: Food) => { wait(true); await game.buy(id); wait(false) }
  return (
    <Panel title="Canteen" close={close}>
      <p>You have {Math.floor(ui.me!.tokens)} tokens and {Math.round(ui.me!.energy)} energy. {ui.toast}</p>
      <ul className={css.list}>
        {foods.map((f) => (
          <li key={f.id}>
            <span><b>{f.name}</b><small>+{f.energy} energy</small></span>
            <button disabled={busy || ui.me!.tokens < f.price} onClick={() => buy(f.id)}>{f.price} tokens</button>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function Paint({ game, ui }: { game: Game; ui: Ui }) {
  const p = ui.paint!, [busy, wait] = useState(false)
  return (
    <section className={css.paint} aria-label="Paint">
      <span className={css.swatches}>
        {paints.map((c) => <button key={c} aria-label={`Colour ${c}`} aria-pressed={p.color === c} style={{ background: c }} onClick={() => game.brush({ color: c })} />)}
        <input type="color" aria-label="Any colour" value={p.color} onChange={(e) => game.brush({ color: e.target.value })} />
      </span>
      <label>Size <input type="range" min={0.006} max={0.1} step={0.002} value={p.size} onChange={(e) => game.brush({ size: +e.target.value })} /></label>
      <button onClick={() => game.undo()} disabled={!p.strokes}>Undo</button>
      <button onClick={() => void game.report()}>Report newest drawing</button>
      <button onClick={() => game.endPaint()}>Cancel</button>
      <button className={css.main} disabled={!p.strokes || busy} onClick={async () => { wait(true); await game.savePaint(); wait(false) }}>Leave it on the wall</button>
    </section>
  )
}

function Chat({ game, ui }: { game: Game; ui: Ui }) {
  const [text, set] = useState('')
  return (
    <section className={css.chat}>
      {ui.chat.map((c, k) => <p key={k}><b>{c.from}</b> {c.text}</p>)}
      {ui.panel === 'chat' && (
        <form onSubmit={(e) => { e.preventDefault(); game.chat(text); set(''); game.open(null) }}>
          <input autoFocus aria-label="Message" maxLength={120} value={text} onChange={(e) => set(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && game.open(null)} placeholder="Say something" />
        </form>
      )}
    </section>
  )
}

/** Round map that turns with the player. */
function Map({ game }: { game: Game }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current!, c = cv.getContext('2d')!, R = cv.width / 2, k = 2.9
    const draw = () => {
      const { job, peers, look, events } = game.pins(), { x, z } = game.pos
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, R * 2, R * 2)
      c.save(); c.beginPath(); c.arc(R, R, R, 0, 7); c.clip()
      c.fillStyle = '#4c5a3c'; c.fillRect(0, 0, R * 2, R * 2)
      // Up on the map is the way the camera faces
      c.translate(R, R); c.rotate(look); c.scale(-k, -k); c.translate(-x, -z)
      const rect = (r: readonly number[], f: string) => { c.fillStyle = f; c.fillRect(r[0], r[2], r[1] - r[0], r[3] - r[2]) }
      rect(ground, '#a37b58'); rect([-9, 13, edge[2], edge[3]], '#b9b4aa'); rect([-140, 13, -153, -149], '#b9b4aa')
      rect([court.x - court.w / 2, court.x + court.w / 2, court.z - court.l / 2, court.z + court.l / 2], '#3f8f7d')
      rect([pitch.x - 1.5, pitch.x + 1.5, pitch.z - 10, pitch.z + 10], '#d9c9a0')
      for (const w of wings) rect(w.rect, '#eef0f1')
      rect(library, '#3b78c4'); rect(gym, '#a1503a'); rect(canteen, '#c9c2b0'); rect(hostel, '#8aa0b4')
      c.strokeStyle = '#2b2f2c'; c.lineWidth = 1.2; c.strokeRect(edge[0], edge[2], edge[1] - edge[0], edge[3] - edge[2])
      for (const [px, pz] of peers) { c.fillStyle = '#7fd0ff'; c.beginPath(); c.arc(px, pz, 1.9, 0, 7); c.fill() }
      c.restore()
      // Labels and markers stay upright, and far markers sit on the rim
      const at = (px: number, pz: number): [number, number] => { const dx = -(px - x) * k, dz = -(pz - z) * k; return [R + dx * Math.cos(look) - dz * Math.sin(look), R + dx * Math.sin(look) + dz * Math.cos(look)] }
      c.font = '600 19px "Barlow Semi Condensed", Barlow, system-ui, sans-serif'; c.textAlign = 'center'
      for (const w of [...wings, { id: 'D', rect: library }, { id: 'Gym', rect: gym }, { id: 'Food', rect: canteen }]) { const [a, b] = at((w.rect[0] + w.rect[1]) / 2, (w.rect[2] + w.rect[3]) / 2); if (Math.hypot(a - R, b - R) < R - 14) { c.fillStyle = '#10130f'; c.fillText(w.id.startsWith('block-') ? w.id.slice(6).toUpperCase() : w.id, a, b + 6) } }
      for (const [tone, [px, pz]] of [...events.map((e) => ['#d2333f', e] as const), ...job.map((e) => ['#f4c343', e] as const)]) { let [a, b] = at(px, pz); const d = Math.hypot(a - R, b - R), m = R - 12; if (d > m) { a = R + ((a - R) / d) * m; b = R + ((b - R) / d) * m } c.fillStyle = tone; c.strokeStyle = '#1c1607'; c.lineWidth = 2; c.beginPath(); c.arc(a, b, 8, 0, 7); c.fill(); c.stroke() }
      c.translate(R, R); c.rotate(look - game.yaw); c.fillStyle = '#fff'; c.strokeStyle = '#141b19'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, -13); c.lineTo(9, 10); c.lineTo(0, 5); c.lineTo(-9, 10); c.closePath(); c.stroke(); c.fill()
    }
    draw()
    const id = setInterval(draw, 66)
    return () => clearInterval(id)
  }, [game])
  return <canvas ref={ref} width={320} height={320} aria-label="Map" />
}

function Touch({ game, ui }: { game: Game; ui: Ui }) {
  const pad = useRef<HTMLDivElement>(null), [at, move] = useState([0, 0])
  const go = (e: React.PointerEvent) => {
    const r = pad.current!.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1, d = Math.max(1, Math.hypot(x, y))
    game.stick = { x: x / d, y: -y / d }
    move([x / d, y / d])
  }
  const end = () => { game.stick = { x: 0, y: 0 }; move([0, 0]) }
  const key = (code: string) => ({
    onPointerDown(e: React.PointerEvent) {
      e.currentTarget.setPointerCapture(e.pointerId)
      game.hold(code, true)
    },
    onPointerUp: () => game.hold(code, false),
    onPointerCancel() {
      if (code === 'Mouse' && (ui.sport?.title === 'Basketball' || ui.sport?.title === 'Football')) game.cancelShot()
      else game.hold(code, false)
    },
  })
  return (
    <div className={css.touch}>
      <div ref={pad} role="application" aria-label="Move" className={css.pad} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); go(e) }} onPointerMove={(e) => e.buttons && go(e)} onPointerUp={end} onPointerCancel={end}><i style={{ transform: `translate(${at[0] * 75}%, ${at[1] * 75}%)` }} /></div>
      <div className={css.taps}>
        {(ui.sport || ui.prompt?.key === 'Q') && <button {...key('KeyQ')}>Stop</button>}
        {(ui.sport?.title === 'Batting' || ui.sport?.title === 'Bowling') && <button {...key('KeyR')}>{ui.sport.title === 'Batting' ? 'Bowl' : 'Bat'}</button>}
        {ui.sport && <button {...key('Mouse')}>{sportAction(ui.sport.title)}</button>}
        {ui.prompt?.key === 'E' && <button {...key('KeyE')}>Use</button>}
        {ui.near && <button {...key('KeyF')}>Greet</button>}
        {!ui.sport && <button {...key('KeyB')}>Emote</button>}
        {!ui.sport && <button {...key('Space')}>Jump</button>}
      </div>
    </div>
  )
}
