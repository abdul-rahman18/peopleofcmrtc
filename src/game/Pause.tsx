import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Chart, WORLD } from './chart'
import type { Game, Panel, Ui } from './engine'
import type { Spot } from './explore'
import { spots } from './explore'
import css from './pause.module.css'

type Page = 'main' | 'map' | 'stats' | 'campus' | 'options' | 'leave'
type Link = { panel: Panel; name: string; count: number }
type Props = { game: Game; ui: Ui; links: Link[]; touch: boolean; signOut?: () => Promise<void> }

const titles: Record<Page, string> = { main: 'main menu', map: 'map', stats: 'stats', campus: 'campus life', options: 'options', leave: 'save and leave' }
/** The corners of the tilted panel on each page, in percent. It slides from one shape to the next. */
const shapes: Record<Page | 'shut', string> = {
  shut: '46% 30%, 54% 38%, 55% 64%, 44% 60%',
  main: '13% 13%, 94% 11%, 99% 80%, 4% 93%',
  map: '1.5% 11%, 98.5% 9%, 99.5% 97%, 0.5% 99%',
  stats: '5% 9%, 90% 14%, 95% 95%, 9% 88%',
  campus: '9% 15%, 97% 9%, 91% 86%, 2% 95%',
  options: '3% 11%, 91% 15%, 98% 92%, 11% 85%',
  leave: '10% 17%, 96% 12%, 90% 93%, 5% 83%',
}

