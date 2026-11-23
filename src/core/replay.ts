// The channel as it stood part-way through: the same measures and views over its first n messages.
// Adds no measure. The one thing a part-way reading has that the whole channel does not is a
// handoff that is still waiting: not answered yet, with its window still open (METRICS.md § Replay).
import { agentRuns, handoffs, interventions, loops, ordered, roleOf, summarize, type Handoff, type Summary } from './metrics.ts'
import { DEFAULTS, type Options, type Role, type Roster, type Message } from './types.ts'
import { edges, participants, timeline, type Beat, type Edge, type Participant } from './views.ts'

/** What the nth message did, in the terms of the measures. */
export type Did = {
  id: string
  author: string
  role: Role
  /** Handoffs this message started: one per person it mentions. */
  opened: Handoff[]
  /** Earlier handoffs to this author that this message answered. */
  answered: Handoff[]
  /** Handoffs whose window ran out between the message before and this one, still unanswered. */
  lapsed: Handoff[]
  /** The two agents, when this message made their back-and-forth long enough to count as a loop. */
  loop: [string, string] | null
  /** This message is a human stepping into an agent run unasked. */
  intervention: boolean
}

export type Step = {
  /** How many messages have arrived, and how many the channel has. */
  n: number
  total: number
  /** The time of the nth message: "now" for this step. Null before the first message. */
  at: number | null
  /** Every measure over the first n messages. A waiting handoff counts as not answered yet. */
  summary: Summary
  /** Handoffs not answered yet whose window was still open at `at`. */
  waiting: Handoff[]
  people: Participant[]
  /**
   * As the Edges view, with how many of each pair's handoffs are waiting, and `last`: the position
   * (1 for the first message) of the latest message that started or answered one of them.
   */
  edges: (Edge & { waiting: number; last: number })[]
  /** As the Timeline view; `dropped` leaves out the mentions still waiting, counted in `waiting`. */
  beats: (Beat & { waiting: number })[]
  handoffs: Handoff[]
  did: Did | null
}

const pairKey = (h: { from: string; to: string }) => `${h.from}\u0000${h.to}`

/** The channel when its nth message arrived (n from 0 to the number of messages). */
export function step(messages: readonly Message[], roster: Roster, n: number, opts: Options = DEFAULTS): Step {
  const seq = ordered(messages)
  const count = Math.max(0, Math.min(seq.length, Math.floor(n)))
  const so = seq.slice(0, count)
  const last = so[so.length - 1]
  const at = last ? last.at : null
  const hs = handoffs(so, roster, opts)
  const open = (h: Handoff, now: number) => h.latency === undefined && now - h.at <= opts.handoffWindow
  const waiting = at === null ? [] : hs.filter((h) => open(h, at))

  const waitingByPair = new Map<string, number>()
  const waitingByMessage = new Map<string, number>()
  for (const h of waiting) {
    waitingByPair.set(pairKey(h), (waitingByPair.get(pairKey(h)) ?? 0) + 1)
    waitingByMessage.set(h.id, (waitingByMessage.get(h.id) ?? 0) + 1)
  }

  const place = new Map(so.map((m, i) => [m.id, i + 1] as const))
  const lastByPair = new Map<string, number>()
  for (const h of hs) lastByPair.set(pairKey(h), Math.max(lastByPair.get(pairKey(h)) ?? 0, place.get(h.id)!, h.answeredBy ? place.get(h.answeredBy)! : 0))

  let did: Did | null = null
  if (last) {
    const before = so.length > 1 ? so[so.length - 2].at : null
    const runs = agentRuns(so, roster)
    const made = loops(runs, opts).find((l) => l.ids.length === opts.loopLength && l.ids[l.ids.length - 1] === last.id)
    did = {
      id: last.id,
      author: last.author,
      role: roleOf(roster, last.author),
      opened: hs.filter((h) => h.id === last.id),
      answered: hs.filter((h) => h.answeredBy === last.id),
      lapsed: before === null ? [] : hs.filter((h) => h.id !== last.id && h.latency === undefined && open(h, before) && !open(h, last.at)),
      loop: made ? made.agents : null,
      intervention: interventions(runs).some((r) => r.endedBy === last.id),
    }
  }

  return {
    n: count,
    total: seq.length,
    at,
    summary: summarize(so, roster, opts),
    waiting,
    people: participants(so, roster, opts),
    edges: edges(so, roster, opts).map((e) => ({ ...e, waiting: waitingByPair.get(pairKey(e)) ?? 0, last: lastByPair.get(pairKey(e)) ?? 0 })),
    beats: timeline(so, roster, opts).map((b) => {
      const w = waitingByMessage.get(b.id) ?? 0
      return { ...b, dropped: b.dropped - w, waiting: w }
    }),
    handoffs: hs,
    did,
  }
}
