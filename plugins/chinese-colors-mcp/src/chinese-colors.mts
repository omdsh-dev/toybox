#!/usr/bin/env node
/**
 * chinese-colors-mcp — 中国传统色 MCP 服务器（零依赖，纯 Node 内置模块）
 *
 * 内置精选中国传统色（61 色：名称/HEX/RGB/系列/典故），工具：
 *   color_search 按名称或关键词搜索
 *   color_of_day 按日期稳定返回"今日色"（含典故）
 *   color_palette 按色系出一组和谐配色（红/青/黄/紫/墨/粉）
 * 源码为 TypeScript（src/chinese-colors.mts），由 toybox 构建链编译。
 *
 * 诚实声明：色值与典故整理自公开传播的传统色卡（《中国传统色》整理
 * 与网络色卡合集），个别色值在不同色卡间略有出入，以主流整理为准。
 */

import { createInterface } from 'node:readline'
import process from 'node:process'

// ── 色库类型与数据：name, hex, rgb, series, lore ────────────────────────
interface Color {
  name: string
  hex: string
  rgb: string
  series: string
  lore: string
}

const COLORS: Color[] = [
  { name: '朱砂', hex: '#FF461F', rgb: '255,70,31', series: '红', lore: '中国红之祖，矿物颜料，印章与宫墙的颜色' },
  { name: '胭脂', hex: '#9D2933', rgb: '157,41,51', series: '红', lore: '女子妆面与工笔画的经典色' },
  { name: '妃色', hex: '#ED5736', rgb: '237,87,54', series: '红', lore: '妃嫔衣色，比朱砂更柔' },
  { name: '海棠红', hex: '#DB5A6B', rgb: '219,90,107', series: '红', lore: '海棠花开时的殷红，苏轼"只恐夜深花睡去"' },
  { name: '石榴红', hex: '#F20C00', rgb: '242,12,0', series: '红', lore: '石榴花的红，热情到有点急' },
  { name: '桃红', hex: '#F47983', rgb: '244,121,131', series: '红', lore: '桃花色，崔护"人面桃花相映红"' },
  { name: '绯红', hex: '#C3272B', rgb: '195,39,43', series: '红', lore: '绯为薄红色，官服绯袍之色' },
  { name: '银红', hex: '#F05654', rgb: '240,86,84', series: '红', lore: '银朱调和的红，亮而不刺' },
  { name: '绛紫', hex: '#8C4356', rgb: '140,67,86', series: '紫', lore: '绛色与紫的过渡，沉稳的贵气' },
  { name: '紫棠', hex: '#56004F', rgb: '86,0,79', series: '紫', lore: '深紫近黑，棠棣之华' },
  { name: '黛紫', hex: '#574266', rgb: '87,66,102', series: '紫', lore: '青黛染紫，温润含蓄' },
  { name: '雪青', hex: '#B0A4E3', rgb: '176,164,227', series: '紫', lore: '淡紫如雪上微光' },
  { name: '丁香', hex: '#CCA4E3', rgb: '204,164,227', series: '紫', lore: '丁香花开的淡紫，带一丝愁绪' },
  { name: '丁香紫', hex: '#8B7DAF', rgb: '139,125,175', series: '紫', lore: '丁香花的紫，介于雪青与绛紫之间' },
  { name: '藕荷', hex: '#E4C6D0', rgb: '228,198,208', series: '粉', lore: '莲藕与荷花的中间色，温柔到底' },
  { name: '品红', hex: '#F00056', rgb: '240,0,86', series: '粉', lore: '品为等级，红中带粉最娇俏' },
  { name: '樱花', hex: '#E7B8C4', rgb: '231,184,196', series: '粉', lore: '樱吹雪时的花瓣色' },
  { name: '退红', hex: '#E1A7B6', rgb: '225,167,182', series: '粉', lore: '褪去浓艳的红，留三分温柔' },
  { name: '黛蓝', hex: '#425066', rgb: '66,80,102', series: '青', lore: '青黛沉蓝，远山含黛' },
  { name: '竹月', hex: '#8F9BC7', rgb: '143,155,199', series: '青', lore: '月照竹林之色，清冷幽静' },
  { name: '天青', hex: '#5B7B8C', rgb: '91,123,140', series: '青', lore: '雨过天青云破处，汝窑之色' },
  { name: '群青', hex: '#4C8DAE', rgb: '76,141,174', series: '青', lore: '颜料"群青"贵比黄金，敦煌壁画的主角' },
  { name: '靛青', hex: '#177CB0', rgb: '23,124,176', series: '青', lore: '青出于蓝而胜于蓝的"青"' },
  { name: '石青', hex: '#1685A9', rgb: '22,133,169', series: '青', lore: '矿物颜料，青绿山水的底色' },
  { name: '青碧', hex: '#48C0A3', rgb: '72,192,163', series: '青', lore: '青与碧之间，水光潋滟' },
  { name: '蟹壳青', hex: '#BEC5C2', rgb: '190,197,194', series: '青', lore: '熟蟹壳的灰青，清冷寡淡' },
  { name: '水蓝', hex: '#D2F0F4', rgb: '210,240,244', series: '青', lore: '清水之蓝，澄澈见底' },
  { name: '湖蓝', hex: '#30DFF3', rgb: '48,223,243', series: '青', lore: '湖水之色，明艳清透' },
  { name: '湛蓝', hex: '#3F5F9F', rgb: '63,95,159', series: '青', lore: '晴朗深空之蓝，湛然' },
  { name: '青冥', hex: '#3276B5', rgb: '50,118,181', series: '青', lore: '青天高处之色，李白"青冥浩荡不见底"' },
  { name: '碧绿', hex: '#017C5A', rgb: '1,124,90', series: '绿', lore: '碧玉之色，温润通透' },
  { name: '翠绿', hex: '#18A675', rgb: '24,166,117', series: '绿', lore: '翠鸟羽毛的绿，明快鲜活' },
  { name: '竹青', hex: '#789262', rgb: '120,146,98', series: '绿', lore: '竹叶青翠，文人案头色' },
  { name: '豆绿', hex: '#9ED048', rgb: '158,208,72', series: '绿', lore: '青豆的嫩绿，生机勃勃' },
  { name: '苔绿', hex: '#8FAD60', rgb: '143,173,96', series: '绿', lore: '石上青苔色，不起眼却坚韧' },
  { name: '艾绿', hex: '#A4C3B2', rgb: '164,195,178', series: '绿', lore: '艾草叶的灰绿，端午的气息' },
  { name: '松花', hex: '#BCE672', rgb: '188,230,114', series: '绿', lore: '松花粉的嫩黄绿' },
  { name: '水绿', hex: '#6F9E8F', rgb: '111,158,143', series: '绿', lore: '绿水青山中的"绿水"' },
  { name: '杏黄', hex: '#FFA631', rgb: '255,166,49', series: '黄', lore: '杏子成熟的黄，御用色之一' },
  { name: '秋香', hex: '#D9B611', rgb: '217,182,17', series: '黄', lore: '秋天的稻香之色，黛玉穿的"秋香色"' },
  { name: '缃色', hex: '#F0C239', rgb: '240,194,57', series: '黄', lore: '缃为浅黄绸，古籍书页的底色' },
  { name: '姜黄', hex: '#FFC773', rgb: '255,199,115', series: '黄', lore: '姜根之色，辛香温润' },
  { name: '藤黄', hex: '#FFB61E', rgb: '255,182,30', series: '黄', lore: '藤黄树的树脂颜料，国画常客' },
  { name: '鹅黄', hex: '#FFF143', rgb: '255,241,67', series: '黄', lore: '雏鹅绒毛的嫩黄，早春色' },
  { name: '赭石', hex: '#845A33', rgb: '132,90,51', series: '褐', lore: '赭石颜料，山石皴染的基本色' },
  { name: '驼色', hex: '#A88462', rgb: '168,132,98', series: '褐', lore: '骆驼毛色，秋冬大衣主角' },
  { name: '棕红', hex: '#9B4400', rgb: '155,68,0', series: '褐', lore: '深棕带红，木器包浆色' },
  { name: '檀', hex: '#B36D61', rgb: '179,109,97', series: '褐', lore: '檀木之色，沉稳安神' },
  { name: '黎', hex: '#75664D', rgb: '117,102,77', series: '褐', lore: '黎明前的苍褐色' },
  { name: '黧', hex: '#5D513C', rgb: '93,81,60', series: '褐', lore: '黑黄相杂，老树皮的颜色' },
  { name: '月白', hex: '#D6ECF0', rgb: '214,236,240', series: '白', lore: '月光之色，极淡的青白，非纯白' },
  { name: '缟素', hex: '#F6F0E6', rgb: '246,240,230', series: '白', lore: '素绢之色，丧服与素衣' },
  { name: '皦玉', hex: '#F6F1E7', rgb: '246,241,231', series: '白', lore: '美玉透光之色，白而有温' },
  { name: '鸭卵青', hex: '#E0EEE8', rgb: '224,238,232', series: '白', lore: '青鸭蛋壳的淡青白' },
  { name: '鸦青', hex: '#424C50', rgb: '66,76,80', series: '墨', lore: '乌鸦羽毛的黑青，深沉内敛' },
  { name: '玄青', hex: '#3D3B4F', rgb: '61,59,79', series: '墨', lore: '玄为黑中带赤，庄重' },
  { name: '相思灰', hex: '#565656', rgb: '86,86,86', series: '墨', lore: '相思成灰，莫失莫忘的灰' },
  { name: '缁色', hex: '#493131', rgb: '73,49,49', series: '墨', lore: '黑色僧衣之色，谦卑' },
  { name: '乌黑', hex: '#392F41', rgb: '57,47,65', series: '墨', lore: '乌木之色，黑中透紫' },
  { name: '漆黑', hex: '#161823', rgb: '22,24,35', series: '墨', lore: '如漆之夜，最纯粹的黑' },
  { name: '煤黑', hex: '#312520', rgb: '49,37,32', series: '墨', lore: '煤炭之色，烟火气' },
]

