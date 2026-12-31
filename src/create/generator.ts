/**
 * 星卡草稿生成：双通道（AI 显性化 / 本地模板兜底）
 *
 * 通道 A（有 window.P2S_LLM_ENDPOINT）：POST 到自建代理，按 SSE 逐段接收，
 *   边收边 onSection 回调做打字机式渲染；任何环节失败立即回退通道 B 并标记 fallback。
 * 通道 B（无配置 / 失败）：本地模板 draftFromAbstract() —— **函数体逐字节未改动**，
 *   不上传、不需要 Key、可预期可校对。
 *
 * 前端不存任何密钥、不绑定任何厂商；接口契约见 docs/llm-api.md。
 */
import type { StarCard, StarQuiz } from '../content'
import { categoryOf } from '../config/categories'
import { SUBJECTS, type PaperSample } from './samples'

export interface DraftQuiz {
  question: string
  /** 3 个选项，第 1 个是正确答案 */
  options: [string, string, string]
}

export interface Draft {
  title: string
  subject: string
  subjectIcon: string
  emoji: string
  colorKey: string
  avatar: string
  from: string
  abstract: string
  what: string
  how: string
  wow: string
  quiz: DraftQuiz[]
  /** 是否为示例改写稿（创作页会明确打标） */
  demo: boolean
  /** AI 通道成功生成的初稿：署名会追加「由 AI 协助改写 · 志愿者校对」 */
  aiAssisted?: boolean
  /** AI 通道失败、已回退本地模板 */
  fallback?: boolean
  /** 服务端 meta.starNumber，仅作展示，不参与答题 */
  starNumber?: number
}

const OPTION_ICONS = ['🔵', '🟡', '🟢'] as const
const DISTRACTORS = [
  '因为它会一点点魔法', '因为有谁在旁边帮忙', '因为天气刚刚好',
  '因为它偷偷练了很久', '因为星星给它指了路', '因为它睡着了',
  '因为有人在远处喊它', '因为它穿了隐形斗篷',
]

/**
 * 只清理首尾空白与残留标点，绝不截断。
 * 原来的 clip(s, n) 会把学术长句砍成「…」残句，更糟的是 quiz 正确项
 * 被 clip(how, 12) 砍掉半句，孩子看到的答案根本不完整（P0 bug）。
 * 现在超长交给大人在校对页精简：longDraftWarnings() 给提示，但内容不丢。
 */
function tidy(s: string): string {
  return s.trim().replace(/[，,、；;：:\s]+$/, '').trim()
}

/** 超长草稿的点名提示（软提示，不阻止投递；与 .cr-msg 分开，黄金快照不受影响） */
export function longDraftWarnings(d: Partial<Draft>): string[] {
  const LIMIT = 26
  const names: string[] = []
  const scan = (label: string, v?: string): void => {
    if ((v ?? '').trim().length > LIMIT) names.push(label)
  }
  scan('星卡名字', d.title)
  scan('第一拍', d.what)
  scan('第二拍', d.how)
  scan('第三拍', d.wow)
  ;(d.quiz ?? []).forEach((q, i) => q.options.forEach((o, j) => scan(`第 ${i + 1} 题第 ${j + 1} 个选项`, o)))
  return names
}

/** 句首学术引导词：只清理引导短语，不能把整句吞掉（否则三拍会重复） */
const ACADEMIC_LEAD = /^(本研究|本实验|我们|该研究|结果显示|结果表明|数据显示|实验表明|研究显示|数值模拟|风洞实验|拉伸试验|实验|研究)/

function cleanAcademic(s: string): string {
  let t = s.trim()
  if (ACADEMIC_LEAD.test(t)) {
    const comma = t.search(/[，,]/)
    // 引导词后面跟着一个短状语时才整段删；没有逗号就只删引导词本身
    if (comma > -1 && comma < 24) t = t.slice(comma + 1)
    else t = t.replace(ACADEMIC_LEAD, '')
  }
  return t
    .replace(/^(该|其)/, '')
    .replace(/表明|显示|指出|证实/g, '其实是')
    .replace(/显著|大幅|逐步|持续|据此/g, '')
    .trim()
}

