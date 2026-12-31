import * as THREE from 'three'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Float } from '@react-three/drei'
import { RigidBody } from '@react-three/rapier'
import { hex } from '../config/palette'
import { ROAD_EVENTS, STATIONS, stationCurve, type RoadEventDef } from '../config/world'
import { useModel, MODEL_FILES } from '../materials/applyPalette'
import { material, glowMaterial } from '../materials/materialFactory'
import { AudioBus } from '../audio/AudioBus'
import { GameState } from '../interaction/state'
import { floatY } from '../interaction/spring'
import { xzDistance } from '../interaction/guide'
import { ShipRef } from './shipRef'

/** 把 (t, offset) 转成世界坐标 + 沿曲线的朝向 */
function place(ev: RoadEventDef): { pos: THREE.Vector3; angle: number } {
  const s = STATIONS.find((x) => x.key === ev.station)!
  const curve = stationCurve(s)
  const p = curve.getPointAt(Math.min(0.995, ev.t))
  const t = curve.getTangentAt(Math.min(0.995, ev.t)).normalize()
  const side = new THREE.Vector3(-t.z, 0, t.x)
  p.addScaledVector(side, ev.offset)
  return { pos: p, angle: Math.atan2(t.x, t.z) }
}

/** 只看 XZ 距离：飞船有飞行高度，用 3D 距离会漏判（v1 的真实 bug） */
function near(pos: THREE.Vector3, radius: number): boolean {
  return xzDistance(ShipRef.position, pos) < radius
}

/** 节流触发器：避免每帧重复播音效/刷飘字 */
function useTrigger(ms: number): (fn: () => void) => void {
  const last = useRef(-1e9)
  return (fn: () => void) => {
    const now = performance.now()
    if (now - last.current < ms) return
    last.current = now
    fn()
  }
}

/** 撞击碎片粒子：一组小球被撞飞再淡出，最直观的「碰到有反应」 */
function ImpactBurst({ fireId, colorKey }: { fireId: React.MutableRefObject<number>; colorKey: string }): React.JSX.Element {
  const group = useRef<THREE.Group>(null)
  const seen = useRef(-1)
  const parts = useRef(Array.from({ length: 14 }, () => ({ born: -10, vx: 0, vy: 0, vz: 0 })))
  useFrame(({ clock }) => {
    const g = group.current
    if (!g) return
    const t = clock.elapsedTime
    if (fireId.current !== seen.current) {
      seen.current = fireId.current
      parts.current.forEach((p, i) => {
        const a = (i / 14) * Math.PI * 2 + Math.random() * 0.4
        const sp = 2.2 + Math.random() * 2.6
        p.born = t
        p.vx = Math.cos(a) * sp
        p.vz = Math.sin(a) * sp
        p.vy = 1.6 + Math.random() * 2.2
      })
    }
    g.children.forEach((c, i) => {
      const p = parts.current[i]
      const age = t - p.born
      if (age < 0 || age > 0.85) { c.visible = false; return }
      c.visible = true
      c.position.set(p.vx * age, 0.7 + p.vy * age - 4.2 * age * age, p.vz * age)
      c.scale.setScalar(Math.max(0.01, 1 - age / 0.85))
    })
  })
  return (
    <group ref={group}>
      {Array.from({ length: 14 }, (_, i) => (
        <mesh key={i} visible={false}>
          <icosahedronGeometry args={[0.17, 0]} />
          <meshBasicMaterial color={hex(colorKey)} toneMapped={false} />
        </mesh>
      ))}
    </group>
  )
}

