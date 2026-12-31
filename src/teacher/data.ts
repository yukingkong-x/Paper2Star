/**
 * 教师端原型演示数据（全部为虚构示例，不接后端、不发网络请求）。
 * 方案要求：演示数据需明确标注「示例」；结论必须带样本量与证据。
 */

export type KnowledgeStatus = 'good' | 'review' | 'weak'

export interface KnowledgePoint {
  id: string
  name: string
  page: string
  status: KnowledgeStatus
  mastery: number
  source: string
  questions: number
}

export interface TextbookNode {
  id: string
  label: string
  kind: 'subject' | 'grade' | 'unit' | 'lesson'
  children?: TextbookNode[]
  page?: string
}

export interface RecentTask {
  id: string
  title: string
  grade: string
  subject: string
  classroom: string
  progress: number
  status: '已发布' | '待审核' | '进行中'
  deadline: string
}

export interface QuizItem {
  id: string
  level: string
  knowledge: string
  question: string
  options: string[]
  answer: number
  explanation: string
}

export interface StudentRecord {
  name: string
  path: '标准' | '巩固' | '进阶'
  correct: number
  total: number
  hints: number
  retries: number
  weak: string
  note: string
}

export const CLASSROOMS = [
  { id: 'c1', name: '三年级（2）班', size: 32, invite: 'P2S-3B2' },
  { id: 'c2', name: '四年级（1）班', size: 28, invite: 'P2S-4A1' },
  { id: 'c3', name: '三年级（1）班', size: 30, invite: 'P2S-3B1' },
]

export const DEFAULT_LESSON = {
  grade: '三年级',
  subject: '科学',
  textbook: '教科版《科学》三年级上册',
  unit: '第一单元 · 植物的生长',
  lesson: '种子的萌发',
  duration: '12 分钟',
  objectives: [
    '说出种子萌发需要的三个基本条件',
    '能设计一个简单的对比观察实验',
    '用观察到的事实解释生活里的发芽现象',
  ],
}

export const KNOWLEDGE: KnowledgePoint[] = [
  { id: 'k1', name: '萌发需要适宜的水分', page: 'P12', status: 'weak', mastery: 54, source: '教科版三上 · 第一单元', questions: 4 },
  { id: 'k2', name: '萌发需要充足的空气', page: 'P13', status: 'review', mastery: 72, source: '教科版三上 · 第一单元', questions: 3 },
  { id: 'k3', name: '萌发需要适宜的温度', page: 'P14', status: 'good', mastery: 88, source: '教科版三上 · 第一单元', questions: 3 },
  { id: 'k4', name: '种子的基本结构（胚）', page: 'P10', status: 'review', mastery: 76, source: '教科版三上 · 第一单元', questions: 2 },
  { id: 'k5', name: '对比实验只改变一个条件', page: 'P16', status: 'weak', mastery: 61, source: '教科版三上 · 第一单元', questions: 4 },
]

/**
 * 原型内置的示例课题：输入命中关键词时，整条备课链换成对应示例。
 * 刻意不做真解析 —— 教材解析 / AI 生成属于方案里的「实际开发」阶段。
 */
export interface LessonPreset {
  key: string
  keywords: string[]
  grade: string
  subject: string
  textbook: string
  unit: string
  lesson: string
  duration: string
  objectives: string[]
  knowledge: KnowledgePoint[]
}

const SEED_PRESET: LessonPreset = {
  key: 'seed', keywords: ['种子', '萌发', '发芽', '植物'],
  ...DEFAULT_LESSON, knowledge: KNOWLEDGE,
}

const SUN_PRESET: LessonPreset = {
  key: 'sun', keywords: ['太阳系', '行星', '宇宙', '星空'],
  grade: '四年级', subject: '科学', textbook: '教科版《科学》四年级上册',
  unit: '第三单元 · 宇宙与地球', lesson: '认识太阳系', duration: '10 分钟',
  objectives: ['说出太阳系里行星的大致顺序', '能用简单类比说明地球和太阳的关系', '提出一个想继续观察的星空问题'],
  knowledge: [
    { id: 's1', name: '太阳是太阳系的中心恒星', page: 'P52', status: 'good', mastery: 86, source: '教科版四上 · 第三单元', questions: 3 },
    { id: 's2', name: '八大行星绕太阳公转', page: 'P54', status: 'weak', mastery: 58, source: '教科版四上 · 第三单元', questions: 4 },
    { id: 's3', name: '地球是我们所在的行星', page: 'P56', status: 'good', mastery: 90, source: '教科版四上 · 第三单元', questions: 2 },
    { id: 's4', name: '月亮绕着地球转', page: 'P58', status: 'review', mastery: 74, source: '教科版四上 · 第三单元', questions: 3 },
    { id: 's5', name: '行星本身不发光', page: 'P60', status: 'weak', mastery: 62, source: '教科版四上 · 第三单元', questions: 3 },
  ],
}

