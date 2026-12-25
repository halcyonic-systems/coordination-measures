// readChannel against a fake session (issue #4): one combined read, both kinds
// counted, and kind-40002 authors still marked as agents.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readChannel, type Session } from '../plugin/src/read.ts'
import type { NostrEvent } from '../plugin/src/adapter.ts'

let n = 0
const event = (kind: number, pubkey: string, at: number, tags: string[][], content = ''): NostrEvent => ({
  id: `r${++n}`, pubkey, created_at: at, kind, tags, content,
})

const events: NostrEvent[] = [
  event(9, 'ana', 0, [['h', 'chan'], ['p', 'bot']]),
  event(40002, 'bot', 40, [['h', 'chan'], ['p', 'ana']], JSON.stringify({ content: 'done' })),
  event(40002, 'bot', 100, [['h', 'chan'], ['p', 'ana']], JSON.stringify({ content: 'again' })),
  event(9, 'ana', 180, [['h', 'chan']]),
  event(40002, 'bot', 240, [['h', 'chan'], ['p', 'ana']], JSON.stringify({ content: 'more' })),
  event(9, 'ana', 280, [['h', 'chan']]),
  event(9, 'ana', 340, [['h', 'chan'], ['p', 'bot']]),
  event(40002, 'bot', 380, [['h', 'chan']], JSON.stringify({ content: 'last' })),
  event(9, 'ana', 420, [['h', 'chan'], ['p', 'bot']]),
]

const profiles: NostrEvent[] = [
  event(0, 'ana', 1, [], JSON.stringify({ name: 'Ana' })),
  event(0, 'bot', 1, [], JSON.stringify({ name: 'Bot' })),
]

const fakeSession = (calls: object[]): Session => ({
  async read(filters) {
    calls.push(filters)
    const f = filters[0] as { kinds?: number[]; '#h'?: string[]; authors?: string[]; limit: number }
    if (!(f.limit >= 1 && f.limit <= 500)) throw new Error('Relay read limit must be between 1 and 500')
    if (f.kinds?.includes(0)) return profiles.filter((p) => f.authors?.includes(p.pubkey))
    if (f.kinds?.includes(9) || f.kinds?.includes(40002))
      return events.filter((e) => f.kinds?.includes(e.kind) && f['#h']?.includes('chan')).slice(-f.limit)
    return []
  },
  channels: { list: () => ({ channels: [] }) },
})

test('readChannel: one combined read, both kinds counted, 40002 authors are agents', async () => {
  const calls: object[] = []
  const data = await readChannel(fakeSession(calls), 'chan')
  assert.equal(data.messages.length, 9)
  assert.equal(data.messages.filter((m) => m.at === 40 || m.at === 100 || m.at === 240 || m.at === 380).length, 4)
  assert.deepEqual(data.roster, { bot: 'agent' })
  assert.deepEqual(data.names, { ana: 'Ana', bot: 'Bot' })
  assert.equal(data.capped, false)
  const messageReads = calls.map((c) => (c as { kinds?: number[] }[])[0]).filter((f) => f?.kinds?.includes(9) || f?.kinds?.includes(40002))
  assert.equal(messageReads.length, 1)
  assert.deepEqual(messageReads[0]!.kinds, [9, 40002])
})

test('readChannel: the 500 window is shared by both kinds', async () => {
  const calls: object[] = []
  const session: Session = {
    async read(filters) {
      calls.push(filters)
      const f = filters[0] as { kinds?: number[]; limit: number; '#h'?: string[] }
      if (f.kinds?.includes(0)) return profiles
      if (!(f.kinds?.includes(9) || f.kinds?.includes(40002))) return []
      return Array.from({ length: f.limit }, (_, i) => event(i % 2 ? 40002 : 9, 'bot', i, [['h', 'chan']]))
    },
    channels: { list: () => ({ channels: [] }) },
  }
  const data = await readChannel(session, 'chan')
  assert.equal(data.messages.length, 500)
  assert.equal(data.messages.filter((m) => m.author === 'bot').length, 500)
  assert.equal(data.capped, true)
})

