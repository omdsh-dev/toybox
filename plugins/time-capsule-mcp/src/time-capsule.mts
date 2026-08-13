#!/usr/bin/env node
/**
 * time-capsule-mcp — 时间胶囊 MCP 服务器（零依赖，纯 Node 内置模块）
 *
 * 把今天的想法封存，N 天后才能"挖出来"回看——写给未来的自己。
 * 数据落在本地 JSONL（默认 ~/.dsh-capsules/，可用环境变量 DSH_CAPSULES_DIR 覆盖）。
 * 源码为 TypeScript（src/time-capsule.mts），由 toybox 构建链编译。
 *
 * 工具：
 *   seal  封存一条消息（openInDays 1-365，默认 30；返回胶囊 id）
 *   list  列出所有胶囊（id / 日期 / 剩余天数 / tag，不泄露内容）
 *   open  打开胶囊（未到期只显示倒计时，到期才显示内容）
 *
 * 诚实纪律：未到期的胶囊，服务器拒绝返回内容（哪怕文件就在本地）。
 */

import { createInterface } from 'node:readline'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'

const CAPSULES_DIR = process.env.DSH_CAPSULES_DIR || join(homedir(), '.dsh-capsules')
const DAY_MS = 86400000

interface Capsule {
  id: string
  message: string
  tag?: string
  sealedAt: string
  openAt: string
  opened: boolean
}

async function ensureDir(): Promise<void> {
  await mkdir(CAPSULES_DIR, { recursive: true })
}

async function loadCapsules(): Promise<Capsule[]> {
  await ensureDir()
  const files = (await readdir(CAPSULES_DIR).catch(() => []))
    .filter(f => f.endsWith('.json'))
    .sort()
  const capsules: Capsule[] = []
  for (const f of files) {
    try {
      capsules.push(JSON.parse(await readFile(join(CAPSULES_DIR, f), 'utf8')) as Capsule)
    } catch { /* skip damaged */ }
  }
  return capsules
}

function nowIso(): string { return new Date().toISOString() }

function daysLeft(capsule: Capsule): number {
  return Math.ceil((new Date(capsule.openAt).getTime() - Date.now()) / DAY_MS)
}

// ── 工具实现 ─────────────────────────────────────────────────────────────
interface SealArgs { message?: string; openInDays?: number; tag?: string }
async function seal(args: SealArgs): Promise<string> {
  const message = String(args.message ?? '').trim()
  if (!message) throw new Error('请提供要封存的 message')
  const openInRaw = Number(args.openInDays ?? 30)
  const openIn = Math.min(Math.max(Number.isFinite(openInRaw) ? Math.floor(openInRaw) : 30, 1), 365)
  const tag = String(args.tag ?? '').trim()
  const id = `${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Date.now() % 100000).padStart(5, '0')}`
  const capsule: Capsule = {
    id,
    message,
    ...(tag ? { tag } : {}),
    sealedAt: nowIso(),
    openAt: new Date(Date.now() + openIn * DAY_MS).toISOString(),
    opened: false,
  }
  await ensureDir()
  await writeFile(join(CAPSULES_DIR, `${id}.json`), JSON.stringify(capsule, null, 2), 'utf8')
  return [
    '📦 时间胶囊已封存！',
    `  胶囊 id：**${id}**`,
    `  📝 内容：${message.length > 30 ? message.slice(0, 30) + '…' : message}`,
    `  ⏳ ${openIn} 天后（${capsule.openAt.slice(0, 10)}）可开启`,
    `  📁 存储：${join(CAPSULES_DIR, `${id}.json`)}`,
  ].join('\n')
}

async function capsuleList(): Promise<string> {
  const capsules = await loadCapsules()
  if (capsules.length === 0) return '🗄️ 还没有任何时间胶囊。用 seal 封存一条消息吧。'
  const lines = [`🗄️ 共 ${capsules.length} 个时间胶囊：`, '']
  for (const c of capsules) {
    const left = daysLeft(c)
    const status = c.opened ? '已开启 ✅' : (left > 0 ? `封印中（剩 ${left} 天）` : '可开启 🔓')
    lines.push(`- **${c.id}** ${c.tag ? `[${c.tag}] ` : ''}${status} · 封存于 ${c.sealedAt.slice(0, 10)}`)
  }
  lines.push('', '（列表不显示内容，密封即密封）')
  return lines.join('\n')
}

