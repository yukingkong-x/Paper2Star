import * as THREE from 'three'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { hex } from '../config/palette'
import { GameState } from '../interaction/state'

const COLORS = ['coral', 'lemon', 'mint', 'sky', 'plum'] as const
const COUNT = 72
const WAVES = 3
const WAVE_GAP = 0.6
const LIFE = 2.0

/**
 * 集齐 3 枚徽章后的烟花。
 *
 * 「完全看不到烟花」的三个原因，逐条修：
 *  v2：证书和烟花同帧弹出，全屏不透明 + blur 的证书把 3D 画面整块盖住 →
 *      改由 GameState.startFinale() 保证烟花期间不出现证书（时序问题，不在这个文件）。
 *  v1：爆点跟着飞船，但站点机位/镜头朝向不一定看着飞船，粒子又小又快，一闪就没 →
 *      现在爆点固定在「相机视线中心前方 16m 的空中」，跟随/站点机位都在画面正中。
 *  v1：粒子会被星球、地面挡住，深色背景上也不够亮 →
 *      depthTest=false + AdditiveBlending + 三波连放 + 中心闪光球。
 */
export function Finale(): React.JSX.Element {
  const group = useRef<THREE.Group>(null)
  const started = useRef(false)
  const t0 = useRef(0)
  const lastToken = useRef(0)
  const flash = useRef<THREE.Mesh>(null)
  const tmpDir = useMemo(() => new THREE.Vector3(), [])
  const tmpPos = useMemo(() => new THREE.Vector3(), [])

  const parts = useMemo(() => Array.from({ length: COUNT }, (_, i) => {
    // 黄金角球面分布：向上、向四周都有，不是只往水平方向散
    const y = 1 - (i / (COUNT - 1)) * 2
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const a = i * 2.399963229728653
    return {
      dir: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r),
      color: COLORS[i % COLORS.length],
      speed: 3.6 + (i % 7) * 0.55,
      wave: i % WAVES,
      size: 0.38 + (i % 4) * 0.07,
    }
  }), [])

  useFrame(({ clock, camera }) => {
    const g = group.current
    if (!g) return

    // 相机视线中心前方：不管镜头怎么转、飞船在哪，烟花都在画面正中央
    camera.getWorldDirection(tmpDir)
    tmpPos.copy(camera.position).addScaledVector(tmpDir, 16)
    tmpPos.y += 2.2
    g.position.copy(tmpPos)

    if (!GameState.finished) { g.visible = false; return }

    // 「再放一次烟花」只改 token，不重挂载组件
    if (GameState.finaleToken !== lastToken.current) {
      lastToken.current = GameState.finaleToken
      started.current = false
    }
    if (!started.current) {
      started.current = true
      t0.current = clock.elapsedTime
    }
    const age = clock.elapsedTime - t0.current
    const total = (WAVES - 1) * WAVE_GAP + LIFE
    if (age > total + 0.15) { g.visible = false; return }
    g.visible = true

    g.children.forEach((c, i) => {
      if (i >= parts.length) return // 之后是闪光球与点光
      const p = parts[i]
      const a = age - p.wave * WAVE_GAP
      if (a < 0 || a > LIFE) { c.visible = false; return }
      // 缓出扩张：先「炸开」再慢慢停住，比匀速飞散更像烟花
      const d = 5.2 * (1 - Math.exp(-a * 2.8)) * (0.72 + p.speed / 14)
      c.position.set(p.dir.x * d, p.dir.y * d - a * a * 1.15, p.dir.z * d)
      c.scale.setScalar(Math.max(0.02, 1 - a / LIFE) * (p.size / 0.42))
      c.visible = true
    })

    if (flash.current) {
      const f = Math.max(0, 1 - age / 0.75)
      flash.current.scale.setScalar(0.6 + f * 7)
      flash.current.visible = f > 0
    }
  })

  return (
    <group ref={group} visible={false}>
      {parts.map((p, i) => (
        <mesh key={i} visible={false} renderOrder={999} scale={p.size / 0.42}>
          <octahedronGeometry args={[0.42, 0]} />
          <meshBasicMaterial
            color={hex(p.color)}
            toneMapped={false}
            transparent
            depthTest={false}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}
      <mesh ref={flash} visible={false} renderOrder={999}>
        <sphereGeometry args={[0.45, 16, 12]} />
        <meshBasicMaterial
          color={hex('cream')} toneMapped={false} transparent opacity={0.5}
          depthTest={false} depthWrite={false} blending={THREE.AdditiveBlending}
        />
      </mesh>
      <pointLight color={hex('lemon')} intensity={10} distance={26} position={[0, 0, 0]} />
    </group>
  )
}
