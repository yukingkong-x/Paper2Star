/**
 * 试点留痕：只在这台设备的浏览器里记几笔匿名数字。
 *
 * 承诺（与产品「不注册、不收集任何信息」一致）：
 *  - 不发任何网络请求，不接后端，不需要阿里云
 *  - 不记姓名、账号、设备指纹、位置、答题内容，只记「发生了几次」
 *  - 数据只在本机 localStorage，现场由老师/志愿者在创作页一键导出 JSON
 *  - 一键可清空；浏览器清缓存也会自动消失
 *
 * 一次「打开」= 一次会话：点「开始探索」时开，切后台暂停计时、回来续上，
 * 关闭页面时落盘。最多保留最近 200 次，避免存储无限增长。
 */
const KEY = 'p2s_pilot_v1'
const MAX_SESSIONS = 200

export type PilotEvent = 'station' | 'segment' | 'quizRight' | 'quizWrong' | 'card' | 'finale'

export interface PilotSession {
  /** 随机串，只用于区分「同一次打开」，不识别任何个人 */
  id: string
  at: number
  ms: number
  station: number
  segment: number
  quizRight: number
  quizWrong: number
  card: number
  finale: boolean
}

export interface PilotSummary {
  生成时间: string
  打开次数: number
  平均玩耍分钟: number
  到站过的比例: number
  平均到站次数: number
  听完段落总数: number
  答题正确率: number
  平均收卡数: number
  走完闭环次数: number
  重复打开次数: number
  说明: string
  明细: PilotSession[]
}

let current: PilotSession | null = null
/** 当前这段「前台活跃」的起点；切后台时把这段时间累加进 ms 后清零 */
let activeFrom = 0

function read(): PilotSession[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const list = JSON.parse(raw)
    return Array.isArray(list) ? list as PilotSession[] : []
  } catch { return [] }
}
function write(list: PilotSession[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_SESSIONS))) } catch { /* 隐私模式下静默降级 */ }
}
function newSession(): PilotSession {
  return {
    id: Math.random().toString(36).slice(2, 10),
    at: Date.now(), ms: 0,
    station: 0, segment: 0, quizRight: 0, quizWrong: 0, card: 0, finale: false,
  }
}

export function pilotBegin(): void {
  if (current) return
  current = newSession()
  activeFrom = Date.now()
}

/** 记一笔；若 3D 层先于开场卡触发，容错自动开会话 */
export function pilotTrack(e: PilotEvent): void {
  if (!current) pilotBegin()
  const s = current!
  switch (e) {
    case 'station': s.station++; break
    case 'segment': s.segment++; break
    case 'quizRight': s.quizRight++; break
    case 'quizWrong': s.quizWrong++; break
    case 'card': s.card++; break
    case 'finale': s.finale = true; break
  }
}
function pause(): void {
  if (!current || !activeFrom) return
  current.ms += Date.now() - activeFrom
  activeFrom = 0
}
function resume(): void {
  if (current && !activeFrom) activeFrom = Date.now()
}
export function pilotEnd(): void {
  if (!current) return
  pause()
  const list = read()
  list.push(current)
  write(list)
  current = null
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') pause()
    else resume()
  })
  window.addEventListener('pagehide', pilotEnd)
}

/** 现场导出时，正在进行的这次也要算进去，但不打断它 */
function allSessions(): PilotSession[] {
  const list = read()
  if (!current) return list
  const snap = { ...current, ms: current.ms + (activeFrom ? Date.now() - activeFrom : 0) }
  return [...list, snap]
}
function round(n: number, d = 1): number {
  const p = 10 ** d
  return Math.round(n * p) / p
}

export function pilotSummary(): PilotSummary {
  const list = allSessions()
  const n = list.length
  const sum = (f: (s: PilotSession) => number) => list.reduce((a, s) => a + f(s), 0)
  const right = sum((s) => s.quizRight)
  const answered = right + sum((s) => s.quizWrong)
  const days = new Set(list.map((s) => new Date(s.at).toDateString()))
  return {
    生成时间: new Date().toLocaleString('zh-CN'),
    打开次数: n,
    平均玩耍分钟: n ? round(sum((s) => s.ms) / n / 60000) : 0,
    到站过的比例: n ? round(list.filter((s) => s.station > 0).length / n, 2) : 0,
    平均到站次数: n ? round(sum((s) => s.station) / n) : 0,
    听完段落总数: sum((s) => s.segment),
    答题正确率: answered ? round(right / answered, 2) : 0,
    平均收卡数: n ? round(sum((s) => s.card) / n) : 0,
    走完闭环次数: list.filter((s) => s.finale).length,
    重复打开次数: Math.max(0, n - days.size),
    说明: '匿名本机计数，不发网络、不记姓名。打开次数≈设备被打开的次数；真实人数、自己上手人数、能讲出科学点的人数、一周回访请以现场记录表为准。',
    明细: list,
  }
}

export function pilotSessionCount(): number { return allSessions().length }

export function pilotDownload(): void {
  const data = pilotSummary()
  const d = new Date()
  const pad = (x: number) => String(x).padStart(2, '0')
  const name = `paper2star-试点数据-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function pilotClear(): void {
  try { localStorage.removeItem(KEY) } catch { /* 忽略 */ }
  current = null
  activeFrom = 0
}
