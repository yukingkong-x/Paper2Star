/**
 * 全局游戏状态（轻量外部 store，不引额外依赖）
 * UI 用 useSyncExternalStore 订阅；3D 层直接读写，避免每帧 setState。
 *
 * 徽章闭环（candy / scifi / music）与知识星球内容进度是两套独立状态：
 * 知识星球是「世界里多出来的新内容」，不影响 3/3 完成与烟花。
 */
import type { WorldKey } from '../config/palette'
import { CATEGORIES } from '../config/categories'
import {
  STAR_CARDS, TODAY_CARD_INDEX, starCardAt, cardCategory, cardIndicesOfCategory,
  type StarCard, type StarQuiz,
} from '../content'
import { Orbit, ORBIT_SLOTS } from './orbit'
import { pilotBegin, pilotTrack } from './pilot'
import { activeBridgeTask, addBridgeRecord, type BridgeTask } from '../shared/bridge'

export interface BadgeState { candy: boolean; scifi: boolean; music: boolean }
export type BadgeKey = keyof BadgeState
export interface Toast { id: number; colorKey: string; kind: 'badge' | 'shard' | 'secret' }
export interface Feedback {
  id: number; text: string; colorKey: string
  kind: 'hit' | 'boost' | 'shard' | 'gate' | 'wave' | 'badge' | 'pokey' | 'flower' | 'quiz' | 'speak'
}
/** 「然后呢」过场卡：一站做完，明确告诉孩子下一站是哪、可以直接飞过去 */
export interface Announce {
  id: number
  kind: 'badge' | 'card' | 'orbit'
  title: string
  subtitle: string
  colorKey: string
  /** 一键飞过去的站点；null = 没有下一站 */
  nextKey: WorldKey | null
  nextLabel: string
}

type Listener = () => void

const ORDER: BadgeKey[] = ['candy', 'scifi', 'music']
/** 烟花先单独放这么久，再弹毕业证书；否则全屏证书会把它整个盖住 */
export const FINALE_FIREWORKS_MS = 3600
export const STATION_META: Record<WorldKey, { label: string; colorKey: string; icon: string; poke: string }> = {
  candy: { label: '糖果星球', colorKey: 'coral', icon: '●', poke: '点一下粉色星球，看它弹起来！' },
  scifi: { label: '科幻基地', colorKey: 'sky', icon: '■', poke: '靠近基地，看小火箭发射！' },
  music: { label: '音乐星球', colorKey: 'lemon', icon: '♪', poke: '点彩色小动物，听它们唱歌！' },
  story: { label: '知识星球', colorKey: 'mint', icon: '✦', poke: '靠近全息台，听小外星人讲故事！' },
}

class GameStateImpl {
  /** 学生端带着哪个老师任务进 3D 世界；null = 自由探索 */
  bridgeTask: BridgeTask | null = activeBridgeTask()
  badges: BadgeState = { candy: false, scifi: false, music: false }
  shards = 0
  secretsFound = 0
  hits = 0
  activeStation: WorldKey | null = null
  finished = false
  quality: 'low' | 'medium' | 'high' = 'high'
  audioOn = true
  audioReady = false
  /** 是否已点过开场「开始探索」 */
  started = false
  /** 是否正在出人声（真人录音或 TTS），用于讲述人条上的呼吸波纹 */
  voicePlaying = false
  /** 是否正在朗读题目（低龄孩子不用自己读题干和选项） */
  quizVoicePlaying = false
  toasts: Toast[] = []
  /** 屏幕中央的即时反馈（碰到了什么，一眼可见） */
  feedback: Feedback[] = []

  // ---- 知识星球 / 星卡进度 ----
  starCardIndex = TODAY_CARD_INDEX
  /** 0 = 封面，1..N = 讲到第几段 */
  storySegment = 0
  storyOpen = false
  /** 星卡书架默认收起：需要翻卡时点开，别一直占着故事面板 */
  dexOpen = false
  storyFlowers = 0
  /** 本张卡答到第几题（0 起）；答完所有题才收进图鉴 */
  storyQuizIndex = 0
  /** 累计答对题数：3D 星爆动画靠它触发，每次答对都喷一次 */
  storyQuizSolved = 0
  storyDone = false

