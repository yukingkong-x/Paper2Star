/**
 * 绕轨星尘：给「绕着星球转一圈」一个真实的收获。
 *
 * 设计意图：Bruno 式自由探索里，孩子最自然的动作就是绕着新奇的东西转一圈。
 * 之前这一圈是空的（星球只自转、面板只弹出一次），所以会有「然后呢」的落空感。
 * 现在每个站点圆盘外沿撒 8 颗星尘，飞近自动收：有音效、有飘字、有进度，
 * 收满一圈站台会亮起一圈光环，并在毕业证书里记一笔「绕满 x/4 圈」。
 *
 * 不进 React state：3D 层每帧读取，只有「新收一颗」才 emit 一次给 HUD。
 * 这是纯数据层，刻意不依赖 GameState / AudioBus，避免循环引用。
 */
import type { WorldKey } from '../config/palette'

/** 每圈 8 颗，数量太少不像「绕一圈」，太多会变成刷刷刷 */
export const ORBIT_SLOTS = 8
/** 星尘所在半径：落在站台圆盘（半径 6.4）内，护栏不会把孩子拽走 */
export const ORBIT_RADIUS = 4.35
/** 自动拾取半径：放宽一点，孩子不用精准压线也能收满一圈 */
export const ORBIT_PICK_RADIUS = 2.2

const taken = new Map<WorldKey, boolean[]>()

function slots(key: WorldKey): boolean[] {
  let s = taken.get(key)
  if (!s) {
    s = Array.from({ length: ORBIT_SLOTS }, () => false)
    taken.set(key, s)
  }
  return s
}

export const Orbit = {
  isTaken(key: WorldKey, i: number): boolean {
    return slots(key)[i] ?? false
  },
  /** 返回 true 表示这一颗是本轮新收的（避免重复计分） */
  take(key: WorldKey, i: number): boolean {
    const s = slots(key)
    if (s[i]) return false
    s[i] = true
    return true
  },
  count(key: WorldKey): number {
    return slots(key).filter(Boolean).length
  },
  complete(key: WorldKey): boolean {
    return this.count(key) >= ORBIT_SLOTS
  },
  /** 已绕满的站点数（毕业证书统计用） */
  completedCount(): number {
    let n = 0
    for (const [, s] of taken) if (s.filter(Boolean).length >= ORBIT_SLOTS) n++
    return n
  },
  /** 「再飞一圈」时清空星尘，但毕业证书上的历史圈数由 GameState 单独记 */
  reset(): void {
    taken.clear()
  },
}

/** 第 i 颗星尘相对站点中心的 XZ 偏移（固定角度，视觉上是一圈而不是随机撒） */
export function orbitOffset(i: number): { x: number; z: number } {
  const a = (i / ORBIT_SLOTS) * Math.PI * 2 + 0.22
  return { x: Math.cos(a) * ORBIT_RADIUS, z: Math.sin(a) * ORBIT_RADIUS }
}
