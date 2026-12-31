/**
 * 四类知识领域 = 现有四颗星球（沿用站点 key / 名字 / 颜色，不新增 3D 场景）
 *
 * 孩子端只出现「星球名 + 一句口头禅」，绝不出现学科名；
 * 大人端（摘星工坊）的学科下拉按这四类分组，选学科即自动归到对应星球。
 *
 * 设计约束：
 *  - category 直接复用 WorldKey，站点本身就是分类，STATIONS / 路径 / 徽章 / 烟花零改动；
 *  - 星卡的 category 由 subject 经 SUBJECT_TO_CATEGORY 推导，AI 契约与离线黄金快照不受影响；
 *  - 内置卡、示例稿、大人投稿的卡共用同一张学科表，不再有两套命名。
 */
import type { WorldKey } from './palette'

export interface CategoryMeta {
  key: WorldKey
  /** 沿用现有站点名，不重新命名星球 */
  station: string
  /** 孩子看得懂的一类知识 */
  label: string
  /** 一句口头禅：5~9 岁一眼知道这颗星球讲什么 */
  tagline: string
  icon: string
  colorKey: string
}

/** 四颗星球各管一类知识；顺序用于书架分组与毕业证书 */
export const CATEGORY_ORDER: WorldKey[] = ['candy', 'music', 'story', 'scifi']

export const CATEGORIES: Record<WorldKey, CategoryMeta> = {
  candy: {
    key: 'candy', station: '糖果星球', label: '会长大的东西',
    tagline: '种子、小虫和花花', icon: '🌱', colorKey: 'coral',
  },
  music: {
    key: 'music', station: '音乐星球', label: '看得见听得到的',
    tagline: '彩虹、回声和小水珠', icon: '🌈', colorKey: 'lemon',
  },
  story: {
    key: 'story', station: '知识星球', label: '会飞会动的',
    tagline: '气球、小伞和轻飘飘', icon: '🎈', colorKey: 'mint',
  },
  scifi: {
    key: 'scifi', station: '科幻基地', label: '天上和人造的',
    tagline: '月亮、星星和机器人', icon: '🌙', colorKey: 'sky',
  },
}

export interface SubjectDef {
  name: string
  icon: string
  /** 该学科归到哪颗星球 */
  category: WorldKey
}

/**
 * 学科唯一真源：内置星卡、示例改写稿、创作页下拉全部用这里的名字。
 * 第一项必须是「生命科学」—— generator 的 SUBJECTS[0] 兜底依赖它，
 * 改动会让离线草稿黄金快照失效。
 */
export const SUBJECTS: SubjectDef[] = [
  { name: '生命科学', icon: '🌱', category: 'candy' },
  { name: '动物行为', icon: '🐝', category: 'candy' },
  { name: '动物生理', icon: '❄️', category: 'candy' },
  { name: '植物生理', icon: '🍂', category: 'candy' },
  { name: '植物观察', icon: '🌻', category: 'candy' },
  { name: '仿生与生物', icon: '🌊', category: 'candy' },
  { name: '动物运动', icon: '🐾', category: 'candy' },
  { name: '光的秘密', icon: '🌈', category: 'music' },
  { name: '声音的秘密', icon: '⛰️', category: 'music' },
  { name: '物态变化', icon: '🍦', category: 'music' },
  { name: '材料化学', icon: '💧', category: 'music' },
  { name: '气体与浮力', icon: '🎈', category: 'story' },
  { name: '流体力学', icon: '🌬️', category: 'story' },
  { name: '材料科学', icon: '🕸️', category: 'story' },
  { name: '宇宙科学', icon: '🌙', category: 'scifi' },
  { name: '人工智能', icon: '🐱', category: 'scifi' },
  { name: '物理科学', icon: '⚡', category: 'scifi' },
]

/** 学科 → 星球；由 SUBJECTS 派生，避免手写第二张表导致不一致 */
export const SUBJECT_TO_CATEGORY: Record<string, WorldKey> = Object.fromEntries(
  SUBJECTS.map((s) => [s.name, s.category]),
)

export function categoryOf(subject: string): WorldKey {
  return SUBJECT_TO_CATEGORY[subject.trim()] ?? SUBJECTS[0].category
}

/** 创作页下拉按四类分组用 */
export function subjectsOfCategory(key: WorldKey): SubjectDef[] {
  return SUBJECTS.filter((s) => s.category === key)
}
