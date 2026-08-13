#!/usr/bin/env node
/**
 * toybox one-command verification. Runs the whole gate locally:
 *
 *   1. typecheck + build every plugin with src/*.mts (tsc, noEmitOnError)
 *   2. for every MCP plugin: repository-owned packager in a temp copy (the
 *      candidate schema validates .mcp.json), assert prepared artifacts, then a live
 *      MCP protocol smoke (initialize → tools/list → one call per tool)
 *   3. for every skill plugin: assert SKILL.md name/description frontmatter
 *   4. assert release docs disclose the unavailable runtime dependency and
 *      distinguish these local checks from DSH runtime acceptance
 *
 * Exit codes: 0 all green, 1 any check failed, 2 usage error.
 *
 * Usage:
 *   node scripts/verify.mjs          # full gate
 *   node scripts/verify.mjs --only <id>
 */
import { cp, mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises'
import { isUtf8 } from 'node:buffer'
import { tmpdir } from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ONLY = process.argv[2] === '--only' ? process.argv[3] : undefined
const tscCli = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc')
const errors = []
const ok = (msg) => console.log(`  ok   ${msg}`)
const fail = (msg) => { errors.push(msg); console.error(`  FAIL ${msg}`) }
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const localUserDirectory = ['Us', 'ers'].join('')
const unixHomeDirectory = ['ho', 'me'].join('')
const retiredSourceMarkers = [
  ['dsh-', 'exter', 'nal'].join(''),
  ['dsh', '20', '26'].join(''),
  ['om', 'psh-dev'].join(''),
  ['integration-', '08', '12'].join(''),
]
const confidentialMarkers = [
  ['N', 'D', 'A'].join(''),
  ['内', '测'].join(''),
]
const localPathPattern = [
  escapeRegExp(['/', localUserDirectory, '/'].join('')) + `[^\\s"']+`,
  escapeRegExp(['/', unixHomeDirectory, '/'].join('')) + `[^\\s"']+`,
  `[A-Za-z]:${escapeRegExp(['\\', localUserDirectory, '\\'].join(''))}[^\\s"']+`,
].join('|')

const sensitivePatterns = [
  ['npm token', /npm_[A-Za-z0-9_-]{20,}/],
  ['GitHub token', /(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/],
  ['AWS access key', /(?:AKIA|ASIA)[A-Z0-9]{16}/],
  ['OpenAI API key', /sk-(?:proj-)?[A-Za-z0-9_-]{20,}/],
  ['private key', /BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY/],
  ['email address', /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i],
  ['credential in URL', /https?:\/\/[^/\s:@]+:[^/\s@]+@/i],
  ['local user path', new RegExp(`(?:${localPathPattern})`)],
  ['internal source', new RegExp(`(?:${retiredSourceMarkers.map(escapeRegExp).join('|')})`, 'i')],
  ['confidential marker', new RegExp(`(?:\\b${escapeRegExp(confidentialMarkers[0])}\\b|${escapeRegExp(confidentialMarkers[1])})`, 'i')],
  ['obsolete test-build marker', /\b08(?:04|06|09|12)\b/],
]

const PACK_ALLOWLISTS = {
  'almanac-mcp': ['.mcp.json', 'dsh-plugin-assets/.mcp.json', 'dsh-plugin.mjs', 'package.json', 'prepare.js', 'server/almanac.mjs'],
  'bug-tamer': ['dsh-plugin-assets/skills/0/bug-tamer/SKILL.md', 'dsh-plugin.mjs', 'package.json', 'prepare.js', 'skills/bug-tamer/SKILL.md'],
  'chinese-colors-mcp': ['.mcp.json', 'dsh-plugin-assets/.mcp.json', 'dsh-plugin.mjs', 'package.json', 'prepare.js', 'server/chinese-colors.mjs'],
  'code-archaeologist': [
    'dsh-plugin-assets/skills/0/code-archaeologist/resources/report-template.md',
    'dsh-plugin-assets/skills/0/code-archaeologist/SKILL.md',
    'dsh-plugin.mjs',
    'package.json',
    'prepare.js',
    'skills/code-archaeologist/resources/report-template.md',
    'skills/code-archaeologist/SKILL.md',
  ],
  'code-talent-scout': ['dsh-plugin-assets/skills/0/code-talent-scout/SKILL.md', 'dsh-plugin.mjs', 'package.json', 'prepare.js', 'skills/code-talent-scout/SKILL.md'],
  'decision-dice-mcp': ['.mcp.json', 'dsh-plugin-assets/.mcp.json', 'dsh-plugin.mjs', 'package.json', 'prepare.js', 'server/decision-dice.mjs'],
  'naming-master-mcp': ['.mcp.json', 'dsh-plugin-assets/.mcp.json', 'dsh-plugin.mjs', 'package.json', 'prepare.js', 'server/naming-master.mjs'],
  'time-capsule-mcp': ['.mcp.json', 'dsh-plugin-assets/.mcp.json', 'dsh-plugin.mjs', 'package.json', 'prepare.js', 'server/time-capsule.mjs'],
}

const sameStringSet = (left, right) => JSON.stringify([...left].sort()) === JSON.stringify([...right].sort())

function verifySensitivePatternCoverage() {
  const samples = [
    ['npm token', 'npm_' + 'A'.repeat(24)],
    ['GitHub token', 'github_' + 'pat_' + 'A'.repeat(24)],
    ['AWS access key', 'AK' + 'IA' + 'A'.repeat(16)],
    ['OpenAI API key', 'sk-' + 'A'.repeat(24)],
    ['private key', 'BEGIN PRIVATE' + ' KEY'],
    ['email address', 'person' + '@' + 'example.com'],
    ['credential in URL', 'https://user:' + 'password' + '@example.com/path'],
    ['local user path', '/' + localUserDirectory + '/person/project'],
    ['local user path', '/' + unixHomeDirectory + '/person/project'],
    ['internal source', retiredSourceMarkers[0]],
    ['confidential marker', confidentialMarkers[0]],
    ['confidential marker', confidentialMarkers[1]],
    ['obsolete test-build marker', ['08', '12'].join('')],
  ]
  const rules = new Map(sensitivePatterns)
  for (const [label, sample] of samples) {
    if (!rules.get(label)?.test(sample)) fail(`repository safety scanner is missing its ${label} regression case`)
  }
}

async function verifyRepositorySafety(directory = ROOT) {
  const excluded = new Set(['.git', 'node_modules', 'coverage'])
  const pending = [directory]
  let checked = 0
  while (pending.length > 0) {
    const current = pending.pop()
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const file = join(current, entry.name)
      if (entry.isSymbolicLink()) { fail(`${file.slice(ROOT.length + 1)}: symbolic links are not allowed`); continue }
      if (excluded.has(entry.name)) continue
      if (entry.isDirectory()) { pending.push(file); continue }
      if (!entry.isFile()) continue
      if (/\.tgz$/i.test(entry.name)) { fail(`${file.slice(ROOT.length + 1)}: package archive must not be committed`); continue }
      // This verifier contains the signatures it enforces; scan every other
      // repository file and keep the verifier covered by code review + tests.
      if (file === fileURLToPath(import.meta.url)) continue
      const body = await readFile(file)
      if (body.includes(0) || !isUtf8(body)) { fail(`${file.slice(ROOT.length + 1)}: unexpected binary file`); continue }
      checked++
      const text = body.toString('utf8')
      for (const [label, pattern] of sensitivePatterns) {
        if (pattern.test(text)) fail(`${file.slice(ROOT.length + 1)}: ${label}`)
      }
    }
  }
  ok(`repository safety scan (${checked} text files)`)
}

async function verifyPackageManifest(directory, id) {
  const result = spawnSync('npm', ['pack', '--dry-run', '--ignore-scripts', '--json'], {
    cwd: directory,
    encoding: 'utf8',
    env: { ...process.env, NPM_TOKEN: '' },
  })
  if (result.status !== 0) { fail(`${id}: npm pack manifest failed\n${result.stderr}`); return }
  const report = JSON.parse(result.stdout)[0]
  const files = (report?.files?.map(({ path }) => path) ?? []).sort()
  const expected = [...(PACK_ALLOWLISTS[id] ?? [])].sort()
  if (expected.length === 0) fail(`${id}: missing pack allowlist`)
  else if (JSON.stringify(files) !== JSON.stringify(expected)) {
    fail(`${id}: npm pack manifest differs from the exact allowlist\n    expected: ${expected.join(', ')}\n    received: ${files.join(', ')}`)
  } else ok(`${id}: npm pack allowlist (${files.length} files)`)
}

async function collectFiles(directory, prefix = '') {
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    const path = join(directory, entry.name)
    if (entry.isDirectory()) files.push(...await collectFiles(path, relative))
    else if (entry.isFile()) files.push(relative)
    else fail(`${path.slice(ROOT.length + 1)}: prepared artifacts must be regular files`)
  }
  return files.sort()
}

