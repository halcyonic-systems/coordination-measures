# Metrics

The instrument's definitions. Each is a pure function in `src/core/` with known answers in `test/`; change one, change all three in the same commit. Version 0 (2026-11-10): process measures over one channel, in time order.

## Inputs

| Term | Definition |
|---|---|
| Message | One channel message: a Nostr kind 9 or kind 40002 event tagged `h` with the channel id, read by `p` tags (mentions) and `e` tags (thread root). Kind 40002 is Buzz's structured agent message: the host reads it as a channel message and derives thread roots from its `e` tags exactly as for kind 9 (buzz-app `src/features/relay/thread-reference.ts`, `src/features/relay/messages.ts`). Its body may be a JSON object; the tags, not the body, carry the measures. Id, author, time in Unix seconds, mentions, thread root |
| Mention | A `p` tag naming someone other than the author |
| Order | Messages sorted by time, ties by id. Every measure reads this one sequence |
| Window | One read, `kinds: [9, 40002]`, `limit: 500` — the most Buzz returns in one read — shared by both kinds, so the window is the latest 500 messages of either kind, and the plugin says so when a channel has more |

Version 0 (2026-11-10) counted kind 9 only; kind-40002 messages marked their author as an agent but were not counted as messages. Counts after this change are not comparable with counts before it: the same channel shows more messages and more handoffs, and answers that used to look dropped now answer. Every number the plugin shows is a number from the current definition, with no before/after line drawn in the interface.

## Roles

Each author is a **human** or an **agent**. An author is an agent when any of these holds; everyone else counts as human:

- its newest profile (kind 0) carries an `auth` tag, the NIP-OA owner attestation that agents made in Buzz Desktop carry;
- that profile declares `"bot": true`, `"is_agent": true` or `"isAgent": true`;
- it wrote a kind-40002 message in the channel, the structured message Buzz itself takes as a sign of an agent.

The last two follow the hints Buzz uses to draw an agent's avatar (buzz-app `docs/profiles.md`, agent hints). An agent whose key was made outside Desktop carries an attestation only if its owner authorized that key, so the other hints matter.

**Fast replier.** A person counted as human who answered at least 3 handoffs with a median reply time under 15 seconds is shown with a note that they reply faster than people usually do and may be an agent with no marker. The note never changes their role, so no count moves.

Known limits: every hint is only a hint, and no signature is checked. An agent with no hint that replies slowly, or rarely, counts as human with no note. The kind-40002 hint rides on the same latest-500 window as the counts: if a channel's window is full and an agent's kind-40002 messages have fallen out of it, the hint does not fire, and that agent counts by its profile only (and as human if the profile carries no hint). Counts and roles are both a property of the window, so both are what to eyeball first on a real channel.

One failure mode changed with issue #4. The hint used to be a second, separate read with its own `try/catch`: if that read failed, the channel still loaded and only the role hint was lost. The read is now one combined request, so a failed read puts the channel in error (the last good data stays in state, but the channel does not show it as fresh). That is intended: a channel that cannot be read should say so rather than show a window that quietly lost a kind.

Worked case (2026-11-18): on a channel outside this project, an agent with no attestation showed as "Human 1" with a median reply of 8 seconds (issue #2).

## Measures

| Measure | Definition | Default |
|---|---|---|
| **Pairing** | The roles of a mention's author and target, directed: human→human, human→agent, agent→human, agent→agent | |
| **Handoff** | A message that mentions someone. **Answered** when the mentioned author posts a later message within the window; otherwise **dropped** | Window 30 min |
| **Reply time** | For an answered handoff, the time from the mention to the first answer. Reported as the median, overall and per pairing | |
| **Agent run** | A maximal stretch of consecutive agent messages with no human message between | |
| **Loop** | Inside an agent run, two agents alternating, one message each in turn, for at least the loop length, with no third agent between | Length 6 |
| **Human intervention** | A human message that ends an agent run of two or more messages, when no message in that run mentioned that human | |

Two of these were tightened on 2026-11-10, after a first version over-counted on test channels:

- A loop was "any agent run of the loop length among two or more agents". That flagged a coordinator handing work to three workers, which is ordinary teamwork. A loop is now the back-and-forth itself.
- An intervention was "any human message ending an agent run". That counted a human answering an agent's mention, which is an answered agent→human handoff and is counted there. An intervention is now a human stepping in unasked.

## Views

What the dashboard draws. Each regroups the measures above and adds none (`src/core/views.ts`).

| View | Definition |
|---|---|
| **Participants** | Per person: messages, handoffs sent, handoffs received, how many of those received they answered, and whether they are a fast replier (§ Roles) |
| **Edges** | Per ordered pair of people: handoffs from the first to the second, and how many were answered. The handoff network draws these |
| **Labels** | What each person is called on screen: their display name; a short form of their key when they have none; the name with the last four characters of the key when two people share it. With names hidden, each is numbered within their role, busiest first (Human 1, Agent 2), and the numbers are per channel: Agent 1 in one channel need not be Agent 1 in another |
| **Timeline** | Per message, in order: its author and role, whether it is part of a loop, whether it is an intervention, and how many of its mentions were dropped |

### Replay

The channel as it stood when its nth message arrived (`src/core/replay.ts`). It adds no measure: every figure is the measures and views above, read over the first n messages only, with "now" taken as the nth message's time.

| Term | Definition |
|---|---|
| **Step** | The first n messages in order, from 0 (before the first message) to the whole channel |
| **Waiting** | A handoff with no answer among the first n messages whose window is still open at the nth message's time. It may yet be answered, so a step shows it as waiting and not as dropped. In the step's counts it is a handoff not answered yet |
| **Lapsed** | A waiting handoff whose window ran out between one message and the next. It is reported once, on the later message, and is dropped from then on |
| **Last touched** | Per pair of people: the position of the latest message that started or answered a handoff between them. The network draws a pair stronger just after it is used |
| **What a message did** | The handoffs it started, the earlier handoffs it answered, the handoffs that lapsed just before it, whether it made a back-and-forth long enough to be a loop (its sixth message, by default), and whether it is a human intervention |

Two things follow. A loop appears on its sixth message, when all six are marked at once, because five messages back and forth are not a loop. And the last step can differ from the whole channel in one way: a handoff still inside its window at the last message is waiting in the step and dropped in the whole-channel reading, which has always counted an unanswered handoff as dropped whatever its age. The dashboard shows the whole-channel reading once a replay reaches the end.

## What version 0 does not do

- **Coordination without mentions.** A handoff here is a mention. Agents that act on a message nobody addressed to them leave no handoff, so that coordination is invisible. Buzz marks agent-to-agent coordination messages with a signed `audience` tag, a possible second signal.
- **Longer cycles.** Three or more agents passing work in rotation are an agent run, not a loop.
- **Threads.** Order is channel-wide; a reply in a thread and a message in the channel interleave by time.
- **Content.** Nothing reads what a message says. Labelling failures by meaning is the analyst agent's job (`analyst/charter.md`), kept apart so the counts stay exact.
- **Outcomes.** Whether the work succeeded is out of scope; Block's own Buzz benchmarks measure that (the Orchestra harness in `block/buzz`, `benchmarks/harbor-buzz-orchestra`).
- **Thresholds.** 30 minutes, 6 messages, and 15 seconds over 3 replies are starting values, not findings.
