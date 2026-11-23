// Replay: the channel one message at a time. The position, the controls, the sentence that says
// what the current message did, and the small animations the charts share. Every figure shown
// part-way through comes from the core's step() (src/core/replay.ts); nothing here counts.
import { React } from './host.ts'
import { clock, day, duration, numeric, t } from './theme.ts'
import type { Did, Step } from '../../src/core/index.ts'

/** How long one message stays on screen at 1×, in milliseconds. */
const STEP_MS = 700
const SPEEDS = [0.5, 1, 2, 4, 8] as const

export type Replay = {
  /** The controls are showing. */
  open: boolean
  /** How many messages have arrived, or null for the whole channel as it is now. */
  at: number | null
  playing: boolean
  speed: number
  /** How long one step lasts at the current speed, for animations to fit inside. */
  stepMs: number
  toggle: () => void
  /** Go to the channel as it stood after n messages, and stop there. */
  seek: (n: number) => void
  setSpeed: (speed: number) => void
  close: () => void
}

export function useReplay(total: number): Replay {
  const [open, setOpen] = React.useState(false)
  const [position, setPosition] = React.useState<number | null>(null)
  const [playing, setPlaying] = React.useState(false)
  const [speed, setSpeed] = React.useState(1)
  // A position at or past the end is the whole channel: the page as it is without replay.
  const at = position !== null && position < total ? position : null
  const stepMs = STEP_MS / speed

  React.useEffect(() => {
    if (!playing) return
    if (at === null) return setPlaying(false)
    const timer = setTimeout(() => setPosition(at + 1), stepMs)
    return () => clearTimeout(timer)
  }, [playing, at, stepMs])

  return {
    open, at, playing, speed, stepMs,
    toggle: () => {
      setOpen(true)
      if (playing) return setPlaying(false)
      // From the end, play starts again from before the first message.
      if (at === null) setPosition(0)
      setPlaying(total > 0)
    },
    seek: (n) => {
      setOpen(true)
      setPlaying(false)
      setPosition(Math.max(0, n) >= total ? null : Math.max(0, n))
    },
    setSpeed,
    close: () => {
      setOpen(false)
      setPlaying(false)
      setPosition(null)
    },
  }
}

const list = (names: string[]): string => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)
const unique = (ids: string[]): string[] => [...new Set(ids)]

/** What the current message did, in plain words. */
export function describe(did: Did, names: (id: string) => string, window: number, loopLength: number): string {
  const who = names(did.author)
  const acts: string[] = []
  if (did.answered.length) {
    const asked = unique(did.answered.map((h) => h.from)).map(names)
    acts.push(`answers ${list(asked)}${did.answered.length === 1 ? ` after ${duration(did.answered[0].latency ?? 0)}` : ''}`)
  }
  if (did.opened.length) acts.push(`hands off to ${list(did.opened.map((h) => names(h.to)))}`)
  // Stepping in is the news when that is all the message did; otherwise it follows what it did.
  const stepsIn = 'steps into an agent run unasked'
  const out = [`${who} ${acts.length ? acts.join(' and ') : did.intervention ? stepsIn : 'posts'}.`]
  if (did.intervention && acts.length) out.push(`${who} ${stepsIn}.`)
  if (did.loop) out.push(`${names(did.loop[0])} and ${names(did.loop[1])} are now in a loop: ${loopLength} messages back and forth.`)
  if (did.lapsed.length === 1) out.push(`The handoff from ${names(did.lapsed[0].from)} to ${names(did.lapsed[0].to)} ran out of time: no answer in ${duration(window)}.`)
  if (did.lapsed.length > 1) out.push(`${did.lapsed.length} handoffs ran out of time: no answer in ${duration(window)}.`)
  return out.join(' ')
}

const Icon = ({ d, filled = false }: { d: string; filled?: boolean }) => (
  <svg width={12} height={12} viewBox="0 0 12 12" aria-hidden="true" style={{ display: 'block', flex: 'none' }} {...(filled ? { fill: 'currentColor' } : { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const })}>
    <path d={d} />
  </svg>
)
const PLAY = 'M3 1.5v9l7.5-4.5z'
const PAUSE = 'M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z'
const BACK = 'M7.5 2.5 4 6l3.5 3.5'
const FORWARD = 'M4.5 2.5 8 6 4.5 9.5'