  // ---- 「然后呢」闭环：绕圈收获 / 下一站交接 / 毕业典礼 ----
  /** 当前过场卡，null = 不显示 */
  announce: Announce | null = null
  /** 毕业证书面板 */
  finaleOpen = false
  /** 正在放烟花：此时不能让证书遮住画面 */
  fireworksPlaying = false
  /** 递增让 3D 烟花重放（不依赖 React 重渲染） */
  finaleToken = 0
  /** 绕轨星尘累计收集数 */
  orbitDust = 0
  /** 已经绕满一圈的站点（毕业证书统计） */
  orbitsDone: WorldKey[] = []
  /** 星卡图鉴：已收进图鉴的卡 id，跨「再飞一圈」保留 */
  collectedCards: string[] = []
  /** 自动巡航目标名；null = 没在巡航（进度条由 HUD 直接读 Cruise.progress） */
  cruiseLabel: string | null = null

  private listeners = new Set<Listener>()
  private toastId = 0
  private fbId = 0
  private announceId = 0
  private snapshot = 0
  private finaleTimer: number | null = null

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  getSnapshot = (): number => this.snapshot
  private emit(): void { this.snapshot++; this.listeners.forEach((l) => l()) }

  /**
   * 徽章闭环专用的「下一枚该点亮的徽章站」：交接卡、毕业判定、下一站按钮都用它。
   * 注意它不代表屏幕上该显示什么——顶部任务条与方向箭头请看 focusKey。
   */
  get targetKey(): BadgeKey | null {
    if (this.finished) return null
    if (this.activeStation && this.activeStation !== 'story' && !this.badges[this.activeStation]) return this.activeStation
    return ORDER.find((k) => !this.badges[k]) ?? null
  }
  get targetLabel(): string {
    const k = this.targetKey
    return k ? STATION_META[k].label : '全部点亮！'
  }

  /**
   * 单一任务焦点（P0 修复）：站在哪颗星球，顶部和箭头就讲哪颗星球；
   * 只有在星球之间飞行时才提示下一枚徽章。
   * 原来的写法在知识星球会回退到 candy→scifi→music 的第一枚未点亮徽章，
   * 于是「飞到知识星球，顶部仍提示糖果星球」，孩子不知道自己该干嘛。
   */
  get focusKey(): WorldKey | null {
    if (this.finished) return null
    if (this.activeStation) return this.activeStation
    return this.targetKey
  }
  get focusLabel(): string {
    const k = this.focusKey
    return k ? STATION_META[k].label : '全部点亮！'
  }

  /** 某类知识已收进图鉴几张，供书架分组与毕业证书使用 */
  categoryProgress(key: WorldKey): { total: number; collected: number } {
    const list = cardIndicesOfCategory(key)
    return {
      total: list.length,
      collected: list.filter((i) => this.collectedCards.includes(STAR_CARDS[i].id)).length,
    }
  }

  /** 当前展示的星卡 */
  get currentCard(): StarCard { return starCardAt(this.starCardIndex) }
  get cardCount(): number { return STAR_CARDS.length }
  /** 当前该出的那道题；全部答完返回 null */
  get currentQuiz(): StarQuiz | null { return this.currentCard.quiz[this.storyQuizIndex] ?? null }
  get quizTotal(): number { return this.currentCard.quiz.length }
  get quizDone(): boolean { return this.storyQuizIndex >= this.currentCard.quiz.length }
  /** 总小红花 = 预置（别人送的）+ 本次种下的 */
  get totalFlowers(): number { return this.currentCard.flowers + this.storyFlowers }
  get cardDexCount(): number { return this.collectedCards.length }
  cardCollected(id: string): boolean { return this.collectedCards.includes(id) }

