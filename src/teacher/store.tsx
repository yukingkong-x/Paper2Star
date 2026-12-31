import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { AGENTS, DEFAULT_PRESET, INITIAL_TASKS, QUIZ, matchLesson, type KnowledgePoint, type LessonPreset, type QuizItem, type RecentTask } from './data'
import { publishBridgeTask, studentTaskLink, type BridgeTask } from '../shared/bridge'
import { categoryOf } from '../config/categories'

export type TeacherPage = 'overview' | 'planning' | 'library' | 'review' | 'analytics'
export type PlanStage = 'idle' | 'recognizing' | 'recognized' | 'generating' | 'generated'
export type ReviewTab = 'overview' | 'explore' | 'quiz' | 'expect'

interface Store {
  page: TeacherPage
  setPage: (p: TeacherPage) => void
  stage: PlanStage
  /** 当前示例课题：由输入关键词匹配，驱动识别结果、目标、知识点、审核页与发布任务名 */
  lesson: LessonPreset
  source: 'upload' | 'phrase' | null
  fileName: string
  phrase: string
  setPhrase: (v: string) => void
  selectUpload: (name: string) => void
  useTemplate: (text: string) => void
  startRecognize: () => void
  confirmRecognition: () => void
  resetPlan: () => void
  genStep: number
  agentOpen: boolean
  setAgentOpen: (v: boolean) => void
  objectives: string[]
  setObjective: (i: number, v: string) => void
  quiz: QuizItem[]
  setQuestion: (id: string, v: string) => void
  regenerate: (id: string) => void
  knowledge: KnowledgePoint[]
  setKnowledgeName: (id: string, v: string) => void
  librarySelection: string
  setLibrarySelection: (v: string) => void
  reviewTab: ReviewTab
  setReviewTab: (v: ReviewTab) => void
  publishClass: string
  setPublishClass: (v: string) => void
  deadline: string
  setDeadline: (v: string) => void
  published: boolean
  publish: () => void
  /** 发布后可直接发给学生打开的学生端链接（跨浏览器 / 跨设备） */
  studentLink: string
  tasks: RecentTask[]
  toast: string | null
  notify: (msg: string) => void
  sampleLabel: string
}

const Ctx = createContext<Store | null>(null)