const withIcon: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6 }

/** The button that starts a replay, for the channel's heading. */
export function ReplayButton({ replay }: { replay: Replay }) {
  return (
    <button type="button" data-controls="" title="Watch this channel's messages arrive in order" onClick={replay.toggle} style={withIcon}>
      <Icon d={PLAY} filled /> Replay
    </button>
  )
}

/**
 * The replay controls and the line that says what just happened. Marked as controls, so a still of
 * the page leaves them out; the heading above says which messages the still covers.
 */
export function Transport({ replay, total, step, names, bare = false }: { replay: Replay; total: number; step?: Step; names: (id: string) => string; bare?: boolean }) {
  const n = replay.at ?? total
  const s = step?.summary.options
  const said = step
    ? step.did && s
      ? describe(step.did, names, s.handoffWindow, s.loopLength)
      : 'Before the first message.'
    : `All ${total} messages: the channel as it is now.`
  const when = step?.at ?? null
  return (
    <div
      data-controls=""
      className={bare ? undefined : 'ui-card'}
      style={{ position: 'sticky', top: 0, zIndex: 2, padding: '8px 12px', boxSizing: 'border-box', minWidth: 0, ...(bare ? { background: t.panel, borderTop: `1px solid ${t.border}`, borderBottom: `1px solid ${t.border}` } : {}) }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: t.gap, flexWrap: 'wrap' }}>
        <button type="button" aria-pressed={replay.playing} onClick={replay.toggle} style={{ ...withIcon, minWidth: 84, justifyContent: 'center' }}>
          <Icon d={replay.playing ? PAUSE : PLAY} filled /> {replay.playing ? 'Pause' : replay.at === null ? 'Replay' : 'Play'}
        </button>
        <button type="button" aria-label="Back one message" title="Back one message" disabled={n <= 0} onClick={() => replay.seek(n - 1)} style={withIcon}>
          <Icon d={BACK} />
        </button>
        <button type="button" aria-label="Forward one message" title="Forward one message" disabled={n >= total} onClick={() => replay.seek(n + 1)} style={withIcon}>
          <Icon d={FORWARD} />
        </button>
        <span style={{ ...numeric, color: t.text, fontSize: 12, whiteSpace: 'nowrap', minWidth: `${String(total).length * 2 + 4}ch` }}>
          {n} of {total}
        </span>
        {/* The slider, speed and Done wrap to a second line together where the bar is narrow. */}
        <span style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', alignItems: 'center', gap: t.gap }}>
          <input
            type="range" min={0} max={total} step={1} value={n}
            aria-label="Position in the channel" aria-valuetext={`${n} of ${total} messages`}
            onChange={(e) => replay.seek(Number(e.target.value))}
            style={{ flex: '1 1 auto', minWidth: 80, margin: 0, accentColor: t.text }}
          />
          <select aria-label="Speed" title="Speed" value={String(replay.speed)} onChange={(e) => replay.setSpeed(Number(e.target.value))}>
            {SPEEDS.map((v) => <option key={v} value={String(v)}>{v}×</option>)}
          </select>
          <button type="button" title="Close the replay and show the whole channel" onClick={replay.close}>Done</button>
        </span>
      </div>
      <p aria-live={replay.playing ? 'off' : 'polite'} style={{ margin: '6px 0 0', color: t.text, fontSize: 13, minHeight: '2.9em', lineHeight: 1.45 }}>
        {when !== null && <span style={{ ...numeric, color: t.subtle }}>{day(when)}, {clock(when)} · </span>}
        {said}
      </p>
    </div>
  )
}

/** People who ask for less motion get the same steps without the animations. */
const still = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/**
 * Runs one animation on an element when it first appears. The element is drawn invisible, so where
 * animation is off or missing nothing is left on screen.
 */