// Stress cases for the combined read: a source larger than the window, the role hint
// falling out of a full window, a stray kind in the reply, the same event twice, an
// empty channel, and a failed message read.
const sourceSession = (source: NostrEvent[], profilesList: NostrEvent[] = [], calls?: object[]): Session => ({
  async read(filters) {
    calls?.push(filters)
    const f = filters[0] as { kinds?: number[]; '#h'?: string[]; authors?: string[]; limit: number }
    if (!(f.limit >= 1 && f.limit <= 500)) throw new Error('Relay read limit must be between 1 and 500')
    if (f.kinds?.includes(0)) return profilesList.filter((p) => f.authors?.includes(p.pubkey))
    if (f.kinds?.includes(9) || f.kinds?.includes(40002))
      return source.filter((e) => f.kinds?.includes(e.kind) && f['#h']?.includes('chan')).slice(-f.limit)
    return []
  },
  channels: { list: () => ({ channels: [] }) },
})

test('readChannel: a source over 500 is cut to the latest 500 of both kinds, and says so', async () => {
  const source = Array.from({ length: 1000 }, (_, i) => event(i % 2 ? 40002 : 9, i % 2 ? 'bot' : 'ana', i, [['h', 'chan']]))
  const data = await readChannel(sourceSession(source), 'chan')
  assert.equal(data.messages.length, 500)
  assert.equal(data.messages[0].at, 500)
  assert.equal(data.messages.at(-1)?.at, 999)
  assert.equal(data.messages.filter((m) => m.author === 'bot').length, 250)
  assert.equal(data.messages.filter((m) => m.author === 'ana').length, 250)
  assert.equal(data.capped, true)
  assert.deepEqual(data.roster, { bot: 'agent' })
})

test('readChannel: an agent whose only kind-40002 message falls out of a full window loses the hint', async () => {
  const source: NostrEvent[] = [event(40002, 'bot', 0, [['h', 'chan'], ['p', 'ana']])]
  for (let i = 1; i <= 600; i++) source.push(event(9, 'bot', i, [['h', 'chan']]))
  source.push(event(9, 'ana', 601, [['h', 'chan']]))
  const data = await readChannel(sourceSession(source, [event(0, 'bot', 1, [], JSON.stringify({ name: 'Bot' }))]), 'chan')
  assert.equal(data.messages.length, 500)
  assert.equal(data.capped, true)
  // Positions 102..601 are in the window; bot's one kind-40002 message (position 0) is not,
  // and its profile carries no hint, so bot counts as human in this window.
  assert.deepEqual(data.roster, {})
  assert.equal(data.messages.filter((m) => m.author === 'bot').length, 499)
})

test('readChannel: stray kinds in the reply are dropped, and a full reply still counts as capped', async () => {
  const stray: NostrEvent[] = Array.from({ length: 3 }, (_, i) => event(1, 'x', 100 + i, []))
  const good: NostrEvent[] = Array.from({ length: 497 }, (_, i) => event(9, 'ana', i, [['h', 'chan']]))
  const session: Session = {
    async read(filters) {
      const f = filters[0] as { kinds?: number[]; limit: number }
      if (f.kinds?.includes(0)) return []
      return [...stray, ...good].slice(-f.limit)
    },
    channels: { list: () => ({ channels: [] }) },
  }
  const data = await readChannel(session, 'chan')
  assert.equal(data.messages.length, 497)
  assert.equal(data.capped, true)
})

test('readChannel: the same event twice in the reply counts once', async () => {
  const once = event(9, 'ana', 1, [['h', 'chan'], ['p', 'bot']])
  const twice = event(40002, 'bot', 2, [['h', 'chan'], ['p', 'ana']])
  const session: Session = {
    async read(filters) {
      const f = filters[0] as { kinds?: number[] }
      if (f.kinds?.includes(0)) return []
      return [once, twice, twice, once]
    },
    channels: { list: () => ({ channels: [] }) },
  }
  const data = await readChannel(session, 'chan')
  assert.deepEqual(data.messages.map((m) => m.id), [once.id, twice.id])
  assert.deepEqual(data.roster, { bot: 'agent' })
})

test('readChannel: an empty channel reads once and says nothing was read', async () => {
  const calls: object[] = []
  const data = await readChannel(sourceSession([], [], calls), 'chan')
  assert.deepEqual(data.messages, [])
  assert.deepEqual(data.roster, {})
  assert.deepEqual(data.names, {})
  assert.equal(data.capped, false)
  assert.equal(calls.length, 1)
})

test('readChannel: a failed message read propagates instead of faking an empty channel', async () => {
  const session: Session = {
    async read() { throw new Error('relay down') },
    channels: { list: () => ({ channels: [] }) },
  }
  await assert.rejects(readChannel(session, 'chan'), /relay down/)
})
