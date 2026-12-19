#!/usr/bin/env node
/** DSH 0.3.0-rc.4 source gate: deterministic build, exact package surface, MCP 2026-07-28
 * process isolation/restart, and non-executing Skill inspection. */
import { createHash } from 'node:crypto'
import { isUtf8 } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { build } from 'esbuild'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ONLY = process.argv[2] === '--only' ? process.argv[3] : undefined
const MCP_PROTOCOL = '2026-07-28'
const MCP_SCHEMA = 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json'
const errors = []
const pass = (message) => console.log(`  ok   ${message}`)
const fail = (message) => { errors.push(message); console.error(`  FAIL ${message}`) }

const MCP_CASES = {
  'almanac-mcp': { file: 'almanac.mjs', calls: [['yi_ji', { date: '2030-01-15' }], ['chou_qian', { seed: 'verify' }], ['tang_shi', { date: '2030-01-15' }]] },
  'chinese-colors-mcp': { file: 'chinese-colors.mjs', calls: [['color_search', { keyword: '黛' }], ['color_of_day', { date: '2030-01-15' }], ['color_palette', { series: '墨', seed: 'verify' }]] },
  'decision-dice-mcp': { file: 'decision-dice.mjs', calls: [['flip', { seed: 'verify' }], ['roll', { sides: 20, count: 2, seed: 'verify' }], ['fate', { options: ['火锅', '烧烤', '面'], seed: 'verify' }]] },
  'naming-master-mcp': { file: 'naming-master.mjs', calls: [['name_styles', {}], ['name_it', { subject: 'project', style: 'gu_feng', count: 2, seed: 'verify' }]] },
  'time-capsule-mcp': { file: 'time-capsule.mjs', calls: [['list', {}], ['seal', { message: 'verify smoke', openInDays: 30, tag: 'verify' }]] },
}

const SKILLS = {
  'bug-tamer': 'skills/bug-tamer/SKILL.md',
  'code-archaeologist': 'skills/code-archaeologist/SKILL.md',
  'code-talent-scout': 'skills/code-talent-scout/SKILL.md',
}

async function exists(path) { return stat(path).then(() => true).catch(() => false) }
async function filesUnder(root, prefix = '') {
  const files = []
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name)
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isSymbolicLink()) fail(`${relative}: symlinks are not allowed`)
    else if (entry.isDirectory()) files.push(...await filesUnder(path, relative))
    else if (entry.isFile()) files.push(relative)
  }
  return files.sort()
}

