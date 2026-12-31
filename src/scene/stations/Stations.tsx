import * as THREE from 'three'
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Float } from '@react-three/drei'
import { hex, STATION_COLORS } from '../../config/palette'
import { STATIONS, STATION_PLATFORM_RADIUS, STATION_TRIGGER_RADIUS, type StationDef } from '../../config/world'
import { useModel, MODEL_FILES } from '../../materials/applyPalette'
import { material, glowMaterial } from '../../materials/materialFactory'
import { ContactShadowDisc } from '../../render/Effects'
import { Spring, floatY, jelly } from '../../interaction/spring'
import { xzDistance } from '../../interaction/guide'
import { GameState } from '../../interaction/state'
import { AudioBus } from '../../audio/AudioBus'
import { ShipRef } from '../shipRef'
import { listenNext, plantFlower, answer } from '../../interaction/storyActions'
import { Orbit, ORBIT_SLOTS, ORBIT_PICK_RADIUS, orbitOffset } from '../../interaction/orbit'

/**
 * 绕轨星尘：站点圆盘外沿一圈，飞近自动收。
 * 让孩子「绕一圈」这个自然动作真的有收获，而不是只看见星球自己转。
 * 注意 StationBase 的 group 已经平移到站点世界坐标，所以这里 mesh 用局部坐标、
 * 拾取判定用世界坐标（站点中心 + 局部偏移）。
 */
function OrbitDust({ station }: { station: StationDef }): React.JSX.Element {
  const group = useRef<THREE.Group>(null)
  const fading = useRef<boolean[]>(Array.from({ length: ORBIT_SLOTS }, () => false))

  useFrame(({ clock }, dt) => {
    const g = group.current
    if (!g) return
    g.children.forEach((c, i) => {
      const o = orbitOffset(i)
      if (Orbit.isTaken(station.key, i)) {
        if (!fading.current[i]) { fading.current[i] = true; c.userData.fade = clock.elapsedTime }
        const age = clock.elapsedTime - (c.userData.fade as number)
        c.visible = age < 0.36
        c.scale.setScalar(Math.max(0.001, 1 - age * 3.2))
        return
      }
      c.position.y = 1.0 + Math.sin(clock.elapsedTime * 1.7 + i * 0.8) * 0.22
      c.rotation.y += dt * 1.5
      c.scale.setScalar(0.92 + Math.sin(clock.elapsedTime * 2.5 + i) * 0.1)
      const dx = ShipRef.position.x - (station.position[0] + o.x)
      const dz = ShipRef.position.z - (station.position[2] + o.z)
      if (dx * dx + dz * dz < ORBIT_PICK_RADIUS * ORBIT_PICK_RADIUS) {
        GameState.pickOrbitDust(station.key, i)
        AudioBus.collect()
      }
    })
  })

  return (
    <group ref={group}>
      {Array.from({ length: ORBIT_SLOTS }, (_, i) => {
        const o = orbitOffset(i)
        return (
          <mesh key={i} position={[o.x, 1.0, o.z]}>
            <octahedronGeometry args={[0.26, 0]} />
            <primitive object={glowMaterial(['lemon', 'mint', 'sky', 'coral', 'cream'][i % 5], 0.85)} attach="material" />
          </mesh>
        )
      })}
    </group>
  )
}

