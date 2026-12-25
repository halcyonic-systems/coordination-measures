// Invented channels for the browser preview, in the shape Buzz serves them (Nostr kind 9 and
// kind 40002 messages and kind 0 profiles). Nothing here is real data or a finding: the two team
// channels are written to look different on purpose, so the preview shows what a difference
// looks like. Agent messages are kind 40002 (the structured agent message Buzz posts), with no
// profile hint: their agent status comes only from writing them (issue #4).
import type { NostrEvent } from '../src/adapter.ts'

type Person = { key: string; name: string; agent?: true }
const person = (name: string, agent?: true): Person => ({ key: name.toLowerCase().replace(/[^a-z]/g, '').padEnd(64, '0'), name, ...(agent ? { agent } : {}) })

const ana = person('Ana')
const ben = person('Ben')
const coordinator = person('Coordinator', true)
const [builder, tester, writer, reviewer, planner] = ['Builder', 'Tester', 'Writer', 'Reviewer', 'Planner'].map((n) => person(n, true))
// An agent run from a plain key: no attestation, no agent field, so it counts as human and replies fast.
const helper = person('Helper')

/** A small repeatable generator, so the preview looks the same on every load. */
function seeded(seed: number) {
  let s = seed
  return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296)
}

type Line = [from: Person, to?: Person, gap?: number]

function channel(id: string, start: number, lines: Line[], seed: number): NostrEvent[] {
  const rand = seeded(seed)
  let at = start
  return lines.map(([from, to, gap], i) => {
    at += gap ?? Math.round(20 + rand() * 70)
    // Agents post kind 40002, humans kind 9; the body of a 40002 is a JSON object
    // whose text the host renders. Tags are the same either way.
    const agent = from.agent === true
    return { id: `${id}-${String(i).padStart(3, '0')}`, pubkey: from.key, created_at: at, kind: agent ? 40002 : 9, content: agent ? JSON.stringify({ content: '' }) : '', tags: [['h', id], ...(to ? [['p', to.key]] : [])] }
  })
}

const START = 1794332400 // an arbitrary morning

// A coordinator hands work out and collects it; people ask and are answered.
const coordinated: Line[] = [
  [ana, coordinator], [coordinator, planner], [planner, coordinator], [coordinator, builder], [coordinator, tester],
  [builder, coordinator], [coordinator, ana, 40], [ana, coordinator], [coordinator, writer], [tester, coordinator],
  [writer, coordinator], [coordinator, ben], [ben, coordinator, 240], [coordinator, builder], [builder, coordinator],
  [coordinator, tester], [tester, coordinator], [coordinator, reviewer], [reviewer, coordinator], [coordinator, ana],
  [ana, ben, 300], [ben, ana, 180], [ana, coordinator], [coordinator, writer], [writer, coordinator],
  [coordinator, ana], [ana], [ben, coordinator], [coordinator, ben], [ben],
]

// No coordinator: agents pass work among themselves, loop, and drop handoffs until someone steps in.
const flat: Line[] = [
  [ana, builder], [builder, tester], [tester, builder], [builder, tester], [tester, builder], [builder, tester],
  [tester, builder], [builder, tester], [ana, undefined, 500], [builder, writer], [writer, reviewer], [reviewer, planner],
  [planner, builder], [builder, tester], [tester, writer], [writer, builder], [builder, reviewer], [reviewer, writer],
  [writer, reviewer], [reviewer, writer], [writer, reviewer], [reviewer, writer], [writer, reviewer], [ben, undefined, 700], [ben, reviewer], [reviewer, ben],
  [ben, planner], [tester, planner], [builder, planner], [writer, planner], [ana, tester, 900], [tester, ana],
  [tester, builder], [builder, tester], [tester, writer], [ana],
]

const study: Line[] = [
  [ana], [ana, ben], [ben, ana, 95], [ana, coordinator], [coordinator, ana, 12], [coordinator, builder], [builder, coordinator, 30], [ben],
  [ana, helper, 60], [helper, ana, 6], [ben, helper, 120], [helper, ben, 9], [ana, helper, 200], [helper, ana, 7],
]

export const CHANNELS = [
  { id: 'demo-coordinated', name: 'agents-with-coordinator', channelType: 'stream' },
  { id: 'demo-flat', name: 'agents-without-coordinator', channelType: 'stream' },
  { id: 'demo-study', name: 'coordination-study', channelType: 'stream' },
  { id: 'demo-quiet', name: 'first-message', channelType: 'stream' },
  { id: 'demo-empty', name: 'new-channel', channelType: 'stream' },
] as const

export const MESSAGES: Record<string, NostrEvent[]> = {
  'demo-coordinated': channel('demo-coordinated', START, coordinated, 7),
  'demo-flat': channel('demo-flat', START, flat, 11),
  'demo-study': channel('demo-study', START + 3600, study, 3),
  'demo-quiet': channel('demo-quiet', START + 7200, [[ana]], 5),
  'demo-empty': [],
}

export const PROFILES: NostrEvent[] = [ana, ben, helper, coordinator, builder, tester, writer, reviewer, planner].map((p) => ({
  id: `profile-${p.name}`, pubkey: p.key, created_at: START - 1000, kind: 0, content: JSON.stringify({ name: p.name }),
  // No profile hint for anyone: agents are agents because they wrote kind 40002 messages,
  // humans because they wrote kind 9. `helper` keeps counting as a fast human replier.
  tags: [],
}))

/** One more invented message for the first channel, for the preview's live mode. */
export function another(n: number): NostrEvent {
  const pairs: [Person, Person][] = [[coordinator, tester], [tester, coordinator], [coordinator, ana], [ana, coordinator]]
  const [from, to] = pairs[n % pairs.length]
  const last = MESSAGES['demo-coordinated'][MESSAGES['demo-coordinated'].length - 1]
  const agent = from.agent === true
  return { id: `demo-coordinated-live-${n}`, pubkey: from.key, created_at: last.created_at + 25, kind: agent ? 40002 : 9, content: agent ? JSON.stringify({ content: '' }) : '', tags: [['h', 'demo-coordinated'], ['p', to.key]] }
}
