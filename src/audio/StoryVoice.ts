/**
 * 讲故事的声音 · 对齐「听学长学姐讲故事」
 *
 * 优先级（从高到低，前面不可用时自动回退，任何一层失败都不影响孩子继续玩）：
 *   1) 真人录音 —— 星卡 segment.audio（学长学姐 / 大学生志愿者投稿的 mp3），完全不是 AI 音
 *   2) 云端自然音色 —— 走自建代理拿 mp3（密钥放后端，前端不存）
 *   3) 预置 mp3 —— 构建期生成、随静态站分发的语音文件，走 new Audio()，
 *      与音效同属网页音频通道，不依赖 Windows 系统语音输出设备
 *   4) 温柔 TTS —— 挑系统里最柔和的中文女声，放慢、回正音调、放轻、分句留停顿
 *   5) 静默降级 —— 靠图画气泡，不假装有人在讲
 *
 * 为什么之前「AI 味浓」：浏览器默认 TTS 有三件事最像播报机器——语速偏快、
 * pitch 被拔到 1.15（又尖又卡通）、一整段几十个字一口气念完。这里逐条反着来；
 * 朗读期间还会把 BGM / 音效压低（ducking），不让叮叮声盖住人声。
 */
import { AudioBus } from './AudioBus'

export interface TellOptions {
  text: string
  /** 真人录音地址；填了就播真人，不填才往下找 */
  audio?: string
  /** 构建期预置语音（voiceManifest.json 清单内）；云端音色不可用时走它 */
  presetAudio?: string
  onStart?: () => void
  onEnd?: () => void
  /** 声音没真正出来（无中文音色 / 没 onstart / 报错）时，切换成「看图读故事」 */
  onSilent?: () => void
}

/** 温柔音色关键词：越靠前权重越高。各系统音色命名不同，用打分排序兼容 */
const SOFT_HINTS = [
  'xiaoxiao', 'xiaoyi', 'xiaohan', 'xiaomo', 'xiaoxuan', 'xiaorui',
  'huihui', 'yaoyao', 'tingting', 'natural', 'neural',
  'female', '女', '晓', '温柔',
]

/**
 * 云端自然音色代理地址（可选，公开无妨；密钥必须放在代理后端）。
 * 部署时在 index.html 加一行即可，不必重新打包：
 *   <script>window.P2S_TTS_ENDPOINT = 'https://你的代理/tts'</script>
 * 接口约定：POST {"text":"...","voice":"gentle-female","rate":0.85} → audio/mpeg 二进制
 */
function cloudEndpoint(): string {
  try {
    const v = (globalThis as { P2S_TTS_ENDPOINT?: string }).P2S_TTS_ENDPOINT
    return typeof v === 'string' ? v.trim() : ''
  } catch { return '' }
}

let token = 0
let currentAudio: HTMLAudioElement | null = null
let ducking = false

function pickVoice(): SpeechSynthesisVoice | null {
  const all = window.speechSynthesis.getVoices()
  if (!all.length) return null
  const zh = all.filter((v) => /^(zh|cmn)/i.test(v.lang))
  if (!zh.length) return null
  const score = (v: SpeechSynthesisVoice): number => {
    const n = `${v.name} ${v.voiceURI}`.toLowerCase()
    let s = /zh-cn|cmn-hans/i.test(v.lang) ? 10 : 0
    SOFT_HINTS.forEach((k, i) => { if (n.includes(k)) s += 26 - i })
    // Edge / Windows 的在线自然音色（Xiaoxiao Online Natural 等）明显比本地机械音温柔
    if (/natural|neural|online/i.test(n)) s += 18
    if (v.localService) s += 2
    return s
  }
  return [...zh].sort((a, b) => score(b) - score(a))[0] ?? null
}

/** 分句：长句再按逗号切开，每口气只讲 10~20 字，句间留 320ms 呼吸 */
function splitGentle(text: string): string[] {
  const sentences = text
    .replace(/([。！？!?；;])/g, '$1|')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean)
  const out: string[] = []
  for (const s of sentences) {
    if (s.length <= 26) { out.push(s); continue }
    const parts = s.split(/([，,、])/).reduce<string[]>((acc, cur, i) => {
      if (i % 2 === 0) { if (cur.trim()) acc.push(cur.trim()) }
      else if (acc.length) acc[acc.length - 1] += cur
      return acc
    }, [])
    out.push(...parts.filter(Boolean))
  }
  return out.length ? out : [text]
}

/** 暴露给验证脚本 / 控制台：一眼看出当前走的是哪条声音通道 */
function mark(mode: string): void {
  try {
    document.documentElement.dataset.p2sVoice = mode
    ;(window as unknown as { __p2sVoice?: { mode: string; voice: string | null } }).__p2sVoice = {
      mode, voice: pickVoice()?.name ?? null,
    }
  } catch { /* 忽略 */ }
}

/** 预热音色表：Chrome 首次 getVoices() 常为空，voiceschanged 之后才有 */
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  try {
    window.speechSynthesis.getVoices()
    window.speechSynthesis.addEventListener?.('voiceschanged', () => window.speechSynthesis.getVoices())
  } catch { /* 忽略 */ }
}

/** 立刻停下当前朗读（换卡 / 收起面板 / 重听 / 重置世界） */
export function stopStoryVoice(): void {
  token++
  if (currentAudio) {
    try { currentAudio.pause(); currentAudio.currentTime = 0 } catch { /* 忽略 */ }
    currentAudio = null
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.cancel() } catch { /* 忽略 */ }
  }
  if (ducking) { AudioBus.duck(false); ducking = false }
  mark('stopped')
}