interface OpenArgs { id?: string }
async function openCapsule(args: OpenArgs): Promise<string> {
  const id = String(args.id ?? '').trim()
  if (!id) throw new Error('请提供胶囊 id（用 list 查看）')
  const capsules = await loadCapsules()
  const capsule = capsules.find(c => c.id === id)
  if (!capsule) throw new Error(`找不到胶囊 ${id}（用 list 查看）`)
  const left = daysLeft(capsule)
  if (left > 0) {
    return `🔒 胶囊 **${id}** 仍在封印中（剩 ${left} 天，${capsule.openAt.slice(0, 10)} 可开启）。\n\n耐心等待——写给未来的信，提前拆开就不灵了。`
  }
  if (!capsule.opened) {
    capsule.opened = true
    await writeFile(join(CAPSULES_DIR, `${id}.json`), JSON.stringify(capsule, null, 2), 'utf8')
  }
  return [
    '🔓 时间胶囊开启——来自过去的你：',
    '',
    `  📝 ${capsule.message}`,
    '',
    `  （封存于 ${capsule.sealedAt.slice(0, 10)}${capsule.tag ? ` · 标签：${capsule.tag}` : ''}）`,
  ].join('\n')
}

// ── MCP 协议 ─────────────────────────────────────────────────────────────
interface ToolDef {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  run: (args: any) => string | Promise<string>
}

const TOOLS: Record<string, ToolDef> = {
  seal: {
    name: 'seal',
    description: '封存一条消息到时间胶囊，openInDays 天后才能打开（默认 30 天，范围 1-365）。',
    inputSchema: {
      type: 'object',
      properties: {
        message: { type: 'string', description: '要封存的内容（写给未来的自己）' },
        openInDays: { type: 'number', description: '多少天后可开启，1-365，默认 30', default: 30 },
        tag: { type: 'string', description: '可选标签，便于列表辨认' },
      },
      required: ['message'],
    },
    run: seal,
  },
  list: {
    name: 'list',
    description: '列出所有时间胶囊的状态（id/标签/剩余天数），不泄露内容。',
    inputSchema: { type: 'object', properties: {} },
    run: capsuleList,
  },
  open: {
    name: 'open',
    description: '打开一个时间胶囊：未到期只显示倒计时，到期才返回内容。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: '胶囊 id（list 查看）' } },
      required: ['id'],
    },
    run: openCapsule,
  },
}

interface JsonRpcMessage {
  jsonrpc: string
  id?: number | string | null
  method: string
  params?: any
}

function respond(id: number | string | null | undefined, result: unknown): void {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n')
}
function respondError(id: number | string | null | undefined, code: number, message: string): void {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n')
}

async function handle(message: JsonRpcMessage): Promise<void> {
  const { id, method, params } = message
  if (method === 'initialize') {
    return respond(id, {
      protocolVersion: params?.protocolVersion ?? '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'time-capsule-mcp', version: '0.0.1' },
    })
  }
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') return
  if (method === 'ping') return respond(id, {})
  if (method === 'tools/list') {
    return respond(id, {
      tools: Object.values(TOOLS).map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
    })
  }
  if (method === 'tools/call') {
    const tool = TOOLS[params?.name]
    if (!tool) return respondError(id, -32602, `未知工具：${params?.name}`)
    try {
      const text = await tool.run(params?.arguments ?? {})
      return respond(id, { content: [{ type: 'text', text }] })
    } catch (err) {
      return respond(id, { content: [{ type: 'text', text: `❌ ${err instanceof Error ? err.message : String(err)}` }], isError: true })
    }
  }
  return respondError(id, -32601, `未知方法：${method}`)
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity })
rl.on('line', (line: string) => {
  const trimmed = line.trim()
  if (!trimmed) return
  let message: JsonRpcMessage
  try {
    message = JSON.parse(trimmed) as JsonRpcMessage
  } catch {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }) + '\n')
    return
  }
  handle(message).catch((err: unknown) => {
    if (message.id !== undefined) respondError(message.id, -32603, err instanceof Error ? err.message : String(err))
  })
})