async function verifySafety() {
  const signatures = [
    ['token', /(?:npm_|gh[pousr]_|github_pat_|sk-(?:proj-)?)[A-Za-z0-9_-]{20,}/],
    ['private key', /BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY/],
    ['credential URL', /https?:\/\/[^/\s:@]+:[^/\s@]+@/],
    ['retired source', /(?:dsh-external|ompsh-dev|dsh2026)/i],
    ['local path', /\/(?:Users|home)\/[^\s"']+/],
  ]
  let checked = 0
  const pending = [ROOT]
  while (pending.length) {
    const directory = pending.pop()
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (['.git', 'node_modules', 'coverage'].includes(entry.name)) continue
      const path = join(directory, entry.name)
      if (entry.isDirectory()) pending.push(path)
      else if (entry.isSymbolicLink()) fail(`${path.slice(ROOT.length + 1)}: symlink`)
      else if (entry.isFile()) {
        const body = await readFile(path)
        if (!isUtf8(body) || body.includes(0)) { fail(`${path.slice(ROOT.length + 1)}: binary file`); continue }
        checked++
        if (path.endsWith('scripts/verify.mjs')) continue
        const text = body.toString('utf8')
        for (const [label, pattern] of signatures) if (pattern.test(text)) fail(`${path.slice(ROOT.length + 1)}: ${label}`)
      }
    }
  }
  pass(`repository safety scan (${checked} text files)`)
}

async function verifyPack(id, root, manifest) {
  const report = spawnSync('npm', ['pack', '--dry-run', '--ignore-scripts', '--json'], { cwd: root, encoding: 'utf8', env: { ...process.env, NPM_TOKEN: '' } })
  if (report.status !== 0) return fail(`${id}: npm pack failed: ${report.stderr}`)
  const packed = JSON.parse(report.stdout)[0]?.files?.map(item => item.path).sort() || []
  const expected = [...manifest.files].sort()
  if (JSON.stringify(packed) !== JSON.stringify(expected)) fail(`${id}: pack surface differs: ${packed.join(', ')}`)
  else pass(`${id}: exact pack surface (${packed.length} files)`)
}

async function verifyManifest(id, root) {
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  const declaration = manifest.dshWorkshop
  if (manifest.version !== '0.1.0-rc.2' || manifest.private !== true || manifest.license !== 'MIT') fail(`${id}: release identity mismatch`)
  if (manifest.scripts || manifest.dsh) fail(`${id}: lifecycle scripts and legacy dsh wrappers are forbidden`)
  if (!manifest.keywords?.includes('dsh-plugin')) fail(`${id}: dsh-plugin keyword missing`)
  if (declaration?.schema !== 'omdsh-workshop-package/v1' || declaration?.type !== 'plugin') fail(`${id}: Workshop declaration missing`)
  if (declaration?.install?.touchesCurrentBeforeActivation !== false) fail(`${id}: candidate isolation not declared`)
  if (!['install', 'failureIsolation', 'hotReload', 'remove'].every(key => Object.hasOwn(declaration?.evidence || {}, key))) fail(`${id}: evidence slots incomplete`)
  await verifyPack(id, root, manifest)
  return manifest
}

async function verifyBuild(id, spec) {
  const temporary = await mkdtemp(join(tmpdir(), `toybox-build-${id}-`))
  try {
    const sourceRoot = join(ROOT, 'plugins', id, 'src')
    const sources = (await readdir(sourceRoot)).filter(name => name.endsWith('.mts'))
    if (sources.length !== 1) return fail(`${id}: expected one TypeScript entry point`)
    const output = join(temporary, spec.file)
    await build({ entryPoints: [join(sourceRoot, sources[0])], outfile: output, bundle: true, platform: 'node', format: 'esm', target: 'node22', charset: 'utf8', legalComments: 'none', minifyWhitespace: true, sourcemap: false, logLevel: 'silent' })
    await writeFile(output, (await readFile(output, 'utf8')).replace(/[ \t]+$/gm, ''))
    const committed = join(ROOT, 'plugins', id, '.dsh-plugin', 'server', spec.file)
    const [left, right] = await Promise.all([readFile(output), readFile(committed)])
    if (!left.equals(right)) fail(`${id}: committed server differs from a clean SDK bundle`)
    else pass(`${id}: reproducible official SDK bundle`)
  } finally { await rm(temporary, { recursive: true, force: true }) }
}

async function startMcp(id, spec, dataRoot) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(ROOT, 'plugins', id, '.dsh-plugin', 'server', spec.file)],
    cwd: dataRoot,
    env: { PATH: process.env.PATH || '/usr/bin:/bin', LANG: process.env.LANG || 'C.UTF-8', OMDSH_MCP_HARNESS: '1', OMDSH_MCP_DATA_DIR: join(dataRoot, 'data') },
    stderr: 'pipe',
  })
  const client = new Client({ name: 'toybox-verifier', version: '1.0.0' }, { versionNegotiation: { mode: { pin: MCP_PROTOCOL } } })
  await client.connect(transport)
  return { client, transport }
}

