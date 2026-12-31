/**
 * 分层游戏循环 —— 照 Bruno folio-2025 的 0→999 结构
 *
 * 为什么需要它：手感来自「物理之后做视觉修正」，而不是把动画和物理混在一起。
 * 纯 TypeScript，不 import React / R3F，可在任意渲染器下复用。
 *
 *   phase 0   time / input
 *   phase 1   player pre-physics（读输入，写刚体速度）
 *   phase 3   physics（由 rapier 内部 step，此处仅留占位）
 *   phase 5   vehicle post-physics（读刚体结果，视觉插值：侧倾/点头/尾焰）
 *   phase 7   view（相机）
 *   phase 9   环境/交互/粒子
 *   phase 998 rendering（R3F 自动）
 */
export type Phase = 0 | 1 | 3 | 5 | 7 | 9 | 998
export type TickFn = (dt: number, elapsed: number) => void

interface Entry { phase: Phase; fn: TickFn; order: number }

class GameLoopImpl {
  private entries: Entry[] = []
  private seq = 0
  private elapsed = 0
  private paused = false

  register(phase: Phase, fn: TickFn): () => void {
    const entry: Entry = { phase, fn, order: this.seq++ }
    this.entries.push(entry)
    this.entries.sort((a, b) => a.phase - b.phase || a.order - b.order)
    return () => {
      this.entries = this.entries.filter((e) => e !== entry)
    }
  }

  tick(dt: number): void {
    if (this.paused) return
    // 防止切后台回来 dt 爆炸导致物理炸掉
    const d = Math.min(dt, 1 / 20)
    this.elapsed += d
    for (const e of this.entries) {
      try { e.fn(d, this.elapsed) } catch (err) { console.error('[GameLoop]', e.phase, err) }
    }
  }

  setPaused(v: boolean): void { this.paused = v }
  get time(): number { return this.elapsed }
  get size(): number { return this.entries.length }
}

export const GameLoop = new GameLoopImpl()
export const PHASE = { TIME: 0, PRE_PHYSICS: 1, PHYSICS: 3, POST_PHYSICS: 5, VIEW: 7, WORLD: 9, RENDER: 998 } as const