export function TeacherProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [page, setPage] = useState<TeacherPage>('overview')
  const [stage, setStage] = useState<PlanStage>('idle')
  const [lesson, setLesson] = useState<LessonPreset>(DEFAULT_PRESET)
  const [source, setSource] = useState<'upload' | 'phrase' | null>(null)
  const [fileName, setFileName] = useState('')
  const [phrase, setPhraseValue] = useState('')
  const [genStep, setGenStep] = useState(0)
  const [agentOpen, setAgentOpen] = useState(true)
  const [objectives, setObjectives] = useState<string[]>(DEFAULT_PRESET.objectives)
  const [quiz, setQuiz] = useState<QuizItem[]>(QUIZ)
  const [knowledge, setKnowledge] = useState<KnowledgePoint[]>(DEFAULT_PRESET.knowledge)
  const [librarySelection, setLibrarySelection] = useState('t3')
  const [reviewTab, setReviewTab] = useState<ReviewTab>('overview')
  const [publishClass, setPublishClass] = useState('三年级（2）班')
  const [deadline, setDeadline] = useState('2026-12-31')
  const [published, setPublished] = useState(false)
  const [studentLink, setStudentLink] = useState('')
  const [tasks, setTasks] = useState<RecentTask[]>(INITIAL_TASKS)
  const [toast, setToast] = useState<string | null>(null)

  const notify = useCallback((msg: string) => setToast(msg), [])
  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 2600)
    return () => window.clearTimeout(t)
  }, [toast])

  // 模拟 AI 识别
  useEffect(() => {
    if (stage !== 'recognizing') return
    const t = window.setTimeout(() => {
      setStage('recognized')
      notify('已识别年级、学科与 5 个候选知识点，请确认')
    }, 900)
    return () => window.clearTimeout(t)
  }, [stage, notify])

  // 模拟 4 个 Agent 依次执行（可展开看详情，不做独立一级导航）
  useEffect(() => {
    if (stage !== 'generating') return
    if (genStep >= AGENTS.length) {
      setStage('generated')
      notify('课程草稿已生成，等待教师审核')
      return
    }
    const t = window.setTimeout(() => setGenStep((s) => s + 1), 720)
    return () => window.clearTimeout(t)
  }, [stage, genStep, notify])

  const setPhrase = useCallback((v: string) => {
    setPhraseValue(v)
    if (v.trim()) setSource('phrase')
    else setSource((s) => (s === 'phrase' ? null : s))
  }, [])

  const selectUpload = useCallback((name: string) => {
    setSource('upload')
    setFileName(name)
    setPhraseValue('')
    notify(`已载入示例材料：${name}`)
  }, [notify])

  const useTemplate = useCallback((text: string) => {
    setSource('phrase')
    setPhraseValue(text)
    setFileName('')
    notify('已填入示例教学需求')
  }, [notify])

  const startRecognize = useCallback(() => {
    if (!source) { notify('请先上传材料或输入一句话教学需求'); return }
    // 输入命中示例课题关键词 → 整套识别内容跟着变（仍是本地假数据，不解析文本）
    const p = source === 'phrase' ? matchLesson(phrase) : DEFAULT_PRESET
    setLesson(p)
    setObjectives([...p.objectives])
    setKnowledge([...p.knowledge])
    setStage('recognizing')
  }, [source, phrase, notify])

  const confirmRecognition = useCallback(() => {
    setGenStep(0)
    setAgentOpen(true)
    setStage('generating')
  }, [])

  const resetPlan = useCallback(() => {
    setStage('idle'); setSource(null); setFileName(''); setPhrase(''); setGenStep(0)
    setLesson(DEFAULT_PRESET); setObjectives([...DEFAULT_PRESET.objectives]); setKnowledge([...DEFAULT_PRESET.knowledge])
    notify('已清空，可重新开始备课')
  }, [notify, setPhrase])

  const setObjective = useCallback((i: number, v: string) => {
    setObjectives((old) => old.map((x, j) => (j === i ? v : x)))
  }, [])

  const setQuestion = useCallback((id: string, v: string) => {
    setQuiz((old) => old.map((q) => (q.id === id ? { ...q, question: v } : q)))
  }, [])

  const regenerate = useCallback((id: string) => {
    notify(`已重新生成 ${id.toUpperCase()} 的题目（示例）`)
  }, [notify])

  const setKnowledgeName = useCallback((id: string, v: string) => {
    setKnowledge((old) => old.map((k) => (k.id === id ? { ...k, name: v } : k)))
  }, [])

  const publish = useCallback(() => {
    if (published) { notify('该任务已发布，可前往教学总览查看'); return }
    setPublished(true)
    const deadlineText = deadline.slice(5).replace('-', ' 月 ') + ' 日'
    setTasks((old) => [
      { id: 'task-new', title: `${lesson.lesson} · 课前预习（新）`, grade: lesson.grade, subject: lesson.subject, classroom: publishClass, progress: 0, status: '已发布', deadline: deadlineText },
      ...old.filter((x) => x.id !== 'task-new'),
    ])
    // 双端数据桥：把审核过的内容（教学目标、班级、截止时间、所属星球）带给学生端与 3D 游戏
    const task: BridgeTask = {
      id: 'task-new', title: `${lesson.lesson} · 课前预习（新）`,
      teacher: '李老师', className: publishClass,
      planet: categoryOf(lesson.subject),
      points: objectives.slice(0, 3),
      deadline: deadlineText, duration: lesson.duration,
      reward: 6, publishedAt: new Date().toISOString(),
    }
    publishBridgeTask(task)
    setStudentLink(studentTaskLink(task))
    notify(`已发布到 ${publishClass}，学生端将收到任务`)
  }, [published, publishClass, deadline, objectives, lesson, notify])

  const value = useMemo<Store>(() => ({
    page, setPage, stage, lesson, source, fileName, phrase, setPhrase, selectUpload, useTemplate,
    startRecognize, confirmRecognition, resetPlan, genStep, agentOpen, setAgentOpen,
    objectives, setObjective, quiz, setQuestion, regenerate,
    knowledge, setKnowledgeName, librarySelection, setLibrarySelection,
    reviewTab, setReviewTab, publishClass, setPublishClass, deadline, setDeadline,
    published, publish, studentLink, tasks, toast, notify, sampleLabel: '示例数据',
  }), [page, stage, lesson, source, fileName, phrase, setPhrase, selectUpload, useTemplate, startRecognize,
    confirmRecognition, resetPlan, genStep, agentOpen, objectives, setObjective, quiz,
    setQuestion, regenerate, knowledge, setKnowledgeName, librarySelection, reviewTab,
    publishClass, deadline, published, publish, studentLink, tasks, toast, notify])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useTeacher(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('TeacherProvider missing')
  return s
}