const WATER_PRESET: LessonPreset = {
  key: 'water', keywords: ['三态', '蒸发', '凝结', '水蒸气', '冰'],
  grade: '三年级', subject: '科学', textbook: '教科版《科学》三年级上册',
  unit: '第二单元 · 水的变化', lesson: '水的三态变化', duration: '10 分钟',
  objectives: ['说出水的三种状态与变化条件', '能用观察事实解释生活里的凝结与蒸发现象', '能设计一个简单的对比观察实验'],
  knowledge: [
    { id: 'w1', name: '冰、水、水蒸气是同一种物质', page: 'P38', status: 'good', mastery: 88, source: '教科版三上 · 第二单元', questions: 2 },
    { id: 'w2', name: '水遇冷会凝结成小水珠', page: 'P40', status: 'review', mastery: 72, source: '教科版三上 · 第二单元', questions: 3 },
    { id: 'w3', name: '水受热会变成水蒸气', page: 'P42', status: 'weak', mastery: 56, source: '教科版三上 · 第二单元', questions: 4 },
    { id: 'w4', name: '温度决定水的状态变化', page: 'P44', status: 'weak', mastery: 61, source: '教科版三上 · 第二单元', questions: 4 },
    { id: 'w5', name: '对比观察只改变一个条件', page: 'P46', status: 'review', mastery: 75, source: '教科版三上 · 第二单元', questions: 2 },
  ],
}

const FLOAT_PRESET: LessonPreset = {
  key: 'float', keywords: ['浮力', '沉浮', '漂浮', '浮起来'],
  grade: '三年级', subject: '科学', textbook: '教科版《科学》三年级上册',
  unit: '第二单元 · 水的变化', lesson: '水的浮力', duration: '10 分钟',
  objectives: ['说出物体在水里浮起来需要什么条件', '能用观察事实解释生活里的沉浮现象', '能设计一个简单的对比观察实验'],
  knowledge: [
    { id: 'f1', name: '水会向上托住放进去的物体', page: 'P48', status: 'weak', mastery: 58, source: '教科版三上 · 第二单元', questions: 4 },
    { id: 'f2', name: '轻的材料更容易浮起来', page: 'P50', status: 'review', mastery: 74, source: '教科版三上 · 第二单元', questions: 3 },
    { id: 'f3', name: '形状改变会影响沉浮', page: 'P52', status: 'weak', mastery: 61, source: '教科版三上 · 第二单元', questions: 4 },
    { id: 'f4', name: '同样大小的物体轻重不同', page: 'P54', status: 'good', mastery: 85, source: '教科版三上 · 第二单元', questions: 2 },
    { id: 'f5', name: '对比观察只改变一个条件', page: 'P56', status: 'review', mastery: 76, source: '教科版三上 · 第二单元', questions: 2 },
  ],
}

export const LESSON_PRESETS: LessonPreset[] = [SEED_PRESET, SUN_PRESET, WATER_PRESET, FLOAT_PRESET]
export const DEFAULT_PRESET = SEED_PRESET

/** 命中关键词就切换示例课题；没命中仍走默认示例（页面常驻「示例数据」标签） */
export function matchLesson(text: string): LessonPreset {
  const s = text.toLowerCase()
  for (const p of LESSON_PRESETS) if (p.keywords.some((k) => s.includes(k))) return p
  if (s.includes('水')) return WATER_PRESET
  return DEFAULT_PRESET
}

export const TEXTBOOK_TREE: TextbookNode = {
  id: 't0', label: '小学科学', kind: 'subject',
  children: [
    {
      id: 't1', label: '三年级上册', kind: 'grade',
      children: [
        {
          id: 't2', label: '第一单元 · 植物的生长', kind: 'unit',
          children: [
            { id: 't3', label: '种子的萌发', kind: 'lesson', page: 'P10–18' },
            { id: 't4', label: '植物的茎与叶', kind: 'lesson', page: 'P19–27' },
            { id: 't5', label: '开花与结果', kind: 'lesson', page: 'P28–36' },
          ],
        },
        {
          id: 't6', label: '第二单元 · 水的变化', kind: 'unit',
          children: [
            { id: 't7', label: '水的三态变化', kind: 'lesson', page: 'P38–46' },
          ],
        },
      ],
    },
  ],
}