/** 可撞散的陨石堆：物理 + 粒子 + 震屏 + 音效 + 飘字 */
function Rocks({ ev }: { ev: RoadEventDef }): React.JSX.Element {
  const { pos } = place(ev)
  const fireId = useRef(0)
  const trigger = useTrigger(420)
  const offsets = useMemo(() => [
    [0, 0.35, 0], [0.9, 0.3, 0.5], [-0.8, 0.28, -0.4],
    [0.3, 0.9, -0.7], [-0.4, 0.25, 1.0], [1.2, 0.22, -0.9],
  ], [])

  const onHit = () => {
    // 石头之间初始堆叠也会互相碰撞，只有飞船在附近才算「撞到了」
    if (!near(pos, 7)) return
    trigger(() => {
      fireId.current++
      AudioBus.bump()
      GameState.addHit()
      GameState.pushFeedback('哗啦！撞散陨石堆', 'coral', 'hit')
      ShipRef.cameraRig?.shake(0.45)
    })
  }

  return (
    <group position={pos}>
      <ImpactBurst fireId={fireId} colorKey="coral" />
      {offsets.map((o, i) => (
        <RigidBody key={i} type="dynamic" colliders="ball" position={o as [number, number, number]}
          restitution={0.7} friction={0.6} linearDamping={0.9} angularDamping={0.9}
          mass={0.35} canSleep onCollisionEnter={onHit}>
          <mesh castShadow>
            <dodecahedronGeometry args={[0.34 + (i % 3) * 0.09, 0]} />
            <primitive object={material(i % 2 ? 'slate' : 'cream', 'toyMatte')} attach="material" />
          </mesh>
        </RigidBody>
      ))}
      {/* 靠近提示光环：告诉玩家「这里可以撞」 */}
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.2, 2.4, 32]} />
        <meshBasicMaterial color={hex('coral')} transparent opacity={0.4} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  )
}

/** 加速环：穿过给推力 + 光爆 + 音效 + 飘字 */
function BoostRing({ ev }: { ev: RoadEventDef }): React.JSX.Element {
  const { pos, angle } = place(ev)
  const model = useModel(MODEL_FILES.boostRing)
  const ref = useRef<THREE.Group>(null)
  const wave = useRef<THREE.Mesh>(null)
  const waveAge = useRef(10)
  const trigger = useTrigger(2200)
  useFrame(({ clock }, dt) => {
    if (ref.current) ref.current.rotation.z = clock.elapsedTime * 0.55
    waveAge.current += dt
    if (wave.current) {
      const a = waveAge.current
      wave.current.visible = a < 0.7
      if (a < 0.7) {
        wave.current.scale.setScalar(1 + a * 5)
        ;(wave.current.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 - a * 1.3)
      }
    }
    if (!near(pos, 3.6)) return
    trigger(() => {
      waveAge.current = 0
      AudioBus.boost()
      GameState.pushFeedback('嗖——加速！', 'mint', 'boost')
      const ctrl = ShipRef.controller
      if (ctrl) { ctrl.boostUntil = clock.elapsedTime + 1.1; ctrl.throttle = 1; ctrl.lastBoostAt = clock.elapsedTime }
    })
  })
  return (
    <group ref={ref} position={[pos.x, 1.35, pos.z]} rotation={[0, angle, 0]}>
      <primitive object={model} scale={ev.scale} />
      <mesh ref={wave} visible={false} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.5, 0.12, 8, 40]} />
        <meshBasicMaterial color={hex('mint')} transparent opacity={0.8} depthWrite={false} toneMapped={false} />
      </mesh>
      <pointLight color={hex('mint')} intensity={4} distance={9} />
    </group>
  )
}

/** 漂浮能量碎片：靠近后被「吸走」而不是瞬间消失 + 计数 + 音效 + 飘字 */
function Shards({ ev }: { ev: RoadEventDef }): React.JSX.Element {
  const { pos } = place(ev)
  const group = useRef<THREE.Group>(null)
  const taken = useRef(false)
  const absorb = useRef(0)
  const positions = useMemo(() => [
    [0, 0.9, 0], [1.1, 1.25, 0.7], [-0.9, 1.05, -0.6], [0.4, 1.5, 1.2],
  ], [])
  useFrame(({ clock }, dt) => {
    if (!group.current) return
    if (!taken.current) {
      group.current.rotation.y = clock.elapsedTime * 0.5
      group.current.children.forEach((c, i) => {
        c.position.y = 0.9 + Math.sin(clock.elapsedTime * 1.8 + i) * 0.16
        c.rotation.y = clock.elapsedTime * 1.6
      })
      if (near(pos, 3.8)) {
        taken.current = true
        absorb.current = 0
        GameState.collectShard()
        GameState.pushFeedback('+1 能量碎片', 'lemon', 'shard')
        AudioBus.collect()
      }
    } else {
      // 螺旋飞向飞船再消失
      absorb.current += dt
      const a = absorb.current
      group.current.children.forEach((c, i) => {
        const k = Math.max(0, 1 - a / 0.65)
        c.position.set(
          (ShipRef.position.x - pos.x) * (1 - k) + Math.cos(a * 12 + i) * 0.35 * k,
          0.9 * k + Math.sin(a * 9 + i) * 0.3 * k,
          (ShipRef.position.z - pos.z) * (1 - k) + Math.sin(a * 12 + i) * 0.35 * k,
        )
        c.scale.setScalar(Math.max(0.01, k))
      })
      if (a > 0.66) group.current.visible = false
    }
  })
  return (
    <group ref={group} position={pos}>
      {positions.map((p, i) => (
        <mesh key={i} position={p as [number, number, number]}>
          <octahedronGeometry args={[0.28, 0]} />
          <primitive object={glowMaterial('mint', 1.6)} attach="material" />
        </mesh>
      ))}
    </group>
  )
}