/** The Escape menu. The campus keeps going behind it. */
export default function Pause({ game, ui, links, touch, signOut }: Props) {
  const [page, turn] = useState<Page>('main'), [open, show] = useState(false), [shut, close] = useState(false)
  const born = useRef(0), after = useRef<() => void>(), box = useRef<HTMLDivElement>(null)

  const go = useCallback((p: Page) => { game.sound.swoosh(); turn(p) }, [game])
  /** Folds the panel away, then carries on with next. */
  const out = useCallback((next: () => void) => {
    if (after.current) return
    after.current = next; game.covered = false; game.sound.swoosh(); close(true)
    setTimeout(next, 260)
  }, [game])
  const resume = useCallback(() => out(() => game.open(null)), [game, out])
  const back = useCallback(() => (page === 'main' ? resume() : go('main')), [page, resume, go])

  useEffect(() => {
    born.current = performance.now()
    game.sound.swoosh()
    const a = requestAnimationFrame(() => show(true)), b = setTimeout(() => { if (!after.current) game.covered = true }, 450)
    return () => { cancelAnimationFrame(a); clearTimeout(b); game.covered = false }
  }, [game])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.tagName === 'INPUT'
      if (e.key === 'Escape') {
        e.preventDefault()
        // Some browsers report the Escape that opened the menu as well
        if (!e.repeat && performance.now() - born.current > 200) back()
      } else if (!typing && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && page !== 'map') {
        e.preventDefault()
        const all = [...box.current!.querySelectorAll<HTMLElement>('[data-line]:not(:disabled)')], at = all.indexOf(document.activeElement as HTMLElement)
        all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [back, page])
  // The first line is ready for Enter on every page
  useEffect(() => { if (!touch) box.current?.querySelector<HTMLElement>('[data-line]')?.focus({ preventScroll: true }) }, [page, touch])

  const Line = useCallback(({ children, onPick, off }: { children: ReactNode; onPick: () => void; off?: boolean }) => (
    <button data-line className={css.line} disabled={off} onFocus={() => game.sound.tick()} onPointerEnter={(e) => e.pointerType === 'mouse' && e.currentTarget.focus()} onClick={onPick}><span>{children}</span></button>
  ), [game])
  const me = ui.me!, unread = links.reduce((n, l) => n + l.count, 0), share = Math.floor(game.explore.share * 100)
  const pattern = useMemo(blotches, [])
  const facts: [string, string][] = [
    ['Name', me.name ?? 'Player'], ['Level', `${me.level}`], ['XP to next level', `${Math.max(0, Math.ceil(50 * me.level ** 2 - me.xp))}`], ['Points', `${Math.floor(me.points)}`], ['Tokens', `${Math.floor(me.tokens)}`],
    ['Energy', `${Math.round(me.energy)}%`], ['Strength', me.stats.strength.toFixed(1)], ['Stamina', me.stats.stamina.toFixed(1)], ['Agility', me.stats.agility.toFixed(1)],
    ['Chores done today', `${Object.values(me.choresToday).reduce((a: number, b) => a + (b ?? 0), 0)}`], ['Campus explored', `${share}%`],
  ]
  return (
    <div className={`${css.pause} ${open && !shut ? css.on : ''}`} role="dialog" aria-modal="true" aria-label="Paused" ref={box}>
      <div className={css.sheet} style={{ clipPath: `polygon(${shapes[open && !shut ? page : 'shut']})` }}><i style={{ backgroundImage: pattern }} /></div>
      <p className={css.logo} aria-hidden="true">People of CMRTC</p>
      <h1 key={page} className={css.name}>{titles[page]}</h1>
      <div key={page + 'body'} className={`${css.body} ${page === 'map' ? css.full : ''}`}>
        {page === 'main' && <>
          <Line onPick={resume}>resume</Line>
          <Line onPick={() => go('map')}>map</Line>
          <Line onPick={() => go('stats')}>stats</Line>
          <Line onPick={() => go('campus')}>campus life{unread > 0 && <b>{unread}</b>}</Line>
          <Line onPick={() => go('options')}>options</Line>
          <Line onPick={() => go('leave')}>save and leave</Line>
        </>}
        {page === 'campus' && <>
          {links.map((l) => <Line key={l.panel} onPick={() => out(() => (l.panel === 'people' ? game.showPeople() : game.open(l.panel)))}>{l.name.toLowerCase()}{l.count > 0 && <b>{l.count}</b>}</Line>)}
          {ui.me!.admin && !ui.practice && <Line onPick={() => void window.open('/play/admin', '_blank', 'noreferrer')}>admin</Line>}
          <Line onPick={() => out(() => game.open('level'))}>level up</Line>
          <Line onPick={back}>back</Line>
        </>}
        {page === 'stats' && <>
          <dl className={css.facts}>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <Line onPick={back}>back</Line>
        </>}
        {page === 'options' && <>
          <Line onPick={() => game.hush()}>sound {ui.sound ? 'on' : 'off'}</Line>
          <Line onPick={() => game.setGraphics(game.graphics === 'auto' ? 'light' : game.graphics === 'light' ? 'full' : 'auto')}>graphics: {game.graphics === 'auto' ? `auto (${game.light ? 'light' : 'full'})` : game.graphics}</Line>
          <Line onPick={() => out(() => game.open('help'))}>controls</Line>
          {signOut && <Line onPick={() => void game.save().then(signOut).then(() => location.reload())}>sign out</Line>}
          <Line onPick={back}>back</Line>
        </>}
        {page === 'leave' && <Leave game={game} ui={ui} Line={Line} back={back} out={out} />}
        {page === 'map' && <Chartroom game={game} touch={touch} share={share} back={back} />}
      </div>
      {page !== 'map' && <p className={css.foot}>{touch ? 'The campus keeps going while you are here.' : 'Arrow keys and Enter to choose, Esc to go back. The campus keeps going while you are here.'}{game.voice && game.voice.ui.mic !== 'off' && ' Your mic is still on.'}</p>}
    </div>
  )
}

