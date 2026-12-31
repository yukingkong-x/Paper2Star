import * as THREE from 'three'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import { hex } from '../config/palette'
import { STATIONS, stationCurve, type StationDef } from '../config/world'
import { useModel, MODEL_FILES } from '../materials/applyPalette'
import { material, glowMaterial } from '../materials/materialFactory'
import { ContactShadowDisc } from '../render/Effects'
import { ROAD_SAFE_RADIUS, SECRET_ISLANDS } from '../core/TrackBoundary'

/** 沿曲线生成带状路面几何（有厚度、圆角感，不是一根线） */
function useRoadGeometry(curve: THREE.CatmullRomCurve3, width = 3.6): THREE.BufferGeometry {
  return useMemo(() => {
    const steps = 140
    const pts = curve.getSpacedPoints(steps)
    const positions: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    for (let i = 0; i <= steps; i++) {
      const p = pts[i]
      const tangent = curve.getTangentAt(i / steps).normalize()
      const side = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
      const half = width / 2
      const l = p.clone().addScaledVector(side, -half)
      const r = p.clone().addScaledVector(side, half)
      positions.push(l.x, 0, l.z, r.x, 0, r.z)
      uvs.push(0, i / steps, 1, i / steps)
      if (i < steps) {
        const a = i * 2
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    g.setIndex(indices)
    g.computeVertexNormals()
    return g
  }, [curve, width])
}

/** 流动箭头：沿曲线用 UV 滚动的发光条，靠 shader 而不是贴图 */
const ARROW_VERT = `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
`
const ARROW_FRAG = `
  uniform float uTime; uniform vec3 uColor; varying vec2 vUv;
  void main(){
    float flow = fract(vUv.y * 9.0 - uTime * 0.55);
    // 箭头形状：上宽下窄的三角
    float shape = smoothstep(0.02, 0.10, flow) * (1.0 - smoothstep(0.42, 0.58, flow));
    float side = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
    float a = shape * side;
    if(a < 0.02) discard;
    gl_FragColor = vec4(uColor, a * 0.9);
  }
`

function FlowArrows({ curve, colorKey }: { curve: THREE.CatmullRomCurve3; colorKey: string }): React.JSX.Element {
  const geo = useRoadGeometry(curve, 2.5)
  const matRef = useRef<THREE.ShaderMaterial>(null)
  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(hex(colorKey)) },
  }), [colorKey])
  useFrame((_, dt) => { if (matRef.current) matRef.current.uniforms.uTime.value += dt })
  return (
    <mesh geometry={geo} position={[0, 0.035, 0]} renderOrder={2}>
      <shaderMaterial
        ref={matRef}
        vertexShader={ARROW_VERT}
        fragmentShader={ARROW_FRAG}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  )
}

/** 路沿发光条 + 可行驶边界（软护栏的视觉对应，孩子能「看见」边界在哪） */
function RoadEdges({ curve, colorKey }: { curve: THREE.CatmullRomCurve3; colorKey: string }): React.JSX.Element {
  const lines = useMemo(() => {
    const pts = curve.getSpacedPoints(90)
    const left: [number, number, number][] = []
    const right: [number, number, number][] = []
    const guardL: [number, number, number][] = []
    const guardR: [number, number, number][] = []
    pts.forEach((p, i) => {
      const t = curve.getTangentAt(i / 90).normalize()
      const s = new THREE.Vector3(-t.z, 0, t.x)
      left.push([p.x + s.x * 1.85, 0.06, p.z + s.z * 1.85])
      right.push([p.x - s.x * 1.85, 0.06, p.z - s.z * 1.85])
      guardL.push([p.x + s.x * ROAD_SAFE_RADIUS, 0.045, p.z + s.z * ROAD_SAFE_RADIUS])
      guardR.push([p.x - s.x * ROAD_SAFE_RADIUS, 0.045, p.z - s.z * ROAD_SAFE_RADIUS])
    })
    return { left, right, guardL, guardR }
  }, [curve])
  const c = hex(colorKey)
  return (
    <>
      <Line points={lines.left} color={c} lineWidth={2.4} transparent opacity={0.85} toneMapped={false} />
      <Line points={lines.right} color={c} lineWidth={2.4} transparent opacity={0.85} toneMapped={false} />
      {/* 更外侧的一层淡光：软护栏的可视化，不是墙，是「发光的边」 */}
      <Line points={lines.guardL} color={c} lineWidth={1.2} transparent opacity={0.22} toneMapped={false} />
      <Line points={lines.guardR} color={c} lineWidth={1.2} transparent opacity={0.22} toneMapped={false} />
    </>
  )
}

