#!/usr/bin/env node
/**
 * toybox release preparation: pin every plugin to the current HEAD commit and regenerate
 * the machine-readable catalog plus the README install/ref blocks.
 *
 *   - refs  = current HEAD (immutable identity; no implicit moving ref)
 *   - catalog.json = schema `toybox-index/v0.1` (id/type/ref/path/description)
 *   - README blocks `<!-- INSTALL -->` and `<!-- REFS -->` are regenerated
 *
 * Run after `pnpm verify`, then commit the result and re-run publish on any
 * later commit that changes plugin content. Must run inside a git checkout.
 */
import { readdir, readFile, writeFile, stat } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const COMMIT_RE = /^[0-9a-f]{40}$/
const repository = process.env.TOYBOX_GITHUB_REPOSITORY
if (typeof repository !== 'string' || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
  console.error('release: set TOYBOX_GITHUB_REPOSITORY to omdsh-dev/toybox')
  process.exit(2)
}

const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' })
if (head.status !== 0) {
  console.error('release: must run inside a git checkout (git rev-parse HEAD failed)')
  process.exit(2)
}
const commit = head.stdout.trim()
if (!COMMIT_RE.test(commit)) {
  console.error(`release: unexpected HEAD: ${commit}`)
  process.exit(2)
}

async function enumeratePlugins() {
  const plugins = await readdir(join(ROOT, 'plugins'))
  const list = []
  for (const id of plugins) {
    const pkgPath = join(ROOT, 'plugins', id, '.dsh-plugin', 'package.json')
    if (!(await stat(pkgPath).then(() => true).catch(() => false))) continue
    const pkg = JSON.parse(await readFile(pkgPath, 'utf8'))
    const dsh = pkg.dsh ?? {}
    const hasSkills = Array.isArray(dsh.skills) && dsh.skills.length > 0
    const hasMcp = typeof dsh.mcpServers === 'string' && dsh.mcpServers.length > 0
    const type = hasSkills && hasMcp ? 'bundle' : hasMcp ? 'mcp' : 'skill'
    list.push({ id, type, description: pkg.description ?? '' })
  }
  return list.sort((a, b) => a.id.localeCompare(b.id))
}

const plugins = await enumeratePlugins()
if (plugins.length === 0) {
  console.error('release: no plugins found')
  process.exit(2)
}

// ── README blocks ───────────────────────────────────────────────────────
const installLines = [
  '```yaml',
  '- id: repository-plugins',
  "  name: '@deepseek-ai/dsh-repository-plugin'",
  '  config:',
  '    repositories:',
  ...plugins.map(p => `      - 'github:${repository}#${commit}&path:/plugins/${p.id}/.dsh-plugin'`),
  '```',
]
const refsLines = [
  '| 插件 | 类型 | 发布 ref |',
  '|---|---|---|',
  ...plugins.map(p => `| ${p.id} | \`${p.type}\` | \`${commit}\` |`),
]

function replaceBlock(markdown, name, lines) {
  const open = `<!-- ${name} -->`
  const close = `<!-- /${name} -->`
  const start = markdown.indexOf(open)
  const end = markdown.indexOf(close)
  if (start === -1 || end === -1 || end <= start) {
    throw new Error(`README is missing the <!-- ${name} --> placeholder block`)
  }
  const contentStart = start + open.length
  return markdown.slice(0, contentStart) + '\n' + lines.join('\n') + '\n' + markdown.slice(end)
}

let readme = await readFile(join(ROOT, 'README.md'), 'utf8')
readme = replaceBlock(readme, 'INSTALL', installLines)
readme = replaceBlock(readme, 'REFS', refsLines)
await writeFile(join(ROOT, 'README.md'), readme)

// keep docs/INSTALL.md's install block in sync too
const installDoc = join(ROOT, 'docs', 'INSTALL.md')
if (await stat(installDoc).then(() => true).catch(() => false)) {
  const doc = await readFile(installDoc, 'utf8')
  if (doc.includes('<!-- INSTALL -->')) {
    await writeFile(installDoc, replaceBlock(doc, 'INSTALL', installLines))
    console.log('  docs/INSTALL.md block regenerated')
  }
}

// ── catalog.json ────────────────────────────────────────────────────────
const catalog = {
  schema: 'toybox-index/v0.1',
  hub: `github:${repository}`,
  updated: new Date().toISOString(),
  plugins: plugins.map(p => ({
    id: p.id,
    type: p.type,
    ref: commit,
    source: `github:${repository}#${commit}&path:/plugins/${p.id}/.dsh-plugin`,
    description: p.description,
  })),
}
await writeFile(join(ROOT, 'catalog.json'), `${JSON.stringify(catalog, null, 2)}\n`)

console.log(`release: ${plugins.length} plugin(s) pinned to ${commit}`)
console.log('  README blocks regenerated (INSTALL / REFS)')
console.log('  catalog.json written')
console.log('next: git add README.md catalog.json && git commit')
