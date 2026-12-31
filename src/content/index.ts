/**
 * 星卡数据层（离线兜底 + 大人投稿）
 *
 * 纯数据放在 starcards.json；/create 摘星工坊投递的新卡存在 localStorage，
 * 页面加载时合并进 STAR_CARDS。孩子侧不需要任何 API Key、不需要等待、
 * 也不会出现 loading —— 永远是「已经点亮、随时能玩」的内容。
 */
import raw from './starcards.json'
import { categoryOf } from '../config/categories'
import type { WorldKey } from '../config/palette'

export interface StarSegment {
  /** 屏幕上的短句（10~20 字，孩子一眼读完） */
  text: string
  /** 图画气泡（配合短句，零文字也能看懂） */
  icon: string
  /** 朗读文本（口语化、稍长，给「听故事」用） */
  speech: string
  /**
   * 真人录音（学长学姐投稿）：填了就播真人声音，不填才用温柔 TTS 兜底。
   * 路径示例：/assets/audio/story/seed-1.mp3
   */
  audio?: string
}

export interface StarOption {
  icon: string
  label: string
  correct: boolean
}

/** 一道小问题；一张星卡有 2~3 道，答完才算把这张卡读透 */
export interface StarQuiz {
  question: string
  options: StarOption[]
}

export interface StarCard {
  id: string
  subject: string
  subjectIcon: string
  /** 色板 key，全部沿用 palette.json，不引入新颜色 */
  colorKey: string
  title: string
  emoji: string
  /** 讲述人头像：让「是谁在讲」看得见，降低机器感 */
  avatar?: string
  segments: StarSegment[]
  /** 连答题库：一题一题出，答错不惩罚，全部答完才收进图鉴 */
  quiz: StarQuiz[]
  /** 预置的小红花数：做出「已经有别的小朋友来过」的热闹感 */
  flowers: number
  from: string
  /** 'submitted' = 大人从 /create 投递的卡；内置卡没有这个字段 */
  origin?: 'submitted'
  /** 原始论文摘要（仅创作页故事墙展示，孩子端不呈现） */
  abstract?: string
  /** 是否为示例改写稿（明确标注，不冒充真实论文） */
  demo?: boolean
  /** 是否由 AI 通道生成初稿（署名会追加「由 AI 协助改写 · 志愿者校对」） */
  aiAssisted?: boolean
  /** 服务端 meta.starNumber，仅作展示，不参与答题 */
  starNumber?: number
  /** 四类知识领域（= 四颗星球）。投稿卡写入，内置卡留空由 subject 推导 */
  category?: WorldKey
}

export const STORAGE_KEY = 'p2s_submitted_cards_v1'

function safeParse<T>(s: string | null, fallback: T): T {
  if (!s) return fallback
  try { return JSON.parse(s) as T } catch { return fallback }
}

/** 读投稿卡：localStorage 不可用（隐私模式 / 无头无存储）时静默降级为空 */
export function loadSubmitted(): StarCard[] {
  try {
    const list = safeParse<StarCard[]>(localStorage.getItem(STORAGE_KEY), [])
    return Array.isArray(list)
      ? list.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.segments) && Array.isArray(c.quiz))
      : []
  } catch { return [] }
}

export function saveSubmitted(cards: StarCard[]): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cards)) } catch { /* 忽略 */ }
}

/** 投递一张卡；同 id 覆盖，新卡排在最后（最新投稿 = 今日新星） */
export function submitCard(card: StarCard): StarCard[] {
  const list = loadSubmitted().filter((c) => c.id !== card.id)
  list.push({ ...card, origin: 'submitted' })
  saveSubmitted(list)
  return list
}

export function removeSubmitted(id: string): StarCard[] {
  const list = loadSubmitted().filter((c) => c.id !== id)
  saveSubmitted(list)
  return list
}

export function isSubmitted(id: string): boolean {
  return loadSubmitted().some((c) => c.id === id)
}

export const BUILTIN_CARDS: StarCard[] = (raw as { cards: StarCard[] }).cards
const SUBMITTED: StarCard[] = loadSubmitted()

/** 孩子端看到的全部星卡 = 内置 10 张 + 大人投递的卡 */
export const STAR_CARDS: StarCard[] = [...BUILTIN_CARDS, ...SUBMITTED]
export const SUBMITTED_COUNT = SUBMITTED.length

/**
 * 今日新星：有投稿就优先显示最新投递的那张（「孩子第二天有新星可摘」），
 * 没有投稿时按 UTC 天轮换，同一天打开看到同一颗。
 */
export const TODAY_CARD_INDEX = SUBMITTED.length
  ? STAR_CARDS.length - 1
  : Math.floor(Date.now() / 86400000) % STAR_CARDS.length

export function starCardAt(i: number): StarCard {
  const n = STAR_CARDS.length
  return STAR_CARDS[((i % n) + n) % n]
}

/** 这张卡属于哪颗星球：投稿卡带 category，内置卡由学科推导 */
export function cardCategory(card: StarCard): WorldKey {
  return card.category ?? categoryOf(card.subject)
}

/** 某一类知识的卡索引（保持 STAR_CARDS 原顺序），供书架分组与进站定位 */
export function cardIndicesOfCategory(key: WorldKey): number[] {
  const out: number[] = []
  STAR_CARDS.forEach((c, i) => { if (cardCategory(c) === key) out.push(i) })
  return out
}
