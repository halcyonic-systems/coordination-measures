// The rules every Buzz display plugin is held to, in one place (vault AGENTS.md § Data, the plugin
// bullets). One source: tools/buzz-display. Each repo carries a vendored copy next to its check.mjs,
// with display-rules.vendored.json recording where it came from; never edit a copy by hand.
//
// A display plugin is unsandboxed code inside the app, so it only shows and links. What one plugin may
// reach beyond that is its `allow`, written in its own check.mjs:
//   id              the manifest id, fixed so Update keeps working
//   services        services beyond react and pages it may inject (host, panels, relay, ...)
//   commands        host commands, each matched exactly: { id, program, args: [string | RegExp], pinned }
//   networkOrigins  bare https origins it may read through ctx.host.request
//   sessionReads    relay session members it may read (needs the relay service); never a write path
//   agentTool       one read-only tool for agents: { name, command, public: why its output is public }
//   bannedWords     extra words that must never appear (the repo's own secret names)
//   composer        the one composer call it may use to put text in the message box, on the person's
//                   click, for them to send themselves (AGENTS.md § Data, 2026-11-16): 'insertText'
//   updates         true if the manifest may carry `updates` (Buzz then swaps code in one click)
// Everything not allowed is refused. checkDisplayPlugin returns every broken rule; runCheck exits 1.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

const BASE_SERVICES = ['react', 'pages']
// Services only a named grant opens: agents through agentTool, relay through sessionReads.
const GATED = { agents: 'agentTool', relay: 'sessionReads' }
const NEVER_SERVICES = ['decisions', 'browser']
const READ_RPC = ['eth_call', 'eth_blockNumber', 'eth_getBalance', 'eth_getLogs', 'eth_getBlockByNumber', 'eth_chainId']
// The write and privileged paths of the relay session (buzz-app src/features/relay/session.ts, 2026-11-10).
const SESSION_WRITES = /\.(outbox|channelWrites|channelCreation|channelLifecycle|channelDetails|channelKit|directMessages|memberAdministration|memberAdditions|publishAgentPresence|configArtifactWriter|authorizeAgentLog|authorizeGit|feedbackUpload|agentMemories|sidebarPreferences|soloPreferences|readRemote|snapshotRead)\b/

const word = (...parts) => parts.join('') // so this file does not itself contain the words it bans

