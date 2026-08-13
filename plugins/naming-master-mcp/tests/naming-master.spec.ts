import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { McpClient } from '../../../tests/lib/mcp-client'
import { resolve } from 'node:path'

const SERVER = resolve('plugins/naming-master-mcp/.dsh-plugin/server/naming-master.mjs')
let client: McpClient

beforeAll(async () => {
  client = new McpClient(SERVER)
  await client.initialize()
})
afterAll(async () => {
  await client.close()
})

describe('naming-master-mcp', () => {
  it('exposes name_it / name_styles', async () => {
    expect(await client.toolNames()).toEqual(expect.arrayContaining(['name_it', 'name_styles']))
  })

  it('is deterministic per seed and produces the requested count', async () => {
    const a = await client.callText('name_it', { subject: 'project', style: 'gu_feng', count: 3, seed: 'demo' })
    const b = await client.callText('name_it', { subject: 'project', style: 'gu_feng', count: 3, seed: 'demo' })
    expect(a).toBe(b)
    expect(a.match(/\*\*/g) ?? []).toHaveLength(6) // 3 names × bold pair
  })

  it('supports all four styles', async () => {
    for (const style of ['gu_feng', 'cyber', 'minimal', 'geek']) {
      const out = await client.callText('name_it', { subject: 'pet', style, count: 1, seed: 's' })
      expect(out).not.toContain('未知风格')
    }
  })

  it('rejects an unknown style', async () => {
    const r = await client.call('name_it', { style: 'nope' })
    expect(r.result?.isError).toBe(true)
  })
})