function Leave({ game, ui, Line, back, out }: { game: Game; ui: Ui; Line: (p: { children: ReactNode; onPick: () => void; off?: boolean }) => JSX.Element; back: () => void; out: (next: () => void) => void }) {
  const [state, set] = useState<'saving' | 'saved' | string>('saving')
  const save = useCallback(() => { set('saving'); void game.save().then((problem) => set(problem || 'saved')) }, [game])
  useEffect(save, [save])
  const line = useRef<HTMLDivElement>(null)
  // The lines wait while it saves, so choose the first one once it is ready
  useEffect(() => { if (state !== 'saving' && matchMedia('(pointer: fine)').matches) line.current?.querySelector('button')?.focus() }, [state])
  const me = ui.me!
  return (
    <>
      <p className={css.word} role="status">
        {state === 'saving' ? 'Saving your progress…' : state === 'saved'
          ? `Saved. Level ${me.level}, ${Math.floor(me.points)} points, ${Math.floor(me.tokens)} tokens, ${Math.floor(game.explore.share * 100)}% of the map, and the spot where you are.` : state}
        {ui.job && ' Your open chore starts over if you leave now.'}
      </p>
      <div ref={line}><Line off={state === 'saving'} onPick={() => out(() => game.quit())}>leave the game</Line></div>
      {state !== 'saving' && state !== 'saved' && <Line onPick={save}>save again</Line>}
      <Line onPick={back}>keep playing</Line>
      <p className={css.word}>The game also saves by itself all the time, so closing the page is safe too.</p>
    </>
  )
}

const tone: Record<Spot['kind'], string> = { place: '#ff8fd0', sport: '#ffd25e', board: '#9be7ff', wall: '#ffb07a', class: '#f4f4f4', stall: '#c9b6ff', secret: '#7dffb0' }
const groups: [Spot['kind'], string][] = [['secret', 'Secrets'], ['place', 'Places'], ['sport', 'Sport'], ['board', 'Notice boards'], ['wall', 'Painting walls'], ['class', 'Classrooms'], ['stall', 'Club stalls']]

