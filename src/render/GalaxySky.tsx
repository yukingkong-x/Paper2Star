/**
 * 太空天球 —— 零纹理方案
 *
 * 为什么不用球面贴图：把 canvas 银河纹理贴到 equirect 天球上，在 SwiftShader /
 * 部分移动端 GPU 上会被采样成规则的细密点阵（纱窗感），怎么看都像一层网格。
 * 现在改成：
 *  - 顶点色渐变天球（天顶近黑 → 地平线深靛蓝），没有任何纹理
 *  - 三层随机星点（大小/颜色/呼吸分层，圆形 sprite）
 *  - 一层「银河带」密集星点：方向集中在一个倾斜大圆附近，紫青粉混色，
 *    靠密度和色彩形成银河，而不是靠一张云雾贴图
 * 星点是屏幕空间点精灵，不存在球面 UV 拉伸，既干净又便宜。
 *
 * 亮度刻意压得很低：天空是背景，不能抢奶油白 / 珊瑚粉的玩具色。
 */
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { QualityProfile } from '../config/quality'
import { hex } from '../config/palette'

const TAU = Math.PI * 2
/** 银河带所在大圆的法线：刻意垂直于默认视线，让亮带斜穿过画面而不是躲在天顶 */
const BAND_N = new THREE.Vector3(0.75, 0.55, 0.28).normalize()
/** 带大圆平面内的一组正交基 */
const BAND_U = new THREE.Vector3().crossVectors(BAND_N, new THREE.Vector3(0, 1, 0)).normalize()
const BAND_V = new THREE.Vector3().crossVectors(BAND_N, BAND_U).normalize()
const TINTS = [hex('plum'), hex('sky'), hex('mint'), hex('coral'), hex('lemon')]

/** 可复现的伪随机：切画质档时星空不会突然跳成另一片 */
function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
}

/** 圆形柔光点精灵（32×32，屏幕空间采样，不会像球面贴图那样被拉伸） */
function makeStarSprite(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.3, 'rgba(255,255,255,0.9)')
  g.addColorStop(0.65, 'rgba(255,255,255,0.28)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 32, 32)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** 顶点色渐变天球：不用任何贴图，杜绝球面 UV 采样伪影 */
function makeSkyGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(210, 32, 20)
  const pos = g.getAttribute('position')
  const colors = new Float32Array(pos.count * 3)
  const top = new THREE.Color('#04061A')
  const mid = new THREE.Color('#141C42')
  const bottom = new THREE.Color('#050718')
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 210
    c.copy(mid).lerp(y >= 0 ? top : bottom, Math.pow(Math.abs(y), 0.55))
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}

interface Layer { geo: THREE.BufferGeometry; mat: THREE.PointsMaterial; opacity: number; phase: number }

interface LayerSpec {
  count: number
  radius: number
  size: number
  opacity: number
  phase: number
  seed: number
  base: string
  /** 带层的半宽（沿法线的偏离，0.19 ≈ ±11°）；不填 = 均匀球壳星点 */
  spread?: number
  /** 带层用彩色，普通星层只少量彩色 */
  colorful?: boolean
}

