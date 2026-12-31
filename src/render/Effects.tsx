import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import { BlendFunction } from 'postprocessing'
import { useMemo } from 'react'
import { BLOOM, hex } from '../config/palette'
import type { QualityProfile } from '../config/quality'
import { makeContactShadowTexture } from '../materials/materialFactory'

/**
 * 克制的后期：只让白名单（自发光）物体过阈值，等效 Selective Bloom。
 * 绝不整体过曝 —— 深蓝/深紫的干净底色，亮色萌系元素才会跳出来。
 */
export function Effects({ quality }: { quality: QualityProfile }): React.JSX.Element | null {
  if (!quality.bloom) return null
  return (
    <EffectComposer multisampling={quality.antialias ? 4 : 0}>
      <Bloom
        intensity={BLOOM.intensity}
        luminanceThreshold={BLOOM.luminanceThreshold}
        luminanceSmoothing={BLOOM.luminanceSmoothing}
        mipmapBlur={BLOOM.mipmapBlur}
      />
      {/* 暗角收一点：太重会把银河与星点一起压没 */}
      <Vignette offset={0.34} darkness={0.30} blendFunction={BlendFunction.NORMAL} />
    </EffectComposer>
  )
}

/** 假接触阴影：漂浮物下方的渐变圆片，物体才不会像贴纸 */
export function ContactShadowDisc({
  size = 3, opacity = 0.75,
}: { size?: number; opacity?: number }): React.JSX.Element {
  const tex = useMemo(() => makeContactShadowTexture(), [])
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, 0]} renderOrder={-1}>
      <planeGeometry args={[size * 2, size * 2]} />
      <meshBasicMaterial map={tex} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

export const SHADOW_COLOR = hex('deepSpace')
