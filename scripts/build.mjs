#!/usr/bin/env node
/**
 * toybox build chain: typecheck each MCP source with TypeScript and bundle the
 * official MCP 2.x server SDK into one self-contained ESM executable.
 *
 * Usage:
 *   node scripts/build.mjs            # build all plugins with src/*.mts
 *   node scripts/build.mjs <id>       # build one plugin
 *   node scripts/build.mjs --check    # typecheck only (tsc --noEmit)
 */
import { readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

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
  const args = ['-p', tsconfig, '--noEmit']
  const result = spawnSync(process.execPath, [tscCli, ...args], { cwd: ROOT, encoding: 'utf8' })
  const ok = result.status === 0
  const detail = [result.stdout, result.stderr].filter(Boolean).join('').trim()
  if (!ok) {
    console.log(`FAIL  ${name}${detail ? `\n${detail}` : ''}`)
    failed++
    continue
  }
  if (checkOnly) {
    console.log(`ok   ${name} (typecheck)`)
    continue
  }
  const sourceDirectory = join(ROOT, 'plugins', name, 'src')
  const sources = (await readdir(sourceDirectory)).filter(file => file.endsWith('.mts')).sort()
  if (sources.length !== 1) {
    console.log(`FAIL  ${name}: expected exactly one .mts entry point`)
    failed++
    continue
  }
  const output = join(ROOT, 'plugins', name, '.dsh-plugin', 'server', sources[0].replace(/\.mts$/, '.mjs'))
  await build({
    entryPoints: [join(sourceDirectory, sources[0])],
    outfile: output,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    charset: 'utf8',
    legalComments: 'none',
    minifyWhitespace: true,
    sourcemap: false,
    logLevel: 'silent',
  })
  const bundled = await readFile(output, 'utf8')
  await writeFile(output, bundled.replace(/[ \t]+$/gm, ''))
  console.log(`ok   ${name} (official MCP SDK bundle)`)
}

if (failed > 0) {
  console.error(`\n${failed} plugin(s) failed`)
  process.exit(1)
}
console.log(`\nall ${dirs.length} plugin(s) ${checkOnly ? 'typechecked' : 'built'}`)