/** 通用站台骨架：实心圆盘 + 颜色环 + 接触阴影 + 绕轨星尘 + 绕满一圈的庆祝光环 */
function StationBase({ station, children }: { station: StationDef; children: React.ReactNode }): React.JSX.Element {
  const ringRef = useRef<THREE.Mesh>(null)
  const doneRef = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (ringRef.current) ringRef.current.rotation.z = clock.elapsedTime * 0.12
    // 绕满一圈后站台亮起来：纯 3D 状态，不触发 React 重渲染
    if (doneRef.current) {
      doneRef.current.visible = Orbit.complete(station.key)
      if (doneRef.current.visible) doneRef.current.rotation.y = clock.elapsedTime * 0.35
    }
  })
  return (
    <group position={station.position}>
      <mesh position={[0, -0.16, 0]} receiveShadow>
        <cylinderGeometry args={[STATION_PLATFORM_RADIUS, STATION_PLATFORM_RADIUS + 0.3, 0.4, 56]} />
        <primitive object={material('cream', 'toyMatte')} attach="material" />
      </mesh>
      <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[STATION_PLATFORM_RADIUS - 0.45, STATION_PLATFORM_RADIUS - 0.24, 56]} />
        <primitive object={glowMaterial(station.colorKey, 0.85)} attach="material" />
      </mesh>
      <ContactShadowDisc size={STATION_PLATFORM_RADIUS + 1} opacity={0.5} />
      <mesh ref={ringRef} position={[0, 3.4, 0]} rotation={[Math.PI / 2.6, 0, 0]}>
        <torusGeometry args={[2.6, 0.1, 8, 56]} />
        <primitive object={glowMaterial(station.colorKey, 0.7)} attach="material" />
      </mesh>
      <pointLight color={hex(station.colorKey)} intensity={6} distance={18} position={[0, 3, 0]} />

      {/* 绕满一圈的奖励：外圈亮起 + 一圈缓缓转动的小晶体，是「然后呢」的即时回答 */}
      <group ref={doneRef} visible={false}>
        <mesh position={[0, 0.09, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[5.72, 6.06, 64]} />
          <primitive object={glowMaterial(station.colorKey, 1.0)} attach="material" />
        </mesh>
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2
          return (
            <mesh key={i} position={[Math.cos(a) * 5.9, 0.42, Math.sin(a) * 5.9]}>
              <octahedronGeometry args={[0.16, 0]} />
              <primitive object={glowMaterial(station.colorKey, 0.9)} attach="material" />
            </mesh>
          )
        })}
      </group>

      {children}
      <OrbitDust station={station} />
    </group>
  )
}

