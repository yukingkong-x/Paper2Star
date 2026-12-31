import * as THREE from 'three'
import { PAL, TIER, hex } from '../config/palette'
import type { ColorKey, TierKey } from '../config/palette'

/** 三档材质的 three.js 实现，与 Blender 批处理完全同参 */
const cache = new Map<string, THREE.MeshStandardMaterial>()

export function material(colorKey: ColorKey | string, tier: TierKey): THREE.MeshStandardMaterial {
  const key = `${colorKey}:${tier}`
  const hit = cache.get(key)
  if (hit) return hit
  const t = TIER[tier]
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex(colorKey)),
    metalness: t.metallic,
    roughness: t.roughness,
    flatShading: true,
  })
  if ('clearcoat' in t) {
    // MeshPhysicalMaterial 才有 clearcoat；这里用 envMapIntensity 近似高级玩具感
    m.envMapIntensity = 1.15
  }
  if (tier === 'energy') {
    m.emissive = new THREE.Color(hex(colorKey))
    m.emissiveIntensity = (t as { emissiveIntensity: number }).emissiveIntensity
    m.toneMapped = false
  }
  m.name = `P2S_${key}`
  cache.set(key, m)
  return m
}

/** 纯发光材质（辉光白名单物体：尾焰 / 光环 / 信标 / 星星） */
export function glowMaterial(colorKey: string, intensity = 1.7): THREE.MeshStandardMaterial {
  const key = `glow:${colorKey}:${intensity}`
  const hit = cache.get(key)
  if (hit) return hit
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex(colorKey)),
    emissive: new THREE.Color(hex(colorKey)),
    emissiveIntensity: intensity,
    roughness: 0.4,
    metalness: 0,
    toneMapped: false,
  })
  m.name = key
  cache.set(key, m)
  return m
}

/**
 * 泡泡舱：半透明磨砂罩。
 * 刻意不用 transmission —— 在无环境贴图的 WebGL / SwiftShader / 移动端上
 * 会回退成不透明纯白球，把整艘飞船吞掉（实测踩过这个坑）。
 */
export function canopyMaterial(): THREE.MeshPhysicalMaterial {
  const hit = cache.get('canopy')
  if (hit) return hit as THREE.MeshPhysicalMaterial
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hex('sky')),
    metalness: 0.05,
    roughness: 0.22,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.FrontSide,
    clearcoat: 0.7,
    clearcoatRoughness: 0.15,
    envMapIntensity: 1.1,
  })
  m.name = 'P2S_canopy'
  cache.set('canopy', m)
  return m
}

/**
 * 运行时兜底：遍历加载进来的 GLB，按材质名 `P2S_<color>:<tier>` 重挂统一材质。
 * Blender 批处理已经做过一次；这里保证即使换成外部模型也不会画风打架。
 */
export function applyPalette(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    o.castShadow = true
    o.receiveShadow = true
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    const replaced = mats.map((m) => {
      const name = m?.name ?? ''
      const match = /^P2S_([a-zA-Z]+):(toyMatte|semiMetal|energy)$/.exec(name)
      if (match) return material(match[1], match[2] as TierKey)
      // 未标记的外部材质 → 统一压成哑光玩具胶，杜绝纯色塑料感
      return material('cream', 'toyMatte')
    })
    o.material = Array.isArray(o.material) ? replaced : replaced[0]
  })
}

/** 接触阴影用的渐变贴图（径向 alpha） */
export function makeContactShadowTexture(size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(4,7,20,0.55)')
  g.addColorStop(0.45, 'rgba(4,7,20,0.28)')
  g.addColorStop(1, 'rgba(4,7,20,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export const PALETTE_INFO = PAL