async function verifyMcp(id, spec, manifest) {
  const root = await mkdtemp(join(tmpdir(), `toybox-mcp-${id}-`))
  let active
  try {
    const serverManifest = JSON.parse(await readFile(join(ROOT, 'plugins', id, '.dsh-plugin', 'server.json'), 'utf8'))
    if (manifest.dshWorkshop.integration.protocol !== 'mcp' || manifest.dshWorkshop.integration.mcp.protocolVersions.join() !== MCP_PROTOCOL) fail(`${id}: current MCP protocol not declared`)
    if (serverManifest.$schema !== MCP_SCHEMA || serverManifest.name !== manifest.mcpName || serverManifest.version !== manifest.version) fail(`${id}: official server.json mismatch`)
    const restartRoot = join(root, 'restart')
    await mkdir(restartRoot)
    active = await startMcp(id, spec, restartRoot)
    if (active.client.getProtocolEra() !== 'modern' || !active.client.getDiscoverResult()) fail(`${id}: server/discover did not select modern MCP`)
    const listed = await active.client.listTools()
    const names = new Set(listed.tools.map(tool => tool.name))
    for (const [tool, args] of spec.calls) {
      if (!names.has(tool)) { fail(`${id}: tools/list missing ${tool}`); continue }
      const result = await active.client.callTool({ name: tool, arguments: args })
      const text = result.content?.find(item => item.type === 'text')?.text
      if (result.isError || !text) fail(`${id}: ${tool} returned no successful text result`)
      if (tool === manifest.dshWorkshop.capability.id && text !== manifest.dshWorkshop.capability.expected) fail(`${id}: declared capability result mismatch`)
    }
    if (!names.has('harness-fail')) fail(`${id}: failure-injection tool missing in Harness mode`)
    let failureObserved = false
    try { await active.client.callTool({ name: 'harness-fail', arguments: {} }) } catch { failureObserved = true }
    await new Promise(resolvePromise => setTimeout(resolvePromise, 80))
    await active.client.close().catch(() => {})
    active = null
    if (!failureObserved) fail(`${id}: isolated failure was not observed`)
    active = await startMcp(id, spec, root)
    const restarted = await active.client.callTool({ name: manifest.dshWorkshop.capability.id, arguments: spec.calls.find(([name]) => name === manifest.dshWorkshop.capability.id)?.[1] || {} })
    const observed = restarted.content?.find(item => item.type === 'text')?.text
    if (observed !== manifest.dshWorkshop.capability.expected) fail(`${id}: clean process restart did not restore capability`)
    else pass(`${id}: MCP ${MCP_PROTOCOL}, ${spec.calls.length} calls, failure discard, clean restart`)
  } finally {
    if (active) await active.client.close().catch(() => active.transport.close().catch(() => {}))
    await rm(root, { recursive: true, force: true })
  }
}

async function verifySkill(id, relative, manifest) {
  const root = join(ROOT, 'plugins', id, '.dsh-plugin')
  if (manifest.dshWorkshop.integration.protocol !== 'skill' || manifest.dshWorkshop.integration.artifact !== relative) fail(`${id}: direct Skill contract mismatch`)
  const body = await readFile(join(root, relative), 'utf8')
  if (!/^---\nname:[^\n]+\ndescription:[^\n]+\n---/m.test(body)) fail(`${id}: required Skill frontmatter missing`)
  const dangerous = [/(?:^|\s)(?:curl|wget)\s+[^\n|]+\|\s*(?:sh|bash)/m, /rm\s+-rf\s+(?:~|\/)(?:\s|$)/m, /git\s+push\s+.*--force/m]
  if (dangerous.some(pattern => pattern.test(body))) fail(`${id}: dangerous command pattern in Skill`)
  for (const match of body.matchAll(/\[[^\]]*\]\((?!https?:|#|mailto:)([^)]+)\)/g)) {
    if (!await exists(resolve(dirname(join(root, relative)), match[1]))) fail(`${id}: broken relative link ${match[1]}`)
  }
  await filesUnder(root)
  pass(`${id}: static-only Skill inspection; instructions were not executed`)
}

await verifySafety()
const ids = [...Object.keys(MCP_CASES), ...Object.keys(SKILLS)]
for (const id of ids) {
  if (ONLY && ONLY !== id) continue
  const root = join(ROOT, 'plugins', id, '.dsh-plugin')
  const manifest = await verifyManifest(id, root)
  if (MCP_CASES[id]) {
    await verifyBuild(id, MCP_CASES[id])
    await verifyMcp(id, MCP_CASES[id], manifest)
  } else await verifySkill(id, SKILLS[id], manifest)
}

if (ONLY && !ids.includes(ONLY)) fail(`unknown plugin ${ONLY}`)
if (errors.length) {
  console.error(`\n${errors.length} check(s) failed`)
  process.exit(1)
}
const digest = createHash('sha256').update(ids.join('\n')).digest('hex').slice(0, 12)
console.log(`\nall ${ONLY ? 1 : ids.length} DSH 0.3.0-rc.4 source gate(s) passed (${digest})`)
