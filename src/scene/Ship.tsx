import * as THREE from 'three'
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { RigidBody, type RapierRigidBody } from '@react-three/rapier'
import { usePart, MODEL_FILES } from '../materials/applyPalette'
import { canopyMaterial, glowMaterial, material } from '../materials/materialFactory'
import { ContactShadowDisc } from '../render/Effects'
import { GameLoop, PHASE } from '../core/GameLoop'
import { Input } from '../core/Input'
import { VehicleController } from '../core/VehicleController'
import { VehicleVisual } from '../core/VehicleVisual'
import { CameraRig } from '../core/CameraRig'
import { AudioBus } from '../audio/AudioBus'
import { GameState } from '../interaction/state'
import { ShipRef } from './shipRef'
import { HUB, FLIGHT_Y } from '../config/world'
import { clampNav } from '../core/TrackBoundary'
import { Cruise } from '../core/Cruise'
import { hex } from '../config/palette'

/** 点击地面后出现的落点标记：让「点一下自动飞」有立刻可见的回应 */
function NavMarker(): React.JSX.Element {
  const ref = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    const g = ref.current
    if (!g) return
    const nt = Input.navTarget
    g.visible = !!nt
    if (nt) {
      g.position.set(nt.x, 0.09, nt.z)
      g.scale.setScalar(1 + Math.sin(clock.elapsedTime * 4.2) * 0.13)
      g.rotation.y = clock.elapsedTime * 0.8
    }
  })
  return (
    <group ref={ref} visible={false}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.82, 1.06, 32]} />
        <meshBasicMaterial color={hex('cream')} transparent opacity={0.9} toneMapped={false} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <circleGeometry args={[0.8, 32]} />
        <meshBasicMaterial color={hex('mint')} transparent opacity={0.16} depthWrite={false} />
      </mesh>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[Math.cos(i * Math.PI / 2) * 1.3, 0, Math.sin(i * Math.PI / 2) * 1.3]}>
          <circleGeometry args={[0.09, 10]} />
          <meshBasicMaterial color={hex('mint')} toneMapped={false} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}