/** 只贴了摘要时，把它拆成三拍并生成一套可校对的初稿 */
export function draftFromAbstract(subject: string, abstract: string): Partial<Draft> {
  const sentences = abstract
    .split(/[。；;！!?？\n]/)
    .map(cleanAcademic)
    .filter((s) => s.length > 6)
  // 每拍用自己的句子；句子不够时用口语兜底，绝不重复上一拍
  const fallback = [
    '科学家发现了一件平时看不见的小事',
    '仔细一看，里面藏着一个有意思的小机关',
    '知道这个秘密以后，下次见到它就能讲给朋友听啦',
  ]
  const what = tidy(sentences[0] || fallback[0])
  const how = tidy(sentences[1] || fallback[1])
  const wow = tidy(sentences[2] || fallback[2])
  const subj = SUBJECTS.find((s) => s.name === subject) ?? SUBJECTS[0]
  // 自动标题只作占位：完整摘要首句，明确提示大人改成孩子看得懂的问句
  const autoTitle = sentences[0]
    ? tidy(sentences[0])
    : '一颗新的小星星'
  return {
    title: autoTitle,
    subject: subj.name,
    subjectIcon: subj.icon,
    abstract,
    what, how, wow,
    quiz: [
      { question: '这件事是因为什么呀？', options: [tidy(how), DISTRACTORS[0], DISTRACTORS[1]] },
      { question: '科学家仔细看，发现了什么？', options: [tidy(what), DISTRACTORS[2], DISTRACTORS[3]] },
      { question: '知道这个小秘密之后会怎样？', options: [tidy(wow), DISTRACTORS[4], DISTRACTORS[5]] },
    ],
    demo: false,
  }
}

/* ==========================================================================
 * AI 通道：detectLLM / generateDraft / rewriteBeat（契约见 docs/llm-api.md）
 * ========================================================================== */

export type SectionKey = 'title' | 'story1' | 'story2' | 'story3' | 'quiz1' | 'quiz2' | 'quiz3'
const SECTION_KEYS: readonly SectionKey[] = ['title', 'story1', 'story2', 'story3', 'quiz1', 'quiz2', 'quiz3']
const STORY_KEYS: readonly SectionKey[] = ['story1', 'story2', 'story3']
const QUIZ_KEYS: readonly SectionKey[] = ['quiz1', 'quiz2', 'quiz3']
const LLM_TIMEOUT_MS = 15_000
const TYPE_CHUNK = 2
const TYPE_DELAY_MS = 14

interface LLMRequest {
  task: 'kid_story'
  abstract: string
  meta: { university: string; author: string }
  rewrite?: { section: SectionKey; current: string }
}

interface LLMEvent {
  type?: unknown
  key?: unknown
  text?: unknown
  cardId?: unknown
  starNumber?: unknown
}

export interface LLMOptions {
  subject: string
  abstract: string
  university?: string
  author?: string
  onSection?: (key: SectionKey, text: string) => void
}

export interface GenerateResult {
  draft: Partial<Draft>
  fallback: boolean
  aiAssisted: boolean
  starNumber?: number
}

export interface RewriteOptions {
  section: SectionKey
  current: string
  abstract: string
  university?: string
  author?: string
  onSection?: (key: SectionKey, text: string) => void
}

/** 是否配置了 AI 代理：值存在且以 http 开头；不校验厂商、不读密钥 */
export function detectLLM(): boolean {
  try {
    const v = (globalThis as { P2S_LLM_ENDPOINT?: unknown }).P2S_LLM_ENDPOINT
    return typeof v === 'string' && /^http/i.test(v.trim())
  } catch { return false }
}

function llmEndpoint(): string {
  try {
    const v = (globalThis as { P2S_LLM_ENDPOINT?: unknown }).P2S_LLM_ENDPOINT
    return typeof v === 'string' ? v.trim() : ''
  } catch { return '' }
}

const delay = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms))