export const INITIAL_TASKS: RecentTask[] = [
  { id: 'task-1', title: '种子的萌发 · 课前预习', grade: '三年级', subject: '科学', classroom: '三年级（2）班', progress: 78, status: '已发布', deadline: '12 月 30 日' },
  { id: 'task-2', title: '认识太阳系', grade: '四年级', subject: '科学', classroom: '四年级（1）班', progress: 45, status: '进行中', deadline: '1 月 3 日' },
  { id: 'task-3', title: '水的三态变化', grade: '三年级', subject: '科学', classroom: '三年级（1）班', progress: 0, status: '待审核', deadline: '待定' },
]

export const QUIZ: QuizItem[] = [
  { id: 'q1', level: '第 1 关 · 观察', knowledge: '萌发需要适宜的水分', question: '把两颗相同的绿豆分别放在干燥纸巾和湿润纸巾上，几天后哪一颗先发芽？', options: ['干燥纸巾上的', '湿润纸巾上的', '两颗同时', '都不会发芽'], answer: 1, explanation: '种子萌发需要先吸足水分，湿润纸巾提供了这个条件。' },
  { id: 'q2', level: '第 2 关 · 判断', knowledge: '萌发需要充足的空气', question: '把种子完全浸没在煮沸后密封的水里，它最可能怎样？', options: ['长得更快', '正常发芽', '很难发芽', '立刻开花'], answer: 2, explanation: '密封且煮沸的水里缺少空气，种子无法顺利萌发。' },
  { id: 'q3', level: '第 3 关 · 应用', knowledge: '萌发需要适宜的温度', question: '冬天把同样的种子放在室外和温暖的室内，哪边更容易发芽？', options: ['室外', '温暖的室内', '两边一样', '都无法判断'], answer: 1, explanation: '适宜的温度能让种子里的胚顺利开始生长。' },
  { id: 'q4', level: '第 4 关 · 推理', knowledge: '对比实验只改变一个条件', question: '要证明「水分对发芽的影响」，两组实验应该怎么做？', options: ['水分和温度都不同', '只让水分不同', '只让种子数量不同', '两组完全一样'], answer: 1, explanation: '对比实验每次只改变一个条件，才能确定结果由它引起。' },
]

export const STUDENTS: StudentRecord[] = [
  { name: '陈小宇', path: '进阶', correct: 6, total: 6, hints: 0, retries: 0, weak: '—', note: '连续正确且未使用提示，推荐进阶挑战' },
  { name: '林小满', path: '标准', correct: 5, total: 6, hints: 1, retries: 1, weak: '萌发需要充足的空气', note: '部分正确、有一次犹豫，保持标准路线' },
  { name: '周星星', path: '巩固', correct: 3, total: 6, hints: 3, retries: 2, weak: '萌发需要适宜的水分', note: '同知识点连续两题错误，先补充微讲解再给新题' },
  { name: '许一诺', path: '标准', correct: 4, total: 6, hints: 2, retries: 1, weak: '对比实验只改变一个条件', note: '样本仅 6 题，暂不作能力判断' },
]

export const COMPLETION_TREND = [42, 55, 61, 58, 70, 76, 78]
export const TREND_LABELS = ['12/24', '12/25', '12/26', '12/27', '12/28', '12/29', '12/30']

export const AGENTS = [
  { id: 'a1', name: '学情 / 目标分析', desc: '读取教师设定与班级已有数据，识别教学目标与先备知识', output: '3 条教学目标 · 28 份历史学习记录' },
  { id: 'a2', name: '教材检索', desc: '从已解析教材中检索本课片段，保留出处', output: 'P10–18 · 命中 5 个知识点 · 12 处片段' },
  { id: 'a3', name: '学习内容生成', desc: '生成星卡、讲解、情境、题目与学习路径草案', output: '4 张星卡 · 1 段故事 · 4 道闯关题' },
  { id: 'a4', name: '质量审核', desc: '检查事实一致性、年龄适配、答案与知识点映射', output: '通过 · 2 处适龄性微调建议' },
]

export const SUGGESTION_TEMPLATES = [
  '帮我给小学三年级设计《种子的萌发》课前预习',
  '四年级科学《认识太阳系》10 分钟预习任务',
  '三年级《水的三态变化》配 3 张知识卡',
]
