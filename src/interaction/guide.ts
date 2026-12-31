/**
 * 引导层共享数据（模块级 ref，刻意不走 React state）
 * 3D 组件每帧把「当前目标」投影到屏幕写入这里，HUD 用 rAF 直接改 DOM，
 * 避免每帧 setState 掉帧。
 */
import * as THREE from 'three'

export const GuideTarget = {
  /** 目标在屏幕上的位置（0..1），已 clamp 到可见边缘 */
  sx: 0.5,
  sy: 0.5,
  /** 目标是否在相机前方 */
  onScreen: false,
  /** 箭头旋转角（弧度，指向目标） */
  angle: 0,
  /** 与飞船的 XZ 距离 */
  distance: 0,
  /** 是否已到达（用于隐藏箭头） */
  arrived: false,
  colorKey: 'coral',
  label: '',
  /** 相机/飞船采样，供 HUD 显示 */
  version: 0,
}

const _v = new THREE.Vector3()

/** 每帧由 GuideBeacon 调用：把世界目标投影到 NDC 并 clamp 到屏幕边缘 */
export function projectGuide(
  camera: THREE.Camera,
  world: THREE.Vector3,
  shipPos: THREE.Vector3,
  colorKey: string,
  label: string,
): void {
  _v.copy(world).project(camera)
  const inFront = _v.z < 1
  const g = GuideTarget
  g.colorKey = colorKey
  g.label = label
  g.distance = Math.hypot(world.x - shipPos.x, world.z - shipPos.z)
  g.arrived = g.distance < 9
  g.onScreen = inFront && Math.abs(_v.x) <= 0.92 && Math.abs(_v.y) <= 0.92
  // 无论是否在屏幕内，都给一个「边缘位置 + 指向角度」。
  // 上方留白给顶部任务条 / 碎片计数，避免方向箭头挤在左上角 HUD 上。
  let cx = THREE.MathUtils.clamp(_v.x, -0.84, 0.84)
  let cy = THREE.MathUtils.clamp(_v.y, -0.8, 0.56)
  // 左上角是「今日新星」卡片（约 x<0.3、y>0.72 屏幕区），箭头落到那里会盖住卡片文字：
  // 把箭头下移到卡片下方，保持指向角度仍由真实目标决定。
  if (cx < -0.36 && cy > 0.24) cy = 0.24
  g.sx = (cx + 1) / 2
  g.sy = (1 - cy) / 2
  const dx = _v.x - cx
  const dy = _v.y - cy
  const len = Math.hypot(dx, dy)
  g.angle = len > 0.02 ? Math.atan2(-dy, dx) : (inFront ? 0 : Math.PI)
  g.version++
}

/** 只比较 XZ 平面距离：飞船有飞行高度，用 3D 距离会漏判 */
export function xzDistance(
  a: { x: number; z: number },
  b: { x: number; z: number },
): number {
  return Math.hypot(a.x - b.x, a.z - b.z)
}
