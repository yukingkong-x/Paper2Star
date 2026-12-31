/**
 * 豆荚飞船「后物理视觉修正」
 *
 * Bruno 手感的核心：物理算完位置之后，再单独做一层视觉插值。
 * 车身侧倾、点头、上下悬浮呼吸、尾焰随速度拉长 —— 全部只改 mesh，不改刚体。
 */
import * as THREE from 'three'
import { MOTION } from '../config/palette'
import { damp } from '../utils/device'
import type { VehicleController } from './VehicleController'

export interface VehicleVisualRefs {
  /** 整个飞船的容器（跟随刚体位置） */
  root: THREE.Object3D
  /** 机身（做侧倾/点头） */
  hull: THREE.Object3D
  /** 泡泡舱（轻微滞后，果冻感） */
  canopy: THREE.Object3D
  /** 尾焰（缩放 + 发光强度） */
  thruster: THREE.Object3D
  /** 尾焰材质（可选，控制 emissiveIntensity） */
  thrusterMat?: THREE.MeshStandardMaterial
  /** 小外星人驾驶员（会随转向摆头） */
  pilot?: THREE.Object3D
}

export class VehicleVisual {
  private roll = 0
  private pitch = 0
  private bob = 0
  private flame = MOTION.thruster.minLength
  private canopyLag = new THREE.Vector2()

  constructor(private refs: VehicleVisualRefs) {}

  /** PHASE 5：物理之后 */
  update(dt: number, elapsed: number, ctrl: VehicleController, bodyPos: { x: number; y: number; z: number }): void {
    const { root, hull, canopy, thruster, pilot } = this.refs

    // root 的位置/朝向由 RigidBody 驱动（不在这里重复写，否则和物理打架）
    void root; void bodyPos

    // 侧倾：转向时向内侧倾；点头：加减速
    const targetRoll = -ctrl.steer * MOTION.lean.maxRoll
    const targetPitch = -ctrl.throttle * MOTION.lean.maxPitch
    this.roll = damp(this.roll, targetRoll, MOTION.lean.damping, dt)
    this.pitch = damp(this.pitch, targetPitch, MOTION.lean.damping * 0.8, dt)
    hull.rotation.z = this.roll
    hull.rotation.x = this.pitch

    // 悬浮呼吸：待机时也活着
    this.bob = Math.sin(elapsed * MOTION.float.speed * Math.PI * 2) * MOTION.float.amplitude
    hull.position.y = this.bob
    if (pilot) {
      pilot.rotation.y = damp(pilot.rotation.y, ctrl.steer * 0.35, 5, dt)
      pilot.position.y = Math.sin(elapsed * 2.1) * 0.025
    }

    // 泡泡舱轻微滞后（果冻感）
    this.canopyLag.x = damp(this.canopyLag.x, ctrl.steer * 0.06, 4, dt)
    this.canopyLag.y = damp(this.canopyLag.y, ctrl.throttle * 0.04, 4, dt)
    canopy.rotation.z = this.canopyLag.x
    canopy.position.y = this.bob * 0.6 + this.canopyLag.y

    // 尾焰随速度拉长
    const targetFlame = MOTION.thruster.minLength +
      (MOTION.thruster.maxLength - MOTION.thruster.minLength) * ctrl.throttle
    this.flame = damp(this.flame, targetFlame, 9, dt)
    const flicker = 1 + Math.sin(elapsed * 28) * 0.06
    thruster.scale.set(1, this.flame * flicker, 1)
    thruster.position.z = -0.55 - this.flame * 0.24
    if (this.refs.thrusterMat) {
      this.refs.thrusterMat.emissiveIntensity = 1.2 + ctrl.throttle * 1.6
    }
  }
}
