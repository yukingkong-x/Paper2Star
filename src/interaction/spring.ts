/**
 * 统一弹簧阻尼 —— 全场景只用这一套（视觉宪法 §6）
 * 所有可点物体：1.0 → 1.25 → 0.95 → 1.0 弹两下
 */
import { MOTION } from '../config/palette'

/** 解析弹簧：给定从 1 出发的过冲序列，返回 t∈[0,1] 的缩放值 */
export function jelly(t: number): number {
  const s = MOTION.spring.sequence
  // 三段插值：1→1.25→0.95→1，用 easeOut 让末段收得干脆
  if (t <= 0) return s[0]
  if (t >= 1) return s[3]
  if (t < 0.34) {
    const u = t / 0.34
    return s[0] + (s[1] - s[0]) * (1 - Math.pow(1 - u, 3))
  }
  if (t < 0.7) {
    const u = (t - 0.34) / 0.36
    return s[1] + (s[2] - s[1]) * (1 - Math.pow(1 - u, 2))
  }
  const u = (t - 0.7) / 0.3
  return s[2] + (s[3] - s[2]) * (1 - Math.pow(1 - u, 3))
}

/** 弹簧驱动器：poke() 触发，update(dt) 读值 */
export class Spring {
  private t = 1
  private active = false
  private _value = 1
  poke(): void { this.t = 0; this.active = true }
  update(dt: number): number {
    if (!this.active) return this._value
    this.t = Math.min(1, this.t + dt / 0.52)
    this._value = jelly(this.t)
    if (this.t >= 1) this.active = false
    return this._value
  }
  get value(): number { return this._value }
  get busy(): boolean { return this.active }
}

/** 悬浮呼吸：每个物体给不同相位，避免整屏同步浮动 */
export function floatY(elapsed: number, phase: number, amp = MOTION.float.amplitude): number {
  return Math.sin(elapsed * MOTION.float.speed * Math.PI * 2 + phase) * amp
}
