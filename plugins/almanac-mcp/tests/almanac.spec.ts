import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { McpClient } from '../../../tests/lib/mcp-client'
import { resolve } from 'node:path'

const SERVER = resolve('plugins/almanac-mcp/.dsh-plugin/server/almanac.mjs')
let client: McpClient

beforeAll(async () => {
  client = new McpClient(SERVER)
  await client.initialize()
})
afterAll(async () => {
  await client.close()
})

describe('almanac-mcp', () => {
  it('exposes yi_ji / chou_qian / tang_shi', async () => {
    expect(await client.toolNames()).toEqual(expect.arrayContaining(['yi_ji', 'chou_qian', 'tang_shi']))
  })

  it('yi_ji is deterministic per date and carries 干支/五行/宜忌', async () => {
    const a = await client.callText('yi_ji', { date: '2030-01-15' })
    const b = await client.callText('yi_ji', { date: '2030-01-15' })
    expect(a).toBe(b)
    expect(a).toContain('庚戌年')
    expect(a).toContain('宜')
    expect(a).toContain('忌')
  })

  it('chou_qian is deterministic per seed', async () => {
    const a = await client.callText('chou_qian', { seed: 'test-seed' })
    const b = await client.callText('chou_qian', { seed: 'test-seed' })
    expect(a).toBe(b)
    expect(a).toMatch(/上上|上|中|下.*签/)
  })

  it('tang_shi is deterministic per date and returns a poem', async () => {
    const a = await client.callText('tang_shi', { date: '2030-01-15' })
    const b = await client.callText('tang_shi', { date: '2030-01-15' })
    expect(a).toBe(b)
    expect(a).toContain('《')
  })

  it('rejects a malformed date', async () => {
    const r = await client.call('yi_ji', { date: 'not-a-date' })
    expect(r.result?.isError).toBe(true)
  })
})
