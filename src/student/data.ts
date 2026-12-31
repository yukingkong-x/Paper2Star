/**
 * 学生端 5 页功能框架 · 示例数据（UI 原型，不接后端）
 *
 * 定位：这 5 页是「进 3D 游戏之前 / 出游戏之后」的功能框架，
 * 不是替换 3D 星际世界。星球 / 知识分类的唯一真源复用 src/config/categories.ts，
 * 保证框架里看到的名字与游戏里四颗星球一致。
 */
import { CATEGORIES, CATEGORY_ORDER } from '../config/categories'
import type { WorldKey } from '../config/palette'

export type StudentPage = 'home' | 'map' | 'tasks' | 'dex' | 'growth'
export type TaskStatus = 'ongoing' | 'todo' | 'done'

export interface StudentTask {
  id: string
  title: string
  teacher: string
  className: string
  duration: string
  deadline: string
  status: TaskStatus
  planet: WorldKey
  points: string[]
  progress: number
  reward: number
  /** true = 教师端通过数据桥发布过来的任务（区别于内置示例任务） */
  fromTeacher?: boolean
}

export const STUDENT_PROFILE = {
  name: '小雨',
  className: '三年级（2）班',
  avatar: '🐣',
  stars: 28,
  streak: 3,
}

/** 与教师端「任务预览与发布」字段对齐：班级 / 截止时间 / 知识点 / 学习预期 */
export const INITIAL_TASKS: StudentTask[] = [
  {
    id: 't1', title: '种子的萌发', teacher: '李老师', className: '三年级（2）班',
    duration: '约 20 分钟', deadline: '今天 18:00', status: 'ongoing', planet: 'candy',
    points: ['种子需要水', '温度与发芽', '先长根再长芽'], progress: 60, reward: 6,
  },
  {
    id: 't2', title: '彩虹是怎么来的', teacher: '李老师', className: '三年级（2）班',
    duration: '约 15 分钟', deadline: '明天 18:00', status: 'todo', planet: 'music',
    points: ['阳光里有好多颜色', '小水珠把光分开'], progress: 0, reward: 5,
  },
  {
    id: 't3', title: '气球为什么会飞', teacher: '李老师', className: '三年级（2）班',
    duration: '约 18 分钟', deadline: '12 月 28 日', status: 'done', planet: 'story',
    points: ['空气会往上托', '轻的气体往上跑'], progress: 100, reward: 5,
  },
]

export const PLANET_STATE: Record<WorldKey, { unlocked: boolean; cards: number; total: number; energy: number }> = {
  candy: { unlocked: true, cards: 3, total: 4, energy: 75 },
  music: { unlocked: true, cards: 2, total: 4, energy: 50 },
  story: { unlocked: true, cards: 2, total: 4, energy: 50 },
  scifi: { unlocked: false, cards: 0, total: 4, energy: 0 },
}

export const BADGES = [
  { id: 'b1', icon: '🌱', name: '发芽小能手', got: true, note: '读懂了种子' },
  { id: 'b2', icon: '🎧', name: '好听众', got: true, note: '听完 3 段故事' },
  { id: 'b3', icon: '🎈', name: '飞行观察员', got: true, note: '答对气球题' },
  { id: 'b4', icon: '🌙', name: '登月预备员', got: false, note: '去科幻基地看看' },
]

/** 方案 7.5 的「下一步推荐」：示例数据，标注理由但不假装成自适应结论 */
export const RECOMMEND = {
  route: '巩固路线',
  reason: '「种子需要水」这题再练一次会更稳',
  action: '回顾一张星卡，再挑战一次',
}

export const TASK_STATUS_TEXT: Record<TaskStatus, string> = {
  ongoing: '进行中', todo: '未开始', done: '已完成',
}

export const PLANET_LIST = CATEGORY_ORDER.map((key) => CATEGORIES[key])
