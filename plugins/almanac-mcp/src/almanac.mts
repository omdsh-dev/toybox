#!/usr/bin/env node
/**
 * almanac-mcp — 老黄历·今日宜忌 MCP 服务器（零依赖，纯 Node 内置模块）
 *
 * DSH 仓库插件格式（.dsh-plugin）：stdio 服务器，MCP 协议走换行分隔 JSON。
 * 源码为 TypeScript（src/almanac.mts），由 toybox 构建链编译为单文件
 * .dsh-plugin/server/almanac.mjs（tsc 类型擦除，零运行时依赖）。
 *
 * 工具：
 *   yi_ji     今日宜忌：干支日/五行/宜/忌/冲煞/幸运方向 + 星期彩蛋
 *   chou_qian 抽签：上上/上/中/下四档签文 + 白话解（支持 seed 稳定复现）
 *   tang_shi  每日一诗：按日期稳定选一首唐诗
 *
 * 免责声明：干支与宜忌为简化推算（公历基准 1900-01-31 甲子日），
 * 不含农历/节气/神煞，仅供娱乐，请勿用于真实择日决策。
 */

import { createInterface } from 'node:readline'
import process from 'node:process'

// ── 基础历法数据 ─────────────────────────────────────────────────────────
const TIAN_GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸']
const DI_ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥']
const GAN_WUXING = ['木', '木', '火', '火', '土', '土', '金', '金', '水', '水']
// 地支六冲：冲 X 生肖
const CHONG: Record<string, string> = {
  子: '马', 午: '鼠', 丑: '羊', 未: '牛', 寅: '猴', 申: '虎',
  卯: '鸡', 酉: '兔', 辰: '狗', 戌: '龙', 巳: '猪', 亥: '蛇',
}

// ── 宜忌池（按天干五行） ────────────────────────────────────────────────
interface YiJiPool { yi: string[]; ji: string[] }
const YI_JI: Record<string, YiJiPool> = {
  木: { yi: ['学习进修', '播种育苗', '植树绿化', '规划布局'], ji: ['砍伐树木', '鲁莽决断', '轻诺寡信'] },
  火: { yi: ['发布上线', '表达沟通', '创新试验', '自我展示'], ji: ['与人争吵', '冲动消费', '熬夜硬撑'] },
  土: { yi: ['奠基动土', '稳定投资', '整理归档', '修复债务'], ji: ['临时变更计划', '远行搬家', '投机取巧'] },
  金: { yi: ['谈判签约', '清算对账', '断舍离', '复盘总结'], ji: ['借贷担保', '感情用事', '意气用事'] },
  水: { yi: ['出行交流', '冥想放松', '学习外语', '审时度势'], ji: ['冒险投机', '涉险远足', '优柔寡断'] },
}
// 星期彩蛋（周一=0）
const WEEKDAY_BONUS: YiJiPool[] = [
  { yi: ['开会对齐', '制定本周计划'], ji: ['摸鱼', '临时改需求'] },
  { yi: ['攻克难题', '写最难的那块代码'], ji: ['拖延', '同时开三个任务'] },
  { yi: ['跨部门沟通', '代码评审'], ji: ['拍脑袋定方案', '在评审里纠结命名'] },
  { yi: ['冲刺收尾', '补测试'], ji: ['加班到深夜', '上线前临时加功能'] },
  { yi: ['发布上线', '写周报'], ji: ['临下班开新需求会', '改别人刚合入的代码'] },
  { yi: ['陪家人', '补觉', '爬山'], ji: ['打开电脑', '想工作'] },
  { yi: ['复盘本周', '规划下周'], ji: ['焦虑下周', '报复性熬夜'] },
]