function useOnce<E extends Element>(frames: Keyframe[], ms: number) {
  const ref = React.useRef<E>(null)
  React.useEffect(() => {
    const el = ref.current
    if (!el || still() || typeof el.animate !== 'function') return
    const run = el.animate(frames, { duration: ms, easing: 'ease-out' })
    return () => run.cancel()
  }, [])
  return ref
}

/** A ring that widens and fades around the mark of whoever just posted. */
export function Pulse({ x, y, r, color, ms }: { x: number; y: number; r: number; color: string; ms: number }) {
  const ref = useOnce<SVGCircleElement>([{ opacity: 0.9, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.9)' }], Math.min(900, Math.max(260, ms * 1.1)))
  return <circle ref={ref} cx={x} cy={y} r={r} fill="none" stroke={color} strokeWidth={2} opacity={0} style={{ transformOrigin: `${x}px ${y}px`, pointerEvents: 'none' }} />
}

/** A curved arrow as its three points: where it leaves, the point it bows toward, where it arrives. */
export type Curve = readonly [sx: number, sy: number, mx: number, my: number, ex: number, ey: number]

/** The point a fraction `k` of the way along a curve, 0 at the person mentioning. */
export const along = ([sx, sy, mx, my, ex, ey]: Curve, k: number): [number, number] => {
  const u = 1 - k
  return [u * u * sx + 2 * u * k * mx + k * k * ex, u * u * sy + 2 * u * k * my + k * k * ey]
}

/** Where the handoffs waiting on one arrow sit: in a short queue at the door of the person they wait for. */
export const slot = (i: number): number => Math.max(0.3, 0.84 - 0.1 * i)

const flightMs = (ms: number) => Math.min(650, Math.max(160, ms * 0.8))

/** A handoff as a mark: the colour of the person who sent it, ringed so it shows on its own arrow. */
const mark = (color: string) => ({ r: 3.6, fill: color, stroke: t.panel, strokeWidth: 1.5 })

/** A handoff waiting on an arrow, at rest. */
export function Parked({ curve, at, color }: { curve: Curve; at: number; color: string }) {
  const [x, y] = along(curve, slot(at))
  return <circle cx={x} cy={y} {...mark(color)} style={{ pointerEvents: 'none' }} />
}

/**
 * A handoff in flight along its arrow, from one fraction of the way to another. A handoff being
 * made flies out to its place in the queue and stays there (`stay`); one being answered flies
 * back to the person who asked and is gone.
 */
export function Flight({ curve, from, to, color, ms, stay = false }: { curve: Curve; from: number; to: number; color: string; ms: number; stay?: boolean }) {
  const ref = React.useRef<SVGCircleElement>(null)
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    const put = (k: number) => {
      const [x, y] = along(curve, k)
      el.setAttribute('cx', x.toFixed(1))
      el.setAttribute('cy', y.toFixed(1))
    }
    const end = () => {
      put(to)
      el.style.opacity = stay ? '1' : '0'
    }
    if (still()) return end()
    const took = flightMs(ms)
    const began = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const p = Math.min(1, (now - began) / took)
      // Ease in and out, so a mark leaves and arrives gently.
      put(from + (to - from) * (p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2))
      if (p < 1) frame = requestAnimationFrame(tick)
      else end()
    }
    put(from)
    el.style.opacity = '1'
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])
  const [x, y] = along(curve, from)
  return <circle ref={ref} cx={x} cy={y} {...mark(color)} opacity={0} style={{ pointerEvents: 'none' }} />
}

/** A handoff that ran out of time: its mark empties, drops from the queue and fades. */
export function Lapse({ curve, at, color, ms }: { curve: Curve; at: number; color: string; ms: number }) {
  const ref = useOnce<SVGCircleElement>([{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(9px)' }], Math.min(900, Math.max(300, ms * 1.1)))
  const [x, y] = along(curve, slot(at))
  return <circle ref={ref} cx={x} cy={y} r={3.6} fill={t.panel} stroke={color} strokeWidth={1.5} opacity={0} style={{ pointerEvents: 'none' }} />
}