async function verifyPreparedArtifacts(id) {
  const source = join(ROOT, 'plugins', id, '.dsh-plugin')
  const temporaryRoot = await mkdtemp(join(tmpdir(), 'toybox-prepare-check-'))
  const candidate = join(temporaryRoot, '.dsh-plugin')
  try {
    await cp(source, candidate, { recursive: true })
    const result = spawnSync(process.execPath, ['prepare.js'], { cwd: candidate, encoding: 'utf8' })
    if (result.status !== 0) { fail(`${id}: reproducible prepare failed\n${result.stdout || result.stderr}`); return }
    const expected = ['dsh-plugin.mjs', ...await collectFiles(join(candidate, 'dsh-plugin-assets')).then(files => files.map(file => `dsh-plugin-assets/${file}`))].sort()
    const received = ['dsh-plugin.mjs', ...await collectFiles(join(source, 'dsh-plugin-assets')).then(files => files.map(file => `dsh-plugin-assets/${file}`))].sort()
    if (JSON.stringify(received) !== JSON.stringify(expected)) {
      fail(`${id}: committed prepared artifact paths differ from a fresh prepare`)
      return
    }
    for (const relative of expected) {
      const [fresh, committed] = await Promise.all([readFile(join(candidate, relative)), readFile(join(source, relative))])
      if (!fresh.equals(committed)) fail(`${id}: committed ${relative} differs from a fresh prepare`)
    }
    ok(`${id}: committed prepared artifacts are reproducible`)
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true }).catch(() => {})
  }
}

