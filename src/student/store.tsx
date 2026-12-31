import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { INITIAL_TASKS, STUDENT_PROFILE, type StudentPage, type StudentTask } from './data'
import type { WorldKey } from '../config/palette'
import { BRIDGE_KEY, importTaskFromLink, readBridge, setBridgeActiveTask, type BridgeRecord, type BridgeTask } from '../shared/bridge'

/** 教师端发布的任务映射成学生端任务；字段一一对应，保证双端一致 */
function fromBridge(t: BridgeTask): StudentTask {
  return {
    id: t.id, title: t.title, teacher: t.teacher, className: t.className,
    duration: t.duration, deadline: t.deadline, status: 'todo', planet: t.planet,
    points: t.points, progress: 0, reward: t.reward, fromTeacher: true,
  }
}

interface StudentStore {
  page: StudentPage
  setPage: (p: StudentPage) => void
  tasks: StudentTask[]
  stars: number
  selectedPlanet: WorldKey | null
  setSelectedPlanet: (k: WorldKey | null) => void
  enterGame: (planet?: WorldKey | null, taskId?: string | null) => void
  markDone: (id: string) => void
  /** 游戏里收集星卡回流的学习记录（示例数据 + 本机记录） */
  records: BridgeRecord[]
  toast: string
  notify: (msg: string) => void
  sampleLabel: string
}

const Ctx = createContext<StudentStore | null>(null)

export function StudentProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [page, setPage] = useState<StudentPage>('home')
  // 打开教师端给的「学生端链接」时先把任务导入本机桥（跨浏览器 / 跨设备也能收到）
  const [imported] = useState(() => importTaskFromLink(window.location.search))
  // 挂载时读一次桥；之后持续同步，教师端在另一个窗口发布后学生端无需刷新
  const [bridge, setBridge] = useState(() => {
    if (new URLSearchParams(window.location.search).has('task')) {
      const u = new URL(window.location.href)
      u.searchParams.delete('task')
      window.history.replaceState(null, '', u.toString())
    }
    return readBridge()
  })
  const [tasks, setTasks] = useState<StudentTask[]>(() => [
    ...bridge.tasks.map(fromBridge), ...INITIAL_TASKS,
  ])
  const knownTaskIds = useRef(new Set([...bridge.tasks.map((t) => t.id), ...INITIAL_TASKS.map((t) => t.id)]))
  const [stars, setStars] = useState(STUDENT_PROFILE.stars)
  const [selectedPlanet, setSelectedPlanet] = useState<WorldKey | null>(null)
  const [toast, setToast] = useState('')

  const notify = useCallback((msg: string) => setToast(msg), [])
  useEffect(() => { if (imported) notify(`📢 已收到老师发布：${imported.title}`) }, [imported, notify])
  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(''), 2600)
    return () => window.clearTimeout(t)
  }, [toast])

  /** 教师端在另一个标签/窗口发布、或 3D 游戏回流记录后，实时同步过来 */
  const syncBridge = useCallback(() => {
    const next = readBridge()
    setBridge((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
    const fresh = next.tasks.filter((t) => !knownTaskIds.current.has(t.id))
    const byId = new Map(next.tasks.map((t) => [t.id, t]))
    setTasks((old) => {
      // 教师端换了课题再发布（同 id）：已收到的老师任务也要跟着更新，避免两端标题不一致
      const merged = old.map((t) => {
        const b = t.fromTeacher ? byId.get(t.id) : undefined
        return b && (t.title !== b.title || t.deadline !== b.deadline || t.planet !== b.planet) ? fromBridge(b) : t
      })
      if (fresh.length === 0 && merged.every((t, i) => t === old[i])) return old
      return [...fresh.map(fromBridge), ...merged]
    })
    if (fresh.length) {
      fresh.forEach((t) => knownTaskIds.current.add(t.id))
      notify(`📢 老师刚发布：${fresh[0].title}`)
    }
  }, [notify])

  useEffect(() => {
    // storage 覆盖同浏览器其它标签/窗口；focus / visibilitychange 覆盖窗口切回；轮询兜底
    const onStorage = (e: StorageEvent) => { if (e.key === BRIDGE_KEY || e.key === null) syncBridge() }
    const onVisible = () => { if (!document.hidden) syncBridge() }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', syncBridge)
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(syncBridge, 2000)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', syncBridge)
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(timer)
    }
  }, [syncBridge])

  /** 框架 → 现有 3D 星际游戏：带着老师任务与目标星球整页跳到根路由 */
  const enterGame = useCallback((planet?: WorldKey | null, taskId?: string | null) => {
    const key = planet ?? selectedPlanet
    if (key) setSelectedPlanet(key)
    setBridgeActiveTask(taskId ?? null)
    notify(taskId ? '带着老师的任务进入 3D 星际探索' : key ? '进入星际探索：记得去这颗星球看看' : '进入 3D 星际探索')
    window.setTimeout(() => { window.location.href = '/' }, 260)
  }, [selectedPlanet, notify])

  /** 原型内的状态反馈，不写后端、不写 localStorage */
  const markDone = useCallback((id: string) => {
    setTasks((old) => old.map((t) => t.id === id ? { ...t, status: 'done' as const, progress: 100 } : t))
    const task = tasks.find((t) => t.id === id)
    if (task && task.status !== 'done') {
      setStars((s) => s + task.reward)
      notify(`完成「${task.title}」，获得 ${task.reward} 颗星星`)
    }
  }, [tasks, notify])

  const value = useMemo<StudentStore>(() => ({
    page, setPage, tasks, stars, selectedPlanet, setSelectedPlanet,
    enterGame, markDone, records: bridge.records, toast, notify, sampleLabel: '示例数据',
  }), [page, bridge, tasks, stars, selectedPlanet, enterGame, markDone, toast, notify])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStudent(): StudentStore {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStudent must be used inside StudentProvider')
  return s
}
