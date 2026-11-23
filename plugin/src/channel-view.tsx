// One channel, measured: every view over the same messages, each computed by the core.
import { React } from './host.ts'
import type { ChannelState } from './hooks.ts'
import { Network } from './network.tsx'
import { Pairings, Tiles } from './overview.tsx'
import { Card, Legend, Quiet } from './parts.tsx'
import { FAST_NOTE, People } from './people.tsx'
import { ReplayButton, Transport, useReplay } from './replay.tsx'
import { clock, day, duration, t } from './theme.ts'
import { Timeline } from './timeline.tsx'
import { MESSAGE_LIMIT } from './read.ts'
import { edges, handoffs, labels, participants, shortId, step, summarize, timeline, type Role, type Summary } from '../../src/core/index.ts'

/** Everything drawn for a channel, computed once per read. */
export function useMeasures(state: ChannelState, anonymous = false) {
  return React.useMemo(() => {
    const d = state.data
    if (!d) return undefined
    const people = participants(d.messages, d.roster)
    const shown = labels(people, d.names, anonymous)
    return {
      summary: summarize(d.messages, d.roster),
      people,
      edges: edges(d.messages, d.roster),
      beats: timeline(d.messages, d.roster),
      handoffs: handoffs(d.messages, d.roster),
      names: (id: string) => shown[id] ?? shortId(id),
      capped: d.capped,
    }
  }, [state.data, anonymous])
}

const spanText = (s: Summary): string => {
  if (!s.span) return ''
  const { from, to } = s.span
  if (day(from) !== day(to)) return `${day(from)} to ${day(to)}`
  return clock(from) === clock(to) ? `${day(from)}, ${clock(from)}` : `${day(from)}, ${clock(from)} to ${clock(to)}`
}

export function ChannelView({ name, state, colors, compact = false, anonymous = false, bare = false }: { name: string; state: ChannelState; colors: Record<Role, string>; compact?: boolean; anonymous?: boolean; bare?: boolean }) {
  const m = useMeasures(state, anonymous)
  const total = m?.summary.messages.total ?? 0
  const replay = useReplay(total)
  // Part-way through a replay, every figure below is the core's reading of the messages so far.
  const sofar = React.useMemo(() => (state.data && replay.at !== null ? step(state.data.messages, state.data.roster, replay.at) : undefined), [state.data, replay.at])
  const column: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: t.gap, minWidth: 0 }

  if (!m) {
    return (
      <div style={column}>
        <h2 style={{ margin: 0 }}>#{name}</h2>
        <Quiet>{state.status === 'error' ? `Could not read this channel: ${state.error}` : 'Reading the channel…'}</Quiet>
      </div>
    )
  }
  // The whole channel decides which sections there are, so nothing appears or leaves mid-replay.
  const whole = m.summary
  const s = sofar?.summary ?? whole
  const shown = sofar ?? m
  return (
    <div style={column}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: t.gap, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0 }}>#{name}</h2>
        <span style={{ display: 'inline-flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', color: t.subtle, fontSize: 12 }}>
          {sofar ? `The first ${sofar.n} of ${total} messages` : spanText(s)}
          {total > 0 && <Legend colors={colors} />}
          {total > 1 && !replay.open && <ReplayButton replay={replay} />}
        </span>
      </div>
      {replay.open && <Transport replay={replay} total={total} step={sofar} names={m.names} bare={bare} />}
      {state.status === 'error' && <Quiet>Showing the last good read. The latest one failed: {state.error}</Quiet>}
      {total === 0 ? (
        <Quiet>No messages in this channel yet. Counts appear as people and agents talk.</Quiet>
      ) : (
        <>
          <Tiles summary={s} colors={colors} waiting={sofar?.waiting.length} />
          {/* Without a mention there is no handoff to pair or draw; the tile above says so. */}
          {whole.allHandoffs.total > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: t.gap }}>
            <div style={{ flex: compact ? '1 1 100%' : '1 1 380px', minWidth: 0 }}>
              <Card bare={bare} title="Who hands off to whom" note={`Answered within ${duration(s.options.handoffWindow)}`}>
                <Pairings summary={s} colors={colors} steady={!!sofar} />
              </Card>
            </div>
            <div style={{ flex: compact ? '1 1 100%' : '1 1 380px', minWidth: 0 }}>
              <Card bare={bare} title="Handoff network">
                <Network people={shown.people} edges={shown.edges} names={m.names} colors={colors} replay={sofar && { people: m.people, edges: m.edges, n: sofar.n, did: sofar.did, ms: replay.stepMs }} />
              </Card>
            </div>
          </div>}
          <Card bare={bare} title="Timeline">
            <Timeline beats={shown.beats} handoffs={shown.handoffs} names={m.names} colors={colors} replay={sofar && { beats: m.beats, waiting: sofar.waiting, n: sofar.n, ms: replay.stepMs, playing: replay.playing }} onSeek={total > 1 ? replay.seek : undefined} />
          </Card>
          <Card bare={bare} title="People">
            <People people={shown.people} whole={sofar && m.people} names={m.names} colors={colors} handoffs={whole.allHandoffs.total > 0} />
          </Card>
          {m.people.some((p) => p.fastReplier) && <Quiet>"Replies fast": {FAST_NOTE}</Quiet>}
          {m.capped && <Quiet>Measured over the latest {MESSAGE_LIMIT} messages, the most Buzz returns in one read.</Quiet>}
        </>
      )}
    </div>
  )
}
