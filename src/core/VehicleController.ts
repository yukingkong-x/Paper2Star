/**
 * 豆荚飞船「预物理」控制器
 *
 * 职责：读输入 → 算出期望速度/朝向 → 写进刚体。不碰任何视觉。
 * 点击导航只设定航向，速度仍走物理，碰撞照常生效（不做 lerp 位移）。
 */
import * as THREE from 'three'
import { Input } from './Input'
import { MOTION } from '../config/palette'
import { clamp, damp } from '../utils/device'
import { sampleTrack } from './TrackBoundary'
import { Cruise } from './Cruise'

/** 只依赖这个最小接口，core 层不与 rapier / React 耦合 */
export interface IBody {
  setLinvel(v: { x: number; y: number; z: number }, wake: boolean): void
  setAngvel(v: { x: number; y: number; z: number }, wake: boolean): void
  linvel(): { x: number; y: number; z: number }
  translation(): { x: number; y: number; z: number }
  rotation(): { x: number; y: number; z: number; w: number }
  setRotation(q: { x: number; y: number; z: number; w: number }, wake: boolean): void
  setTranslation(v: { x: number; y: number; z: number }, wake: boolean): void
}

const MAX_SPEED = 11.5
const BOOST_MULT = 1.65
const ACCEL = 9.0
const TURN_LAMBDA = 6.5
const ARRIVE_RADIUS = 2.2
/** 越界超过这个距离才做一次性兜底拉回（软力处理不了的极端情况） */
const HARD_RECOVER = 3.2

/** 场景层可注入的回调，core 层仍然不反向依赖 React / 状态库 */
export interface VehicleHooks {
  /** 被护栏拉回时触发一次（用于柔和提示 + 音效） */
  onEdge?: (over: number) => void
}

export class VehicleController {
  /** 平滑后的速度，供视觉层读取 */
  readonly velocity = new THREE.Vector3()
  /** 当前朝向角（绕 Y） */
  heading = 0
  /** 速度标量 0..1，尾焰/音效使用 */
  throttle = 0
  /** 转向输入量 -1..1，侧倾使用 */
  steer = 0
  /** 最近一次碰撞/加速事件的时间戳，供 UI 反馈 */
  lastBoostAt = -10
  /** 加速环给的临时推力截止时刻（由场景层写入，core 层不反向依赖） */
  boostUntil = 0
  /** 越界强度 0..1，供视觉层/UI 做边缘反馈 */
  offTrack = 0
  private targetHeading = 0
  private _tmp = new THREE.Vector3()

  constructor(private body: IBody, private hooks: VehicleHooks = {}) {}

