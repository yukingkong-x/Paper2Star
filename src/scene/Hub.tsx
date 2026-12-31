import * as THREE from 'three'
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Float } from '@react-three/drei'
import { hex } from '../config/palette'
import { HUB, HUB_RADIUS } from '../config/world'
import { useModel, MODEL_FILES } from '../materials/applyPalette'
import { material, glowMaterial } from '../materials/materialFactory'
import { ContactShadowDisc } from '../render/Effects'

/** 发射台 hub：圆形实心站台 + 三色出口指示 + 漂浮装饰 */
export function Hub(): React.JSX.Element {
  const hubModel = useModel(MODEL_FILES.hub)
  const ringRef = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    if (ringRef.current) ringRef.current.rotation.z = clock.elapsedTime * 0.18
  })
  const exits: { a: number; c: string }[] = [
    { a: -2.35, c: 'coral' }, { a: -0.75, c: 'sky' }, { a: 1.05, c: 'lemon' },
  ]
  return (
    <group position={HUB}>
      {/* 实心站台（不用合批件里的镂空平台，避免黑洞） */}
      <mesh position={[0, -0.18, 0]} receiveShadow>
        <cylinderGeometry args={[HUB_RADIUS, HUB_RADIUS + 0.35, 0.42, 64]} />
        <primitive object={material('cream', 'toyMatte')} attach="material" />
      </mesh>
      <mesh position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[HUB_RADIUS - 0.55, HUB_RADIUS - 0.32, 64]} />
        <primitive object={glowMaterial('sky', 0.55)} attach="material" />
      </mesh>
      <ContactShadowDisc size={HUB_RADIUS + 1.2} opacity={0.5} />

      {/* 三色出口指示：零文字，颜色即方向 */}
      {exits.map((e, i) => (
        <group key={i} rotation={[0, e.a, 0]}>
          <mesh position={[0, 0.09, HUB_RADIUS - 1.0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.7, 24]} />
            <primitive object={glowMaterial(e.c, 1.1)} attach="material" />
          </mesh>
          <Float speed={1.5} floatIntensity={0.3}>
            <mesh position={[0, 1.1, HUB_RADIUS - 1.0]}>
              <octahedronGeometry args={[0.32, 0]} />
              <primitive object={glowMaterial(e.c, 1.3)} attach="material" />
            </mesh>
          </Float>
        </group>
      ))}

      {/* 中心装饰：缓慢旋转的能量环。发光强度刻意压低，
          否则 toneMapped=false 的白球会被 Bloom 吹成过曝纯白，把飞船衬成贴纸 */}
      <mesh ref={ringRef} position={[0, 2.6, 0]} rotation={[Math.PI / 2.4, 0, 0]}>
        <torusGeometry args={[1.9, 0.12, 10, 64]} />
        <primitive object={glowMaterial('mint', 0.35)} attach="material" />
      </mesh>
      <Float speed={0.7} floatIntensity={0.5} rotationIntensity={0.2}>
        <mesh position={[0, 2.6, 0]}>
          <icosahedronGeometry args={[0.5, 1]} />
          <primitive object={material('cream', 'toyMatte')} attach="material" />
        </mesh>
      </Float>
      <pointLight color={hex('mint')} intensity={3.5} distance={13} position={[0, 3, 0]} />

      {/* Kenney 合批件当作周边装饰，压低比例不抢主角 */}
      <primitive object={hubModel} scale={0.42} position={[0, 0.1, 0]} />
    </group>
  )
}