/** 把一个 section 的文本按字累积回调，做出打字机式逐段渲染 */
async function typeSection(
  key: SectionKey,
  text: string,
  cb: (k: SectionKey, t: string) => void,
  signal: AbortSignal,
): Promise<void> {
  const chars = Array.from(text)
  let acc = ''
  for (let i = 0; i < chars.length; i += TYPE_CHUNK) {
    if (signal.aborted) throw new Error('llm aborted')
    acc += chars.slice(i, i + TYPE_CHUNK).join('')
    cb(key, acc)
    if (i + TYPE_CHUNK < chars.length) await delay(TYPE_DELAY_MS)
  }
  if (!acc) cb(key, text)
}

function isJson(s: string): boolean {
  try { JSON.parse(s); return true } catch { return false }
}

/**
 * 原生 SSE 解析：fetch + ReadableStream + TextDecoder，无第三方 SDK。
 * 支持标准空行分隔；也宽容「每行一个 JSON、不打空行」的代理写法。
 */
async function readSSE(res: Response, onEvent: (ev: LLMEvent) => Promise<void> | void): Promise<void> {
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  let dataLines: string[] = []
  const flush = async () => {
    if (!dataLines.length) return
    const raw = dataLines.join('\n')
    dataLines = []
    let ev: LLMEvent
    try { ev = JSON.parse(raw) as LLMEvent } catch { throw new Error('invalid SSE JSON') }
    await onEvent(ev)
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    let nl = buf.indexOf('\n')
    while (nl >= 0) {
      let line = buf.slice(0, nl)
      buf = buf.slice(nl + 1)
      if (line.endsWith('\r')) line = line.slice(0, -1)
      if (line === '') { await flush(); nl = buf.indexOf('\n'); continue }
      if (line.startsWith(':')) { nl = buf.indexOf('\n'); continue }
      if (line.startsWith('data:')) {
        const d = line.slice(5).trim()
        dataLines.push(d)
        if (dataLines.length === 1 && isJson(d)) await flush()
      }
      // event: / id: / retry: 一律忽略
      nl = buf.indexOf('\n')
    }
  }
  buf += decoder.decode()
  const tail = buf.replace(/\r$/, '').trim()
  if (tail.startsWith('data:')) dataLines.push(tail.slice(5).trim())
  await flush()
}

/**
 * 发一次请求并收完整条流。非 200 / 非流式 / 无 body / 超时 / JSON 失败都会抛错，
 * 由上层统一降级。filterKey 存在时只对那一个 section 做回调（单段重写用）。
 */
async function callLLM(
  payload: LLMRequest,
  onSection?: (key: SectionKey, text: string) => void,
  filterKey?: SectionKey,
): Promise<{ sections: Partial<Record<SectionKey, string>>; starNumber?: number }> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), LLM_TIMEOUT_MS)
  try {
    const res = await fetch(llmEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`llm HTTP ${res.status}`)
    const ct = res.headers.get('content-type') ?? ''
    if (ct && !/event-stream|text\/plain|octet-stream/i.test(ct)) throw new Error('llm not a stream')
    if (!res.body) throw new Error('llm no body')

    const sections: Partial<Record<SectionKey, string>> = {}
    let starNumber: number | undefined
    let sawDone = false
    await readSSE(res, async (ev) => {
      if (ev.type === 'meta') {
        if (typeof ev.starNumber === 'number' && Number.isFinite(ev.starNumber)) starNumber = ev.starNumber
        return
      }
      if (ev.type === 'done') { sawDone = true; return }
      if (ev.type === 'section') {
        if (typeof ev.key !== 'string' || !SECTION_KEYS.includes(ev.key as SectionKey)) throw new Error('llm bad key')
        if (typeof ev.text !== 'string' || !ev.text.trim()) throw new Error('llm bad text')
        const key = ev.key as SectionKey
        sections[key] = ev.text
        if (onSection && (!filterKey || filterKey === key)) {
          await typeSection(key, ev.text, onSection, controller.signal)
        }
        return
      }
      // 未知 type 忽略（前向兼容），但 JSON 必须合法
    })
    if (!sawDone) throw new Error('llm missing done')
    return { sections, starNumber }
  } finally {
    window.clearTimeout(timer)
  }
}