/** The full campus map: drag, zoom, look up a spot and mark it. */
function Chartroom({ game, touch, share, back }: { game: Game; touch: boolean; share: number; back: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), search = useRef<HTMLInputElement>(null)
  const [picked, pick] = useState<Spot | null>(null), [text, type] = useState(''), [marked, mark] = useState(game.pin), [listing, list] = useState(!touch)
  // The world spot in the middle of the view, and pixels for each metre
  const view = useRef({ x: 0, z: 0, k: 0, tx: 0, tz: 0, tk: 0, least: 1 })
  const chart = useMemo(() => new Chart(game.explore, game.campus.trees, touch ? 3 : 5), [game, touch])
  const known = game.explore.known(), chosen = useRef(picked)
  chosen.current = picked
  const words = text.trim().toLowerCase(), shown = known.filter((s) => s.name.toLowerCase().includes(words))
  // Only ordinary places are counted here. Secrets must never be hinted at
  const hidden = spots.length - known.filter((s) => s.kind !== 'secret').length

  const hold = useCallback(() => {
    const v = view.current
    v.tk = Math.min(16, Math.max(v.least, v.tk)); 
    // Keep the map in view, and in the middle when all of it fits
    const cv = canvas.current!, keep = (t: number, lo: number, hi: number, half: number) => (half * 2 >= hi - lo ? (lo + hi) / 2 : Math.min(hi - half * 0.6, Math.max(lo + half * 0.6, t)))
    v.tx = keep(v.tx, WORLD.x0, WORLD.x1, cv.clientWidth / 2 / v.tk); v.tz = keep(v.tz, WORLD.z0, WORLD.z1, cv.clientHeight / 2 / v.tk)
  }, [])
  const zoom = useCallback((f: number, px?: number, py?: number) => {
    const v = view.current, cv = canvas.current!, dx = px === undefined ? 0 : px - cv.clientWidth / 2, dy = py === undefined ? 0 : py - cv.clientHeight / 2, was = v.tk
    v.tk *= f; hold()
    // What is under the pointer stays there
    v.tx -= dx / was - dx / v.tk; v.tz -= dy / was - dy / v.tk; hold()
  }, [hold])
  const look = useCallback((s: Spot) => { const v = view.current; pick(s); v.tx = s.x; v.tz = s.z; v.tk = Math.max(v.tk, s.kind === 'stall' || s.kind === 'class' ? 11 : 6); hold(); game.sound.tick(); if (touch) list(false) }, [game, hold, touch])
  const setMark = useCallback((m: Game['pin']) => { game.pin = m; mark(m); game.sound.good() }, [game])

  useLayoutEffect(() => {
    const cv = canvas.current!, c = cv.getContext('2d')!, v = view.current, pointers = new Map<number, [number, number]>()
    let raf = 0, gone = 0, W = 0, H = 0, D = 1, last = 0
    const fit = () => {
      W = cv.clientWidth; H = cv.clientHeight; D = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(W * D); cv.height = Math.round(H * D)
      v.least = Math.min(W / (WORLD.x1 - WORLD.x0), H / (WORLD.z1 - WORLD.z0))
      if (!v.k) { v.tk = Math.max(v.least, touch ? 2.4 : 3); v.k = v.least; v.x = v.tx = game.pos.x; v.z = v.tz = game.pos.z }
      hold()
    }
    const screen = (x: number, z: number): [number, number] => [W / 2 - (x - v.x) * v.k, H / 2 - (z - v.z) * v.k]
    const world = (px: number, py: number) => ({ x: v.x - (px - W / 2) / v.k, z: v.z - (py - H / 2) / v.k })
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw)
      const dt = Math.min(0.1, (t - last) / 1000 || 0.016), e = 1 - Math.exp(-dt * 11); last = t
      v.x += (v.tx - v.x) * e; v.z += (v.tz - v.z) * e; v.k += (v.tk - v.k) * e
      c.setTransform(D, 0, 0, D, 0, 0); c.fillStyle = game.explore.whole ? '#8fae62' : '#25272a'; c.fillRect(0, 0, W, H)
      const [x0, y0] = screen(WORLD.x1, WORLD.z1), pic = chart.refresh()
      c.imageSmoothingQuality = 'high'; c.drawImage(pic, x0, y0, (WORLD.x1 - WORLD.x0) * v.k, (WORLD.z1 - WORLD.z0) * v.k)
      const { job, peers, events } = game.pins(), dot = (x: number, z: number, r: number, f: string, edge = '#15121a') => { const [a, b] = screen(x, z); c.fillStyle = f; c.strokeStyle = edge; c.lineWidth = 2; c.beginPath(); c.arc(a, b, r, 0, 7); c.fill(); c.stroke() }
      // Names appear as they fit: places first, the small ones once zoomed in
      c.textAlign = 'center'; c.textBaseline = 'middle'
      const taken: [number, number, number, number][] = []
      for (const s of game.explore.known().sort((a, b) => groups.findIndex(([k]) => k === a.kind) - groups.findIndex(([k]) => k === b.kind))) {
        const on = chosen.current?.id === s.id, small = s.kind === 'stall' || s.kind === 'class' ? 7.5 : s.kind === 'board' || s.kind === 'wall' ? 3.4 : 0
        if (v.k < small && !on) continue
        const [a, b] = screen(s.x, s.z), big = s.kind === 'place' || s.kind === 'secret'
        dot(s.x, s.z, on ? 8 : big ? 6 : 4.5, tone[s.kind])
        c.font = `700 ${big ? 17 : 14}px "Barlow Semi Condensed", "Roboto Condensed", "Arial Narrow", system-ui, sans-serif`
        const w = c.measureText(s.name).width / 2 + 5, y = game.pin?.x === s.x && game.pin.z === s.z ? b + 21 : b - (on ? 20 : 17), r: [number, number, number, number] = [a - w, a + w, y - 10, y + 10]
        if (!on && taken.some((q) => r[0] < q[1] && r[1] > q[0] && r[2] < q[3] && r[3] > q[2])) continue
        taken.push(r)
        c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = 'rgba(18,14,22,.9)'; c.strokeText(s.name, a, y); c.fillStyle = on ? '#ffd9f0' : '#fff'; c.fillText(s.name, a, y)
      }
      for (const [x, z] of peers) if (game.explore.lit(x, z)) dot(x, z, 4.5, '#7fd0ff')
      const note = (x: number, z: number, f: string, text: string) => { dot(x, z, 7, f, '#fff'); const [a, b] = screen(x, z); c.font = '700 14px "Barlow Semi Condensed", "Arial Narrow", system-ui, sans-serif'; c.lineWidth = 4; c.strokeStyle = 'rgba(18,14,22,.9)'; c.strokeText(text, a, b + 18); c.fillStyle = '#fff'; c.fillText(text, a, b + 18) }
      for (const [x, z] of events) note(x, z, '#e23b48', 'Event')
      for (const [x, z] of job) note(x, z, '#e0a400', 'Chore')
      const m = game.pin
      if (m) { const [a, b] = screen(m.x, m.z), up = Math.abs(Math.sin(t / 380)) * 5; c.fillStyle = '#0c9a52'; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(a, b); c.lineTo(a - 9, b - 17 - up); c.arc(a, b - 21 - up, 10, Math.PI * 0.85, Math.PI * 0.15); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.arc(a, b - 21 - up, 3.5, 0, 7); c.fill() }
      // The player, with a slow ring to find it by
      const [a, b] = screen(game.pos.x, game.pos.z), ring = (t / 1600) % 1
      c.strokeStyle = `rgba(255,143,208,${1 - ring})`; c.lineWidth = 3; c.beginPath(); c.arc(a, b, 10 + ring * 24, 0, 7); c.stroke()
      c.save(); c.translate(a, b); c.rotate(-game.yaw); c.fillStyle = '#fff'; c.strokeStyle = '#d3227f'; c.lineWidth = 3; c.lineJoin = 'round'; c.beginPath(); c.moveTo(0, -13); c.lineTo(10, 11); c.lineTo(0, 6); c.lineTo(-10, 11); c.closePath(); c.fill(); c.stroke(); c.restore()
    }
    const at = (e: PointerEvent): [number, number] => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
    const down = (e: PointerEvent) => { cv.setPointerCapture(e.pointerId); pointers.set(e.pointerId, at(e)); if (pointers.size === 1) gone = 0; else gone = 99 }
    const move = (e: PointerEvent) => {
      const old = pointers.get(e.pointerId)
      if (!old) return
      const now = at(e), other = [...pointers].find(([id]) => id !== e.pointerId)?.[1]
      if (other) zoom(Math.hypot(now[0] - other[0], now[1] - other[1]) / Math.max(20, Math.hypot(old[0] - other[0], old[1] - other[1])), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2)
      const part = other ? 0.5 : 1
      v.tx += ((now[0] - old[0]) * part) / v.k; v.tz += ((now[1] - old[1]) * part) / v.k; hold()
      if (!other) { v.x = v.tx; v.z = v.tz }
      gone += Math.hypot(now[0] - old[0], now[1] - old[1]); pointers.set(e.pointerId, now)
    }
    const up = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId) || e.type === 'pointercancel' || pointers.size || gone > 8) return
      // A tap picks the closest name, or marks the bare spot
      const [px, py] = at(e), near = game.explore.known().map((s) => { const [a, b] = screen(s.x, s.z); return { s, d: Math.min(Math.hypot(a - px, b - py), Math.hypot(a - px, (b - 17 - py) * 1.6)) } }).filter((q) => q.d < 24 && ((q.s.kind !== 'stall' && q.s.kind !== 'class') || v.k > 7.5)).sort((a, b) => a.d - b.d)[0]
      const m = game.pin, own = m && Math.hypot(screen(m.x, m.z)[0] - px, screen(m.x, m.z)[1] - 18 - py) < 22
      if (own) setMark(null)
      else if (near) { pick(near.s); game.sound.tick() }
      else { pick(null); setMark({ ...world(px, py), name: 'your marker' }) }
    }
    const wheel = (e: WheelEvent) => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * 0.0014), e.clientX - r.left, e.clientY - r.top) }
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      const step = 60 / v.tk, by = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key]
      if (by) { e.preventDefault(); v.tx += by[0]; v.tz += by[1]; hold() } else if (e.key === '+' || e.key === '=') zoom(1.4); else if (e.key === '-') zoom(1 / 1.4)
    }
    const watch = new ResizeObserver(fit)
    watch.observe(cv); fit(); raf = requestAnimationFrame(draw)
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('wheel', wheel, { passive: false }); window.addEventListener('keydown', key)
    return () => { cancelAnimationFrame(raf); watch.disconnect(); window.removeEventListener('keydown', key) }
  }, [game, chart, touch, hold, zoom, setMark])

  return (
    <div className={css.chart}>
      <canvas ref={canvas} aria-label="Campus map. Drag to move, scroll or pinch to zoom." />
      <section className={`${css.find} ${listing ? css.wide : ''}`} aria-label="Find a spot">
        <p className={css.share}><b>{share}%</b> of campus explored<i><u style={{ width: `${share}%` }} /></i></p>
        <input ref={search} value={text} onFocus={() => list(true)} onChange={(e) => type(e.target.value)} placeholder="Find a spot" aria-label="Find a spot" />
        {listing && <div className={css.spots}>
          {groups.map(([kind, name]) => { const own = shown.filter((s) => s.kind === kind); return own.length > 0 && <div key={kind}><h2>{name}</h2>{own.map((s) => <button key={s.id} aria-pressed={picked?.id === s.id} onClick={() => look(s)}><i style={{ background: tone[kind] }} />{s.name}</button>)}</div> })}
          {!shown.length && <p>{words ? 'Nothing you have found has that name.' : 'Walk around to open the map.'}</p>}
          {hidden > 0 && <p>{hidden} more {hidden === 1 ? 'spot is' : 'spots are'} still in the dark. Go there to open them for good.</p>}
        </div>}
      </section>
      <div className={css.tools}>
        <button onClick={() => zoom(1.5)} aria-label="Zoom in">+</button>
        <button onClick={() => zoom(1 / 1.5)} aria-label="Zoom out">−</button>
        <button onClick={() => { const v = view.current; v.tx = game.pos.x; v.tz = game.pos.z; v.tk = Math.max(v.tk, 5); hold() }}>Me</button>
        {touch && listing && <button onClick={() => list(false)}>Hide list</button>}
        <button onClick={back}>Back</button>
      </div>
      {(picked || marked) && <div className={css.info}>
        {picked && <span><b>{picked.name}</b>{(picked.level ?? 1) > 1 && ` Opens at level ${picked.level}.`} {Math.round(Math.hypot(picked.x - game.pos.x, picked.z - game.pos.z))} m away</span>}
        {picked && !(marked && marked.x === picked.x && marked.z === picked.z) && <button onClick={() => setMark({ x: picked.x, z: picked.z, name: picked.name })}>Mark this spot</button>}
        {marked && <button onClick={() => setMark(null)}>Remove marker</button>}
      </div>}
    </div>
  )
}

