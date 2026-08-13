#!/usr/bin/env node
/**
 * naming-master-mcp — 取名大师 MCP 服务器（零依赖，纯 Node 内置模块）
 *
 * 程序员起名困难症终极解药：四种风格（古风/赛博/极简/程序员梗）为
 * 变量/函数/类/项目/模块/宠物生成名字，带出处含义。同 seed 结果稳定。
 * 源码为 TypeScript（src/naming-master.mts），由 toybox 构建链编译。
 *
 * 工具：
 *   name_it     按 subject + style 生成 count 个名字（含含义与适用说明）
 *   name_styles 列出可用风格
 */

import { createInterface } from 'node:readline'
import process from 'node:process'

// ── 词库类型与数据（prefix/suffix 均带含义，组合生成） ──────────────────
type Entry = [string, string]
interface StyleDef {
  label: string
  hint: string
  prefix?: Entry[]
  suffix?: Entry[]
  words?: Entry[]
  curated?: Entry[]
}
const EMPTY_ENTRY: Entry = ['', '']

const STYLES: Record<string, StyleDef> = {
  gu_feng: {
    label: '古风',
    hint: '云鹤青墨，适合追求气质的项目/模块/宠物',
    prefix: [
      ['云', '云卷云舒，从容不迫'], ['鹤', '鹤立鸡群，出类拔萃'], ['青', '青出于蓝'],
      ['墨', '墨守成规中的“墨”，稳'], ['霜', '霜刃未试，锋芒内敛'], ['竹', '虚心有节，迭代有度'],
      ['月', '月盈则亏，留有余量'], ['雪', '雪泥鸿爪，留有痕迹'], ['松', '松柏常青，长期主义'],
      ['砚', '砚台磨墨，厚积薄发'], ['岚', '山间雾气，轻盈灵动'], ['舟', '轻舟已过，稳步前行'],
      ['剑', '十年磨一剑，慢工出细活'], ['书', '书中自有，文档即代码'], ['溪', '溪水长流，细水长流'],
    ],
    suffix: [
      ['轩', '高轩临碧落，视野开阔'], ['阁', '楼阁藏书，内涵丰富'], ['亭', '亭台小憩，恰到好处'],
      ['斋', '斋心涤虑，专注当下'], ['桥', '桥接两岸，连接四方'], ['溪', '清溪一曲，流程顺畅'],
      ['舟', '同舟共济，团队协作'], ['卷', '开卷有益，文档齐全'], ['台', '高台起于垒土，基础扎实'],
      ['坞', '船坞修整，稳定维护'],
    ],
  },
  cyber: {
    label: '赛博',
    hint: 'neo/quantum 前缀，适合新潮工具、AI 项目、命令行',
    prefix: [
      ['neo', '新的，焕然一新'], ['quantum', '量子，不确定即机会'], ['flux', '流动，持续变化'],
      ['pulse', '脉冲，响应迅速'], ['hex', '十六进制，极客浪漫'], ['null', '空无一物，哲学'],
      ['byte', '字节，最小单位'], ['cyber', '赛博，数字世界'], ['zero', '零，从零开始'],
      ['void', '虚空，未知领域'], ['meta', '元，关于自身'], ['hyper', '超级，性能怪兽'],
    ],
    suffix: [
      ['core', '核心，坚固可靠'], ['flux', '流，动态平衡'], ['net', '网络，连接万物'],
      ['os', '操作系统，掌控全局'], ['x', '未知数，探索精神'], ['9', '数字九，极致'],
      ['prime', '质数，不可分解'], ['drive', '驱动，全速前进'], ['mesh', '网格，分布式'],
      ['shift', '位移，范式转换'],
    ],
  },
  minimal: {
    label: '极简',
    hint: '短小精悍，适合工具函数、hook、单测变量',
    prefix: [
      ['x', '实验性'], ['q', '快速'], ['z', '压轴'], ['v', '版本'], ['k', '内核'],
    ],
    words: [
      ['get', '获取'], ['set', '设置'], ['run', '运行'], ['add', '新增'], ['fmt', '格式化'],
      ['map', '映射'], ['dup', '去重'], ['meta', '元数据'], ['sync', '同步'], ['once', '只跑一次'],
      ['tiny', '极简'], ['pure', '纯净'], ['fast', '快速'], ['safe', '安全'], ['now', '立即'],
    ],
  },
  geek: {
    label: '程序员梗',
    hint: '懂的都懂，适合彩蛋、demo、内部工具',
    curated: [
      ['segfault', '段错误——命名的艺术在于诚实'],
      ['off-by-one', '差一错误——边界条件的一生之敌'],
      ['undefined', '未定义——但行为是可复现的'],
      ['yolo-branch', '直接在 main 上改的分支，勇者'],
      ['null-terminator', '以空字符结尾，传统艺能'],
      ['works-on-my-machine', '本机一切正常（免责声明）'],
      ['friday-commit', '周五下午的提交，别问内容'],
      ['copy-pasta', '复制粘贴的艺术，Ctrl+C/V'],
      ['legacy-blessed', '祖传代码，动了会出事'],
      ['404-module', '文档找不到的模块，纯靠考古'],
      ['it-works-now', '先跑起来再说，优化以后再说'],
      ['magic-number', '魔法数字，来源已不可考'],
      ['dead-simple', '简单到像死代码（但它活着）'],
      ['rm-rf-protected', '删库前先确认三遍'],
    ],
  },
}

