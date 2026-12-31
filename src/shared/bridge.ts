/**
 * 双端数据桥（原型级联通，不是后端）
 *
 * 同一个 index.html / 同一个 origin 下，`/`、`/#/teacher`、`/#/student` 共用一份
 * localStorage，于是教师端发布的任务能被学生端与 3D 游戏读到，游戏里收集星卡
 * 写回的学习记录也能被教师端学情分析与学生端成长中心读到。
 *
 * 刻意保持简单：无网络请求、无用户标识、只存教学字段；清除浏览器数据即清空。
 * 真后端接入时，只需把这几个函数换成 API 调用，上层组件不用改。
 */
import type { WorldKey } from '../config/palette'

export const BRIDGE_KEY = 'p2s_bridge_v1'

export interface BridgeTask {
  id: string
  title: string
  teacher: string
  className: string
  planet: WorldKey
  /** 学习目标 / 知识点，随任务一起带进 3D 游戏 */
  points: string[]
  deadline: string
  duration: string
  reward: number
  publishedAt: string
}

export interface BridgeRecord {
  taskId: string
  cardId: string
  cardTitle: string
  planet: WorldKey
  /** 该张星卡答对的题数（示例统计） */
  correct: number
  at: string
}

export interface BridgeState {
  tasks: BridgeTask[]
  activeTaskId: string | null
  records: BridgeRecord[]
}

const EMPTY: BridgeState = { tasks: [], activeTaskId: null, records: [] }

export function readBridge(): BridgeState {
  try {
    const raw = localStorage.getItem(BRIDGE_KEY)
    if (!raw) return { ...EMPTY }
    const p = JSON.parse(raw) as Partial<BridgeState>
    return {
      tasks: Array.isArray(p.tasks) ? p.tasks : [],
      activeTaskId: typeof p.activeTaskId === 'string' ? p.activeTaskId : null,
      records: Array.isArray(p.records) ? p.records : [],
    }
  } catch {
    return { ...EMPTY }
  }
}

export function writeBridge(s: BridgeState): void {
  try { localStorage.setItem(BRIDGE_KEY, JSON.stringify(s)) } catch { /* 隐私模式下不写，功能降级 */ }
}

/** 原型里任务 id 固定为 task-new：重复发布另一课时视为更新，学生端也能跟着换 */
export function publishBridgeTask(t: BridgeTask): void {
  const s = readBridge()
  s.tasks = [t, ...s.tasks.filter((x) => x.id !== t.id)]
  writeBridge(s)
}

export function setBridgeActiveTask(id: string | null): void {
  const s = readBridge()
  s.activeTaskId = id
  writeBridge(s)
}

/** 游戏启动时读取：这次进 3D 世界是带着哪个老师任务来的 */
export function activeBridgeTask(): BridgeTask | null {
  const s = readBridge()
  return s.tasks.find((t) => t.id === s.activeTaskId) ?? null
}

export function addBridgeRecord(r: BridgeRecord): void {
  const s = readBridge()
  if (s.records.some((x) => x.taskId === r.taskId && x.cardId === r.cardId)) return
  s.records = [r, ...s.records].slice(0, 50)
  writeBridge(s)
}

export function clearBridge(): void {
  try { localStorage.removeItem(BRIDGE_KEY) } catch { /* noop */ }
}

/* ---------- 任务链接通道：跨浏览器 / 跨设备也能收到（原型级，零后端） ----------
 * localStorage 只在「同一个浏览器 + 同一个配置文件」内共享；教师端和学生端开在
 * 两个不同浏览器、无痕窗口或另一台设备时，storage 事件与轮询都读不到对方的数据。
 * 于是把任务编码进 URL，学生端打开链接即导入自己本机的桥。链接只含教学字段。 */

function toB64(s: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(s)))
}
function fromB64(s: string): string {
  const bin = atob(s)
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

export function encodeTaskLink(t: BridgeTask): string {
  return encodeURIComponent(toB64(JSON.stringify(t)))
}

export function decodeTaskLink(v: string): BridgeTask | null {
  try {
    const t = JSON.parse(fromB64(decodeURIComponent(v))) as BridgeTask
    return t && typeof t.id === 'string' && typeof t.title === 'string' ? t : null
  } catch { return null }
}

/** 学生端挂载时调用：把 ?task= 里的任务导入本机桥，并返回它用于提示 */
export function importTaskFromLink(search: string): BridgeTask | null {
  const v = new URLSearchParams(search).get('task')
  if (!v) return null
  const t = decodeTaskLink(v)
  if (!t) return null
  publishBridgeTask(t)
  return t
}

/** 教师端发布后生成可直接发给学生打开的学生端链接 */
export function studentTaskLink(t: BridgeTask): string {
  const u = new URL(window.location.href)
  u.search = ''
  u.searchParams.set('task', encodeTaskLink(t))
  u.hash = '#/student'
  return u.toString()
}