/**
 * quiz 的管道文本 → 现有 DraftQuiz 结构。
 * 约定：题干|选项...|正确选项序号（1-based）；末尾纯数字视为序号。
 * 正确项旋转到 options[0]，与 makeCard 的 `correct: i === 0` 保持一致。
 * 短形式只有 2 个选项时补一个中性干扰项，保证 validateDraft 不把它过滤掉。
 */
export function parseQuizText(text: string): DraftQuiz {
  const parts = text.split('|').map((s) => s.trim()).filter(Boolean)
  if (parts.length < 3) throw new Error('quiz needs question + 2 options')
  const question = parts[0]
  let opts = parts.slice(1)
  let idx = 1
  const last = opts[opts.length - 1]
  if (last !== undefined && /^\d+$/.test(last) && opts.length <= 4) {
    idx = Number(last)
    opts = opts.slice(0, -1)
  }
  if (opts.length < 2) throw new Error('quiz needs at least 2 options')
  if (idx < 1 || idx > opts.length) idx = 1
  const correct = opts[idx - 1]
  const others = opts.filter((_, i) => i !== idx - 1)
  const ordered = [correct, ...others]
  while (ordered.length < 3) ordered.push('都不是哦')
  return { question, options: [ordered[0], ordered[1], ordered[2]] }
}

/** 把收到的章节组装成现有 Draft 结构；缺关键段 / 有效题不足 → 抛错降级 */
function sectionsToDraft(subject: string, abstract: string, s: Partial<Record<SectionKey, string>>): Partial<Draft> {
  if (!s.title?.trim() || STORY_KEYS.some((k) => !s[k]?.trim())) throw new Error('llm incomplete sections')
  const quiz: DraftQuiz[] = []
  for (const k of QUIZ_KEYS) {
    const t = s[k]
    if (!t) continue
    try { quiz.push(parseQuizText(t)) } catch { /* 该题无效就跳过，最后按数量判定 */ }
  }
  if (quiz.length < 2) throw new Error('llm not enough quiz')
  const subj = SUBJECTS.find((x) => x.name === subject) ?? SUBJECTS[0]
  return {
    title: s.title,
    subject: subj.name,
    subjectIcon: subj.icon,
    abstract,
    what: s.story1!, how: s.story2!, wow: s.story3!,
    quiz,
    demo: false,
  }
}

function basePayload(opts: { abstract: string; university?: string; author?: string }): LLMRequest {
  return {
    task: 'kid_story',
    abstract: opts.abstract,
    meta: { university: opts.university ?? '', author: opts.author ?? '' },
  }
}

/**
 * 双通道入口：
 *  - 无配置：直接返回本地模板结果（fallback=false / aiAssisted=false），输出逐字节不变；
 *  - 有配置：流式生成，失败一律回退本地模板并标记 fallback=true。
 */
export async function generateDraft(opts: LLMOptions): Promise<GenerateResult> {
  if (!detectLLM()) {
    return { draft: draftFromAbstract(opts.subject, opts.abstract), fallback: false, aiAssisted: false }
  }
  try {
    const r = await callLLM(basePayload(opts), opts.onSection)
    const draft = sectionsToDraft(opts.subject, opts.abstract, r.sections)
    return {
      draft: { ...draft, aiAssisted: true, fallback: false, starNumber: r.starNumber },
      fallback: false,
      aiAssisted: true,
      starNumber: r.starNumber,
    }
  } catch {
    return {
      draft: { ...draftFromAbstract(opts.subject, opts.abstract), fallback: true, aiAssisted: false },
      fallback: true,
      aiAssisted: false,
    }
  }
}

/**
 * 单段重写：携带 rewrite 字段重新请求，只返回该段文本；失败返回 null（不改动现有文本）。
 * 契约支持 title / story1~3 / quiz1~3，UI 目前只在 story1~3 上暴露按钮。
 */
export async function rewriteBeat(opts: RewriteOptions): Promise<string | null> {
  if (!detectLLM()) return null
  const payload: LLMRequest = {
    ...basePayload(opts),
    rewrite: { section: opts.section, current: opts.current },
  }
  try {
    const r = await callLLM(payload, opts.onSection, opts.section)
    const text = r.sections[opts.section]
    return typeof text === 'string' && text.trim() ? text : null
  } catch { return null }
}