  /** 屏幕中央飘一条反馈文字（比小圆点直观得多） */
  pushFeedback(text: string, colorKey: string, kind: Feedback['kind']): void {
    const id = ++this.fbId
    this.feedback = [...this.feedback.slice(-3), { id, text, colorKey, kind }]
    this.emit()
    setTimeout(() => { this.feedback = this.feedback.filter((f) => f.id !== id); this.emit() }, 2200)
  }

  setStarted(v: boolean): void {
    // 点「开始探索」= 一次匿名会话的起点（只在本机记数，不联网、不记人）
    if (v && !this.started) pilotBegin()
    this.started = v
    this.emit()
  }
  setCruiseLabel(v: string | null): void {
    if (this.cruiseLabel === v) return
    this.cruiseLabel = v
    this.emit()
  }
  setAudioReady(v: boolean): void {
    if (this.audioReady === v) return
    this.audioReady = v; this.emit()
  }
  setVoicePlaying(v: boolean): void {
    if (this.voicePlaying === v) return
    this.voicePlaying = v
    this.emit()
  }
  setQuizVoicePlaying(v: boolean): void {
    if (this.quizVoicePlaying === v) return
    this.quizVoicePlaying = v
    this.emit()
  }

  collectShard(): void {
    this.shards++
    this.pushToast('lemon', 'shard')
    this.emit()
  }
  addHit(): void { this.hits++; this.emit() }
  findSecret(): void {
    this.secretsFound++
    this.pushToast('plum', 'secret')
    this.emit()
  }
  earnBadge(key: BadgeKey): void {
    if (this.badges[key]) return
    this.badges[key] = true
    this.pushToast(key === 'candy' ? 'coral' : key === 'scifi' ? 'sky' : 'lemon', 'badge')
    this.pushFeedback(`${STATION_META[key].label} 点亮！`, STATION_META[key].colorKey, 'badge')

    // 三枚齐了 → 先让烟花在干净画面里放完，再弹毕业证书
    if (this.badges.candy && this.badges.scifi && this.badges.music && !this.finished) {
      this.startFinale()
      return
    }

    // 一站做完 → 明确交接「下一站是哪里」，别让孩子站在原地发呆
    const next = this.targetKey
    this.pushAnnounce({
      kind: 'badge',
      title: `${STATION_META[key].label} 点亮！`,
      subtitle: next ? `下一站：${STATION_META[next].label}` : '三颗星球都亮啦',
      colorKey: STATION_META[key].colorKey,
      nextKey: next,
      nextLabel: next ? STATION_META[next].label : '',
    })
    this.emit()
  }

  private pushAnnounce(a: Omit<Announce, 'id'>): void {
    this.announce = { ...a, id: ++this.announceId }
  }
  dismissAnnounce(id?: number): void {
    if (!this.announce) return
    if (id !== undefined && this.announce.id !== id) return
    this.announce = null
    this.emit()
  }

  // ---- 毕业典礼：烟花与证书必须错开，不能同帧 ----
  private startFinale(): void {
    pilotTrack('finale')
    this.finished = true
    this.finaleOpen = false   // 关键：全屏证书一旦同帧出现，烟花一帧都露不出来
    this.finaleToken++
    this.announce = null
    this.fireworksPlaying = true
    this.pushFeedback('🎆 快抬头看烟花！', 'lemon', 'badge')
    this.emit()
    this.scheduleFinaleReveal()
  }

  private scheduleFinaleReveal(): void {
    if (this.finaleTimer !== null) window.clearTimeout(this.finaleTimer)
    this.finaleTimer = window.setTimeout(() => {
      this.finaleTimer = null
      this.fireworksPlaying = false
      if (this.finished) this.finaleOpen = true
      this.emit()
    }, FINALE_FIREWORKS_MS)
  }

  /** 等不及就跳过烟花，直接看证书 */
  skipFireworks(): void {
    if (this.finaleTimer !== null) { window.clearTimeout(this.finaleTimer); this.finaleTimer = null }
    this.fireworksPlaying = false
    if (this.finished) this.finaleOpen = true
    this.emit()
  }