/** 会挥手的路标小机器人：靠近时挥得更起劲 + 打招呼 */
function GuideRobot({ ev }: { ev: RoadEventDef }): React.JSX.Element {
  const { pos, angle } = place(ev)
  const model = useModel(MODEL_FILES.robot)
  const ref = useRef<THREE.Group>(null)
  const excited = useRef(0)
  const trigger = useTrigger(4000)
  useFrame(({ clock }, dt) => {
    if (!ref.current) return
    const isNear = near(pos, 5.5)
    excited.current = THREE.MathUtils.damp(excited.current, isNear ? 1 : 0, 4, dt)
    const e = excited.current
    ref.current.rotation.y = angle + Math.sin(clock.elapsedTime * (0.8 + e * 2)) * (0.18 + e * 0.4)
    ref.current.rotation.z = Math.sin(clock.elapsedTime * 6) * 0.22 * e
    ref.current.scale.setScalar(1 + e * 0.09 + Math.sin(clock.elapsedTime * 2.4) * 0.02)
    if (isNear) trigger(() => {
      AudioBus.wave()
      GameState.pushFeedback('小机器人跟你挥手啦', 'cream', 'wave')
    })
  })
  return (
    <group ref={ref} position={[pos.x, 0.1, pos.z]}>
      <primitive object={model} scale={ev.scale * 0.95} />
      <ContactShadowDiscLite />
    </group>
  )
}

function ContactShadowDiscLite(): React.JSX.Element {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
      <circleGeometry args={[0.75, 24]} />
      <meshBasicMaterial color="#040714" transparent opacity={0.28} depthWrite={false} />
    </mesh>
  )
}

/** 成群绕行的小卫星：靠近时加速绕行并「叮」一声 */
function Satellites({ ev }: { ev: RoadEventDef }): React.JSX.Element {
  const { pos } = place(ev)
  const ref = useRef<THREE.Group>(null)
  const trigger = useTrigger(4500)
  const speed = useRef(0.32)
  useFrame(({ clock }, dt) => {
    if (!ref.current) return
    const isNear = near(pos, 6.5)
    speed.current = THREE.MathUtils.damp(speed.current, isNear ? 1.8 : 0.32, 3, dt)
    ref.current.rotation.y += dt * speed.current
    ref.current.children.forEach((c, i) => {
      c.position.y = 1.6 + Math.sin(clock.elapsedTime * (1.1 + speed.current) + i * 1.7) * 0.35
    })
    if (isNear) trigger(() => {
      AudioBus.wave()
      GameState.pushFeedback('小卫星围着你转', 'sky', 'wave')
    })
  })
  return (
    <group ref={ref} position={pos}>
      {[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * Math.PI * 2
        return (
          <mesh key={i} position={[Math.cos(a) * 2.1, 1.6, Math.sin(a) * 2.1]}>
            <sphereGeometry args={[0.26, 12, 8]} />
            <primitive object={material(i % 2 ? 'cream' : 'sky', 'toyMatte')} attach="material" />
          </mesh>
        )
      })}
      <mesh position={[0, 1.6, 0]}>
        <icosahedronGeometry args={[0.62, 1]} />
        <primitive object={glowMaterial('mint', 0.8)} attach="material" />
      </mesh>
    </group>
  )
}

