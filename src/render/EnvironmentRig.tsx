import { Environment, Lightformer, Stars, Sparkles } from '@react-three/drei'
import type { QualityProfile } from '../config/quality'
import { hex, FOG } from '../config/palette'
import { GalaxySky } from './GalaxySky'

/**
 * 程序化环境光（不依赖外部 HDRI 下载，部署零跨域）
 * 半金属件靠这些 Lightformer 获得真实反射 —— 这是"高级玩具质感"最省力的杠杆。
 * 样张里纯色 world 曾让金属发黑，这里用 Lightformer 阵列解决。
 */
export function EnvironmentRig({ quality }: { quality: QualityProfile }): React.JSX.Element {
  // 与 ?noEnv / ?noFx 同一套诊断开关：逐层排查背景
  const dbg = new URLSearchParams(location.search)
  return (
    <>
      <fog attach="fog" args={[FOG.color, FOG.near, FOG.far]} />
      <color attach="background" args={[hex('deepSpace')]} />
      {/* 银河天球：渐变 + 倾斜亮带 + 星云 + 三层星点，替代「纯色 + 均匀白点」 */}
      {!dbg.has('noGalaxy') && <GalaxySky quality={quality} />}

      <Environment resolution={quality.envResolution} frames={1}>
        <Lightformer form="rect" intensity={2.2} color={hex('silver')} position={[0, 8, -10]} scale={[14, 6, 1]} />
        <Lightformer form="rect" intensity={1.5} color={hex('coral')} position={[-10, 3, 4]} scale={[8, 8, 1]} rotation={[0, Math.PI / 2, 0]} />
        <Lightformer form="rect" intensity={1.4} color={hex('sky')} position={[10, 4, 2]} scale={[8, 8, 1]} rotation={[0, -Math.PI / 2, 0]} />
        <Lightformer form="circle" intensity={1.1} color={hex('lemon')} position={[0, 12, 4]} scale={6} />
        <Lightformer form="rect" intensity={0.8} color={hex('plum')} position={[0, -6, 0]} scale={[20, 20, 1]} rotation={[Math.PI / 2, 0, 0]} />
      </Environment>

      {/* 最远层星点由 GalaxySky 的三层 Points 负责；这里只留少量微光作深度冗余 */}
      {!dbg.has('noStars') && (
        <>
          <Stars radius={120} depth={60} count={Math.round(quality.starCount * 0.4)} factor={2.8} saturation={0.55} fade speed={0.22} />
          <Sparkles count={quality.dustCount} scale={[90, 18, 90]} size={2.2} speed={0.22} opacity={0.5} color={hex('silver')} />
          <Sparkles count={quality.sparkleCount} scale={[60, 8, 60]} size={3.6} speed={0.4} opacity={0.7} color={hex('lemon')} />
        </>
      )}

      {/* 主光：柔和冷方向光 + 暖补光，不开实时硬阴影 */}
      <ambientLight intensity={0.72} color={hex('silver')} />
      <directionalLight position={[-12, 18, -8]} intensity={1.55} color={hex('silver')} />
      <directionalLight position={[10, 8, 12]} intensity={0.75} color={hex('coral')} />
      <hemisphereLight args={[hex('sky'), hex('deepSpace'), 0.5]} />
    </>
  )
}