function makeLayer(spec: LayerSpec, sprite: THREE.Texture): Layer {
  const rnd = seeded(spec.seed)
  const pos = new Float32Array(spec.count * 3)
  const col = new Float32Array(spec.count * 3)
  const base = new THREE.Color(spec.base)
  const tmp = new THREE.Color()
  const d = new THREE.Vector3()

  for (let i = 0; i < spec.count; i++) {
    let dot = 0
    if (spec.spread) {
      // 直接构造带内方向：沿大圆均匀取角，再沿法线偏一点点。
      // 不用拒绝采样 —— 那样总有一部分点走兜底变成全天随机，带就散了。
      const th = rnd() * TAU
      const off = (rnd() - 0.5) * 2 * spec.spread
      d.copy(BAND_U).multiplyScalar(Math.cos(th))
        .addScaledVector(BAND_V, Math.sin(th))
        .addScaledVector(BAND_N, off)
        .normalize()
      dot = Math.abs(d.dot(BAND_N))
    } else {
      const u = rnd() * 2 - 1
      const th = rnd() * TAU
      const sq = Math.sqrt(1 - u * u)
      d.set(sq * Math.cos(th), u, sq * Math.sin(th))
    }
    const r = spec.radius * (0.86 + rnd() * 0.14)
    pos[i * 3] = d.x * r; pos[i * 3 + 1] = d.y * r; pos[i * 3 + 2] = d.z * r

    const colorful = spec.colorful || rnd() > 0.86
    tmp.copy(colorful ? new THREE.Color(TINTS[Math.floor(rnd() * TINTS.length)]) : base)
    // 带中心更亮，形成「云雾最厚」的观感
    const bright = spec.spread ? 0.52 + 0.48 * Math.exp(-dot * dot * 70) : 0.72 + rnd() * 0.28
    col[i * 3] = tmp.r * bright; col[i * 3 + 1] = tmp.g * bright; col[i * 3 + 2] = tmp.b * bright
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const mat = new THREE.PointsMaterial({
    size: spec.size, sizeAttenuation: true, vertexColors: true,
    map: sprite, alphaTest: 0.001, transparent: true, opacity: spec.opacity,
    depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending,
  })
  return { geo, mat, opacity: spec.opacity, phase: spec.phase }
}

function buildLayers(q: QualityProfile, sprite: THREE.Texture): Layer[] {
  const specs: LayerSpec[] = [
    { count: q.starLayers[0], radius: 92, size: 0.55, opacity: 0.55, phase: 0, seed: 1001, base: hex('silver') },
    { count: q.starLayers[1], radius: 132, size: 0.9, opacity: 0.64, phase: 1.9, seed: 2003, base: hex('cream') },
    { count: q.starLayers[2], radius: 178, size: 1.35, opacity: 0.74, phase: 3.6, seed: 3007, base: hex('lemon') },
    // 银河带：收窄到约 ±9°，才是一条「带」而不是把整片天空都点亮
    { count: q.galaxyBandCount, radius: 165, size: 0.82, opacity: 0.82, phase: 5.1, seed: 4242, base: hex('sky'), spread: 0.14, colorful: true },
    // 带内柔光星云团：大而淡的圆斑叠出云雾质感（圆形 sprite，不会是方块）
    { count: 170, radius: 158, size: 6.4, opacity: 0.24, phase: 2.4, seed: 5151, base: hex('plum'), spread: 0.10, colorful: true },
  ]
  return specs.map((s) => makeLayer(s, sprite))
}

export function GalaxySky({ quality }: { quality: QualityProfile }): React.JSX.Element {
  const sprite = useMemo(() => makeStarSprite(), [])
  const sky = useMemo(() => makeSkyGeometry(), [])
  const layers = useMemo(() => buildLayers(quality, sprite), [quality, sprite])

  useEffect(() => () => {
    sprite.dispose()
    sky.dispose()
    layers.forEach((l) => { l.geo.dispose(); l.mat.dispose() })
  }, [sprite, sky, layers])

  // 只做极轻的呼吸闪烁：尊重「不随镜头缓慢视差」的选择，不转天球
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    for (const l of layers) l.mat.opacity = l.opacity * (0.74 + 0.26 * Math.sin(t * 0.55 + l.phase))
  })

  return (
    <>
      <mesh geometry={sky} renderOrder={-1000} frustumCulled={false}>
        <meshBasicMaterial vertexColors side={THREE.BackSide} depthWrite={false} fog={false} toneMapped={false} />
      </mesh>
      {layers.map((l, i) => (
        <points key={i} geometry={l.geo} material={l.mat} frustumCulled={false} renderOrder={-999 + i} />
      ))}
    </>
  )
}
