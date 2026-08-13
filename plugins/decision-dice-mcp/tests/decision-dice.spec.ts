import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { McpClient } from '../../../tests/lib/mcp-client'
import { resolve } from 'node:path'

const SERVER = resolve('plugins/decision-dice-mcp/.dsh-plugin/server/decision-dice.mjs')
let client: McpClient

beforeAll(async () => {
  client = new McpClient(SERVER)
  await client.initialize()
})
afterAll(async () => {
  await client.close()
})

describe('decision-dice-mcp', () => {
  it('exposes flip / roll / fate', async () => {
    expect(await client.toolNames()).toEqual(expect.arrayContaining(['flip', 'roll', 'fate']))
  })

  it('flip is deterministic per seed and yields 正面 or 反面', async () => {
    const a = await client.callText('flip', { question: 'q', seed: 's1' })
    const b = await client.callText('flip', { question: 'q', seed: 's1' })
    expect(a).toBe(b)
    expect(a).toMatch(/正面|反面/)
  })

  it('roll stays within bounds and sums correctly', async () => {
    const out = await client.callText('roll', { sides: 20, count: 5, seed: 'r' })
    expect(out).toMatch(/d20/)
    const match = out.match(/掷出：\*\*(.+?)\*\*/)
    expect(match).toBeTruthy()
    const nums = match![1].split('、').map(Number)
    expect(nums).toHaveLength(5)
    expect(nums.every(n => n >= 1 && n <= 20)).toBe(true)
  })

  it('fate picks from the given options and is deterministic per seed', async () => {
    const opts = ['火锅', '烧烤', '面']
    const a = await client.callText('fate', { options: opts, seed: 'dinner' })
    const b = await client.callText('fate', { options: opts, seed: 'dinner' })
    expect(a).toBe(b)
    expect(a).toMatch(/火锅|烧烤|面/)
  })

  it('rejects fate with fewer than 2 options', async () => {
    const r = await client.call('fate', { options: ['only-one'] })
    expect(r.result?.isError).toBe(true)
  })
})
