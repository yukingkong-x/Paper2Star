/**
 * 自动巡航 —— 「点一下飞过去」的真正实现
 *
 * 为什么不是直线导航：四条路是从 hub 各自放射出去的 S 形曲径，站点之间没有直连。
 * 直线飞向 40~50 米外的站点必然离开路面，护栏兜底会清空导航目标，飞船原地停下
 * （v1「每次点飞过去都飞不过去」的真 bug）。
 *
 * 现在的做法：沿看得见的发光曲径排一串航点 ——
 *   在别的路上 → 沿原路退回星星广场 → 再沿目标那条路飞过去；
 *   已经在目标路上 → 直接从当前位置飞完剩下半程。
 * 航点全部来自 stationCurve 的等弧长采样，所以飞船始终贴着路面走，
 * 路上的惊喜照常触发；按 WASD / 拖摇杆 / 点地面可随时接管中断。
 *
 * 纯 TS：core 层不反向依赖 React / 状态库，UI 通过 onChange 回调收到「开始/结束」。
 */
import * as THREE from 'three'
import { STATIONS, HUB, HUB_RADIUS, stationCurve, stationLength } from '../config/world'
import type { WorldKey } from '../config/palette'
import { nearestPath } from './TrackBoundary'
import { Input } from './Input'

/** 航点间距（米）；太密会频繁转向抖动，太疏会切弯越界 */
const WAYPOINT_GAP = 3.4
/** 到达航点的判定半径 */
const ARRIVE_R = 2.1
/** 巡航速度倍率（相对 MAX_SPEED） */
const CRUISE_MULT = 1.6
/** 兜底：超过这个秒数还没到就结束，避免异常情况下无限绕 */
const MAX_SECONDS = 26

interface WayPoint { x: number; z: number }

class CruiseImpl {
  active = false
  key: WorldKey | null = null
  label = ''
  progress = 0
  /** 由 App 注入，避免 core 层反向依赖 UI 状态库 */
  onChange: ((label: string | null) => void) | null = null

  private points: WayPoint[] = []
  private prefix: number[] = []
  private total = 1
  private index = 0
  private elapsed = 0

  get speedMultiplier(): number { return this.active ? CRUISE_MULT : 1 }
  get final(): boolean { return this.active && this.index >= this.points.length - 1 }
  get waypointCount(): number { return this.points.length }
  get waypointIndex(): number { return this.index }

  /** 点「飞过去 →」：构造航点队列并立刻把第一个航点写进 Input */
  start(targetKey: WorldKey, from: { x: number; z: number }, label: string): void {
    const target = STATIONS.find((s) => s.key === targetKey)
    if (!target) return
    this.cancel(true)

    const near = nearestPath(from.x, from.z)
    const inHub = Math.hypot(from.x - HUB[0], from.z - HUB[2]) < HUB_RADIUS + 1.5
    const pts: WayPoint[] = []

    const along = (key: string, fromT: number, toT: number): void => {
      const s = STATIONS.find((x) => x.key === key)
      if (!s) return
      const c = stationCurve(s)
      const step = WAYPOINT_GAP / Math.max(1, stationLength(s))
      if (toT > fromT) {
        for (let t = fromT; t < toT; t += step) {
          const p = c.getPointAt(t); pts.push({ x: p.x, z: p.z })
        }
      } else {
        for (let t = fromT; t > toT; t -= step) {
          const p = c.getPointAt(t); pts.push({ x: p.x, z: p.z })
        }
      }
    }

    if (!inHub && near && near.key === targetKey && near.t < 0.92) {
      // 已经在通往目标的那条路上：不用折返，直接飞完剩下半程
      along(targetKey, near.t, 0.999)
    } else {
      // 别的路上 → 先沿原路退回 hub（观感上「回星星广场转个弯」）
      if (!inHub && near && near.t > 0.05) along(near.key, near.t, 0.001)
      if (!inHub) pts.push({ x: HUB[0], z: HUB[2] })
      // 再沿目标那条 S 形路整条飞过去
      along(targetKey, 0, 0.999)
    }
    pts.push({ x: target.position[0], z: target.position[2] })

    // 累计弧长，供进度条使用
    this.prefix = [0]
    let prev: WayPoint = { x: from.x, z: from.z }
    for (const p of pts) {
      this.prefix.push(this.prefix[this.prefix.length - 1] + Math.hypot(p.x - prev.x, p.z - prev.z))
      prev = p
    }
    this.total = Math.max(1, this.prefix[this.prefix.length - 1])
    this.points = pts
    this.index = 0
    this.elapsed = 0
    this.progress = 0
    this.active = true
    this.key = targetKey
    this.label = label
    Input.cruiseActive = true
    this.writeTarget()
    this.onChange?.(label)
  }

  /** 每帧 PHASE.PRE_PHYSICS 开头调用（晚于 Input.update，早于控制器读 navTarget） */
  update(pos: { x: number; z: number }, dt: number): void {
    if (!this.active) return
    this.elapsed += dt
    if (this.elapsed > MAX_SECONDS) { this.finish(); return }

    // 手动输入 = 我要自己开：立刻让出控制权
    if (Input.move.lengthSq() > 0.02 || Input.boost) { this.cancel(); return }

    // 一次推进所有已经踩到的航点，避免「点与点太近」时每帧只走一个导致原地顿挫
    let d = 0
    while (this.index < this.points.length) {
      const cur = this.points[this.index]
      d = Math.hypot(cur.x - pos.x, cur.z - pos.z)
      if (d >= ARRIVE_R) break
      this.index++
    }
    if (this.index >= this.points.length) { this.finish(); return }
    const done = this.prefix[this.index] + Math.max(0, this.prefix[this.index + 1] - this.prefix[this.index] - d)
    this.progress = Math.min(1, Math.max(0, done / this.total))
    this.writeTarget()
  }

  /** 护栏极端兜底时不要取消整段巡航，跳到下一个航点继续飞 */
  skip(): void {
    if (!this.active) return
    this.index = Math.min(this.index + 1, this.points.length - 1)
    this.writeTarget()
  }

  /** 手动接管 / 点击地面 / 换目标：结束巡航 */
  cancel(silent = false): void {
    if (!this.active && !silent) return
    this.active = false
    this.key = null
    this.progress = 0
    this.points = []
    Input.cruiseActive = false
    Input.cruiseFinal = false
    if (!silent) { Input.setNavTarget(null); this.onChange?.(null) }
  }

  private finish(): void {
    this.active = false
    this.key = null
    this.progress = 1
    this.points = []
    Input.cruiseActive = false
    Input.cruiseFinal = false
    Input.setNavTarget(null)
    this.onChange?.(null)
  }

  private writeTarget(): void {
    const p = this.points[this.index]
    if (!p) { this.finish(); return }
    Input.setNavTarget(new THREE.Vector3(p.x, 0.55, p.z))
    Input.cruiseFinal = this.index >= this.points.length - 1
  }
}

export const Cruise = new CruiseImpl()