  openFinale(): void {
    if (this.finaleTimer !== null) { window.clearTimeout(this.finaleTimer); this.finaleTimer = null }
    this.fireworksPlaying = false
    this.finaleOpen = true
    this.emit()
  }
  closeFinale(): void { this.finaleOpen = false; this.emit() }
  /** 「再放一次烟花」：证书暂时淡出让开画面（DOM 保留），放完自动回来 */
  replayFinale(): void {
    this.finaleOpen = true
    this.fireworksPlaying = true
    this.finaleToken++
    this.emit()
    this.scheduleFinaleReveal()
  }

  /** 绕轨星尘：3D 层在飞近时调用；收满一圈点亮站台并给一次小庆祝 */
  pickOrbitDust(key: WorldKey, i: number): void {
    if (!Orbit.take(key, i)) return
    this.orbitDust++
    // 也计入顶部收集数：绕一圈看得见数字在涨，毕业证书上的「星尘」才不矛盾
    this.shards++
    this.pushToast('lemon', 'shard')
    if (Orbit.complete(key) && !this.orbitsDone.includes(key)) {
      this.orbitsDone.push(key)
      this.pushFeedback(`绕完一圈！${STATION_META[key].label} 亮起来啦`, STATION_META[key].colorKey, 'badge')
      const next = this.targetKey
      this.pushAnnounce({
        kind: 'orbit',
        title: '绕完一圈，星球亮起来！',
        subtitle: `已经绕满 ${this.orbitsDone.length}/4 颗星球`,
        colorKey: STATION_META[key].colorKey,
        nextKey: next,
        nextLabel: next ? STATION_META[next].label : '自由探索',
      })
    } else {
      this.pushFeedback(`捡到星尘 ✦ ${Orbit.count(key)}/${ORBIT_SLOTS}`, 'lemon', 'shard')
    }
    this.emit()
  }
  setActiveStation(k: WorldKey | null): void {
    if (this.activeStation === k) return
    this.activeStation = k
    if (k) {
      pilotTrack('station')
      // 四颗星球各管一类知识：进站自动定位到该类第一张还没收进图鉴的星卡。
      // 只在「当前卡不属于这一类」时切换，避免同类内换卡被进站事件覆盖。
      if (cardCategory(this.currentCard) !== k) {
        const list = cardIndicesOfCategory(k)
        const firstOpen = list.find((i) => !this.collectedCards.includes(STAR_CARDS[i].id))
        this.setStarCard(firstOpen ?? list[0] ?? this.starCardIndex)
      }
      // 靠近任意星球都展开星卡面板；离开自动收起，不需要孩子找按钮
      // 每次进站都把书架收回：孩子先看到故事，不是一整屏格子
      this.dexOpen = false
      if (!this.storyOpen) this.storyOpen = true
      this.pushFeedback(
        `${STATION_META[k].label} · ${CATEGORIES[k].tagline}`,
        CATEGORIES[k].colorKey, 'pokey',
      )
    } else if (this.storyOpen) {
      this.storyOpen = false
    }
    this.emit()
  }
  setQuality(q: 'low' | 'medium' | 'high'): void { this.quality = q; this.emit() }
  toggleAudio(): void { this.audioOn = !this.audioOn; this.emit() }