// ── 签文池 ──────────────────────────────────────────────────────────────
interface Qian { level: string; poem: string; note: string }
const QIAN_POOL: Qian[] = [
  { level: '上上', poem: '飞龙在天利见大人，云从龙兮风从虎。\n守正出奇终有日，一鸣惊人动九垓。', note: '大吉之兆。手头的事可以放开手脚去做，关键节点果断出手。' },
  { level: '上上', poem: '枯木逢春发新枝，否极泰来正此时。\n莫道前路多荆棘，柳暗花明又一村。', note: '低谷即将过去。坚持当前方向，转机就在眼前。' },
  { level: '上', poem: '山重水复疑无路，稳扎稳打自通途。\n不争一时之长短，笑到最后方为赢。', note: '中吉。别急，按节奏推进，稳字当头。' },
  { level: '上', poem: '他山之石可攻玉，借力而行省三分。\n三人行必有我师，虚心求教福自来。', note: '适合合作与请教。今天别单打独斗。' },
  { level: '上', poem: '磨刀不误砍柴工，厚积薄发待东风。\n今日沉潜非懈怠，他日一飞冲天时。', note: '适合学习与积累。暂时看不到成果是正常的。' },
  { level: '中', poem: '进退维谷两茫茫，且行且看莫慌张。\n留得青山在不怕，来日方长细思量。', note: '平签。今天不适合做重大决定，先观察。' },
  { level: '中', poem: '半途风雨半途晴，顺逆皆是修行程。\n心平气和观自在，得失之间见真章。', note: '平常心。有起伏是常态，别被情绪带节奏。' },
  { level: '中', poem: '欲速则不达，贪多嚼不烂。\n少即是多慢即快，脚踏实地步步安。', note: '提示精简。今天砍掉一半任务清单，只做最重要的。' },
  { level: '中', poem: '众口铄金积毁销骨，耳听为虚眼见为实。\n兼听则明偏信则暗，独立思考最要紧。', note: '提醒辨别信息。今天收到的消息，先验证再相信。' },
  { level: '下', poem: '屋漏偏逢连夜雨，行船又遇打头风。\n谨言慎行避锋芒，韬光养晦待天晴。', note: '小凶。今天低调为上，重要的事推迟到明天。' },
  { level: '下', poem: '画饼充饥终是空，镜花水月一场梦。\n脚踏实地莫空想，一屋不扫难扫天下。', note: '提醒务实。别被宏大叙事冲昏头，先把手头小事做好。' },
  { level: '下', poem: '病来如山倒，病去如抽丝。\n今日宜休整，不宜硬逞强。', note: '提示休息。身体或状态不佳时，硬扛只会更糟。' },
]

// ── 唐诗池（按日期稳定轮换） ────────────────────────────────────────────
interface Poem { author: string; title: string; text: string }
const TANG_SHI: Poem[] = [
  { author: '李白', title: '静夜思', text: '床前明月光，疑是地上霜。\n举头望明月，低头思故乡。' },
  { author: '孟浩然', title: '春晓', text: '春眠不觉晓，处处闻啼鸟。\n夜来风雨声，花落知多少。' },
  { author: '王之涣', title: '登鹳雀楼', text: '白日依山尽，黄河入海流。\n欲穷千里目，更上一层楼。' },
  { author: '李白', title: '望庐山瀑布', text: '日照香炉生紫烟，遥看瀑布挂前川。\n飞流直下三千尺，疑是银河落九天。' },
  { author: '王维', title: '相思', text: '红豆生南国，春来发几枝。\n愿君多采撷，此物最相思。' },
  { author: '李绅', title: '悯农（其一）', text: '春种一粒粟，秋收万颗子。\n四海无闲田，农夫犹饿死。' },
  { author: '柳宗元', title: '江雪', text: '千山鸟飞绝，万径人踪灭。\n孤舟蓑笠翁，独钓寒江雪。' },
  { author: '孟郊', title: '游子吟', text: '慈母手中线，游子身上衣。\n临行密密缝，意恐迟迟归。\n谁言寸草心，报得三春晖。' },
  { author: '白居易', title: '赋得古原草送别', text: '离离原上草，一岁一枯荣。\n野火烧不尽，春风吹又生。\n远芳侵古道，晴翠接荒城。\n又送王孙去，萋萋满别情。' },
  { author: '张继', title: '枫桥夜泊', text: '月落乌啼霜满天，江枫渔火对愁眠。\n姑苏城外寒山寺，夜半钟声到客船。' },
]

// ── 历法计算 ────────────────────────────────────────────────────────────
interface CalendarDate { y: number; m: number; d: number }

function parseDate(input: string | undefined): CalendarDate {
  if (input === undefined || input === null || input === '') {
    const now = new Date()
    return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() }
  }
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(input))
  if (!match) throw new Error(`日期格式应为 YYYY-MM-DD，收到：${JSON.stringify(input)}`)
  const y = Number(match[1]); const m = Number(match[2]); const d = Number(match[3])
  if (m < 1 || m > 12 || d < 1 || d > 31) throw new Error(`日期越界：${input}`)
  return { y, m, d }
}

interface Ganzhi { gan: string; zhi: string; index: number }

function dayGanzhi({ y, m, d }: CalendarDate): Ganzhi {
  // 基准：1900-01-31 = 甲子日（index 0）
  const days = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(1900, 0, 31)) / 86400000)
  const index = ((days % 60) + 60) % 60
  return { gan: TIAN_GAN[index % 10] ?? '', zhi: DI_ZHI[index % 12] ?? '', index }
}

function yearGanzhi(y: number): Ganzhi {
  const index = (((y - 4) % 60) + 60) % 60
  return { gan: TIAN_GAN[index % 10] ?? '', zhi: DI_ZHI[index % 12] ?? '', index }
}