/* ==========================================================================
 * 草稿 → 星卡（以下为原有逻辑，仅追加 aiAssisted / starNumber / AI 署名）
 * ========================================================================== */

export function emptyDraft(): Draft {
  return {
    title: '', subject: '生命科学', subjectIcon: '🌱', emoji: '✨',
    colorKey: 'mint', avatar: '🧑‍🎓', from: '', abstract: '',
    what: '', how: '', wow: '',
    quiz: [
      { question: '', options: ['', '', ''] },
      { question: '', options: ['', '', ''] },
      { question: '', options: ['', '', ''] },
    ],
    demo: false,
  }
}

export function sampleToDraft(s: PaperSample): Draft {
  return {
    title: s.title,
    subject: s.subject,
    subjectIcon: s.subjectIcon,
    emoji: s.emoji,
    colorKey: s.colorKey,
    avatar: s.avatar,
    from: '示例改写稿 · 待替换真实署名',
    abstract: s.abstract,
    what: s.what,
    how: s.how,
    wow: s.wow,
    quiz: s.quiz.map((q) => ({ question: q.question, options: [...q.options] as [string, string, string] })),
    demo: true,
  }
}

function hashFlowers(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return 6 + (Math.abs(h) % 13)
}

export function newCardId(): string {
  return `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

/** 把校对好的草稿变成孩子端能直接玩的 StarCard */
export function makeCard(d: Draft, id: string = newCardId()): StarCard {
  const segments = [
    {
      icon: d.subjectIcon,
      text: d.what.trim(),
      speech: `${d.what.trim()}。你有没有想过，这是为什么呢呀？`,
    },
    {
      icon: '🔍',
      text: `原来，${d.how.trim()}`,
      speech: `原来呀，${d.how.trim()}。是不是有点意想不到？`,
    },
    {
      icon: '✨',
      text: `所以，${d.wow.trim()}`,
      speech: `所以呀，${d.wow.trim()}！下次再见到它，你就知道这个小秘密啦。`,
    },
  ]
  const quiz: StarQuiz[] = d.quiz
    .filter((q) => q.question.trim() && q.options.every((o) => o.trim()))
    .map((q) => ({
      question: q.question.trim(),
      options: q.options.map((label, i) => ({
        icon: OPTION_ICONS[i] ?? '⚪',
        label: label.trim(),
        correct: i === 0,
      })),
    }))
  const baseFrom = d.from.trim() || '摘星工坊 · 待署名'
  // AI 成功时在数据层追加署名：创作页预览/故事墙/长图与孩子端卡面都读 card.from，一处生效处处生效
  const from = d.aiAssisted ? `${baseFrom} · 由 AI 协助改写 · 志愿者校对` : baseFrom
  return {
    id,
    subject: d.subject.trim() || '科学小发现',
    subjectIcon: d.subjectIcon || '✨',
    colorKey: d.colorKey,
    title: d.title.trim() || '一颗新的小星星',
    emoji: d.emoji || '✨',
    avatar: d.avatar || '🧑‍🎓',
    segments,
    quiz,
    flowers: hashFlowers(id),
    from,
    origin: 'submitted',
    abstract: d.abstract.trim(),
    demo: d.demo,
    aiAssisted: !!d.aiAssisted,
    starNumber: d.starNumber,
    // 由学科自动归到四颗星球之一；大人不必额外选，孩子端按星球就能找到它
    category: categoryOf(d.subject),
  }
}

/** 生成前的必填校验：给孩子的内容不允许出现空段或空题 */
export function validateDraft(d: Draft): string[] {
  const errs: string[] = []
  if (!d.title.trim()) errs.push('给星卡起个名字')
  if (!d.what.trim() || !d.how.trim() || !d.wow.trim()) errs.push('三句小故事都要填满')
  const good = d.quiz.filter((q) => q.question.trim() && q.options.every((o) => o.trim()))
  if (good.length < 2) errs.push('至少要有 2 道填完整的小问题')
  return errs
}