/** 星云门帘：穿过时变色 + 亮一下 + 音效 + 飘字 */
function Gate({ ev }: { ev: RoadEventDef }): React.JSX.Element {
  const { pos, angle } = place(ev)
  const ref = useRef<THREE.Mesh>(null)
  const trigger = useTrigger(3500)
  const flash = useRef(0)
  useFrame(({ clock }, dt) => {
    if (!ref.current) return
    const m = ref.current.material as THREE.MeshBasicMaterial
    flash.current = Math.max(0, flash.current - dt * 2)
    m.opacity = 0.16 + Math.sin(clock.elapsedTime * 1.2) * 0.05 + flash.current * 0.4
    m.color.lerp(new THREE.Color(hex(ev.station === 'candy' ? 'coral' : ev.station === 'scifi' ? 'sky' : 'lemon')), 0.02 + flash.current * 0.1)
    if (near(pos, 4.2)) trigger(() => {
      flash.current = 1
      AudioBus.gate()
      GameState.pushFeedback('穿过星云门', 'plum', 'gate')
    })
  })
  return (
    <group position={[pos.x, 0, pos.z]} rotation={[0, angle, 0]}>
      <mesh ref={ref} position={[0, 2.2, 0]}>
        <planeGeometry args={[5.2, 4.4]} />
        <meshBasicMaterial color={hex('plum')} transparent opacity={0.18} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      {[-2.4, 2.4].map((x) => (
        <mesh key={x} position={[x, 2.2, 0]}>
          <cylinderGeometry args={[0.16, 0.16, 4.4, 10]} />
          <primitive object={glowMaterial('plum', 1.1)} attach="material" />
        </mesh>
      ))}
    </group>
  )
}

/** 隐藏岔路：靠近或点击都能拿到彩蛋，不再「藏得没人找得到」 */
function Secret({ ev }: { ev: RoadEventDef }): React.JSX.Element {
  const { pos } = place(ev)
  const ref = useRef<THREE.Group>(null)
  const taken = useRef(false)
  const trigger = useTrigger(1000)
  useFrame(({ clock }) => {
    if (!ref.current || taken.current) return
    ref.current.rotation.y = clock.elapsedTime * 0.9
    ref.current.position.y = 1.5 + floatY(clock.elapsedTime, 2.1, 0.3)
    if (near(pos, 4.2)) trigger(() => claim())
  })
  const claim = () => {
    if (taken.current) return
    taken.current = true
    GameState.findSecret()
    GameState.pushFeedback('发现隐藏彩蛋！', 'plum', 'badge')
    AudioBus.scale(7)
    AudioBus.badge()
  }
  return (
    <group position={[pos.x, 1.5, pos.z]}>
      <Float speed={1.4} floatIntensity={0.4} rotationIntensity={0.3}>
        <group ref={ref} onClick={(e) => { e.stopPropagation(); claim() }}>
          <mesh>
            <icosahedronGeometry args={[0.75, 1]} />
            <primitive object={glowMaterial('plum', 1.4)} attach="material" />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.1, 0.09, 8, 40]} />
            <primitive object={glowMaterial('lemon', 1.0)} attach="material" />
          </mesh>
        </group>
      </Float>
      <pointLight color={hex('plum')} intensity={5} distance={12} />
    </group>
  )
}

function EventSwitch({ ev }: { ev: RoadEventDef }): React.JSX.Element | null {
  switch (ev.kind) {
    case 'rocks': return <Rocks ev={ev} />
    case 'boost': return <BoostRing ev={ev} />
    case 'shards': return <Shards ev={ev} />
    case 'robot': return <GuideRobot ev={ev} />
    case 'satellites': return <Satellites ev={ev} />
    case 'gate': return <Gate ev={ev} />
    case 'secret': return <Secret ev={ev} />
    default: return null
  }
}

export function RoadEvents(): React.JSX.Element {
  return <>{ROAD_EVENTS.map((ev, i) => <EventSwitch key={`${ev.station}-${ev.kind}-${i}`} ev={ev} />)}</>
}
