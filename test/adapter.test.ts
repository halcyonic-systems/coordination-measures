// Known answers for the roles the adapter reads from Buzz events (METRICS.md § Roles).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toRoster, type NostrEvent } from '../plugin/src/adapter.ts'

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