const SERIES = ['红', '粉', '紫', '青', '绿', '黄', '褐', '白', '墨'] as const
type Series = (typeof SERIES)[number]

// ── 确定性哈希（FNV-1a） ────────────────────────────────────────────────
function fnv(str: string): number {
  let h = 2166136261
  for (const ch of str) {
    h ^= ch.codePointAt(0) ?? 0
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

interface CalendarDate { y: number; m: number; d: number }

function parseDate(input: string | undefined): CalendarDate {
  if (!input) {
    const now = new Date()
    return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() }
  }
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(input))
  if (!match) throw new Error(`日期格式应为 YYYY-MM-DD，收到：${JSON.stringify(input)}`)
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) }
}

function dayOfYear({ y, m, d }: CalendarDate): number {
  return Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000) + 1
}

function fmt(c: Color): string {
  return `**${c.name}** ${c.hex} · RGB(${c.rgb}) · ${c.series}系\n  📜 ${c.lore}`
}

// ── 工具实现 ─────────────────────────────────────────────────────────────
interface SearchArgs { keyword?: string }
function colorSearch(args: SearchArgs): string {
  const kw = String(args.keyword ?? '').trim()
  if (!kw) throw new Error('请提供 keyword（名称或典故关键词）')
  const hits = COLORS.filter(c => c.name.includes(kw) || c.lore.includes(kw) || c.series.includes(kw) || c.hex.toLowerCase().includes(kw.toLowerCase()))
  if (hits.length === 0) return `未找到与 "${kw}" 相关的传统色。试试：${COLORS.map(c => c.name).slice(0, 10).join('、')} 等（共 ${COLORS.length} 色）。`
  const lines = [`🔍 找到 ${hits.length} 个与 "${kw}" 相关的传统色：`, '']
  for (const c of hits) lines.push(fmt(c))
  return lines.join('\n')
}