function dayOfYear({ y, m, d }: CalendarDate): number {
  return Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000) + 1
}

// ── 工具实现 ─────────────────────────────────────────────────────────────
interface YiJiArgs { date?: string; verbose?: boolean }
function yiJi(args: YiJiArgs): string {
  const date = parseDate(args.date)
  const yg = yearGanzhi(date.y)
  const dg = dayGanzhi(date)
  const wuxing = GAN_WUXING[TIAN_GAN.indexOf(dg.gan)] ?? '土'
  const pool = YI_JI[wuxing] ?? { yi: [], ji: [] }
  const weekday = new Date(Date.UTC(date.y, date.m - 1, date.d)).getUTCDay()
  const bonus = WEEKDAY_BONUS[weekday] ?? { yi: [], ji: [] }
  const chong = CHONG[dg.zhi] ?? '？'
  const lines = [
    `📅 ${date.y}年${date.m}月${date.d}日（星期${'日一二三四五六'[weekday] ?? '?'}）`,
    `🧮 干支：${yg.gan}${yg.zhi}年 · ${dg.gan}${dg.zhi}日`,
    `🌿 五行属${wuxing}`,
    `✅ 宜：${[...pool.yi, ...bonus.yi].join('、')}`,
    `❌ 忌：${[...pool.ji, ...bonus.ji].join('、')}`,
    `⚡ 冲煞：冲${chong}（${dg.zhi}）`,
    `🧭 幸运方向：${['东', '南', '西', '北'][(dg.index + weekday) % 4] ?? '?'}`,
  ]
  if (args.verbose) {
    lines.push('', '📖 说明：宜忌为按天干五行的简化推算，含星期彩蛋，仅供娱乐。')
  }
  return lines.join('\n')
}

interface ChouQianArgs { seed?: string | number }
function chouQian(args: ChouQianArgs): string {
  const seed = args.seed ?? String(Date.now())
  let h = 2166136261
  for (const ch of String(seed)) {
    h ^= ch.codePointAt(0) ?? 0; h = Math.imul(h, 16777619)
  }
  const q = QIAN_POOL[((h >>> 0) % QIAN_POOL.length + QIAN_POOL.length) % QIAN_POOL.length] ?? QIAN_POOL[0]!
  return [
    `🎋 第 ${((h >>> 0) % 100) + 1} 签 · ${q.level}签`,
    '',
    q.poem,
    '',
    `📜 解：${q.note}`,
    `（seed=${JSON.stringify(seed)}，可复现）`,
  ].join('\n')
}

interface TangShiArgs { date?: string }
function tangShi(args: TangShiArgs): string {
  const date = parseDate(args.date)
  const poem = TANG_SHI[(dayOfYear(date) - 1) % TANG_SHI.length] ?? TANG_SHI[0]!
  return `📖 《${poem.title}》· ${poem.author}\n\n${poem.text}`
}

// ── MCP 协议 ─────────────────────────────────────────────────────────────
interface ToolDef {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  run: (args: any) => string | Promise<string>
}

const TOOLS: Record<string, ToolDef> = {
  yi_ji: {
    name: 'yi_ji',
    description: '查询某天的宜忌与运势：干支日、五行、宜/忌清单、冲煞、幸运方向。date 省略时用今天。',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: '日期 YYYY-MM-DD，省略则今天' },
        verbose: { type: 'boolean', description: 'true 时附上算法说明', default: false },
      },
    },
    run: yiJi,
  },
  chou_qian: {
    name: 'chou_qian',
    description: '抽一支签（上上/上/中/下），附签诗与白话解。传 seed 可稳定复现同一支签。',
    inputSchema: {
      type: 'object',
      properties: {
        seed: { description: '任意字符串/数字种子，同种子同签' },
      },
    },
    run: chouQian,
  },
  tang_shi: {
    name: 'tang_shi',
    description: '每日一诗：按日期稳定返回一首唐诗全文（作者 + 诗）。',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: '日期 YYYY-MM-DD，省略则今天' },
      },
    },
    run: tangShi,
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
    const clientVersion = params?.protocolVersion ?? '2025-06-18'
    return respond(id, {
      protocolVersion: clientVersion,
      capabilities: { tools: {} },
      serverInfo: { name: 'almanac-mcp', version: '0.0.1' },
    })
  }
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return // 通知无响应
  }
  if (method === 'ping') return respond(id, {})
  if (method === 'tools/list') {
    return respond(id, {
      tools: Object.values(TOOLS).map(({ name, description, inputSchema }) => ({
        name, description, inputSchema,
      })),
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
