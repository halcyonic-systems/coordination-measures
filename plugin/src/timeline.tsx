// The channel in order: one lane per person, one mark per message, a thin line for each answered
// handoff, a band where agents looped, a ring where a human stepped in.
import { React } from './host.ts'
import { Quiet } from './parts.tsx'
import { Pulse } from './replay.tsx'
import { clock, day, hexagon, t, useWidth } from './theme.ts'
import type { Beat, Handoff, Role } from '../../src/core/index.ts'

const LANE = 26
const TOP = 20
const GUTTER = 118
const STEP = 9
const MAX_LANES = 8
const OTHERS = '\u0000others'

/**
 * During a replay, `beats` here is the whole channel, which fixes every message's place; the
 * component's own `beats` and `handoffs` are the channel so far, `waiting` the handoffs not yet
 * answered, `n` how many messages have arrived, `ms` how long each stays on screen and `playing`
 * whether the replay is running.
 */
export type TimelineReplay = { beats: readonly Beat[]; waiting: readonly Handoff[]; n: number; ms: number; playing: boolean }

export function Timeline({ beats, handoffs, names, colors, replay, onSeek }: { beats: readonly (Beat & { waiting?: number })[]; handoffs: readonly Handoff[]; names: (id: string) => string; colors: Record<Role, string>; replay?: TimelineReplay; onSeek?: (n: number) => void }) {
  const [ref, width] = useWidth()
  const all = replay ? replay.beats : beats
  if (!all.length) return <Quiet>No messages yet.</Quiet>

  // As many of the latest messages as fit at a readable spacing; never a scroll bar. A replay of
  // a longer channel keeps the current message in view, a fifth of the way from the right.
  const fit = Math.max(12, Math.floor((width - GUTTER - 12) / STEP))
  const end = replay ? Math.min(all.length, Math.max(Math.min(fit, all.length), replay.n + Math.floor(fit / 5))) : all.length
  const from = Math.max(0, end - fit)
  const shown = all.slice(from, end)
  const step = shown.length > 1 ? Math.min(40, (Math.max(width, 320) - GUTTER - 12) / (shown.length - 1)) : 0
  const sofar = new Map(beats.map((b) => [b.id, b] as const))

  // Lanes are ranked over what is shown; in a replay over the whole channel, so they stay put.
  const counts = new Map<string, number>()
  for (const b of replay ? all : shown) counts.set(b.author, (counts.get(b.author) ?? 0) + 1)
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id)
  const roleOfLane = new Map(all.map((b) => [b.author, b.role] as const))
  // The busiest get a lane each, humans above agents; the rest share one at the bottom.
  const kept = ranked.length > MAX_LANES ? ranked.slice(0, MAX_LANES - 1) : ranked
  const byRole = (role: Role) => kept.filter((id) => roleOfLane.get(id) === role)
  const lanes = [...byRole('human'), ...byRole('agent'), ...(ranked.length > MAX_LANES ? [OTHERS] : [])]
  const laneOf = (author: string) => Math.max(0, lanes.indexOf(lanes.includes(author) ? author : OTHERS))

  const x = (i: number) => GUTTER + i * step
  const y = (lane: number) => TOP + lane * LANE + LANE / 2
  const height = TOP + lanes.length * LANE + 22
  // The axis is message order, so only its two ends carry a time.
  const [first, last] = [shown[0], shown[shown.length - 1]]
  const when = (at: number) => (day(first.at) === day(last.at) ? clock(at) : day(at))
  const index = new Map(shown.map((b, i) => [b.id, i] as const))
  // Where the replay stands: the place of the latest message to arrive, if it is in view.
  const now = replay && replay.n > 0 ? replay.n - 1 - from : -1

  // Stretches of consecutive loop messages, as [first, last] positions.
  const bands: [number, number][] = []
  shown.forEach((b, i) => {
    if (!sofar.get(b.id)?.inLoop) return
    const last = bands[bands.length - 1]
    if (last && last[1] === i - 1) last[1] = i
    else bands.push([i, i])
  })

  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      {width > 0 && (
        <svg width="100%" height={height} role="img" aria-label="Messages in order, one lane per person" style={{ display: 'block' }}>
          {bands.map(([a, b], n) => (
            <g key={a}>
              <rect x={x(a) - 6} y={TOP - 2} width={x(b) - x(a) + 12} height={lanes.length * LANE + 4} rx={4} fill={t.text} opacity={0.07} />
              {/* The label names the band; a neighbour too close to fit beside it goes without its count. */}
              <text x={x(a) - 4} y={12} fontSize={11} fill={t.subtle}>
                {n + 1 < bands.length && x(bands[n + 1][0]) - x(a) < 130 ? '↻ loop' : `↻ loop, ${b - a + 1} messages`}
              </text>
            </g>
          ))}
          {lanes.map((id, i) => (
            <g key={id}>
              <line x1={GUTTER - 8} x2="100%" y1={y(i)} y2={y(i)} stroke={t.border} strokeWidth={1} />
              <text x={GUTTER - 14} y={y(i) + 4} textAnchor="end" fontSize={12} fill={t.text}>
                {id === OTHERS ? `${ranked.length - MAX_LANES + 1} others` : names(id).length > 15 ? `${names(id).slice(0, 14)}…` : names(id)}
              </text>
            </g>
          ))}
          <text x={GUTTER} y={height - 4} fontSize={11} fill={t.subtle}>{when(first.at)}</text>
          {shown.length > 1 && when(last.at) !== when(first.at) && <text x={x(shown.length - 1)} y={height - 4} textAnchor="end" fontSize={11} fill={t.subtle}>{when(last.at)}</text>}
          {/* While playing, the upright line moves steadily toward the next message's place and reaches it as that message arrives. */}
          {replay && (
            <line
              x1={0} x2={0} y1={TOP - 4} y2={TOP + lanes.length * LANE + 4} stroke={t.text} strokeWidth={1} opacity={now >= 0 || replay.playing ? 0.55 : 0}
              style={{ transform: `translateX(${x(Math.max(0, Math.min(shown.length - 1, replay.playing ? now + 1 : now))).toFixed(1)}px)`, transition: `transform ${replay.playing ? Math.round(replay.ms) : 140}ms linear` }}
            />
          )}
          {handoffs.map((h) => {
            const from = index.get(h.id)
            const to = h.answeredBy ? index.get(h.answeredBy) : undefined
            if (from === undefined || to === undefined) return null
            return <line key={`${h.id}>${h.to}`} x1={x(from)} y1={y(laneOf(h.from))} x2={x(to)} y2={y(laneOf(h.to))} stroke={colors[roleOfLane.get(h.from) ?? 'human']} strokeWidth={1.25} opacity={0.4} />
          })}
          {/* A handoff still waiting reaches from its mention to where the replay stands, on the lane of the person it waits for. */}
          {now >= 0 && replay!.waiting.map((h) => {
            const from = index.get(h.id)
            if (from === undefined) return null
            const color = colors[roleOfLane.get(h.from) ?? 'human']
            const [x2, y2] = [x(now) + (from === now ? Math.min(12, step || 12) : 0), y(laneOf(h.to))]
            return (
              <g key={`${h.id}>${h.to}`}>
                <line x1={x(from)} y1={y(laneOf(h.from))} x2={x2} y2={y2} stroke={color} strokeWidth={1.25} strokeDasharray="3 3" opacity={0.7} />
                <circle cx={x2} cy={y2} r={2.5} fill={t.panel} stroke={color} strokeWidth={1.25} />
              </g>
            )
          })}
          {shown.map((b, i) => {
            const [cx, cy] = [x(i), y(laneOf(b.author))]
            const seen = sofar.get(b.id)
            const seek = onSeek && (() => onSeek(from + i + 1))
            const target = (title: string) => (
              <circle cx={cx} cy={cy} r={Math.max(6, step / 2)} fill="transparent" onClick={seek} style={seek ? { cursor: 'pointer' } : undefined}>
                <title>{title}</title>
              </circle>
            )
            // A message the replay has not reached keeps its place as a faint mark.
            if (!seen) {
              return (
                <g key={b.id}>
                  {b.role === 'agent' ? <polygon points={hexagon(cx, cy, 3.5)} fill={t.border} /> : <circle cx={cx} cy={cy} r={3} fill={t.border} />}
                  {target(`${names(b.author)} · ${clock(b.at)} · not yet arrived`)}
                </g>
              )
            }
            // A message whose handoff went unanswered is drawn hollow.
            const paint = seen.dropped ? { fill: t.panel, stroke: colors[b.role], strokeWidth: 1.75 } : { fill: colors[b.role], stroke: t.panel, strokeWidth: 1.5 }
            const notes = [seen.inLoop && 'in a loop', seen.intervention && 'stepped into an agent run unasked', seen.dropped && 'handoff not answered', seen.waiting && 'handoff waiting for an answer'].filter(Boolean)
            return (
              <g key={b.id}>
                {seen.intervention && <circle cx={cx} cy={cy} r={8.5} fill="none" stroke={t.text} strokeWidth={1.25} />}
                {b.role === 'agent' ? <polygon points={hexagon(cx, cy, 5)} {...paint} /> : <circle cx={cx} cy={cy} r={4.5} {...paint} />}
                {i === now && <Pulse key={replay!.n} x={cx} y={cy} r={7} color={colors[b.role]} ms={replay!.ms} />}
                {target(`${names(b.author)} · ${clock(b.at)}${notes.length ? ` · ${notes.join(', ')}` : ''}`)}
              </g>
            )
          })}
        </svg>
      )}
      <p style={{ margin: '8px 0 0', color: t.subtle, fontSize: 12 }}>
        {shown.length < all.length ? (replay ? `Messages ${from + 1} to ${end} of ${all.length}` : `The latest ${shown.length} of ${all.length} messages`) : all.length === 1 ? 'The one message so far' : `All ${all.length} messages`}, in order from the left, evenly spaced whatever the time between them. A line joins a mention to its answer. Shaded: two agents going back and forth. Hollow: a handoff nobody answered. Ringed: a human stepping in unasked.
        {replay && ' In a replay, the upright line marks where the replay stands, a dashed line is a handoff still waiting, and a faint mark has not arrived yet.'}
        {onSeek && ' Choose a message to see the channel as it stood then.'}
      </p>
    </div>
  )
}