interface OfDayArgs { date?: string }
function colorOfDay(args: OfDayArgs): string {
  const date = parseDate(args.date)
  const seed = `${date.y}-${date.m}-${date.d}`
  const c = COLORS[fnv(seed) % COLORS.length] ?? COLORS[0]!
  const lines = [`🗓️ ${date.y}年${date.m}月${date.d}日的今日色：`, '', fmt(c)]
  lines.push('', `（按日期稳定轮换，共 ${COLORS.length} 色）`)
  return lines.join('\n')
}

interface PaletteArgs { series?: string; seed?: string }
function colorPalette(args: PaletteArgs): string {
  const series = String(args.series ?? '红')
  if (!(SERIES as readonly string[]).includes(series)) throw new Error(`未知色系：${series}（可选：${SERIES.join(' / ')}）`)
  const pool = COLORS.filter(c => c.series === series)
  const start = fnv(String(args.seed ?? 'palette')) % pool.length
  const colors: Color[] = []
  for (let i = 0; i < 4; i++) colors.push(pool[(start + i * 7) % pool.length]!)
  const lines = [`🎨 ${series}系和谐色板（seed=${JSON.stringify(args.seed ?? '')}）：`, '']
  for (const c of colors) lines.push(`- ${fmt(c)}`)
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
  color_search: {
    name: 'color_search',
    description: '按名称/典故/色系关键词搜索中国传统色，返回名称、HEX、RGB、典故。',
    inputSchema: {
      type: 'object',
      properties: { keyword: { type: 'string', description: '关键词：色名或典故或色系（如"黛""月""红"）' } },
      required: ['keyword'],
    },
    run: colorSearch,
  },
  color_of_day: {
    name: 'color_of_day',
    description: '按日期稳定返回一个"今日色"（含典故），date 省略则今天。',
    inputSchema: {
      type: 'object',
      properties: { date: { type: 'string', description: '日期 YYYY-MM-DD，省略则今天' } },
    },
    run: colorOfDay,
  },
  color_palette: {
    name: 'color_palette',
    description: '按色系出一组 4 色和谐色板（红/粉/紫/青/绿/黄/褐/白/墨）。',
    inputSchema: {
      type: 'object',
      properties: {
        series: { type: 'string', description: '色系：红/粉/紫/青/绿/黄/褐/白/墨', default: '红' },
        seed: { description: '任意字符串种子，同种子同色板' },
      },
    },
    run: colorPalette,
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
      serverInfo: { name: 'chinese-colors-mcp', version: '0.0.1' },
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