// ── 主题适用说明 ─────────────────────────────────────────────────────────
const SUBJECTS: Record<string, string> = {
  variable: '变量', function: '函数', class: '类', project: '项目',
  module: '模块', pet: '宠物', command: '命令行工具',
}

// ── 确定性哈希（FNV-1a，同 seed 同结果） ────────────────────────────────
function fnv(str: string): number {
  let h = 2166136261
  for (const ch of str) {
    h ^= ch.codePointAt(0) ?? 0
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function pickFrom<T>(entries: readonly T[], salt: string, index: number): T {
  if (entries.length === 0) throw new Error('empty pool')
  const h = fnv(salt + '|' + index)
  return entries[h % entries.length]!
}

function generateName(subject: string, styleKey: string, index: number, seed: string | undefined): Entry {
  const style = STYLES[styleKey]!
  const salt = `${seed ?? ''}|${subject}|${styleKey}|${index}`
  if (style.curated) return pickFrom(style.curated, salt, index)
  const prefix = style.prefix ? pickFrom(style.prefix, salt + 'p', index) : EMPTY_ENTRY
  const body = style.words
    ? pickFrom(style.words, salt + 'w', index)
    : pickFrom(style.suffix ?? [], salt + 's', index)
  const finalName = style.words
    ? (prefix[0] || '') + body[0]
    : prefix[0] + body[0]
  const mean = [prefix[1], body[1]].filter(Boolean).join('；')
  return [finalName, mean]
}

// ── 工具实现 ─────────────────────────────────────────────────────────────
interface NameItArgs { subject?: string; style?: string; count?: number; seed?: string }
function nameIt(args: NameItArgs): string {
  const subject = args.subject ?? 'project'
  const styleKey = args.style ?? 'gu_feng'
  const countRaw = Number(args.count ?? 3)
  const count = Math.min(Math.max(Number.isFinite(countRaw) ? countRaw : 3, 1), 5)
  const seed = args.seed
  if (!STYLES[styleKey]) throw new Error(`未知风格：${styleKey}（可选：${Object.keys(STYLES).join(' / ')}）`)
  if (!SUBJECTS[subject]) throw new Error(`未知主题：${subject}（可选：${Object.keys(SUBJECTS).join(' / ')}）`)

  const style = STYLES[styleKey]!
  const seen = new Set<string>()
  const lines = [`🎨 风格：${style.label}（${style.hint}）`, `🧩 主题：${SUBJECTS[subject] ?? subject}`, '']
  let i = 0
  while (seen.size < count && i < 200) {
    const [name, mean] = generateName(subject, styleKey, i++, seed)
    if (seen.has(name)) continue
    seen.add(name)
    lines.push(`  ${i}. **${name}** —— ${mean}`)
  }
  if (seed !== undefined) lines.push('', `（seed=${JSON.stringify(seed)}，同种子同结果）`)
  return lines.join('\n')
}

function nameStyles(): string {
  const lines = ['🎨 取名大师支持以下风格：', '']
  for (const [key, s] of Object.entries(STYLES)) {
    lines.push(`- \`${key}\` ${s.label}：${s.hint}`)
  }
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
  name_it: {
    name: 'name_it',
    description: '生成名字：按主题（variable/function/class/project/module/pet/command）与风格（gu_feng 古风 / cyber 赛博 / minimal 极简 / geek 程序员梗）生成 1-5 个名字，附含义。传 seed 可稳定复现。',
    inputSchema: {
      type: 'object',
      properties: {
        subject: { type: 'string', description: '命名对象：variable/function/class/project/module/pet/command', default: 'project' },
        style: { type: 'string', description: '风格：gu_feng / cyber / minimal / geek', default: 'gu_feng' },
        count: { type: 'number', description: '生成个数 1-5，默认 3', default: 3 },
        seed: { description: '任意字符串种子，同种子同结果' },
      },
    },
    run: nameIt,
  },
  name_styles: {
    name: 'name_styles',
    description: '列出取名大师支持的风格与说明。',
    inputSchema: { type: 'object', properties: {} },
    run: nameStyles,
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
      serverInfo: { name: 'naming-master-mcp', version: '0.0.1' },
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
