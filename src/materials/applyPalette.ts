/**
 * 加载 GLB 并按节点名取用某个模型的工具。
 * 合批 GLB 里的部件在 Blender 里被沿 X 轴排开（i*3），
 * 所以取用时必须把该节点的位置归零，再挂到自己的容器里。
 */
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import { useMemo } from 'react'
import { applyPalette } from './materialFactory'

const MODEL_BASE = './assets/models/'

export const MODEL_FILES = {
  ship: 'ship.glb',
  hub: 'hub.glb',
  roads: 'roads.glb',
  candy: 'station_candy.glb',
  scifi: 'station_scifi.glb',
  music: 'station_music.glb',
  props: 'props.glb',
  train: 'monorail_train.glb',
  candyPlanet: 'props/candy_planet.glb',
  crystal: 'props/energy_crystal.glb',
  star: 'props/collect_star.glb',
  beacon: 'props/beacon.glb',
  boostRing: 'props/boost_ring.glb',
  robot: 'props/guide_robot.glb',
  canopy: 'props/pod_canopy.glb',
} as const

export function preloadModels(): void {
  Object.values(MODEL_FILES).forEach((f) => useGLTF.preload(MODEL_BASE + f))
}

/** 取整个场景（已统一材质） */
export function useModel(file: string): THREE.Group {
  const { scene } = useGLTF(MODEL_BASE + file)
  return useMemo(() => {
    const clone = scene.clone(true)
    applyPalette(clone)
    return clone as THREE.Group
  }, [scene])
}

/** 按节点名取单个部件，归零其 Blender 排布偏移 */
export function usePart(file: string, name: string): THREE.Group | null {
  const { scene } = useGLTF(MODEL_BASE + file)
  return useMemo(() => {
    const found = scene.getObjectByName(name)
    if (!found) return null
    const clone = found.clone(true)
    clone.position.set(0, 0, 0)
    clone.rotation.set(0, 0, 0)
    clone.scale.set(1, 1, 1)
    const g = new THREE.Group()
    g.add(clone)
    applyPalette(g)
    return g
  }, [scene, name])
}

/** 取一组部件名，按给定变换摆放 */
export function useParts(file: string, names: string[]): (THREE.Group | null)[] {
  const { scene } = useGLTF(MODEL_BASE + file)
  return useMemo(() => names.map((name) => {
    const found = scene.getObjectByName(name)
    if (!found) return null
    const clone = found.clone(true)
    clone.position.set(0, 0, 0)
    clone.rotation.set(0, 0, 0)
    const g = new THREE.Group()
    g.add(clone)
    applyPalette(g)
    return g
  }), [scene, names])
}
