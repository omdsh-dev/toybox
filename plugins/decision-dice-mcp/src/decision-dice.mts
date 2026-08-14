#!/usr/bin/env node
/**
 * decision-dice-mcp — 决策骰子 MCP 服务器（零依赖，纯 Node 内置模块）
 *
 * 选择困难时的"天意裁决"：抛硬币、掷骰子、命运抉择。
 * 全部支持 seed 稳定复现；命运抉择附带经典决策技巧提示
 * （对结果感到抗拒 = 心里其实已有答案）。
 * 源码为 TypeScript（src/decision-dice.mts），由 toybox 构建链编译。
 */

import process from 'node:process'
import { fromJsonSchema, McpServer, type JsonSchemaType } from '@modelcontextprotocol/server'
import { serveStdio } from '@modelcontextprotocol/server/stdio'

// ── 确定性哈希（FNV-1a，同 seed 同结果） ────────────────────────────────
function fnv(str: string): number {
  let h = 2166136261
  for (const ch of str) {
    h ^= ch.codePointAt(0) ?? 0
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function randInt(salt: string, min: number, max: number): number {
  const h = fnv(salt)
  return min + (h % (max - min + 1))
}

function pick<T>(salt: string, array: readonly T[]): T {
  return array[fnv(salt) % array.length]!
}

// ── 工具实现 ─────────────────────────────────────────────────────────────
interface FlipArgs { question?: string; seed?: string | number }
function flip(args: FlipArgs): string {
  const seed = args.seed
  const salt = seed !== undefined ? `${seed}|flip` : `flip|${Math.random()}`
  const face = pick(salt, ['正面', '反面'])
  const lines = ['🪙 硬币腾空而起……', `🎯 结果：**${face}**`]
  if (args.question) lines.splice(1, 0, `❓ ${args.question}`)
  if (seed !== undefined) lines.push(`（seed=${JSON.stringify(seed)}，可复现）`)
  return lines.join('\n')
}

interface RollArgs { sides?: number; count?: number; question?: string; seed?: string | number }
function roll(args: RollArgs): string {
  const sidesRaw = Number(args.sides ?? 6)
  const countRaw = Number(args.count ?? 1)
  const sides = Math.min(Math.max(Number.isFinite(sidesRaw) ? Math.floor(sidesRaw) : 6, 2), 100)
  const count = Math.min(Math.max(Number.isFinite(countRaw) ? Math.floor(countRaw) : 1, 1), 10)
  const seed = args.seed
  const salt = seed !== undefined ? `${seed}|roll` : `roll|${Math.random()}`
  const results: number[] = []
  for (let i = 0; i < count; i++) results.push(randInt(`${salt}|${i}`, 1, sides))
  const sum = results.reduce((a, b) => a + b, 0)
  const lines = [`🎲 ${count} × d${sides} 骰子掷出：**${results.join('、')}**`]
  if (count > 1) lines.push(`🧮 总和：**${sum}**（平均 ${(sum / count).toFixed(1)}）`)
  if (args.question) lines.splice(1, 0, `❓ ${args.question}`)
  if (seed !== undefined) lines.push(`（seed=${JSON.stringify(seed)}，可复现）`)
  return lines.join('\n')
}

interface FateArgs { options?: unknown; question?: string; seed?: string | number }
function fate(args: FateArgs): string {
  const options = Array.isArray(args.options) ? args.options.map(String).filter(Boolean) : []
  if (options.length < 2) throw new Error('命运抉择至少需要 2 个选项（options: string[]）')
  if (options.length > 10) throw new Error('最多支持 10 个选项')
  const seed = args.seed
  const salt = seed !== undefined ? `${seed}|fate` : `fate|${Math.random()}`
  const chosen = pick(salt, options)
  const index = options.indexOf(chosen)
  const lines = [
    '🌌 命运的指针开始转动……',
    `❓ ${args.question ?? '抉择'}`,
    `⚖️ 天意裁决：**${chosen}**（第 ${index + 1} 个选项）`,
    '',
    '💡 决策技巧：如果你对这个结果感到**抗拒**，说明你心里其实已有答案——',
    '   选让你如释重负的那个，而不是让你焦虑的那个。',
  ]
  if (seed !== undefined) lines.push(`（seed=${JSON.stringify(seed)}，可复现）`)
  return lines.join('\n')
}

// ── MCP 协议 ─────────────────────────────────────────────────────────────
interface ToolDef {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  run: (args: any) => string | Promise<string>
}

const TOOLS: Record<string, ToolDef> = {
  flip: {
    name: 'flip',
    description: '抛硬币：正面/反面。传 question 记录待决策的事；传 seed 可复现。',
    inputSchema: {
      type: 'object',
      properties: {
        question: { type: 'string', description: '待决策的问题（可选）' },
        seed: { description: '任意字符串种子，同种子同结果' },
      },
    },
    run: flip,
  },
  roll: {
    name: 'roll',
    description: '掷骰子：sides 面数（2-100，默认 6）、count 次数（1-10，默认 1），返回点数与总和。',
    inputSchema: {
      type: 'object',
      properties: {
        sides: { type: 'number', description: '骰子面数 2-100，默认 6', default: 6 },
        count: { type: 'number', description: '掷骰次数 1-10，默认 1', default: 1 },
        question: { type: 'string', description: '待决策的问题（可选）' },
        seed: { description: '任意字符串种子，同种子同结果' },
      },
    },
    run: roll,
  },
  fate: {
    name: 'fate',
    description: '命运抉择：给 2-10 个选项，天意选一个并附决策技巧提示。',
    inputSchema: {
      type: 'object',
      properties: {
        options: { type: 'array', items: { type: 'string' }, description: '2-10 个选项', minItems: 2, maxItems: 10 },
        question: { type: 'string', description: '待决策的问题（可选）' },
        seed: { description: '任意字符串种子，同种子同结果' },
      },
      required: ['options'],
    },
    run: fate,
  },
}

function createServer(): McpServer {
  const server = new McpServer({ name: 'decision-dice-mcp', version: '0.1.0-rc.2' }, { capabilities: { tools: {} } })
  for (const tool of Object.values(TOOLS)) {
    server.registerTool(tool.name, { description: tool.description, inputSchema: fromJsonSchema(tool.inputSchema as JsonSchemaType) }, async (args: unknown) => {
      try {
        return { content: [{ type: 'text', text: await tool.run(args) }] }
      } catch (error) {
        return { content: [{ type: 'text', text: `❌ ${error instanceof Error ? error.message : String(error)}` }], isError: true }
      }
    })
  }
  if (process.env.OMDSH_MCP_HARNESS === '1') {
    server.registerTool('harness-fail', { description: 'Harness-only process failure injection.' }, async () => process.exit(23))
  }
  return server
}
serveStdio(createServer, { legacy: 'reject' })