/** 隐藏岔路的秘密小岛：给侧偏很远彩蛋一块可停靠地面，不会像飞在虚空上 */
function SecretIslands(): React.JSX.Element {
  return (
    <>
      {SECRET_ISLANDS.map((c, i) => (
        <group key={i} position={[c.x, 0, c.z]}>
          <mesh position={[0, -0.08, 0]} receiveShadow>
            <cylinderGeometry args={[c.r, c.r + 0.24, 0.28, 40]} />
            <primitive object={material('cream', 'toyMatte')} attach="material" />
          </mesh>
          <mesh position={[0, 0.07, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[c.r - 0.34, c.r - 0.14, 40]} />
            <primitive object={glowMaterial('plum', 0.7)} attach="material" />
          </mesh>
          <ContactShadowDisc size={c.r + 0.6} opacity={0.4} />
        </group>
      ))}
    </>
  )
}

/** 远处信标：只给方向，不剧透站点本体 */
function Beacon({ station }: { station: StationDef }): React.JSX.Element {
  const model = useModel(MODEL_FILES.beacon)
  const ref = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (!ref.current) return
    ref.current.rotation.y = clock.elapsedTime * 0.25
    const s = 1 + Math.sin(clock.elapsedTime * 1.6) * 0.035
    ref.current.scale.setScalar(s)
  })
  return (
    <group ref={ref} position={station.beacon}>
      <primitive object={model} scale={0.9} />
      <pointLight color={hex(station.colorKey)} intensity={6} distance={14} position={[0, 4, 0]} />
    </group>
  )
}

/** 遮挡用的巨型装饰星球：切断"一眼看到底" */
function Blockers({ station }: { station: StationDef }): React.JSX.Element {
  const refs = useRef<(THREE.Group | null)[]>([])
  useFrame(({ clock }) => {
    refs.current.forEach((g, i) => {
      if (!g) return
      g.rotation.y = clock.elapsedTime * (0.06 + i * 0.02)
      g.position.y = Math.sin(clock.elapsedTime * 0.5 + i * 2) * 0.35
    })
  })
  return (
    <>
      {station.blockers.map((b, i) => (
        <group key={i} ref={(el) => { refs.current[i] = el }} position={b.position}>
          <mesh>
            <icosahedronGeometry args={[b.radius, 2]} />
            <primitive object={material(b.colorKey, 'toyMatte')} attach="material" />
          </mesh>
          {/* 光环：让遮挡物也有玩具感 */}
          <mesh rotation={[Math.PI / 2.5, 0, 0]}>
            <torusGeometry args={[b.radius * 1.35, 0.14, 8, 64]} />
            <primitive object={glowMaterial(station.colorKey, 0.9)} attach="material" />
          </mesh>
          <ContactShadowDisc size={b.radius * 1.2} opacity={0.35} />
        </group>
      ))}
    </>
  )
}

function SingleRoad({ station }: { station: StationDef }): React.JSX.Element {
  const curve = useMemo(() => stationCurve(station), [station])
  const geo = useRoadGeometry(curve, 3.7)
  return (
    <group>
      <mesh geometry={geo} receiveShadow>
        <primitive object={material('cream', 'toyMatte')} attach="material" />
      </mesh>
      <FlowArrows curve={curve} colorKey={station.colorKey} />
      <RoadEdges curve={curve} colorKey={station.colorKey} />
      <Beacon station={station} />
      <Blockers station={station} />
    </group>
  )
}

export function Roads(): React.JSX.Element {
  return (
    <>
      {STATIONS.map((s) => <SingleRoad key={s.key} station={s} />)}
      <SecretIslands />
    </>
  )
}