  /** PHASE 1：物理之前 */
  update(dt: number, elapsed: number): void {
    Input.update()
    const pos = this.body.translation()
    const cur = this.body.linvel()
    // 巡航推进必须早于下面读 navTarget：它会替换当前航点、处理手动接管
    Cruise.update(pos, dt)

    // ---- 决定期望方向 ----
    let dx = Input.move.x
    let dz = Input.move.y
    let auto = false
    if (Input.navTarget) {
      const tx = Input.navTarget.x - pos.x
      const tz = Input.navTarget.z - pos.z
      const dist = Math.hypot(tx, tz)
      if (dist < ARRIVE_RADIUS && !Input.cruiseActive) {
        Input.setNavTarget(null)
      } else if (dist >= ARRIVE_RADIUS) {
        dx = tx / dist
        dz = tz / dist
        auto = true
        // 接近目标时减速，避免冲过头
        if (dist < 7) { /* 下面统一乘系数 */ }
      }
    }

    const hasInput = Math.hypot(dx, dz) > 0.02
    const boosted = Input.boost || elapsed < this.boostUntil
    // 巡航给 1.6 倍速；与加速环取较大者，不叠加成失控速度
    const speedCap = MAX_SPEED * Math.max(boosted ? BOOST_MULT : 1, Cruise.speedMultiplier)

    // ---- 期望速度（弹簧式加速，不是瞬移）----
    const desiredX = hasInput ? dx * speedCap : 0
    const desiredZ = hasInput ? dz * speedCap : 0
    const nx = damp(cur.x, desiredX, ACCEL / 3, dt * 3)
    const nz = damp(cur.z, desiredZ, ACCEL / 3, dt * 3)
    // 保持飞行高度：软锁 y（太空里飞船贴着"路面"漂）
    const ny = damp(cur.y, (0.55 - pos.y) * 2.2, 6, dt)

    let arriveScale = 1
    if (auto && Input.navTarget) {
      const d = Math.hypot(Input.navTarget.x - pos.x, Input.navTarget.z - pos.z)
      // 巡航的中间航点不减速（否则每 3.4 米就慢一次），只有最后一段才收油
      arriveScale = Input.cruiseActive && !Input.cruiseFinal ? 1 : clamp(d / 8, 0.35, 1)
    }

    // ---- 磁吸护栏：越界只压制「向外」的速度分量，切向照常飞 ----
    // 这是儿童向的关键：不设硬墙、不瞬移，飞船像被发光路沿轻轻吸回来，
    // 沿路前进的手感完全不变，也不会被弹得晕头转向。
    let vx = nx * arriveScale
    let vz = nz * arriveScale
    const track = sampleTrack(pos.x, pos.z)
    if (track.over > 0) {
      const outward = vx * track.nx + vz * track.nz
      if (outward > 0) {
        const cut = clamp(track.over / 1.5, 0, 1)
        vx -= track.nx * outward * cut
        vz -= track.nz * outward * cut
      }
      const pull = Math.min(track.over * 3.6, 9)
      vx -= track.nx * pull
      vz -= track.nz * pull
      this.offTrack = clamp(track.over / 2.2, 0, 1)
      if (track.over > HARD_RECOVER) {
        // 极端兜底：一次性拉回边界内侧，避免飞进虚空回不来
        this.body.setTranslation({
          x: track.bx - track.nx * 0.9,
          y: pos.y,
          z: track.bz - track.nz * 0.9,
        }, true)
        // 巡航期间跳到下一个航点继续飞，绝不清掉整段（v1 卡死的根因）
        if (Input.cruiseActive) Cruise.skip()
        else Input.setNavTarget(null)
        this.hooks.onEdge?.(track.over)
      }
    } else {
      this.offTrack = damp(this.offTrack, 0, 8, dt)
    }
    this.body.setLinvel({ x: vx, y: ny, z: vz }, true)
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true)

    // ---- 朝向：转向时机身朝速度方向，带阻尼 ----
    if (hasInput) this.targetHeading = Math.atan2(dx, dz)
    const prevHeading = this.heading
    let diff = this.targetHeading - prevHeading
    while (diff > Math.PI) diff -= Math.PI * 2
    while (diff < -Math.PI) diff += Math.PI * 2
    this.heading = prevHeading + diff * (1 - Math.exp(-TURN_LAMBDA * dt))
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.heading)
    this.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true)

    // ---- 供视觉层用的平滑量 ----
    this.steer = damp(this.steer, clamp(diff * 1.6, -1, 1), 7, dt)
    this.throttle = damp(this.throttle, hasInput ? (boosted ? 1 : 0.65) : 0.12, 6, dt)
    this.velocity.set(cur.x, cur.y, cur.z)
    if (Input.boost && hasInput && elapsed - this.lastBoostAt > 0.5) this.lastBoostAt = elapsed
    this._tmp.set(vx, 0, vz)
  }

  /** 传送到 hub（"卡住了"一键脱困） */
  respawn(p: [number, number, number]): void {
    this.body.setTranslation({ x: p[0], y: p[1], z: p[2] }, true)
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    Input.setNavTarget(null)
    this.throttle = 0
    this.steer = 0
    this.offTrack = 0
  }
}

export const VEHICLE_TUNING = { MAX_SPEED, BOOST_MULT, MOTION }
