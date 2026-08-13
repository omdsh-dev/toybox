import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { McpClient } from '../../../tests/lib/mcp-client'
import { resolve } from 'node:path'

const SERVER = resolve('plugins/chinese-colors-mcp/.dsh-plugin/server/chinese-colors.mjs')
let client: McpClient

beforeAll(async () => {
  client = new McpClient(SERVER)
  await client.initialize()
})
afterAll(async () => {
  await client.close()
})

describe('chinese-colors-mcp', () => {
  it('exposes color_search / color_of_day / color_palette', async () => {
    expect(await client.toolNames()).toEqual(expect.arrayContaining(['color_search', 'color_of_day', 'color_palette']))
  })

  it('color_search finds by name keyword with HEX', async () => {
    const out = await client.callText('color_search', { keyword: '黛' })
    expect(out).toContain('黛蓝')
    expect(out).toMatch(/#[0-9A-Fa-f]{6}/)
  })

  it('color_of_day is deterministic per date', async () => {
    const a = await client.callText('color_of_day', { date: '2030-01-15' })
    const b = await client.callText('color_of_day', { date: '2030-01-15' })
    expect(a).toBe(b)
    expect(a).toMatch(/#[0-9A-Fa-f]{6}/)
  })

  it('color_palette returns exactly 4 colors for a known series', async () => {
    const out = await client.callText('color_palette', { series: '墨', seed: 'night' })
    expect(out.match(/\*\*/g) ?? []).toHaveLength(8) // 4 colors × bold pair
  })

  it('rejects an unknown series', async () => {
    const r = await client.call('color_palette', { series: '荧光' })
    expect(r.result?.isError).toBe(true)
  })
})