/** 可点提示环：一直轻轻脉动，玩家一眼看出「这个能点」 */
function PokeHint({ radius = 1.5, colorKey }: { radius?: number; colorKey: string }): React.JSX.Element {
  const ref = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    if (ref.current) ref.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 2.6) * 0.12)
  })
  return (
    <mesh ref={ref} position={[0, -0.9, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[radius, radius + 0.14, 40]} />
      <meshBasicMaterial color={hex(colorKey)} transparent opacity={0.65} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

/** 糖果星球：点击像果冻弹跳，喷出一串彩色星星让孩子收集 */
function CandyStation({ station }: { station: StationDef }): React.JSX.Element {
  const planet = useModel(MODEL_FILES.candyPlanet)
  const star = useModel(MODEL_FILES.star)
  const spring = useMemo(() => new Spring(), [])
  const ref = useRef<THREE.Group>(null)
  const [burst, setBurst] = useState(0)
  const starsRef = useRef<THREE.Group>(null)
  const earned = useRef(false)
  /** 用 three clock 的时间基准，和 useFrame 保持一致（v1 用 performance.now 导致星星瞬灭） */
  const clockNow = useRef(0)

  useFrame(({ clock }, dt) => {
    clockNow.current = clock.elapsedTime
    const s = spring.update(dt)
    if (ref.current) {
      ref.current.scale.setScalar(s * (1 + Math.sin(clock.elapsedTime * 0.9) * 0.02))
      ref.current.position.y = 2.35 + floatY(clock.elapsedTime, 0.4, 0.22)
    }
    if (starsRef.current) {
      starsRef.current.children.forEach((c, i) => {
        if (!c.visible) return
        const age = clock.elapsedTime - (c.userData.born as number)
        if (age < 0 || age > 1.5) { c.visible = false; return }
        const a = i * 0.7
        c.position.set(
          Math.cos(a) * age * 2.6,
          2.4 + Math.sin(age * 5 + i) * 0.9 + age * 1.6,
          Math.sin(a) * age * 2.6,
        )
        c.rotation.y += dt * 5
        c.scale.setScalar(Math.max(0.01, 1 - age / 1.5))
      })
    }
    void burst
  })

  const onPoke = (e: { stopPropagation: () => void }) => {
    e.stopPropagation()
    spring.poke()
    AudioBus.bounce()
    GameState.pushFeedback('果冻弹起来啦！', station.colorKey, 'pokey')
    ShipRef.cameraRig?.shake(0.22)
    setBurst((b) => b + 1)
    if (starsRef.current) {
      starsRef.current.children.forEach((c) => {
        c.visible = true
        c.userData.born = clockNow.current
      })
    }
    // 只要开到站点附近就能拿徽章，不再依赖 activeStation 的时序
    if (!earned.current) {
      earned.current = true
      GameState.collectShard()
      AudioBus.collect()
      GameState.earnBadge('candy')
      AudioBus.badge()
    }
  }

  return (
    <StationBase station={station}>
      <group ref={ref} position={[0, 2.35, 0]} onClick={onPoke}>
        <primitive object={planet} scale={1.15} />
        <PokeHint radius={2.1} colorKey={station.colorKey} />
      </group>
      <group ref={starsRef}>
        {Array.from({ length: 10 }, (_, i) => (
          <primitive key={i} object={star.clone(true)} visible={false} scale={0.55} />
        ))}
      </group>
      {/* 站点周边装饰：糖果色小晶体，成组不对称 */}
      {[[-3.4, 0.3, 1.2], [-2.9, 0.25, -1.6], [3.2, 0.32, -0.9], [3.6, 0.22, 1.5]].map((p, i) => (
        <Float key={i} speed={1.1 + i * 0.2} floatIntensity={0.35}>
          <mesh position={p as [number, number, number]}>
            <icosahedronGeometry args={[0.3 + (i % 2) * 0.12, 0]} />
            <primitive object={glowMaterial(['coral', 'lemon', 'mint', 'cream'][i], 0.7)} attach="material" />
          </mesh>
        </Float>
      ))}
    </StationBase>
  )
}

/** 科幻基地：飞船靠近时雷达旋转、能量环亮起、触发小火箭发射 */
function SciFiStation({ station }: { station: StationDef }): React.JSX.Element {
  const model = useModel(MODEL_FILES.scifi)
  const radarRef = useRef<THREE.Group>(null)
  const ringRef = useRef<THREE.Mesh>(null)
  const rocketRef = useRef<THREE.Group>(null)
  const launched = useRef(false)
  const active = useRef(false)

  useFrame(({ clock }, dt) => {
    const near = xzDistance(ShipRef.position, { x: station.position[0], z: station.position[2] }) < STATION_TRIGGER_RADIUS
    if (near && !active.current) {
      active.current = true
      AudioBus.launch()
      GameState.pushFeedback('雷达启动，火箭准备！', station.colorKey, 'pokey')
    }
    if (!near && active.current) active.current = false
    if (radarRef.current) radarRef.current.rotation.y += dt * (active.current ? 2.2 : 0.35)
    if (ringRef.current) {
      const m = ringRef.current.material as THREE.MeshStandardMaterial
      m.emissiveIntensity = 0.4 + (active.current ? 1.6 : 0) + Math.sin(clock.elapsedTime * 3) * 0.15
    }
    if (rocketRef.current && active.current && !launched.current) {
      launched.current = true
      GameState.earnBadge('scifi'); AudioBus.badge()
      GameState.pushFeedback('小火箭发射！', station.colorKey, 'badge')
      ShipRef.cameraRig?.shake(0.3)
    }
    if (rocketRef.current && launched.current) {
      rocketRef.current.position.y = Math.min(9, rocketRef.current.position.y + dt * 2.6)
      rocketRef.current.rotation.z = Math.sin(clock.elapsedTime * 6) * 0.06
    }
  })

  return (
    <StationBase station={station}>
      <primitive object={model} scale={0.55} position={[0, 0.1, 0]} />
      <group ref={radarRef} position={[2.6, 1.5, -1.4]}>
        <mesh rotation={[Math.PI / 3, 0, 0]}>
          <coneGeometry args={[1.15, 0.28, 16]} />
          <primitive object={material('silver', 'semiMetal')} attach="material" />
        </mesh>
        <mesh position={[0, 0, 0.6]}>
          <cylinderGeometry args={[0.08, 0.08, 1.2, 8]} />
          <primitive object={material('slate', 'semiMetal')} attach="material" />
        </mesh>
      </group>
      <mesh ref={ringRef} position={[0, 1.9, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[3.0, 0.16, 10, 64]} />
        <primitive object={glowMaterial('sky', 0.4)} attach="material" />
      </mesh>
      <group ref={rocketRef} position={[-2.4, 0.5, 1.2]}>
        <mesh>
          <capsuleGeometry args={[0.32, 0.9, 6, 12]} />
          <primitive object={material('cream', 'toyMatte')} attach="material" />
        </mesh>
        <mesh position={[0, -0.75, 0]}>
          <coneGeometry args={[0.3, 0.5, 10]} />
          <primitive object={glowMaterial('coral', 1.6)} attach="material" />
        </mesh>
      </group>
      {/* 基地结构细节，成组摆放 */}
      {[[3.6, 0.4, 1.8], [4.0, 0.3, 1.1], [-3.8, 0.35, -1.5]].map((p, i) => (
        <mesh key={i} position={p as [number, number, number]}>
          <boxGeometry args={[0.55 + i * 0.12, 0.7 + i * 0.2, 0.55]} />
          <primitive object={material('slate', 'semiMetal')} attach="material" />
        </mesh>
      ))}
    </StationBase>
  )
}

/** 音乐星球：点不同的外星小动物发出不同音阶，孩子可以在太空里"弹琴" */
function MusicStation({ station }: { station: StationDef }): React.JSX.Element {
  const model = useModel(MODEL_FILES.music)
  const refs = useRef<(THREE.Group | null)[]>([])
  const springs = useMemo(() => Array.from({ length: 5 }, () => new Spring()), [])
  const earned = useRef(false)
  const colors = ['coral', 'mint', 'lemon', 'sky', 'plum']
  const notes = ['叮', '咚', '铃', '啷', '嗡']

  useFrame((_, dt) => {
    springs.forEach((s, i) => {
      const v = s.update(dt)
      const g = refs.current[i]
      if (g) { g.scale.setScalar(v); g.position.y = 0.85 + Math.sin(i * 1.3 + performance.now() / 1000) * 0.08 }
    })
  })

  const play = (i: number) => {
    springs[i].poke()
    AudioBus.scale(i)
    GameState.pushFeedback(`${notes[i]}！`, colors[i], 'pokey')
    if (!earned.current) {
      earned.current = true
      GameState.collectShard(); AudioBus.collect()
      GameState.earnBadge('music'); AudioBus.badge()
    }
  }

  return (
    <StationBase station={station}>
      <primitive object={model} scale={0.42} position={[0, 0.1, 0]} />
      {colors.map((c, i) => {
        const a = (i / 5) * Math.PI * 2
        return (
          <group key={i} position={[Math.cos(a) * 3.1, 0.85, Math.sin(a) * 3.1]}
            ref={(el) => { refs.current[i] = el }}
            onClick={(e) => { e.stopPropagation(); play(i) }}>
            <Float speed={1.3 + i * 0.15} floatIntensity={0.3} rotationIntensity={0.2}>
              <mesh>
                <sphereGeometry args={[0.52, 16, 12]} />
                <primitive object={material(c, 'toyMatte')} attach="material" />
              </mesh>
              {/* 眼睛：零文字也能看出是活物 */}
              {[-0.18, 0.18].map((x, j) => (
                <mesh key={j} position={[x, 0.12, 0.46]}>
                  <sphereGeometry args={[0.075, 8, 6]} />
                  <primitive object={material('slate', 'toyMatte')} attach="material" />
                </mesh>
              ))}
              <mesh position={[0, 0.55, 0]}>
                <coneGeometry args={[0.16, 0.38, 8]} />
                <primitive object={glowMaterial(c, 1.0)} attach="material" />
              </mesh>
              <PokeHint radius={0.72} colorKey={c} />
            </Float>
          </group>
        )
      })}
      <mesh position={[0, 1.1, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.5, 32]} />
        <primitive object={glowMaterial('lemon', 0.5)} attach="material" />
      </mesh>
    </StationBase>
  )
}

/**
 * 知识星球（Paper2Star「科学星卡」在 3D 世界里的落点）
 *
 * 分工：HUD 的 StoryPanel 承载阅读/朗读/问答/种花的内容呈现；
 * 这里只做「会动的玩具」——全息投影台、会眨眼讲故事的引导员小外星人、
 * 会长大的花坛、三个可撞的彩色开关。两者共享 storyActions 与 GameState，
 * 所以点 3D 物体和点面板按钮是同一套反馈，不重复、不脱节。
 *
 * 视觉遵循宪法：统一三档材质、自发光只给能量核心/光环/全息边、
 * 圆润低多边形轮廓、弹性用同一套 Spring，绝不引入新色板或纯白贴片。
 */
const FLOWER_SLOTS = 8
const SWITCH_COLORS = ['coral', 'lemon', 'sky'] as const

function StoryStation({ station }: { station: StationDef }): React.JSX.Element {
  const star = useModel(MODEL_FILES.star)

  const planetRef = useRef<THREE.Group>(null)
  const haloRef = useRef<THREE.Mesh>(null)
  const holoRef = useRef<THREE.Group>(null)
  const holoCoreRef = useRef<THREE.Mesh>(null)
  const alienRef = useRef<THREE.Group>(null)
  const eyeLRef = useRef<THREE.Mesh>(null)
  const eyeRRef = useRef<THREE.Mesh>(null)
  const mouthRef = useRef<THREE.Mesh>(null)
  const flowerRefs = useRef<(THREE.Group | null)[]>([])
  const switchRefs = useRef<(THREE.Group | null)[]>([])
  const burstRef = useRef<THREE.Group>(null)

  const alienSpring = useMemo(() => new Spring(), [])
  const planetSpring = useMemo(() => new Spring(), [])
  const switchSprings = useMemo(() => [new Spring(), new Spring(), new Spring()], [])
  const flowerSprings = useMemo(() => Array.from({ length: FLOWER_SLOTS }, () => new Spring()), [])

  const lastSegment = useRef(0)
  const lastFlowers = useRef(-1)
  const lastSolved = useRef(0)
  const talkingUntil = useRef(0)
  const clockNow = useRef(0)
  const nearOnce = useRef(false)

  useFrame(({ clock, camera }, dt) => {
    const t = clock.elapsedTime
    clockNow.current = t

    // 星球：缓慢自转 + 讲到新一段时果冻弹一下
    if (GameState.storySegment !== lastSegment.current) {
      lastSegment.current = GameState.storySegment
      planetSpring.poke()
      alienSpring.poke()
      talkingUntil.current = t + 1.5
    }
    if (planetRef.current) {
      planetRef.current.rotation.y = t * 0.14
      const s = planetSpring.update(dt)
      planetRef.current.scale.setScalar(s * (1 + Math.sin(t * 0.8) * 0.015))
    }
    if (haloRef.current) haloRef.current.rotation.z = t * 0.18

    // 全息台：核心随「正在讲话」脉动，讲到关键处亮一下
    const talking = t < talkingUntil.current
    if (holoCoreRef.current) {
      const m = holoCoreRef.current.material as THREE.MeshStandardMaterial
      m.emissiveIntensity = 0.7 + (talking ? 1.1 : 0) + Math.sin(t * 2.4) * 0.18
      holoCoreRef.current.rotation.y = t * (talking ? 1.8 : 0.5)
      holoCoreRef.current.rotation.x = t * 0.35
    }
    if (holoRef.current) holoRef.current.position.y = 3.1 + floatY(t, 0.7, 0.12)

    // 引导员小外星人：呼吸悬浮 + 眨眼 + 讲话时嘴开合
    if (alienRef.current) {
      alienRef.current.position.y = 1.5 + floatY(t, 1.9, 0.13)
      alienRef.current.scale.setScalar(alienSpring.update(dt))
      // 脸（+Z 面）始终朝向相机：站点相机站在 -Z 侧，不转就会一直看到后脑勺
      const wx = station.position[0] - 3.6
      const wz = station.position[2] - 2.6
      const want = Math.atan2(camera.position.x - wx, camera.position.z - wz)
      let d = want - alienRef.current.rotation.y
      while (d > Math.PI) d -= Math.PI * 2
      while (d < -Math.PI) d += Math.PI * 2
      alienRef.current.rotation.y += d * Math.min(1, dt * 6)
    }
    const blink = (t % 3.2) < 0.13 ? 0.12 : 1
    if (eyeLRef.current) eyeLRef.current.scale.y = blink
    if (eyeRRef.current) eyeRRef.current.scale.y = blink
    if (mouthRef.current) mouthRef.current.scale.y = talking ? 0.6 + Math.abs(Math.sin(t * 11)) * 1.3 : 0.32

    // 花坛：3 朵打底（呼应星卡预置「别的小朋友送的花」）+ 玩家种下的逐朵长出
    const flowers = Math.min(FLOWER_SLOTS, 3 + GameState.storyFlowers)
    if (flowers !== lastFlowers.current) {
      if (lastFlowers.current >= 0) {
        for (let i = lastFlowers.current; i < flowers; i++) flowerSprings[i].poke()
      }
      lastFlowers.current = flowers
    }
    flowerSprings.forEach((sp, i) => {
      const g = flowerRefs.current[i]
      if (!g) return
      const v = i < flowers ? sp.update(dt) : 0.0001
      g.scale.setScalar(v)
      g.rotation.z = Math.sin(t * 1.2 + i) * 0.06
    })

    // 三个开关：轻微悬浮，答对时对应开关弹跳
    switchSprings.forEach((sp, i) => {
      const g = switchRefs.current[i]
      if (!g) return
      g.scale.setScalar(sp.update(dt))
      g.position.y = 1.0 + floatY(t, i * 1.4, 0.08)
    })
    if (GameState.storyQuizSolved !== lastSolved.current) {
      lastSolved.current = GameState.storyQuizSolved
      planetSpring.poke()
    }

    // 答对喷出的星星（three clock 时间基准，避免瞬灭）
    if (burstRef.current) {
      burstRef.current.children.forEach((c, i) => {
        if (!c.visible) return
        const age = t - (c.userData.born as number)
        if (age < 0 || age > 1.4) { c.visible = false; return }
        const a = i * 0.72
        c.position.set(Math.cos(a) * age * 2.4, 2.4 + Math.sin(age * 5 + i) * 0.8 + age * 1.8, Math.sin(a) * age * 2.4)
        c.rotation.y += dt * 5
        c.scale.setScalar(Math.max(0.01, 0.6 - age / 2.6))
      })
    }

    // 靠近一次：给个「来听故事」的邀请，但不塞进 3/3 徽章闭环
    const near = xzDistance(ShipRef.position, { x: station.position[0], z: station.position[2] }) < STATION_TRIGGER_RADIUS
    if (near && !nearOnce.current) {
      nearOnce.current = true
      AudioBus.wave()
      GameState.pushFeedback('知识星球到了！点小外星人听故事', station.colorKey, 'speak')
    }
    if (!near && nearOnce.current) nearOnce.current = false
  })

  const onAlien = (e: { stopPropagation: () => void }) => {
    e.stopPropagation()
    alienSpring.poke()
    talkingUntil.current = clockNow.current + 1.5
    listenNext()
  }
  const onFlower = (e: { stopPropagation: () => void }) => {
    e.stopPropagation()
    plantFlower()
  }
  const onSwitch = (i: number, e: { stopPropagation: () => void }) => {
    e.stopPropagation()
    switchSprings[i].poke()
    const correct = answer(i)
    if (correct && burstRef.current) {
      burstRef.current.children.forEach((c) => { c.visible = true; c.userData.born = clockNow.current })
    }
  }

  return (
    <StationBase station={station}>
      {/*
        布局基准：站点相机站在 -Z 侧俯视，因此所有「可点玩具」都放在
        星球前方的 -Z 半区（画面下半部），主星球退到后方 +Z 作背景，
        彼此不遮挡。星球用奶油白 + 薄荷绿大陆，区别于糖果星球的粉紫。
      */}

      {/* 主星球：奶油白知识星球 + 薄荷大陆斑块 + 发光知识环 + 环绕知识碎片 */}
      <group ref={planetRef} position={[0, 3.9, 3.2]}>
        <mesh>
          <sphereGeometry args={[1.75, 28, 20]} />
          <primitive object={material('cream', 'toyMatte')} attach="material" />
        </mesh>
        {/* 薄荷 / 天蓝 大陆斑块：贴在球面的扁球，成组不对称 */}
        {([
          { x: 0.9, y: 0.75, z: 1.35, r: 0.62, rot: 0.30, c: 'mint' },
          { x: -1.05, y: 0.55, z: 1.4, r: 0.52, rot: -0.5, c: 'mint' },
          { x: 0.15, y: -1.0, z: 1.45, r: 0.5, rot: 0.4, c: 'sky' },
          { x: -0.75, y: -0.85, z: 1.4, r: 0.4, rot: 0.2, c: 'mint' },
          { x: 1.35, y: -0.3, z: 1.05, r: 0.36, rot: 0.1, c: 'lemon' },
        ] as const).map((p, i) => (
          <mesh key={i} position={[p.x, p.y, p.z]} rotation={[0, 0, p.rot]} scale={[1, 0.72, 0.28]}>
            <sphereGeometry args={[p.r, 12, 10]} />
            <primitive object={material(p.c, 'toyMatte')} attach="material" />
          </mesh>
        ))}
        {/* 发光知识环 */}
        <mesh ref={haloRef} rotation={[Math.PI / 2.5, 0, 0]}>
          <torusGeometry args={[2.5, 0.1, 8, 64]} />
          <primitive object={glowMaterial('mint', 0.7)} attach="material" />
        </mesh>
        {/* 环绕知识碎片：缓慢漂浮的小晶体，强化「知识」主题与纵深 */}
        {[0, 1, 2, 3].map((i) => {
          const a = (i / 4) * Math.PI * 2
          return (
            <Float key={i} speed={1.0 + i * 0.18} floatIntensity={0.5} rotationIntensity={0.5}>
              <mesh position={[Math.cos(a) * 2.9, Math.sin(a * 1.6) * 0.6, Math.sin(a) * 2.9]}>
                <octahedronGeometry args={[0.24, 0]} />
                <primitive object={glowMaterial(['cream', 'lemon', 'sky', 'mint'][i], 0.6)} attach="material" />
              </mesh>
            </Float>
          )
        })}
      </group>

      {/* 悬浮知识结晶核心：讲到关键处会脉动、加速旋转（3D 里的「正在播放」指示） */}
      <group ref={holoRef} position={[0, 3.1, -0.2]}>
        <mesh ref={holoCoreRef}>
          <icosahedronGeometry args={[0.55, 0]} />
          <primitive object={glowMaterial('sky', 0.7)} attach="material" />
        </mesh>
        <pointLight color={hex('mint')} intensity={1.8} distance={7} />
      </group>

      {/* 固定小站台：奶油白圆台 + 发光环，把引导员从深空里托起来（不随身体浮动） */}
      <group position={[-3.6, 0.16, -2.6]}>
        <mesh>
          <cylinderGeometry args={[0.95, 1.05, 0.28, 24]} />
          <primitive object={material('cream', 'toyMatte')} attach="material" />
        </mesh>
        <mesh position={[0, 0.15, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.8, 0.94, 32]} />
          <primitive object={glowMaterial('mint', 0.7)} attach="material" />
        </mesh>
      </group>

      {/* 引导员小外星人：点击 = 听下一段故事（左侧前景，最醒目） */}
      <group ref={alienRef} position={[-3.6, 1.5, -2.6]} onClick={onAlien}>
        <mesh>
          <sphereGeometry args={[0.78, 20, 16]} />
          <primitive object={material('mint', 'toyMatte')} attach="material" />
        </mesh>
        {/* 大眼睛（会眨） */}
        <mesh ref={eyeLRef} position={[-0.27, 0.14, 0.66]} scale={[1, 1, 0.6]}>
          <sphereGeometry args={[0.19, 12, 10]} />
          <primitive object={material('cream', 'toyMatte')} attach="material" />
        </mesh>
        <mesh ref={eyeRRef} position={[0.27, 0.14, 0.66]} scale={[1, 1, 0.6]}>
          <sphereGeometry args={[0.19, 12, 10]} />
          <primitive object={material('cream', 'toyMatte')} attach="material" />
        </mesh>
        {[-0.27, 0.27].map((x, j) => (
          <mesh key={j} position={[x, 0.14, 0.79]}>
            <sphereGeometry args={[0.08, 10, 8]} />
            <primitive object={material('slate', 'toyMatte')} attach="material" />
          </mesh>
        ))}
        {/* 嘴（讲话时开合） */}
        <mesh ref={mouthRef} position={[0, -0.26, 0.72]}>
          <sphereGeometry args={[0.14, 10, 8]} />
          <primitive object={material('coral', 'toyMatte')} attach="material" />
        </mesh>
        {/* 两根触角 */}
        {[-1, 1].map((s) => (
          <group key={s} position={[s * 0.34, 0.74, 0]} rotation={[0, 0, s * 0.35]}>
            <mesh>
              <capsuleGeometry args={[0.05, 0.36, 4, 8]} />
              <primitive object={material('mint', 'toyMatte')} attach="material" />
            </mesh>
            <mesh position={[0, 0.3, 0]}>
              <sphereGeometry args={[0.12, 10, 8]} />
              <primitive object={glowMaterial('lemon', 0.8)} attach="material" />
            </mesh>
          </group>
        ))}
        <PokeHint radius={1.05} colorKey="mint" />
      </group>

      {/* 花坛：点一下种一朵，长出可见的花环（右侧前景，贴地发光环） */}
      <group position={[3.1, 0.06, -1.9]} onClick={onFlower}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[1.65, 40]} />
          <primitive object={material('cream', 'toyMatte')} attach="material" />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[1.5, 1.65, 40]} />
          <primitive object={glowMaterial('coral', 0.7)} attach="material" />
        </mesh>
        {Array.from({ length: FLOWER_SLOTS }, (_, i) => {
          const a = (i / FLOWER_SLOTS) * Math.PI * 2
          return (
            <group key={i} ref={(el) => { flowerRefs.current[i] = el }}
              position={[Math.cos(a) * 1.1, 0.42, Math.sin(a) * 1.1]} scale={0.0001}>
              <mesh position={[0, -0.26, 0]}>
                <cylinderGeometry args={[0.03, 0.03, 0.44, 6]} />
                <primitive object={material('mint', 'toyMatte')} attach="material" />
              </mesh>
              {[0, 1, 2, 3, 4].map((k) => {
                const pa = (k / 5) * Math.PI * 2
                return (
                  <mesh key={k} position={[Math.cos(pa) * 0.15, 0, Math.sin(pa) * 0.15]}>
                    <sphereGeometry args={[0.115, 8, 6]} />
                    <primitive object={material('coral', 'toyMatte')} attach="material" />
                  </mesh>
                )
              })}
              <mesh position={[0, 0.04, 0]}>
                <sphereGeometry args={[0.095, 8, 6]} />
                <primitive object={glowMaterial('lemon', 0.7)} attach="material" />
              </mesh>
            </group>
          )
        })}
      </group>

      {/* 三个彩色开关：撞/点一下 = 回答对应选项，答对喷星星（正中前景一排） */}
      {SWITCH_COLORS.map((c, i) => (
        <group key={i} ref={(el) => { switchRefs.current[i] = el }}
          position={[(i - 1) * 1.5, 1.0, -3.4]}
          onClick={(e) => onSwitch(i, e)}>
          <mesh>
            <sphereGeometry args={[0.46, 16, 12]} />
            <primitive object={material(c, 'toyMatte')} attach="material" />
          </mesh>
          <mesh position={[0, 0.46, 0]}>
            <coneGeometry args={[0.13, 0.26, 8]} />
            <primitive object={glowMaterial(c, 0.8)} attach="material" />
          </mesh>
          <PokeHint radius={0.66} colorKey={c} />
        </group>
      ))}

      {/* 答对时喷出的星星 */}
      <group ref={burstRef}>
        {Array.from({ length: 8 }, (_, i) => (
          <primitive key={i} object={star.clone(true)} visible={false} scale={0.5} />
        ))}
      </group>
    </StationBase>
  )
}

/** 站点总装 + 靠近触发相机推进 / activeStation */
export function Stations(): React.JSX.Element {
  useFrame(() => {
    let nearest: StationDef | null = null
    let best = Infinity
    for (const s of STATIONS) {
      const d = xzDistance(ShipRef.position, { x: s.position[0], z: s.position[2] })
      if (d < best) { best = d; nearest = s }
    }
    const inside = best < STATION_TRIGGER_RADIUS ? nearest : null
    GameState.setActiveStation(inside?.key ?? null)
    if (inside && ShipRef.cameraRig) {
      ShipRef.cameraRig.enterStation(new THREE.Vector3(...inside.position))
    } else if (ShipRef.cameraRig) {
      ShipRef.cameraRig.exitStation()
    }
  })
  return (
    <>
      <CandyStation station={STATIONS[0]} />
      <SciFiStation station={STATIONS[1]} />
      <MusicStation station={STATIONS[2]} />
      <StoryStation station={STATIONS[3]} />
    </>
  )
}

export const STATION_ICONS = STATION_COLORS
export const JELLY = jelly