  // ---- 星卡互动 ----
  openStory(): void { if (!this.storyOpen) { this.storyOpen = true; this.dexOpen = false; this.emit() } }
  closeStory(): void {
    if (this.storyOpen) {
      this.storyOpen = false; this.dexOpen = false
      this.voicePlaying = false; this.quizVoicePlaying = false
      this.emit()
    }
  }
  toggleDex(): void { this.dexOpen = !this.dexOpen; this.emit() }
  closeDex(): void { if (this.dexOpen) { this.dexOpen = false; this.emit() } }
  setStarCard(i: number): void {
    const n = STAR_CARDS.length
    this.starCardIndex = ((i % n) + n) % n
    // 换一张 = 开一张新故事：进度重来，但已收进图鉴的卡永久保留
    this.storySegment = 0
    this.storyFlowers = 0
    this.storyQuizIndex = 0
    this.storyQuizSolved = 0
    this.storyDone = false
    this.voicePlaying = false
    this.quizVoicePlaying = false
    this.emit()
  }
  /** 讲下一段；返回是否已经是最后一段 */
  advanceStory(): boolean {
    const total = this.currentCard.segments.length
    this.storySegment = Math.min(total, this.storySegment + 1)
    pilotTrack('segment')
    this.emit()
    this.checkStoryDone()
    return this.storySegment >= total
  }
  replayStory(): void { this.storySegment = 0; this.emit() }
  plantFlower(): void {
    this.storyFlowers++
    this.emit()
    this.checkStoryDone()
  }
  solveQuiz(): void {
    // 答对一题推进一题；答错不调用这里，绝不惩罚
    this.storyQuizIndex++
    this.storyQuizSolved++
    pilotTrack('quizRight')
    this.emit()
    this.checkStoryDone()
  }
  private checkStoryDone(): void {
    if (this.storyDone) return
    const listened = this.storySegment >= this.currentCard.segments.length
    if (listened && this.quizDone && this.storyFlowers > 0) {
      this.storyDone = true
      const id = this.currentCard.id
      if (!this.collectedCards.includes(id)) this.collectedCards.push(id)
      // 双端回流：只有目标星球的星卡才计入老师布置的任务，保证「发布内容 = 实际学习内容」
      if (this.bridgeTask && cardCategory(this.currentCard) === this.bridgeTask.planet) {
        addBridgeRecord({
          taskId: this.bridgeTask.id, cardId: id, cardTitle: this.currentCard.title,
          planet: this.bridgeTask.planet, correct: this.storyQuizSolved,
          at: new Date().toISOString(),
        })
      }
      pilotTrack('card')
      this.pushFeedback('✦ 星卡收进图鉴啦！', 'mint', 'badge')
      const next = this.targetKey
      this.pushAnnounce({
        kind: 'card',
        title: '✦ 这张星卡收进图鉴啦！',
        subtitle: `已收集 ${this.collectedCards.length}/${this.cardCount} 张 · 换一张还有新故事`,
        colorKey: this.currentCard.colorKey,
        nextKey: next,
        nextLabel: next ? STATION_META[next].label : '自由探索',
      })
      this.emit()
    }
  }

  reset(): void {
    this.badges = { candy: false, scifi: false, music: false }
    this.shards = 0
    this.secretsFound = 0
    this.hits = 0
    this.finished = false
    this.finaleOpen = false
    this.fireworksPlaying = false
    this.voicePlaying = false
    this.quizVoicePlaying = false
    if (this.finaleTimer !== null) { window.clearTimeout(this.finaleTimer); this.finaleTimer = null }
    this.announce = null
    this.activeStation = null
    this.cruiseLabel = null
    this.storySegment = 0
    this.storyFlowers = 0
    this.storyQuizIndex = 0
    this.storyQuizSolved = 0
    this.storyDone = false
    this.storyOpen = false
    this.dexOpen = false
    this.orbitDust = 0
    this.orbitsDone = []
    Orbit.reset()
    this.toasts = []
    this.feedback = []
    // 刻意保留 collectedCards（星卡图鉴）：「再飞一圈」也要有累积感
    this.emit()
  }
  private pushToast(colorKey: string, kind: Toast['kind']): void {
    const id = ++this.toastId
    this.toasts = [...this.toasts, { id, colorKey, kind }]
    setTimeout(() => { this.toasts = this.toasts.filter((t) => t.id !== id); this.emit() }, 1900)
  }
  get badgeCount(): number { return Number(this.badges.candy) + Number(this.badges.scifi) + Number(this.badges.music) }
}

export const GameState = new GameStateImpl()