let made = ''
/** The grey blotches on the panel, made once from smooth noise that repeats without a seam. */
function blotches() {
  if (made) return made
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n
  const g = c.getContext('2d')!, px = g.createImageData(n, n)
  let seed = 11
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const grid = (m: number) => { const v = Array.from({ length: m * m }, rnd), s = (t: number) => t * t * (3 - 2 * t); return (x: number, y: number) => { const a = (x / n) * m, b = (y / n) * m, i = Math.floor(a), j = Math.floor(b), p = (q: number, w: number) => v[(w % m) * m + (q % m)], u = s(a - i), t = s(b - j); return (p(i, j) * (1 - u) + p(i + 1, j) * u) * (1 - t) + (p(i, j + 1) * (1 - u) + p(i + 1, j + 1) * u) * t } }
  const a = grid(13), b = grid(26)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = a(x, y) * 0.62 + b(x, y) * 0.38, t = Math.min(1, Math.max(0, (v - 0.535) * 40)), k = (y * n + x) * 4
    px.data[k] = 92 + t * 33; px.data[k + 1] = 87 + t * 35; px.data[k + 2] = 99 + t * 34; px.data[k + 3] = 255
  }
  g.putImageData(px, 0, 0)
  return (made = `url(${c.toDataURL()})`)
}
