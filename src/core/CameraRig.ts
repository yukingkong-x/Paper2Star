/**
 * 相机装置：第三人称跟随 ↔ 站点固定小舞台
 *
 * 默认跟随 Bruno 式第三人称；靠近站点时用 GSAP 平滑推进到固定等距视角
 * （借胡闹厨房的可读性），退出时平滑回到跟随。
 */
import * as THREE from 'three'
import gsap from 'gsap'
import { MOTION } from '../config/palette'
import { HUB } from '../config/world'
import { Input } from './Input'
import { clamp } from '../utils/device'

export type CameraMode = 'follow' | 'station'

const FOLLOW_OFFSET = new THREE.Vector3(0, 13.5, -19.5)
const STATION_OFFSET = new THREE.Vector3(11, 14, -16)

export class CameraRig {
  mode: CameraMode = 'follow'
  private lookAt = new THREE.Vector3(...HUB)
  private desired = new THREE.Vector3()
  private stationTarget: THREE.Vector3 | null = null
  private orbit = 0
  private transition = { t: 0 }
  private onModeChange?: (m: CameraMode) => void
  /** 撞击后的镜头轻震（衰减），给「碰到东西」一个体感反馈 */
  private shakeAmt = 0
  private shakeSeed = 0

  constructor(private camera: THREE.PerspectiveCamera) {
    camera.position.set(FOLLOW_OFFSET.x, FOLLOW_OFFSET.y, FOLLOW_OFFSET.z)
    camera.lookAt(this.lookAt)
  }

  setModeChangeHandler(fn: (m: CameraMode) => void): void { this.onModeChange = fn }

  /** 撞击/大事件时抖一下镜头，amount 0..1 */
  shake(amount: number): void {
    this.shakeAmt = Math.min(1.1, this.shakeAmt + amount)
    this.shakeSeed = Math.random() * 100
  }

  enterStation(center: THREE.Vector3): void {
    if (this.mode === 'station' && this.stationTarget && this.stationTarget.distanceTo(center) < 0.5) return
    this.stationTarget = center.clone()
    this.mode = 'station'
    this.onModeChange?.('station')
    gsap.killTweensOf(this.transition)
    this.transition.t = 0
    gsap.to(this.transition, { t: 1, duration: MOTION.camera.stationTransition, ease: 'power3.inOut' })
  }

  exitStation(): void {
    if (this.mode === 'follow') return
    this.mode = 'follow'
    this.onModeChange?.('follow')
    gsap.killTweensOf(this.transition)
    gsap.to(this.transition, { t: 0, duration: MOTION.camera.stationTransition * 0.85, ease: 'power2.inOut' })
  }

  /** PHASE 7 */
  update(dt: number, shipPos: THREE.Vector3): void {
    // 双指/鼠标拖动转镜头
    const cd = Input.consumeCameraDelta()
    this.orbit = clamp(this.orbit + cd.x * 1.4, -1.1, 1.1)

    const rotY = this.orbit
    const followOff = FOLLOW_OFFSET.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY)
    const stationOff = STATION_OFFSET.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY)

    const followPos = shipPos.clone().add(followOff)
    const followLook = shipPos.clone().add(new THREE.Vector3(0, 0.9, 3.2))

    let stationPos = followPos
    let stationLook = followLook
    if (this.stationTarget) {
      stationPos = this.stationTarget.clone().add(stationOff)
      stationLook = this.stationTarget.clone().add(new THREE.Vector3(0, 0.6, 0))
    }

    const t = this.transition.t
    this.desired.copy(followPos).lerp(stationPos, t)
    const look = followLook.clone().lerp(stationLook, t)

    // NaN 防护：任何异常都把相机拉回默认跟随位，避免整屏变黑且不可恢复
    if (!Number.isFinite(this.desired.x + this.desired.y + this.desired.z) ||
        !Number.isFinite(look.x + look.y + look.z)) {
      this.camera.position.copy(shipPos.clone().add(FOLLOW_OFFSET))
      this.lookAt.copy(shipPos)
      this.camera.lookAt(this.lookAt)
      return
    }

    const k = 1 - Math.exp(-MOTION.camera.followLerp * 60 * dt)
    this.camera.position.lerp(this.desired, k)
    this.lookAt.lerp(look, k)
    this.camera.lookAt(this.lookAt)

    // 撞击轻震：只在已算好的位置上叠一个衰减脉冲，下一帧会被 lerp 拉回
    if (this.shakeAmt > 0.002) {
      const s = this.shakeAmt * 0.42
      const now = performance.now() / 1000
      this.camera.position.x += Math.sin(now * 47 + this.shakeSeed) * s
      this.camera.position.y += Math.sin(now * 61 + this.shakeSeed * 2) * s * 0.7
      this.shakeAmt *= Math.exp(-7 * dt)
    } else {
      this.shakeAmt = 0
    }
  }

  /** 屏幕点击 → 世界地面交点（点击导航用） */
  screenToGround(ndcX: number, ndcY: number, out: THREE.Vector3): boolean {
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera)
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.55)
    if (!ray.ray.intersectPlane(plane, out)) return false
    // 点中天空/地平线时会算出几百单位外的交点，钳制到合理漫游范围
    if (out.lengthSq() > 90 * 90) out.setLength(90)
    out.y = 0.55
    return Number.isFinite(out.x + out.y + out.z)
  }
}