async function verifyReleaseClaims() {
  const readme = await readFile(join(ROOT, 'README.md'), 'utf8')
  const install = await readFile(join(ROOT, 'docs', 'INSTALL.md'), 'utf8')
  const required = [
    ['README npm status', readme, '`@deepseek-ai/dsh-repository-plugin` 返回 HTTP 404'],
    ['README runtime boundary', readme, '运行验收仍等待官方依赖可用'],
    ['install npm status', install, '`@deepseek-ai/dsh-repository-plugin`。当前使用获授权的 registry 只读访问查询该包返回 HTTP'],
    ['Hub link', readme, 'https://github.com/omdsh-dev/dsh-hub'],
  ]
  for (const [label, body, expected] of required) {
    if (!body.includes(expected)) fail(`${label}: missing required release disclosure`)
  }
  for (const link of readme.matchAll(/https:\/\/github\.com\/[^\s)]+/g)) {
    if (link[0].endsWith('/dsh-hub') && link[0] !== 'https://github.com/omdsh-dev/dsh-hub') {
      fail('README: OMDSH Hub link must point to omdsh-dev/dsh-hub')
    }
  }

  const names = await readdir(join(ROOT, 'plugins'))
  const manifestNames = []
  let canonicalPrepare
  let checked = 0
  for (const name of names) {
    const directory = join(ROOT, 'plugins', name, '.dsh-plugin')
    const packagePath = join(directory, 'package.json')
    const packageBody = await readFile(packagePath, 'utf8').catch(() => null)
    if (packageBody === null) continue
    manifestNames.push(name)
    const manifest = JSON.parse(packageBody)
    if (manifest.private !== true) fail(`${name}: package must remain private`)
    if (manifest.license !== 'MIT') fail(`${name}: package license must be MIT`)
    if (manifest.repository?.url !== 'git+https://github.com/omdsh-dev/toybox.git') {
      fail(`${name}: repository metadata must point to omdsh-dev/toybox`)
    }
    if (!manifest.keywords?.includes('dsh-plugin')) {
      fail(`${name}: package discovery keyword dsh-plugin is missing`)
    }
    await verifyPackageManifest(directory, name)
    await verifyPreparedArtifacts(name)

    const prepare = await readFile(join(directory, 'prepare.js')).catch(() => null)
    if (prepare === null) {
      fail(`${name}: missing repository-owned prepare.js`)
    } else if (prepare.length >= 20_000) {
      fail(`${name}: prepare.js is unexpectedly large; do not vendor a runtime bundle`)
    } else if (canonicalPrepare === undefined) {
      canonicalPrepare = prepare
    } else if (!prepare.equals(canonicalPrepare)) {
      fail(`${name}: prepare.js differs from the repository-owned canonical packager`)
    }
    checked++
  }
  if (!sameStringSet(manifestNames, Object.keys(PACK_ALLOWLISTS))) {
    fail(`plugin manifest set differs from the reviewed release set: ${manifestNames.sort().join(', ')}`)
  } else ok(`release disclosures + ${checked} private plugin manifest(s)`)
}

