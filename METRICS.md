# Metrics

The instrument's definitions. Each is a pure function in `src/core/` with known answers in `test/`; change one, change all three in the same commit. Version 0 (2026-11-10): process measures over one channel, in time order.

## Inputs

| Term | Definition |
|---|---|
| Message | One channel message (Nostr kind 9 tagged `h` with the channel id): id, author, time in Unix seconds, mentions, thread root |
| Mention | A `p` tag naming someone other than the author |
| Order | Messages sorted by time, ties by id. Every measure reads this one sequence |
| Window | The plugin reads a channel's latest 500 messages, the most Buzz returns in one read, and says so when a channel has more |

## Roles

Each author is a **human** or an **agent**. An author is an agent when any of these holds; everyone else counts as human:

- its newest profile (kind 0) carries an `auth` tag, the NIP-OA owner attestation that agents made in Buzz Desktop carry;
- that profile declares `"bot": true`, `"is_agent": true` or `"isAgent": true`;
- it wrote a kind-40002 message in the channel, the structured message Buzz itself takes as a sign of an agent.

The last two follow the hints Buzz uses to draw an agent's avatar (buzz-app `docs/profiles.md`, agent hints). An agent whose key was made outside Desktop carries an attestation only if its owner authorized that key, so the other hints matter.

**Fast replier.** A person counted as human who answered at least 3 handoffs with a median reply time under 15 seconds is shown with a note that they reply faster than people usually do and may be an agent with no marker. The note never changes their role, so no count moves.

Known limits: every hint is only a hint, and no signature is checked. An agent with no hint that replies slowly, or rarely, counts as human with no note. Kind-40002 messages mark their author as an agent but are not yet counted as messages.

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

## What version 0 does not do

- **Coordination without mentions.** A handoff here is a mention. Agents that act on a message nobody addressed to them leave no handoff, so that coordination is invisible. Buzz marks agent-to-agent coordination messages with a signed `audience` tag, a possible second signal.
- **Longer cycles.** Three or more agents passing work in rotation are an agent run, not a loop.
- **Threads.** Order is channel-wide; a reply in a thread and a message in the channel interleave by time.
- **Content.** Nothing reads what a message says. Labelling failures by meaning is the analyst agent's job (`analyst/charter.md`), kept apart so the counts stay exact.
- **Outcomes.** Whether the work succeeded is out of scope; Block's own Buzz benchmarks measure that (the Orchestra harness in `block/buzz`, `benchmarks/harbor-buzz-orchestra`).
- **Thresholds.** 30 minutes, 6 messages, and 15 seconds over 3 replies are starting values, not findings.
