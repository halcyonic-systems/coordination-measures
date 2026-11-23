// Known answers for the replay: the channel part-way through, worked by hand from the fixtures.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { edges, participants, step, summarize, timeline, type Handoff, type Message, type Roster } from '../src/core/index.ts'

const load = (name: string) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), 'utf8')) as { roster: Roster; messages: Message[] }
const pairs = (hs: readonly Handoff[]) => hs.map((h) => `${h.id}:${h.from}>${h.to}`)

test('step 0: before the first message there is nothing', () => {
  const { roster, messages } = load('loop')
  const s = step(messages, roster, 0)
  assert.deepEqual([s.n, s.total, s.at, s.did], [0, 8, null, null])
  assert.equal(s.summary.messages.total, 0)
  assert.deepEqual([s.waiting, s.people, s.edges, s.beats], [[], [], [], []])
})

test('a handoff waits until it is answered', () => {
  const { roster, messages } = load('loop')
  // m1: shingai mentions scout. Nobody has answered and no time has passed: waiting, not dropped.
  const one = step(messages, roster, 1)
  assert.deepEqual(pairs(one.waiting), ['m1:shingai>scout'])
  assert.deepEqual(one.edges, [{ from: 'shingai', to: 'scout', handoffs: 1, answered: 0, waiting: 1, last: 1 }])
  assert.deepEqual(one.beats.map((b) => [b.id, b.dropped, b.waiting]), [['m1', 0, 1]])
  assert.deepEqual([one.summary.allHandoffs.total, one.summary.allHandoffs.answered], [1, 0])
  assert.deepEqual([pairs(one.did!.opened), one.did!.answered, one.did!.lapsed], [['m1:shingai>scout'], [], []])
  // m2: scout posts 30 s later, which answers m1, and mentions referee, which now waits.
  const two = step(messages, roster, 2)
  assert.deepEqual(pairs(two.did!.answered), ['m1:shingai>scout'])
  assert.equal(two.did!.answered[0].latency, 30)
  assert.deepEqual(pairs(two.did!.opened), ['m2:scout>referee'])
  assert.deepEqual(pairs(two.waiting), ['m2:scout>referee'])
  // Both pairs were last touched by m2: it answered the first and started the second.
  assert.deepEqual(two.edges.map((e) => [e.from, e.to, e.handoffs, e.answered, e.waiting, e.last]), [['shingai', 'scout', 1, 1, 0, 2], ['scout', 'referee', 1, 0, 1, 2]])
})

test('a loop is made by its sixth message, and the human steps in after', () => {
  const { roster, messages } = load('loop')
  // m2 to m6 is five messages back and forth: not a loop yet.
  const six = step(messages, roster, 6)
  assert.deepEqual([six.did!.loop, six.summary.loops, six.beats.filter((b) => b.inLoop).length], [null, 0, 0])
  // m7 is the sixth: the loop begins to count here, and all six are marked.
  const seven = step(messages, roster, 7)
  assert.deepEqual(seven.did!.loop, ['scout', 'referee'])
  assert.deepEqual([seven.summary.loops, seven.beats.filter((b) => b.inLoop).map((b) => b.id)], [1, ['m2', 'm3', 'm4', 'm5', 'm6', 'm7']])
  assert.equal(seven.did!.intervention, false)
  // m8: shingai, whom nobody in the run mentioned, ends it.
  const eight = step(messages, roster, 8)
  assert.deepEqual([eight.did!.intervention, eight.summary.interventions, eight.did!.loop], [true, 1, null])
  // m7's mention of scout is 420 s old, inside the 30 minute window: still waiting at the last
  // message. Read as a whole, the channel counts it dropped (test/views.test.ts).
  assert.deepEqual(pairs(eight.waiting), ['m7:referee>scout'])
  assert.deepEqual(eight.beats.filter((b) => b.dropped).length, 0)
})

test('a handoff runs out of time between two messages', () => {
  const { roster, messages } = load('lapse')
  // a1 at 0 mentions bot. At a2 (600 s) the 1800 s window is open: waiting.
  const two = step(messages, roster, 2)
  assert.deepEqual([pairs(two.waiting), two.did!.lapsed], [['a1:ana>bot'], []])
  // At a3 (2000 s) it has run out: lapsed on this step, dropped from here on. a3 mentions ana.
  const three = step(messages, roster, 3)
  assert.deepEqual(pairs(three.did!.lapsed), ['a1:ana>bot'])
  assert.deepEqual(pairs(three.waiting), ['a3:ben>ana'])
  assert.deepEqual(three.beats.map((b) => [b.id, b.dropped, b.waiting]), [['a1', 1, 0], ['a2', 0, 0], ['a3', 0, 1]])
  // ana to bot was last touched by a1, its mention: running out of time is not a message.
  assert.deepEqual(three.edges.map((e) => [e.from, e.to, e.handoffs, e.answered, e.waiting, e.last]), [['ana', 'bot', 1, 0, 0, 1], ['ben', 'ana', 1, 0, 1, 3]])
  // a4: ana answers after 100 s. Nothing waits, and a lapse is reported once only.
  const four = step(messages, roster, 4)
  assert.deepEqual([pairs(four.did!.answered), four.did!.answered[0].latency, four.did!.lapsed, four.waiting], [['a3:ben>ana'], 100, [], []])
})

test('every step is the whole-channel measures over the messages so far', () => {
  for (const name of ['loop', 'handoff', 'lapse']) {
    const { roster, messages } = load(name)
    for (let n = 0; n <= messages.length; n++) {
      const so = messages.slice(0, n)
      const s = step(messages, roster, n)
      assert.deepEqual(s.summary, summarize(so, roster))
      assert.deepEqual(s.people, participants(so, roster))
      assert.deepEqual(s.edges.map(({ waiting, last, ...e }) => e), edges(so, roster))
      // A mention is dropped or waiting, never both and never neither, when it has no answer.
      assert.deepEqual(s.beats.map((b) => b.dropped + b.waiting), timeline(so, roster).map((b) => b.dropped))
      assert.equal(s.waiting.length + s.beats.reduce((k, b) => k + b.dropped, 0), s.summary.allHandoffs.total - s.summary.allHandoffs.answered)
    }
  }
})

test('step clamps n and reads messages in the one order', () => {
  const { roster, messages } = load('handoff')
  assert.equal(step(messages, roster, 99).n, 5)
  assert.equal(step(messages, roster, -3).n, 0)
  assert.equal(step([...messages].reverse(), roster, 2).did!.id, 'h2')
})
