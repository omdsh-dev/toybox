// Exercise public extension points in the actual npm host, without a model or account.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const root = resolve(import.meta.dirname, '..')
const host = resolve(process.env.DSH_BIN || 'node_modules/@deepseek-ai/dsh/lib/bin.js')
const version = '0.3.0-rc.4'
const home = await mkdtemp(join(tmpdir(), 'dsh-discovery-'))
const env = { PATH: process.env.PATH, HOME: home, TMPDIR: home, DSH_HOME: home,
  DSH_TELEMETRY_DISABLED: '1', CI: '1', LANG: 'en_US.UTF-8' }
const profile = join(home, 'profiles', 'discovery')
const probe = join(home, 'probe.mjs')
const skills = ['bug-tamer', 'code-archaeologist', 'code-talent-scout']
const dirs = skills.map(name => join(root, 'plugins', name, '.dsh-plugin', 'skills'))
try {
  const options = { env, cwd: home, timeout: 45000 }
  assert.equal((await run(process.execPath, [host, '--version'], options)).stdout.trim(), version)
  await mkdir(profile, { recursive: true })
  await writeFile(join(profile, 'package.json'), JSON.stringify({
    private: true, name: 'discovery-test', dependencies: {}, dsh: { profile: { bundles: ['@deepseek-ai/dsh-base'] } },
  }))
  const rows = []
  const calls = []
  for (const [name, args] of Object.entries({
    'almanac-mcp': { date: '2030-01-15' }, 'chinese-colors-mcp': { keyword: '黛' },
    'decision-dice-mcp': { seed: 'verify' }, 'naming-master-mcp': {}, 'time-capsule-mcp': {},
  })) {
    const dir = join(root, 'plugins', name, '.dsh-plugin')
    const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
    const { id, expected } = pkg.dshWorkshop.capability
    const entry = pkg.files.find(file => file.endsWith('.mjs'))
    rows.push({ id: name, name: '@deepseek-ai/dsh-mcp-client', config: {
      transport: 'stdio', serverName: name, command: process.execPath, args: [join(dir, entry)], cwd: home,
      env: { OMDSH_MCP_DATA_DIR: join(home, 'data') }, startupTimeoutMs: 12000,
    } })
    calls.push({ name: 'mcp__' + name + '__' + id, args, expected })
  }
  rows.push({ id: 'discovery-probe', name: pathToFileURL(probe).href })
  await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([
    { id: 'skill-filesystem', disabled: false, config: { customSkillDirs: dirs, watch: false } },
    { insert: rows },
  ]))
  await writeFile(probe, `
    import assert from 'node:assert/strict'
    export const inject = ['skills', 'tools']
    export async function apply(ctx) {
      try {
        let available = []
        for (let attempt = 0; attempt < 100; attempt++) {
          available = await ctx.skills.list()
          if (${JSON.stringify(skills)}.every(name => available.some(item => item.name === name))) break
          await new Promise(resolve => setTimeout(resolve, 50))
        }
        for (const name of ${JSON.stringify(skills)}) {
          assert(available.some(skill => skill.name === name), name + ' missing from discovery')
          const item = await ctx.skills.get(name)
          assert(item.description && item.content.trim().length > 0, name + ' missing content')
        }
        for (const { name, args, expected } of ${JSON.stringify(calls)}) {
          let tool
          for (let i = 0; i < 200 && !tool; i++) {
            tool = ctx.tools.get(name)
            if (!tool) await new Promise(resolve => setTimeout(resolve, 100))
          }
          assert(tool, name + ' missing from registry')
          const result = await tool.execute(args, { signal: AbortSignal.timeout(5000) })
          assert.equal(result.content.find(item => item.type === 'text')?.text, expected, name)
        }
        console.log('DSH_DISCOVERY_OK')
        process.exit(0)
      } catch (error) { console.error(error.message); process.exit(1) }
    }
  `)
  const result = await run(process.execPath, [host, '--profile', 'discovery'], options)
  assert.match(result.stdout, /DSH_DISCOVERY_OK/, result.stderr.slice(-1500))
  console.log('DSH', version, 'verified Skill count', skills.length, 'and', calls.length, 'MCP calls')
} finally {
  await rm(home, { recursive: true, force: true })
}
