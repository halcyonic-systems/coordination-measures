// The plugin rules, enforced on the built artifact (README § Rules). Plugins run as unsandboxed code
// inside Buzz. This one may read channel events through the relay session and nothing else: no host
// grants, no network, no writes. The relay session also carries many write paths (posting, reacting,
// channel and member changes), so only the session's read members are allowed, by name (rule set
// 2026-11-10). The shared rules are display-rules.mjs, vendored from buzz-display; this file says
// only what this plugin may reach. Exit 1 names every broken rule.
import { runCheck } from './display-rules.mjs'

runCheck(process.argv[2] ?? new URL('./dist/', import.meta.url).pathname, {
  id: 'halcyonic.coordination',
  services: ['panels'],
  sessionReads: ['read', 'channels', 'subscribeIncoming'], // plugin/src/read.ts names them
  updates: true, // public, installed from Git
})