export function checkDisplayPlugin(manifest, code, allow = {}, name = 'manifest') {
  const broken = []
  const fail = (rule) => broken.push(rule)
  const commands = allow.commands ?? []
  const origins = allow.networkOrigins ?? []
  const tool = allow.agentTool

  // The allow itself.
  for (const s of allow.services ?? []) {
    if (GATED[s]) fail(`allow: service "${s}" comes only with ${GATED[s]}`)
    if (NEVER_SERVICES.includes(s)) fail(`allow: service "${s}" is never allowed in a display plugin`)
  }
  if (allow.composer !== undefined && allow.composer !== 'insertText') fail(`allow: composer "${allow.composer}" is not a known composer call`)
  if (allow.composer && !(allow.services ?? []).includes('conversation')) fail('allow: composer needs the conversation service')
  if (tool) {
    if (!/^[a-z][a-z0-9_]{0,63}$/.test(tool.name ?? '')) fail(`allow: agent tool "${tool.name}" needs a lowercase name of letters, digits and underscores`)
    if (!commands.some((c) => c.id === tool.command)) fail(`allow: agent tool "${tool.name}" must read one of the plugin's own commands`)
    if (typeof tool.public !== 'string' || tool.public.trim().length < 10) fail(`allow: agent tool "${tool.name}" must say why its command's output is public`)
  }

  // Manifest.
  const bytes = Buffer.byteLength(manifest.description ?? '', 'utf8')
  if (bytes < 1 || bytes > 280) fail(`${name}: description is ${bytes} bytes; Buzz requires 1 to 280`)
  const keys = ['id', 'name', 'apiVersion', 'description', 'host', 'discovery', 'minBuzzVersion', ...(allow.updates ? ['updates'] : [])]
  for (const k of Object.keys(manifest)) if (!keys.includes(k)) fail(`${name}: key "${k}" is not allowed${k === 'updates' ? ' (with it, Buzz swaps the code in one click)' : ''}`)
  if (allow.id && manifest.id !== allow.id) fail(`${name}: id must stay ${allow.id}, so Update keeps working`)
  for (const k of Object.keys(manifest.host ?? {})) {
    if (k === 'commands' && commands.length) continue
    if (k === 'networkOrigins' && origins.length) continue
    fail(`${name}: host.${k} is declared and not allowed`)
  }
  const declared = manifest.host?.commands ?? []
  if (declared.length > commands.length) fail(`${name}: ${declared.length} commands declared, at most ${commands.length} allowed`)
  for (const c of declared) {
    const spec = commands.find((s) => s.id === c.id)
    if (!spec) { fail(`${name}: command "${c.id}" is not allowed`); continue }
    const a = c.args ?? []
    const argsOk = a.length === spec.args.length && spec.args.every((x, i) => (x instanceof RegExp ? x.test(a[i]) : x === a[i]))
    if (c.program !== spec.program || !argsOk) fail(`${name}: command "${c.id}" must be exactly ${spec.program} ${spec.args.map(String).join(' ')}`)
    if (c.maxInputBytes !== undefined) fail(`${name}: command "${c.id}" must take no input`)
    if (spec.pinned && (!/^\//.test(c.artifact?.path ?? '') || !/^[0-9a-f]{64}$/.test(c.artifact?.sha256 ?? ''))) fail(`${name}: command "${c.id}" must name its program by full path and SHA-256`)
  }
  for (const o of manifest.host?.networkOrigins ?? []) {
    if (!origins.includes(o)) fail(`${name}: network origin ${o} is not on the allowed list`)
    if (!/^https:\/\/[a-z0-9.-]+$/.test(o)) fail(`${name}: network origin ${o} must be bare https: no port, path or wildcard`)
  }

  // Services.
  const services = [...BASE_SERVICES, ...(allow.services ?? []).filter((s) => !GATED[s]), ...(tool ? ['agents'] : []), ...(allow.sessionReads ? ['relay'] : [])]
  const inject = /export\s*(?:const|let|var)\s+inject\s*=\s*\[([^\]]*)\]/.exec(code) ?? /\binject\s*=\s*\[([^\]]*)\]/.exec(code)
  if (!inject) fail('no inject list found in plugin.js')
  else for (const s of inject[1].match(/["'`]([^"'`]+)["'`]/g)?.map((q) => q.slice(1, -1)) ?? []) if (!services.includes(s)) fail(`inject "${s}" is not allowed`)
  if (/\breflect\s*\.\s*get\s*\(\s*["'`](relay|agents|host|decisions|browser|conversation)["'`]/.test(code)) fail('plugin.js reaches a service through ctx.reflect.get')

  // The host: runCommand for declared commands, request for declared origins, nothing else.
  const hostMembers = [...(commands.length ? ['runCommand'] : []), ...(origins.length ? ['request'] : [])]
  if (services.includes('host')) for (const m of code.matchAll(/\bhost\s*\.\s*([A-Za-z]+)\s*\(/g)) if (!hostMembers.includes(m[1])) fail(`host.${m[1]} is used; allowed: ${hostMembers.join(', ') || 'nothing'}`)
  for (const m of code.matchAll(/\brunCommand\s*\(([^)]*)\)/g)) {
    const id = /^\s*["'`]([^"'`]+)["'`]\s*$/.exec(m[1])?.[1]
    if (!commands.some((c) => c.id === id)) fail(`runCommand(${m[1].trim()}) is used; only a declared command id, written out, is allowed`)
  }
  if (!origins.length && /\.request\s*\(/.test(code)) fail('plugin.js makes host requests without an allowed origin')

  // The relay session: reads by name, never a write path.
  const reads = allow.sessionReads ?? []
  for (const m of code.matchAll(/\bsession\??\.([A-Za-z_$][\w$]*)/g)) if (!reads.includes(m[1])) fail(`plugin.js uses session.${m[1]}; ${reads.length ? `only ${reads.join(', ')} are allowed` : 'no relay session is allowed'}`)

  // The agent tool: one, named, no input, and its call never takes the agent's Buzz client.
  // Buzz's agents service is reachable only when injected (reflect is refused above), so its members are
  // checked only then; a plugin's own list named `agents` is not the service.
  const injected = (inject?.[1].match(/["'`]([^"'`]+)["'`]/g) ?? []).map((q) => q.slice(1, -1))
  if (injected.includes('agents')) for (const m of code.matchAll(/\bagents\s*\.\s*([A-Za-z]+)/g)) if (m[1] !== 'addTool' || !tool) fail(`agents.${m[1]} is used; ${tool ? 'only agents.addTool is allowed' : 'this plugin is allowed no agent tool'}`)
  const adds = (code.match(/\baddTool\s*\(/g) ?? []).length
  if (tool) {
    if (adds !== 1) fail(`exactly one agents.addTool call is allowed, found ${adds}`)
    if (!new RegExp(`\\bname\\s*:\\s*["'\`]${tool.name}["'\`]`).test(code)) fail(`the tool must be registered as "${tool.name}"`)
    if (!/inputSchema\s*:\s*\{\s*type\s*:\s*["']object["']\s*,?\s*(properties\s*:\s*\{\s*\}\s*,?\s*)?\}/.test(code)) fail('the tool must take no input: inputSchema { type: "object", properties: {} }')
    for (const m of code.matchAll(/\bcall\s*(?::\s*(?:async\s+)?(?:function\s*)?)?\(([^)]*)\)/g)) if (m[1].trim()) fail(`the tool's call takes (${m[1].trim()}); it must take nothing, so it never holds the agent's Buzz client`)
    if (/\bcall\s*:\s*(?:async\s+)?[A-Za-z_$][\w$]*\s*=>|\barguments\b/.test(code)) fail("the tool's call reaches its arguments; it must take nothing")
  } else if (adds) fail('agents.addTool is used, but this plugin is allowed no agent tool')

  // Eth RPC: read methods only.
  for (const m of code.matchAll(/\beth_[A-Za-z]+/g)) if (!READ_RPC.includes(m[0])) fail(`RPC method ${m[0]} is not read-only`)

  const keyWords = [word('nsec', '1'), 'privateKey', 'private_key', 'mnemonic', word('find-generic', '-password'), word('key', 'chain'), 'refresh_token', ...(allow.bannedWords ?? [])]
  const FORBIDDEN = [
    [/\bspawn\s*\(|\breadFile\b|\bresolveDirectory\b|\bserveMcp\b|\brequestBytes\b|\breadPage\b|\brequestOnce\b|\bupload\s*\(|\bsaveBytes\b|\bwebhookGateway\b/, 'host processes, files, MCP, uploads or webhooks'],
    [/\bfetch\s*\(|XMLHttpRequest|new\s+WebSocket|EventSource|sendBeacon/, 'network of its own'],
    [new RegExp(keyWords.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i'), 'anything key-shaped or a secret name'],
    [/eth_send|eth_sign|personal_sign|signTypedData|signMessage|signTransaction|wallet_/, 'signing or sending transactions'],
    [SESSION_WRITES, 'a write or privileged path of the relay session'],
    [/\.messages\.(send|reply|react|edit|delete)\b|\bpublish\s*\(|\.(send|reply|react|sign)\s*\(|\boutbox\b/, 'posting, replying, reacting or signing as the user'],
    ...(allow.composer === 'insertText' ? [] : [[/insertText/, 'the composer, which this plugin is not allowed']]),
    [/\beval\s*\(|new\s+Function\s*\(|\bimport\s*\(|^\s*import\s/m, 'dynamic code or imports'],
    [/__TAURI__|\binvoke\s*\(|identity_export|prepareRemoteAgentAuthorization|relay_sign/, "the app's native bridge or host signing"],
    [/execCommand|new\s+KeyboardEvent|new\s+InputEvent|\.dispatchEvent\s*\(/, "driving the app's own page"],
    [/<iframe|<script|\.src\s*=|new\s+Image\s*\(|document\.cookie|indexedDB|localStorage|sessionStorage|artifactStorage/, 'outside content or app storage'],
    [/\bctx\s*\.\s*(decisions|browser)\b/, 'a service a display plugin never uses'],
  ]
  for (const [pattern, what] of FORBIDDEN) {
    const m = pattern.exec(code)
    if (m) fail(`plugin.js contains ${what} ("${m[0].trim()}")`)
  }
  return [...new Set(broken)]
}

// The vendored copy's own hash against its record, so a hand edit is caught.
export function vendoredState(here = import.meta.url) {
  const record = new URL('./display-rules.vendored.json', here)
  if (!existsSync(record)) return { from: 'source' }
  const r = JSON.parse(readFileSync(record, 'utf8'))
  const now = createHash('sha256').update(readFileSync(new URL('./display-rules.mjs', here))).digest('hex')
  return { from: r.commit, edited: now !== r.sha256 }
}

// Checks a built plugin folder (manifest.json and plugin.js) and exits 1 naming every broken rule.
export function runCheck(dir, allow) {
  dir = dir.replace(/\/?$/, '/')
  const manifest = JSON.parse(readFileSync(`${dir}manifest.json`, 'utf8'))
  const code = readFileSync(`${dir}plugin.js`, 'utf8')
  const broken = checkDisplayPlugin(manifest, code, allow, 'manifest.json')
  const v = vendoredState()
  if (v.edited) broken.push('display-rules.mjs was edited by hand; fix it in buzz-display and vendor it again')
  if (broken.length) {
    console.error(`plugin check failed (${manifest.id ?? dir}):\n- ${broken.join('\n- ')}`)
    process.exit(1)
  }
  console.log(`plugin check passed: ${manifest.id}, ${code.length} bytes, ${summary(allow)}; rules from buzz-display ${String(v.from).slice(0, 12)}`)
}

export function summary(allow) {
  const parts = []
  if (allow.commands?.length) parts.push(`commands: ${allow.commands.map((c) => c.id).join(', ')}`)
  if (allow.networkOrigins?.length) parts.push(`network reads: ${allow.networkOrigins.length} origins`)
  if (allow.sessionReads) parts.push(`session reads: ${allow.sessionReads.join(', ')}`)
  if (allow.agentTool) parts.push(`agent tool: ${allow.agentTool.name}`)
  return parts.join('; ') || 'no host access'
}
