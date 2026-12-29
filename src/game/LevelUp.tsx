'use client'
import { useEffect, useRef, useState } from 'react'
import type { Me } from './client'
import type { Game, Ui } from './engine'
import { chores, foods } from './plan'
import { opens, pay, RESTED, tipFor, TOGETHER, ways, xpLeft, type Tip } from './tips'
import css from './levelup.module.css'

const signed = (n: number) => (n > 0 ? `+${n}` : String(n))

/** The "How to level up" page. It has no frame, so the Help panel or a menu can hold it. */
export default function LevelUp({ me, onChores }: { me: Me; onChores?: () => void }) {
  const left = xpLeft(me), xp = chores.map((c) => c.xp)
  return (
    <div className={css.page}>
      <p>
        You are level {me.level} and need <b>{left} XP</b> for level {me.level + 1}. {opens(me.level + 1)}{me.level === 1 && ' You can then design your own cycle too.'}
      </p>
      <ol className={css.steps}>
        <li>
          <b>Do your chores first.</b> Each pays {Math.min(...xp)} to {Math.max(...xp)} XP and costs no energy. Finish all of
          them and you get new ones straight away. {onChores && <button onClick={onChores}>See your chores</button>}
        </li>
        <li>
          <b>Then do what pays most a minute.</b> The table shows how long each takes to reach level {me.level + 1}.
        </li>
        <li>
          <b>Do it with someone.</b> Sport, class, study and training pay {TOGETHER} times the XP when another player does the same beside you.
        </li>
        <li>
          <b>Keep playing.</b> Standing still brings energy back but earns no XP.
        </li>
      </ol>
      <table className={css.ways}>
        <thead>
          <tr><th scope="col">A minute of</th><th scope="col">XP</th><th scope="col">Energy</th><th scope="col">Tokens</th><th scope="col">To level {me.level + 1}</th></tr>
        </thead>
        <tbody>
          {ways(me.level).map((w) => (
            <tr key={w.name} className={w.level > me.level ? css.shut : undefined}>
              <th scope="row">{w.name}<small>{w.where}</small></th>
              <td>{w.xp}</td>
              <td>{signed(w.energy)}</td>
              <td>{w.tokens || '–'}</td>
              <td>{w.level > me.level ? `Opens at level ${w.level}` : `${Math.ceil(left / w.xp)} min`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <b>Energy.</b> At 0 you are too tired, and sport and the gym pay nothing until you are back at {RESTED}. Resting or walking gives{' '}
        {pay.campus.energy} a minute. Food in the canteen is faster:{' '}
        {[...foods].sort((a, b) => a.price - b.price).map((f) => `${f.name.toLowerCase()} +${f.energy} for ${f.price} tokens`).join(', ')}.
      </p>
    </div>
  )
}

const SHOWN = 20_000 // how long a tip stays
const GAP = 45_000 // quiet time before the next one
const key = (id: string) => `cmrtc-tips-${id}`
function recall(id: string) {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(key(id)) ?? '[]'))
  } catch {
    return new Set<string>()
  }
}

/** One small card at a time for new players. Each tip comes once per player in a browser. */
export function Tips({ game, ui, touch }: { game: Game; ui: Ui; touch: boolean }) {
  const me = ui.me!
  const seen = useRef<Set<string>>()
  const [tip, show] = useState<Tip>()
  const [ready, wake] = useState(false)
  // Nothing covers a sport, a chore under way, a message or an open panel
  const clear = !ui.panel && !ui.paint && !ui.sport && !ui.job && !ui.riding && !ui.toast && !me.tired
  useEffect(() => {
    if (ready) return
    const id = setTimeout(() => wake(true), seen.current ? GAP : 4000)
    return () => clearTimeout(id)
  }, [ready])
  useEffect(() => {
    if (!ready || !clear || tip) return
    seen.current ??= recall(me.id)
    const next = tipFor(me, seen.current)
    if (!next) return
    seen.current.add(next.id)
    try { localStorage.setItem(key(me.id), JSON.stringify([...seen.current])) } catch { /* storage is off, so tips come back next time */ }
    show(next)
  }, [ready, clear, tip, me])
  const visible = !!tip && clear
  useEffect(() => {
    if (!visible) return
    const id = setTimeout(() => { show(undefined); wake(false) }, SHOWN)
    return () => clearTimeout(id)
  }, [visible, tip])
  if (!tip || !clear) return null
  const done = () => { show(undefined); wake(false) }
  return (
    <div className={css.tip} role="complementary" aria-label="Tip">
      <p role="status">{tip.text}</p>
      <button onClick={() => { done(); game.open(tip.panel) }}>{!touch && <kbd>{tip.panel === 'jobs' ? 'J' : 'U'}</kbd>} {tip.action}</button>
      <button className={css.shutTip} onClick={done} aria-label="Close tip">×</button>
    </div>
  )
}