/** 豆荚飞船：泡泡舱 + 机身 + 小外星人驾驶员 + 尾焰 */
export function Ship(): React.JSX.Element {
  const bodyRef = useRef<RapierRigidBody>(null)
  // 只取飞船主体，不要合批 GLB 里被排开在 x=3 的外星人部件
  const shipModel = usePart(MODEL_FILES.ship, 'craft_speederA')
  const hullRef = useRef<THREE.Group>(null)
  const canopyRef = useRef<THREE.Group>(null)
  const thrusterRef = useRef<THREE.Group>(null)
  const pilotRef = useRef<THREE.Group>(null)
  const rootRef = useRef<THREE.Group>(null)
  const lastHit = useRef(0)
  const lastEdgeWarn = useRef(0)
  const { camera, gl } = useThree()
  const cameraRig = useMemo(() => new CameraRig(camera as THREE.PerspectiveCamera), [camera])

  const controller = useMemo(() => new VehicleController({
    setLinvel: (v, w) => bodyRef.current?.setLinvel(v, w),
    setAngvel: (v, w) => bodyRef.current?.setAngvel(v, w),
    linvel: () => bodyRef.current?.linvel() ?? { x: 0, y: 0, z: 0 },
    translation: () => bodyRef.current?.translation() ?? { x: 0, y: 0, z: 0 },
    rotation: () => bodyRef.current?.rotation() ?? { x: 0, y: 0, z: 0, w: 1 },
    setRotation: (q, w) => bodyRef.current?.setRotation(q, w),
    setTranslation: (v, w) => bodyRef.current?.setTranslation(v, w),
  }, {
    onEdge: () => {
      const now = performance.now()
      if (now - lastEdgeWarn.current < 2600) return
      lastEdgeWarn.current = now
      GameState.pushFeedback('跟着发光路走～', 'sky', 'pokey')
      AudioBus.edge()
    },
  }), [])

  // 视觉层必须在挂载后构造：之前传的是 ref 对象而非 ref.current，导致每帧报错
  const visualRef = useRef<VehicleVisual | null>(null)

  useEffect(() => {
    const root = rootRef.current, hull = hullRef.current
    const canopy = canopyRef.current, thruster = thrusterRef.current, pilot = pilotRef.current
    if (!root || !hull || !canopy || !thruster || !pilot) return
    visualRef.current = new VehicleVisual({ root, hull, canopy, thruster, pilot })

    ShipRef.controller = controller
    ShipRef.body = bodyRef.current
    ShipRef.cameraRig = cameraRig
    if (new URLSearchParams(location.search).has('debug')) {
      // 调试出口：飞船状态 + 游戏状态 + 巡航，供无头回归脚本驱动闭环
      const w = window as unknown as {
        __p2s: typeof ShipRef & { game?: typeof GameState; cruise?: typeof Cruise }
      }
      w.__p2s = ShipRef
      w.__p2s.game = GameState
      w.__p2s.cruise = Cruise
    }
    ShipRef.respawn = () => {
      Cruise.cancel()
      controller.respawn([HUB[0], FLIGHT_Y + 0.4, HUB[2] + 4])
      GameState.pushFeedback('回到起点啦', 'cream', 'pokey')
    }
    const detachInput = Input.attach(gl.domElement)
    AudioBus.unlock()

    const un0 = GameLoop.register(PHASE.TIME, () => Input.update())
    const un1 = GameLoop.register(PHASE.PRE_PHYSICS, (dt, t) => controller.update(dt, t))
    const un5 = GameLoop.register(PHASE.POST_PHYSICS, (dt, t) => {
      const p = bodyRef.current?.translation()
      if (!p) return
      ShipRef.position.set(p.x, p.y, p.z)
      visualRef.current?.update(dt, t, controller, p)
      if (controller.lastBoostAt > 0 && t - controller.lastBoostAt < 0.05) AudioBus.boost()
    })
    const un7 = GameLoop.register(PHASE.VIEW, (dt) => cameraRig.update(dt, ShipRef.position))
    return () => { un0(); un1(); un5(); un7(); detachInput(); Input.setEnabled(false) }
  }, [controller, cameraRig, gl])

  // 每帧驱动整个分层循环（唯一的 useFrame，避免散落调用）
  useFrame((_, dt) => GameLoop.tick(dt))

  const thrusterMat = useMemo(() => glowMaterial('coral', 1.4), [])

  const onHit = () => {
    const now = performance.now()
    if (now - lastHit.current < 320) return
    lastHit.current = now
    AudioBus.bump()
    GameState.addHit()
    GameState.pushFeedback('哗啦！撞散啦', 'coral', 'hit')
    cameraRig.shake(0.55)
  }

  return (
    <>
      {/* 隐形地面：给点击导航一个可拾取平面。
          必须用「透明但 visible」的材质：visible=false 在部分 R3F 版本会被 raycast 过滤，
          colorWrite/depthWrite 都关掉则完全不影响画面。 */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, FLIGHT_Y, 0]}
        renderOrder={-1000}
        onPointerDown={(e) => {
          e.stopPropagation()
          if (!GameState.started) return
          const out = new THREE.Vector3()
          if (cameraRig.screenToGround(
            (e.nativeEvent as PointerEvent).clientX / window.innerWidth * 2 - 1,
            -(e.nativeEvent as PointerEvent).clientY / window.innerHeight * 2 + 1,
            out,
          )) {
            // 点地面 = 我要自己选方向：先退出自动巡航，再吸附到最近路段中心
            Cruise.cancel()
            const p = clampNav(out.x, out.z)
            Input.setNavTarget(new THREE.Vector3(p.x, 0.55, p.z))
            AudioBus.ui()
          }
        }}
      >
        <planeGeometry args={[400, 400]} />
        <meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} />
      </mesh>

      <NavMarker />

      <RigidBody
        ref={bodyRef}
        type="dynamic"
        position={[HUB[0], FLIGHT_Y + 0.4, HUB[2] + 4]}
        colliders="hull"
        linearDamping={0.4}
        angularDamping={4}
        gravityScale={0}
        enabledRotations={[false, false, false]}
        ccd
        onCollisionEnter={onHit}
      >
        <group ref={rootRef}>
          {/* 接触阴影：物体才不会像贴纸飘着 */}
          <ContactShadowDisc size={1.5} opacity={0.85} />

          <group ref={hullRef}>
            {/* Kenney 飞船本体（已在 Blender 统一材质与圆角） */}
            {shipModel && <primitive object={shipModel} scale={1.25} rotation={[0, Math.PI, 0]} />}
          </group>

          {/* 泡泡舱：半透明玻璃，里面有小外星人 */}
          <group ref={canopyRef} position={[0, 0.52, 0.1]}>
            <mesh scale={[0.58, 0.42, 0.58]}>
              <sphereGeometry args={[1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
              <primitive object={canopyMaterial()} attach="material" />
            </mesh>
            <group ref={pilotRef} position={[0, 0.02, 0]} scale={0.34}>
              <mesh>
                <sphereGeometry args={[0.5, 12, 10]} />
                <primitive object={material('mint', 'toyMatte')} attach="material" />
              </mesh>
              {[-0.16, 0.16].map((x, i) => (
                <mesh key={i} position={[x, 0.1, 0.42]}>
                  <sphereGeometry args={[0.075, 8, 6]} />
                  <primitive object={material('slate', 'toyMatte')} attach="material" />
                </mesh>
              ))}
            </group>
          </group>

          {/* 尾焰：随速度拉长 */}
          <group ref={thrusterRef} position={[0, -0.12, -0.9]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <coneGeometry args={[0.28, 1, 12]} />
              <primitive object={thrusterMat} attach="material" />
            </mesh>
            <pointLight color={hex('coral')} intensity={3.5} distance={7} />
          </group>
        </group>
      </RigidBody>
    </>
  )
}
