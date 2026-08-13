import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { McpClient } from '../../../tests/lib/mcp-client'
import { resolve } from 'node:path'

const SERVER = resolve('plugins/time-capsule-mcp/.dsh-plugin/server/time-capsule.mjs')
let client: McpClient
let capsuleDir: string

beforeAll(async () => {
  capsuleDir = await mkdtemp(join(tmpdir(), 'toybox-capsule-'))
  client = new McpClient(SERVER, { DSH_CAPSULES_DIR: capsuleDir })
  await client.initialize()
})
afterAll(async () => {
  await client.close()
  await rm(capsuleDir, { recursive: true, force: true })
})

describe('time-capsule-mcp', () => {
  it('exposes seal / list / open', async () => {
    expect(await client.toolNames()).toEqual(expect.arrayContaining(['seal', 'list', 'open']))
  })

  it('seals a capsule, list hides content, open refuses before maturity', async () => {
    const sealed = await client.callText('seal', { message: '写给未来的测试', openInDays: 30, tag: 't' })
    const id = sealed.match(/\*\*([0-9-]+)\*\*/)?.[1]
    expect(id).toBeTruthy()

    const list = await client.callText('list')
    expect(list).toContain(id!)
    expect(list).not.toContain('写给未来的测试')

    const locked = await client.callText('open', { id })
    expect(locked).toContain('封印中')
    expect(locked).not.toContain('写给未来的测试')
  })

  it('reads content after maturity', async () => {
    const sealed = await client.callText('seal', { message: '到期可见的测试', openInDays: 1, tag: 'm' })
    const id = sealed.match(/\*\*([0-9-]+)\*\*/)?.[1]!
    // force maturity by editing the capsule file
    const file = join(capsuleDir, `${id}.json`)
    const cap = JSON.parse(await readFile(file, 'utf8')) as { openAt: string }
    cap.openAt = new Date(Date.now() - 1000).toISOString()
    await writeFile(file, JSON.stringify(cap, null, 2))
    const opened = await client.callText('open', { id })
    expect(opened).toContain('到期可见的测试')
  })

  it('rejects an unknown capsule id', async () => {
    const r = await client.call('open', { id: 'nope' })
    expect(r.result?.isError).toBe(true)
  })
})
