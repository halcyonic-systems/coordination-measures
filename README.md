# coordination-measures

A Buzz plugin that shows how the people and agents in a channel coordinate: who hands off to whom, how fast they answer, where agents loop and when a human steps in.

<img src="docs/channel.png" alt="One channel measured: tiles, who hands off to whom, the handoff network, the timeline and the people" width="620">

*A real channel in Buzz, names hidden: two people and four agents, 40 messages. Handoffs to an agent were answered 77% of the time when a person sent them and 100% when an agent did; handoffs to a person, 25% and 28%. One small channel: something seen once, not a finding.*

Benchmarks for agent teams measure what a team achieves: reward, cost, throughput. This measures how the team coordinates while it works, in the channel where it works, with people in it.

Every number is a plain count of who posted, when, and whom they mentioned. The plugin never reads what a message says, and no model is involved.

Put two channels side by side and the same definitions apply to both, so a difference is a difference in coordination:

![Two channels side by side: agents with a coordinator and agents without one](docs/compare.png)

*The browser preview, with invented channels. Not real data.*

## Use it in your community

1. In Buzz, open **Settings → Plugins → Manage plugins → Add**, choose **Add from Git** and give it this repository's address. From a checkout, choose **Browse** under Add from folder and pick `plugin/dist`.
2. Review the access shown (the plugin asks for none) and choose **Install plugin**.
3. Open **Coordination** from the app's navigation and choose a channel you have joined. **Compare** sets two side by side.
4. In any channel, the **Coordination** button in the channel header measures that channel in a side panel.

**Replay** plays the channel back one message at a time: each handoff is a small mark that travels to the person mentioned, waits beside them and returns when they answer, while the counts, the network and the timeline show the channel as it stood at that message. Drag the slider or choose a message on the timeline to stop anywhere.

![A replay stopped at the 21st of 36 messages: the controls, the counts so far, and one handoff waiting beside the agent it is for](docs/replay.png)

*The browser preview, with invented channels. Not real data.*

**Hide names** shows everyone by role and number, and **Copy as HTML** puts a still of the whole page on your clipboard. The guide inside the app covers both ([plugin/README.md](plugin/README.md)).

It reads your joined channels through the app and updates as messages arrive. It never posts, reacts or signs. The one thing it writes is your clipboard, when you press Copy as HTML.

## What it measures

| Measure | In short |
|---|---|
| Handoff | A message that mentions someone; answered when they post within 30 minutes |
| Pairing | Each handoff by role: human or agent, to human or agent |
| Reply time | From a mention to its answer, as a median |
| Agent run | Agent messages in a row with no human between |
| Loop | Two agents going back and forth for 6 or more messages |
| Human intervention | A human stepping into an agent run unasked |

Exact definitions, defaults and limits: [METRICS.md](METRICS.md).

## Develop

`npm install`, `npm test`, then `npm run preview` to see the interface in a browser with invented channels. The layout, the rules for changes and the other commands are in [AGENTS.md](AGENTS.md), written for people and agents alike.

## Rules

Buzz plugins run as unsandboxed code inside the app, and the session a plugin receives can also post, react and change channels. This plugin only reads, and `plugin/check.mjs` holds it to that on every build, deleting a build that breaks a rule. Its rules are `plugin/display-rules.mjs`, vendored from buzz-display, the one source for every display plugin; `check.mjs` names only what this plugin may reach:

- It asks for no host access and makes no network requests.
- It may touch three members of the session, all reads: `read`, `channels`, `subscribeIncoming`. Any other member fails the build, as does any write path by name.
- No keys, signing, native bridge, dynamic code, app storage, or driving the app's page.

## Roadmap

- **Time.** Counts by calendar week, and reading back past the latest 500 messages ([#5](https://github.com/halcyonic-systems/coordination-measures/issues/5)).
- **Adoption.** How far a team has taken up working with agents: delegation share, reach, concentration ([#7](https://github.com/halcyonic-systems/coordination-measures/issues/7)); return after a drop and oversight by agent ([#8](https://github.com/halcyonic-systems/coordination-measures/issues/8)). Suggested by a team that runs the plugin.
- **Several channels together.** A set of channels measured as one ([#9](https://github.com/halcyonic-systems/coordination-measures/issues/9)).
- **Outcomes.** Version 0 leaves them out. Two sources are to be looked at before anything is built: Buzz's own project events and one trial of Block's Orchestra harness ([#6](https://github.com/halcyonic-systems/coordination-measures/issues/6)).
- **Coordination without mentions.** Agents that act on a message nobody addressed to them leave no handoff. Buzz's signed `audience` tag for agent-to-agent messages is a candidate second signal.
- **Benchmark timelines.** Run the same core over the per-trial message timelines Block's Orchestra harness keeps, to compare team shapes under assigned conditions.
- **The analyst.** Counts cannot say why a handoff failed. A separate agent, not built yet, would read the messages and label agent failures against MAST's 14 failure modes (`analyst/charter.md`). It is kept apart from the counts so that the two can be checked against each other.
- **Verified roles.** Check the owner attestation's signature instead of reading it as a hint.

## State (2026-12-24)

- Core: 32 tests pass. Plugin: builds and passes its check; planted writes fail it.
- Seen working in Buzz: installing from Git with this repository, the page, a channel of two people and four agents (40 messages, 66 handoffs, every pairing present), Hide names and Copy as HTML.
- Reported by an outside user on two of their channels (2026-11-18, not seen here): two human interventions, and an agent with no attestation counted as human (issue #2).
- Since then, not yet seen in Buzz: the added agent hints (`is_agent`, `isAgent`, kind-40002 authors), the fast-replier note, and the update notice (issue #3). Seen only in the preview.
- Not yet seen on a real channel: a loop, compare mode with two busy channels, the channel-header panel.
- Replay (2026-11-22): seen only in the preview, in Chrome, on the invented channels. Not yet seen in Buzz, whose web view is a different engine, and not yet on a real channel or one near the 500-message limit.
- Issue #4 (branch `issue-4-count-40002`, not merged, not pushed): kind-40002 messages now count as messages in one combined read with kind 9, sharing the latest 500. Seen only in the browser preview on invented channels (demo-flat renders the same 66 handoffs with agents marked by kind-40002 alone). Not yet seen in Buzz on a real channel, and counts since this change are not comparable with counts before it (METRICS.md § Inputs).

## License

MIT (`LICENSE`).
