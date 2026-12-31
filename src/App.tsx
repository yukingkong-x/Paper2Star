import { Suspense, useEffect, useMemo, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { useProgress } from '@react-three/drei'
import * as THREE from 'three'
import { hex } from './config/palette'
import { PROFILES, autoQuality, type QualityLevel } from './config/quality'
import { GameState } from './interaction/state'
import { AudioBus } from './audio/AudioBus'
import { Input } from './core/Input'
import { Cruise } from './core/Cruise'
import { GameLoop } from './core/GameLoop'
import { webgl2Available } from './utils/device'
import { preloadModels } from './materials/applyPalette'
import { EnvironmentRig } from './render/EnvironmentRig'
import { Effects } from './render/Effects'
import { Roads } from './scene/Roads'
import { RoadEvents } from './scene/RoadEvents'
import { Hub } from './scene/Hub'
import { Ship } from './scene/Ship'
import { Stations } from './scene/stations/Stations'
import { GuideBeacon } from './scene/GuideBeacon'
import { Finale } from './scene/Finale'
import { Hud } from './ui/Hud'
import { Onboarding } from './ui/Onboarding'
import { Loading, Fatal } from './ui/Loading'
import './styles.css'

preloadModels()

const DEBUG = new URLSearchParams(location.search)

function Scene({ level }: { level: QualityLevel }): React.JSX.Element {
  const q = PROFILES[level]
  return (
    <>
      {!DEBUG.has('noEnv') && <EnvironmentRig quality={q} />}
      {DEBUG.has('noEnv') && <><ambientLight intensity={1.2} /><directionalLight position={[5, 10, 5]} intensity={1.5} /></>}
      <Physics gravity={[0, 0, 0]} timeStep="vary" interpolate>
        {/* 隐形地面碰撞：给可撞散的陨石一个支撑面 */}
        <mesh visible={false} position={[0, -0.4, 0]}>
          <boxGeometry args={[400, 0.6, 400]} />
          <meshBasicMaterial />
        </mesh>
        <Ship />
        <RoadEvents />
      </Physics>
      <Hub />
      <Roads />
      <Stations />
      <GuideBeacon />
      <Finale />
      {!DEBUG.has('noFx') && <Effects quality={q} />}
    </>
  )
}

export default function App(): React.JSX.Element {
  const [level, setLevel] = useState<QualityLevel>(() => autoQuality())
  const [fatal, setFatal] = useState<string | null>(null)
  const { progress, active } = useProgress()

  useEffect(() => {
    if (!webgl2Available()) {
      setFatal('当前浏览器不支持 WebGL 2，请换用最新版 Chrome / Edge / Safari。')
      return
    }
    const un = GameState.subscribe(() => {
      setLevel(GameState.quality)
      // 开场引导期间不接受移动输入，点「开始探索」后才放行
      Input.setEnabled(GameState.started)
    })
    Input.setEnabled(GameState.started)
    // 巡航状态只通知「开始/结束」，进度条由 HUD 直接读 Cruise.progress，不每帧重渲染
    Cruise.onChange = (label) => GameState.setCruiseLabel(label)
    return () => { un(); Cruise.onChange = null }
  }, [])

  useEffect(() => {
    // 浏览器要求手势后 AudioContext 才能 running：每次手势都尝试一次，
    // AudioBus.unlock() 内部幂等且会重复 resume，避免 v1「创建后永远 suspended」的静音 bug
    const unlock = () => { AudioBus.unlock() }
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    window.addEventListener('touchstart', unlock)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
      window.removeEventListener('touchstart', unlock)
    }
  }, [])

  const glConfig = useMemo(() => ({
    antialias: PROFILES[level].antialias,
    alpha: false,
    powerPreference: 'high-performance' as const,
    toneMapping: THREE.ACESFilmicToneMapping,
    outputColorSpace: THREE.SRGBColorSpace,
  }), [level])

  if (fatal) return <Fatal message={fatal} />

  return (
    <div className="p2s-root" style={{ background: hex('deepSpace') }}>
      <Canvas
        dpr={PROFILES[level].dpr}
        gl={glConfig}
        camera={{ fov: 48, near: 0.1, far: 260, position: [0, 13.5, -19.5] }}
        shadows={false}
        onCreated={({ gl }) => { gl.setClearColor(hex('deepSpace')) }}
      >
        <Suspense fallback={null}>
          <Scene level={level} />
        </Suspense>
      </Canvas>

      <Hud />
      <Onboarding />
      {active && <Loading progress={progress / 100} />}
      {/* 加载完成后隐藏 boot 占位 */}
      {!active && <style>{'#boot{display:none!important}'}</style>}
      {/* 供调试：暴露分层循环状态 */}
      {import.meta.env.DEV && <div className="p2s-debug">{GameLoop.size} phases</div>}
    </div>
  )
}