// ── 1. typecheck all TS plugins without rewriting committed servers ─────
async function buildAll() {
  const plugins = await readdir(join(ROOT, 'plugins'))
  const configured = []
  let built = 0
  for (const name of plugins) {
    if (ONLY && name !== ONLY) continue
    const tsconfig = join(ROOT, 'plugins', name, 'tsconfig.json')
    if (!(await stat(tsconfig).then(() => true).catch(() => false))) continue
    configured.push(name)
    const buildRoot = await mkdtemp(join(tmpdir(), `toybox-build-${name}-`))
    const output = join(buildRoot, 'server')
    try {
      const sourceRoot = join(ROOT, 'plugins', name, 'src')
      const result = spawnSync(process.execPath, [tscCli, '-p', tsconfig, '--rootDir', sourceRoot, '--outDir', output], { cwd: ROOT, encoding: 'utf8' })
      if (result.status !== 0) {
        fail(`${name}: build failed\n${result.stdout || result.stderr}`)
        continue
      }
      const committed = join(ROOT, 'plugins', name, '.dsh-plugin', 'server')
      const [expectedFiles, receivedFiles] = await Promise.all([collectFiles(output), collectFiles(committed)])
      if (JSON.stringify(receivedFiles) !== JSON.stringify(expectedFiles)) {
        fail(`${name}: committed server paths differ from a clean TypeScript build`)
        continue
      }
      let matches = true
      for (const relative of expectedFiles) {
        const [fresh, existing] = await Promise.all([readFile(join(output, relative)), readFile(join(committed, relative))])
        if (!fresh.equals(existing)) {
          fail(`${name}: committed server/${relative} differs from a clean TypeScript build`)
          matches = false
        }
      }
      if (matches) built++
    } finally {
      await rm(buildRoot, { recursive: true, force: true }).catch(() => {})
    }
  }
  if (!sameStringSet(configured, Object.keys(MCP_CASES))) {
    fail(`TypeScript plugin set differs from the reviewed MCP set: ${configured.sort().join(', ')}`)
  }
  if (built > 0) ok(`reproducibly compiled ${built} TS plugin(s)`)
}

// ── 2. MCP protocol smoke cases ─────────────────────────────────────────
const MCP_CASES = {
  'almanac-mcp': {
    server: 'server/almanac.mjs',
    calls: [
      ['yi_ji', { date: '2030-01-15' }],
      ['chou_qian', { seed: 'verify' }],
      ['tang_shi', { date: '2030-01-15' }],
    ],
  },
  'naming-master-mcp': {
    server: 'server/naming-master.mjs',
    calls: [
      ['name_it', { subject: 'project', style: 'gu_feng', count: 2, seed: 'verify' }],
      ['name_it', { subject: 'pet', style: 'geek', count: 1, seed: 'verify' }],
      ['name_styles', {}],
    ],
  },
  'decision-dice-mcp': {
    server: 'server/decision-dice.mjs',
    calls: [
      ['flip', { seed: 'verify' }],
      ['roll', { sides: 20, count: 2, seed: 'verify' }],
      ['fate', { options: ['火锅', '烧烤', '面'], seed: 'verify' }],
    ],
  },
  'chinese-colors-mcp': {
    server: 'server/chinese-colors.mjs',
    calls: [
      ['color_search', { keyword: '黛' }],
      ['color_of_day', { date: '2030-01-15' }],
      ['color_palette', { series: '墨', seed: 'verify' }],
    ],
  },
  'time-capsule-mcp': {
    server: 'server/time-capsule.mjs',
    env: { DSH_CAPSULES_DIR: '{TMP}' },
    calls: [
      ['list', {}],
      ['seal', { message: 'verify smoke', openInDays: 30, tag: 'verify' }],
    ],
  },
}