function fallbackTTS(
  text: string, my: number,
  start: () => void, end: () => void, silent: () => void,
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    mark('silent'); silent(); end(); return
  }
  const lines = splitGentle(text)
  const voice = pickVoice()
  // 系统里没有中文音色时 speak() 常常静默失败：直接降级，不显示「正在讲…」
  if (!voice) { mark('silent'); silent(); end(); return }
  mark('tts')
  let started = false
  let gaveUp = false
  let watchdog = 0
  /** 没真正出声：停掉状态、切到看图读故事，绝不「假装在讲」 */
  const giveUp = (): void => {
    if (my !== token || started || gaveUp) return
    gaveUp = true
    window.clearTimeout(watchdog)
    silent()
    end()
  }
  // 有些机器 TTS 被路由到别的输出设备 / 音量合成器里被静音：
  // speak() 会调用但永远不 onstart。1.6 秒没动静就明确降级。
  watchdog = window.setTimeout(giveUp, 1600)
  let i = 0
  const next = (): void => {
    if (my !== token || gaveUp) return
    if (i >= lines.length) { end(); return }
    try {
      const u = new SpeechSynthesisUtterance(lines[i])
      u.lang = 'zh-CN'
      u.voice = voice
      u.rate = 0.8        // 慢一点，像睡前故事
      u.pitch = 1.0       // 不拔高：拔高会变成卡通机器人
      u.volume = 0.72     // 轻一点，不压过环境
      u.onstart = () => {
        if (my !== token || started || gaveUp) return
        started = true
        window.clearTimeout(watchdog)
        start()
      }
      u.onend = () => { if (my === token) window.setTimeout(next, 320) }
      u.onerror = () => {
        if (my !== token) return
        if (!started) giveUp()
        else window.setTimeout(next, 320)
      }
      window.speechSynthesis.speak(u)
    } catch {
      if (my !== token) return
      if (!started) giveUp()
      else window.setTimeout(next, 320)
    }
    i++
  }
  next()
}

/** 云端自然音色：成功返回 true；没配 / 超时 / 报错返回 false 并触发回退 */
async function cloudTTS(
  endpoint: string, text: string, my: number,
  start: () => void, end: () => void, onFail: () => void,
): Promise<void> {
  mark('cloud-pending')
  try {
    const ctrl = new AbortController()
    const timer = window.setTimeout(() => ctrl.abort(), 8000)
    let res: Response
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice: 'gentle-female', rate: 0.85 }),
        signal: ctrl.signal,
      })
    } finally {
      window.clearTimeout(timer)
    }
    if (!res.ok) throw new Error(`tts ${res.status}`)
    const blob = await res.blob()
    if (my !== token) return // 期间已换卡 / 收起，别再出声
    const url = URL.createObjectURL(blob)
    const a = new Audio(url)
    currentAudio = a
    a.volume = 0.9
    a.onplay = start
    a.onended = () => { URL.revokeObjectURL(url); currentAudio = null; end() }
    a.onerror = () => { URL.revokeObjectURL(url); currentAudio = null; if (my === token) onFail() }
    mark('cloud')
    await a.play()
  } catch {
    if (my === token) onFail()
  }
}

/** 播一个 mp3：真人录音 / 云端音色 / 预置语音共用，失败自动往下找 */
function playAudio(url: string, my: number, start: () => void, end: () => void, onFail: () => void): void {
  mark('audio')
  try {
    const a = new Audio(url)
    currentAudio = a
    a.preload = 'auto'
    a.volume = 0.9
    a.onplay = start
    a.onended = () => { currentAudio = null; end() }
    a.onerror = () => { currentAudio = null; if (my === token) onFail() }
    void a.play().catch(() => { currentAudio = null; if (my === token) onFail() })
  } catch { onFail() }
}

/** 讲一段故事：真人录音 > 云端自然音色 > 预置 mp3 > 温柔 TTS > 静默降级 */
export function tellStory(opts: TellOptions): void {
  stopStoryVoice()
  const my = ++token
  const start = (): void => {
    if (my !== token) return
    ducking = true
    AudioBus.duck(true)
    opts.onStart?.()
  }
  const end = (): void => {
    if (my !== token) return
    ducking = false
    AudioBus.duck(false)
    opts.onEnd?.()
  }
  const silent = (): void => { if (my === token) opts.onSilent?.() }
  const localFallback = (): void => {
    if (my === token) fallbackTTS(opts.text, my, start, end, silent)
  }
  const presetFallback = (): void => {
    if (my !== token) return
    if (opts.presetAudio) playAudio(opts.presetAudio, my, start, end, localFallback)
    else localFallback()
  }

  // 1) 真人录音
  if (opts.audio) { playAudio(opts.audio, my, start, end, presetFallback); return }

  // 2) 云端自然音色（没配置就跳过，离线照常可玩）
  const endpoint = cloudEndpoint()
  if (endpoint) {
    void cloudTTS(endpoint, opts.text, my, start, end, presetFallback)
    return
  }

  // 3) 预置 mp3（与音效同一条播放通道，不依赖系统语音输出设备）
  if (opts.presetAudio) { playAudio(opts.presetAudio, my, start, end, localFallback); return }

  // 4) 本地温柔 TTS → 静默降级
  localFallback()
}
