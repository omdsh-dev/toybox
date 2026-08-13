#!/usr/bin/env node
/**
 * toybox build chain: compile every plugin's TypeScript source
 * (plugins/<id>/src/*.mts) into its single-file MCP server artifact
 * (.dsh-plugin/server/*.mjs) using that plugin's own tsconfig.json.
 *
 * Usage:
 *   node scripts/build.mjs            # build all plugins with src/*.mts
 *   node scripts/build.mjs <id>       # build one plugin
 *   node scripts/build.mjs --check    # typecheck only (tsc --noEmit)
 */
import { readdir, stat } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const arg = process.argv[2]
const checkOnly = arg === '--check'
const only = checkOnly ? process.argv[3] : arg
// Run tsc through node directly (no .cmd shelling, works cross-platform).
const tscCli = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc')

async function pluginDirs() {
  const plugins = await readdir(join(ROOT, 'plugins'))
  const dirs = []
  for (const name of plugins) {
    if (only && name !== only) continue
    const tsconfig = join(ROOT, 'plugins', name, 'tsconfig.json')
    if (await stat(tsconfig).then(() => true).catch(() => false)) dirs.push(name)
  }
  return dirs
}

const dirs = await pluginDirs()
if (dirs.length === 0) {
  console.error(checkOnly ? 'typecheck: no plugins with tsconfig.json found' : 'build: no plugins with tsconfig.json found')
  process.exit(2)
}

let failed = 0
for (const name of dirs) {
  const tsconfig = join(ROOT, 'plugins', name, 'tsconfig.json')
  const args = ['-p', tsconfig, ...(checkOnly ? ['--noEmit'] : [])]
  const result = spawnSync(process.execPath, [tscCli, ...args], { cwd: ROOT, encoding: 'utf8' })
  const ok = result.status === 0
  const detail = [result.stdout, result.stderr].filter(Boolean).join('').trim()
  console.log(`${ok ? 'ok ' : 'FAIL'}  ${name}${checkOnly ? ' (typecheck)' : ''}${detail ? `\n${detail}` : ''}`)
  if (!ok) failed++
}

if (failed > 0) {
  console.error(`\n${failed} plugin(s) failed`)
  process.exit(1)
}
console.log(`\nall ${dirs.length} plugin(s) ${checkOnly ? 'typechecked' : 'built'}`)
