// Known answers for the roles the adapter reads from Buzz events (METRICS.md § Roles),
// and for kind-40002 messages counted as messages (issue #4).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toMessage, toRoster, type NostrEvent } from '../plugin/src/adapter.ts'
import { agentRuns, handoffs, summarize, type Message, type Roster } from '../src/core/index.ts'

let n = 0
const ev = (pubkey: string, kind: number, content: object | string = {}, tags: string[][] = [], at = 1): NostrEvent => ({
  id: `e${++n}`, pubkey, created_at: at, kind, tags, content: typeof content === 'string' ? content : JSON.stringify(content),
})

test('roles: each agent hint makes an agent; none leaves a human', () => {
  const roster = toRoster([
    ev('attested', 0, { name: 'A' }, [['auth', 'owner', '', 'sig']]),
    ev('bot', 0, { bot: true }),
    ev('snake', 0, { is_agent: true }),
    ev('camel', 0, { isAgent: true }),
    ev('person', 0, { name: 'P' }),
    ev('falsy', 0, { bot: 'true', isAgent: false }),
    ev('broken', 0, 'not json'),
  ])
  assert.deepEqual(roster, { attested: 'agent', bot: 'agent', snake: 'agent', camel: 'agent' })
})

test('roles: the author of a kind-40002 message is an agent; other kinds are not a hint', () => {
  const roster = toRoster([ev('person', 0, { name: 'P' })], [ev('structured', 40002), ev('person', 9)])
  assert.deepEqual(roster, { structured: 'agent' })
})

test('roles: only the newest profile counts', () => {
  assert.deepEqual(toRoster([ev('was', 0, { bot: true }, [], 1), ev('was', 0, { name: 'W' }, [], 2)]), {})
  assert.deepEqual(toRoster([ev('now', 0, { name: 'N' }, [], 1), ev('now', 0, { isAgent: true }, [], 2)]), { now: 'agent' })
})

// The shape kind 40002 carries (verified against buzz-app, see METRICS.md § Inputs):
// `h` names the channel, `p` a mention, `e` a thread root, and `content` is a JSON
// body whose text the host renders; the tags are what the measures read.
test('toMessage: a kind-40002 message reads p and e tags like kind 9', () => {
  const body = JSON.stringify({ content: 'Done. @bot please check', kind: 'text', audience: 'everyone' })
  const event = ev('bot', 40002, body, [['h', 'chan'], ['e', 'root', '', 'root'], ['e', 'parent', '', 'reply'], ['p', 'bot'], ['p', 'ana']], 123)
  assert.deepEqual(toMessage(event), { id: event.id, author: 'bot', at: 123, mentions: ['ana'], root: 'root' })
})

test('toMessage: kind 9 and kind 40002 with the same tags give the same message', () => {
  const tags = [['h', 'chan'], ['e', 'root', '', 'root'], ['p', 'ana']]
  const strip = ({ id, ...m }: Message) => m
  assert.deepEqual(strip(toMessage(ev('bot', 9, 'hello', tags, 7))), strip(toMessage(ev('bot', 40002, JSON.stringify({ content: 'hello' }), tags, 7))))
})

// Hand-worked from fixtures/agent-messages.json: kind-40002 messages count, so
// bot's answers answer ana's handoffs and bot's messages make agent runs.
test('kind 40002 counted: fixture/agent-messages.json', () => {
  const { roster, messages } = JSON.parse(readFileSync(new URL('../fixtures/agent-messages.json', import.meta.url), 'utf8')) as { roster: Roster; messages: Message[] }
  assert.equal(messages.length, 9)
  assert.deepEqual(handoffs(messages, roster).map((h) => [h.id, h.pair, h.latency ?? null]), [
    ['a1', 'human→agent', 40],
    ['a2', 'agent→human', 140],
    ['a3', 'agent→human', 80],
    ['a5', 'agent→human', 40],
    ['a7', 'human→agent', 40],
    ['a9', 'human→agent', null],
  ])
  const s = summarize(messages, roster)
  assert.deepEqual(s.messages, { total: 9, human: 5, agent: 4 })
  assert.deepEqual(s.handoffs['human→agent'], { total: 3, answered: 2, medianLatency: 40 })
  assert.deepEqual(s.handoffs['agent→human'], { total: 3, answered: 3, medianLatency: 80 })
  assert.deepEqual(s.allHandoffs, { total: 6, answered: 5, medianLatency: 40 })
  assert.deepEqual(agentRuns(messages, roster), [
    { ids: ['a2', 'a3'], authors: ['bot', 'bot'], agents: 1, endedBy: 'a4', asked: true },
    { ids: ['a5'], authors: ['bot'], agents: 1, endedBy: 'a6', asked: true },
    { ids: ['a8'], authors: ['bot'], agents: 1, endedBy: 'a9' },
  ])
  assert.equal(s.loops, 0)
  assert.equal(s.interventions, 0)
})
