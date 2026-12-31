/**
 * 统一输入层：键鼠 / 触控摇杆 / 点击导航 / 手柄
 * 输出两个量：move 向量（-1..1）与 navTarget（点击的世界坐标）
 * 设计约定：点击只「设定航向」，物理碰撞照常生效 —— 不用 lerp 位移
 */
import * as THREE from 'three'

class InputState {
  /** 世界 XZ 平面上的期望移动方向（move.x → 世界 X，move.y → 世界 Z，已按相机朝向转换） */
  move = new THREE.Vector2(0, 0)
  /** 点击导航目标（世界坐标），null 表示无 */
  navTarget: THREE.Vector3 | null = null
  /** 自动巡航中：控制器提速、中间航点不减速、护栏兜底不取消整段 */
  cruiseActive = false
  /** 巡航最后一个航点：允许减速，避免冲过站点 */
  cruiseFinal = false
  boost = false
  /** 双指拖动转镜头（弧度增量） */
  cameraDelta = new THREE.Vector2(0, 0)
  /** 交互键（空格/回车）或屏幕点击可点物 */
  interactPressed = false
  private keys = new Set<string>()
  private stick = new THREE.Vector2(0, 0)
  private touchStart: { x: number; y: number } | null = null
  private enabled = true

  attach(canvas: HTMLElement): () => void {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!this.enabled) return
      const k = e.key.toLowerCase()
      this.keys.add(k)
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault()
      if (k === ' ' || k === 'enter') this.interactPressed = true
      if (k === 'shift') this.boost = true
    }
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      this.keys.delete(k)
      if (k === 'shift') this.boost = false
    }
    const onBlur = () => { this.keys.clear(); this.boost = false }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)

    // 触控：单指拖动 = 摇杆；双指 = 转镜头
    const onTouchStart = (e: TouchEvent) => {
      if (!this.enabled) return
      if (e.touches.length === 1) {
        this.touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY }
      } else if (e.touches.length === 2) {
        this._lastCx = (e.touches[0].clientX + e.touches[1].clientX) / 2
        this._lastCy = (e.touches[0].clientY + e.touches[1].clientY) / 2
      }
    }
    const onTouchMove = (e: TouchEvent) => {
      if (!this.enabled) return
      if (e.touches.length === 1 && this.touchStart) {
        const dx = e.touches[0].clientX - this.touchStart.x
        const dy = e.touches[0].clientY - this.touchStart.y
        this.stick.set(THREE.MathUtils.clamp(dx / 70, -1, 1), THREE.MathUtils.clamp(dy / 70, -1, 1))
      } else if (e.touches.length >= 2) {
        const a = e.touches[0], b = e.touches[1]
        const cx = (a.clientX + b.clientX) / 2
        const cy = (a.clientY + b.clientY) / 2
        this.cameraDelta.set((cx - this._lastCx) / 300, (cy - this._lastCy) / 300)
        this._lastCx = cx; this._lastCy = cy
      }
    }
    const onTouchEnd = () => { this.touchStart = null; this.stick.set(0, 0) }
    canvas.addEventListener('touchstart', onTouchStart, { passive: true })
    canvas.addEventListener('touchmove', onTouchMove, { passive: true })
    canvas.addEventListener('touchend', onTouchEnd, { passive: true })

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      canvas.removeEventListener('touchstart', onTouchStart)
      canvas.removeEventListener('touchmove', onTouchMove)
      canvas.removeEventListener('touchend', onTouchEnd)
    }
  }

  private _lastCx = 0
  private _lastCy = 0

  /** 每帧 phase 0 调用 */
  update(): void {
    // 先按「屏幕方向」收集：右为 +x、下为 +y（键盘与摇杆一致）
    let sx = 0, sy = 0
    if (this.keys.has('a') || this.keys.has('arrowleft')) sx -= 1
    if (this.keys.has('d') || this.keys.has('arrowright')) sx += 1
    if (this.keys.has('w') || this.keys.has('arrowup')) sy -= 1
    if (this.keys.has('s') || this.keys.has('arrowdown')) sy += 1
    if (sx === 0 && sy === 0) { sx = this.stick.x; sy = this.stick.y }

    // 屏幕方向 → 世界 XZ：相机默认在飞船 -Z 侧、朝 +Z 看（CameraRig.FOLLOW_OFFSET），
    // 因此屏幕「上」= 世界 +Z、屏幕「右」= 世界 -X，两者相差 180° 旋转。
    // 不转换就会出现 W 后退 / S 上飘 / A 向右 / D 向左 的镜像手感。
    // 注意：点击导航与自动巡航直接用世界坐标（screenToGround / 航点），不走这里，不受影响。
    this.move.set(-sx, -sy)
    if (this.move.lengthSq() > 1) this.move.normalize()
  }

  setStick(x: number, y: number): void { this.stick.set(x, y) }
  setNavTarget(v: THREE.Vector3 | null): void { this.navTarget = v }
  setCameraDelta(x: number, y: number): void { this.cameraDelta.set(x, y) }
  consumeInteract(): boolean { const v = this.interactPressed; this.interactPressed = false; return v }
  consumeCameraDelta(): THREE.Vector2 { const v = this.cameraDelta.clone(); this.cameraDelta.set(0, 0); return v }
  setEnabled(v: boolean): void { this.enabled = v; if (!v) { this.keys.clear(); this.stick.set(0, 0) } }
}

export const Input = new InputState()