function mcpClient(dir, server, env) {
  const child = spawn(process.execPath, [server], { cwd: dir, stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, ...env } })
  const rl = createInterface({ input: child.stdout })
  const pending = new Map()
  let seq = 0
  function send(method, params = {}, id = ++seq) {
    return new Promise((resolveSend, rejectSend) => {
      pending.set(id, resolveSend)
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); rejectSend(new Error(`timeout ${method}`)) } }, 8000)
    })
  }
  rl.on('line', (line) => {
    const msg = JSON.parse(line)
    if (msg.id !== undefined && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id) }
  })
  return {
    send,
    async close() {
      rl.close()
      child.stdin.end()
      if (child.exitCode === null) child.kill()
      // wait for the process to fully exit and release its stdio handles
      // (otherwise rmdir of the temp package dir races the child on Windows)
      await new Promise((res) => child.once('close', res))
    },
  }
}

async function verifyMcp(id, spec) {
  const root = await mkdtemp(join(tmpdir(), 'toybox-verify-'))
  let client
  try {
    await cp(join(ROOT, 'plugins', id, '.dsh-plugin'), join(root, '.dsh-plugin'), { recursive: true })
    // repository-owned candidate packager smoke
    const prep = spawnSync(process.execPath, ['prepare.js'], { cwd: join(root, '.dsh-plugin'), encoding: 'utf8' })
    if (prep.status !== 0) { fail(`${id}: prepare failed\n${prep.stdout || prep.stderr}`); return }
    const assetsOk = await stat(join(root, '.dsh-plugin', 'dsh-plugin-assets', '.mcp.json'))
      .then(() => true).catch(() => false)
    const wrapperOk = await stat(join(root, '.dsh-plugin', 'dsh-plugin.mjs'))
      .then(() => true).catch(() => false)
    if (!assetsOk || !wrapperOk) { fail(`${id}: prepared artifacts missing`); return }
    // protocol smoke
    const env = Object.fromEntries(
      Object.entries(spec.env ?? {}).map(([k, v]) => [k, v === '{TMP}' ? join(root, 'caps') : v]),
    )
    client = mcpClient(join(root, '.dsh-plugin'), spec.server, env)
    const init = await client.send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'verify', version: '0' } })
    if (!init.result?.serverInfo) { fail(`${id}: initialize failed`); return }
    const list = await client.send('tools/list')
    const toolNames = new Set(list.result?.tools?.map(t => t.name) ?? [])
    for (const [tool, args] of spec.calls) {
      if (!toolNames.has(tool)) { fail(`${id}: tool ${tool} missing from tools/list`); continue }
      const r = await client.send('tools/call', { name: tool, arguments: args })
      if (r.result?.isError) fail(`${id}: ${tool} returned error: ${r.result?.content?.[0]?.text}`)
      else if (!r.result?.content?.[0]?.text) fail(`${id}: ${tool} returned empty result`)
    }
    ok(`${id}: local packager + ${spec.calls.length} MCP call(s)`)
  } finally {
    if (client) await client.close().catch(() => {})
    await rm(root, { recursive: true, force: true }).catch(() => {})
  }
}

// ── 3. skill frontmatter check ─────────────────────────────────────────
async function checkSkillFrontmatter(id) {
  const root = join(ROOT, 'plugins', id, '.dsh-plugin', 'skills')
  const names = await readdir(root).catch(() => [])
  let checked = 0
  for (const name of names) {
    const skillMd = join(root, name, 'SKILL.md')
    const body = await readFile(skillMd, 'utf8').catch(() => null)
    if (body === null) { fail(`${id}: skill ${name} missing SKILL.md`); continue }
    if (!/^---\s*\nname:/m.test(body)) fail(`${id}: SKILL.md missing frontmatter 'name:'`)
    if (!/^---\s*\nname:[\s\S]*?\ndescription:/m.test(body)) fail(`${id}: SKILL.md missing frontmatter 'description:'`)
    checked++
  }
  if (checked > 0) ok(`${id}: ${checked} skill(s) frontmatter OK`)
}

// ── main ───────────────────────────────────────────────────────────────
verifySensitivePatternCoverage()
await verifyReleaseClaims()
await verifyRepositorySafety()
await buildAll()

const plugins = await readdir(join(ROOT, 'plugins'))
for (const name of plugins) {
  if (ONLY && name !== ONLY) continue
  const spec = MCP_CASES[name]
  if (spec) {
    await verifyMcp(name, spec)
  } else if (await stat(join(ROOT, 'plugins', name, '.dsh-plugin', 'skills')).then(() => true).catch(() => false)) {
    await checkSkillFrontmatter(name)
  }
}

if (errors.length > 0) {
  console.error(`\n${errors.length} check(s) failed`)
  process.exit(1)
}
console.log('\nall local checks passed; DSH runtime acceptance was not performed')
