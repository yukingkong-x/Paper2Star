/**
 * 目标引导（3D 部分）：
 *  - 每帧把「当前该去的站点」投影到屏幕，写进 GuideTarget 供 HUD 画方向箭头
 *  - 在目标站点竖一根远处就能看见的脉动光柱（不剧透站点细节，只给方向）
 *  - 玩家开到站点后，在头顶显示「点这里」的脉动提示环
 */
import * as THREE from 'three'
import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { hex } from '../config/palette'
import { STATIONS } from '../config/world'
import { GameState, STATION_META } from '../interaction/state'
import { GuideTarget, projectGuide } from '../interaction/guide'
import { ShipRef } from './shipRef'

const _world = new THREE.Vector3()

export function GuideBeacon(): React.JSX.Element {
  const { camera } = useThree()
  const pillar = useRef<THREE.Group>(null)
  const pillarMat = useRef<THREE.MeshBasicMaterial>(null)
  const baseRing = useRef<THREE.Mesh>(null)
  const poke = useRef<THREE.Group>(null)
  const pokeRing = useRef<THREE.Mesh>(null)

  useFrame(({ clock }) => {
    // 用「单一任务焦点」而不是徽章的下一站：站在某颗星球上时不该把箭头指向别处
    const key = GameState.focusKey
    const t = clock.elapsedTime

    if (!key || GameState.finished) {
      if (pillar.current) pillar.current.visible = false
      if (poke.current) poke.current.visible = false
      GuideTarget.arrived = true
      return
    }
    const station = STATIONS.find((s) => s.key === key)
    if (!station) return
    const meta = STATION_META[key]
    _world.set(station.position[0], 0, station.position[2])

    // HUD 方向箭头数据
    projectGuide(camera, _world, ShipRef.position, meta.colorKey, meta.label)

    // 远处光柱：脉动但克制，避免过曝白球。
    // 玩家已经开到站点时隐藏，否则近看会变成一根大灰柱挡住画面。
    if (pillar.current) {
      pillar.current.visible = !GuideTarget.arrived
      pillar.current.position.set(_world.x, 0, _world.z)
      const pulse = 1 + Math.sin(t * 1.5) * 0.09
      pillar.current.scale.set(pulse, 1, pulse)
      pillar.current.rotation.y = t * 0.25
    }
    if (pillarMat.current) pillarMat.current.opacity = 0.10 + Math.sin(t * 1.5) * 0.035
    if (baseRing.current) {
      const s = 1 + Math.sin(t * 1.5) * 0.16
      baseRing.current.scale.setScalar(s)
    }

    // 到达站点：头顶「点这里」提示
    const showPoke = GameState.activeStation === key
    if (poke.current) {
      poke.current.visible = showPoke
      if (showPoke) {
        poke.current.position.set(_world.x, 5.6 + Math.sin(t * 2.4) * 0.35, _world.z)
        poke.current.rotation.y = t * 0.6
      }
    }
    if (pokeRing.current) {
      const s = 1 + Math.sin(t * 3.2) * 0.14
      pokeRing.current.scale.setScalar(s)
    }
  })

  return (
    <>
      <group ref={pillar} visible={false}>
        {/* 柔和光柱：Additive 但低不透明度，不会吹成白球 */}
        <mesh position={[0, 7, 0]}>
          <cylinderGeometry args={[1.5, 2.3, 14, 20, 1, true]} />
          <meshBasicMaterial
            ref={pillarMat}
            color={hex('cream')}
            transparent opacity={0.12}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
        <mesh ref={baseRing} position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[4.6, 5.3, 48]} />
          <meshBasicMaterial color={hex('cream')} transparent opacity={0.55} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
        </mesh>
        <pointLight color={hex('cream')} intensity={3} distance={20} position={[0, 5, 0]} />
      </group>

      {/* 到达后的「点一下」提示：脉动圆环 + 向下箭头 */}
      <group ref={poke} visible={false}>
        <mesh ref={pokeRing} rotation={[-Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.5, 0.16, 10, 48]} />
          <meshBasicMaterial color={hex('cream')} transparent opacity={0.9} toneMapped={false} />
        </mesh>
        <mesh position={[0, -0.95, 0]} rotation={[0, 0, Math.PI]}>
          <coneGeometry args={[0.42, 0.75, 4]} />
          <meshBasicMaterial color={hex('lemon')} toneMapped={false} />
        </mesh>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[Math.cos(i * 2.09) * 2.1, 0, Math.sin(i * 2.09) * 2.1]}>
            <sphereGeometry args={[0.16, 10, 8]} />
            <meshBasicMaterial color={hex('cream')} toneMapped={false} />
          </mesh>
        ))}
      </group>
    </>
  )
}
