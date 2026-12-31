import * as THREE from 'three'
import type { VehicleController } from '../core/VehicleController'
import type { CameraRig } from '../core/CameraRig'
import type { IBody } from '../core/VehicleController'

/** 供场景各组件每帧读取的共享引用（避免 React setState 每帧触发） */
export const ShipRef = {
  position: new THREE.Vector3(0, 0.55, 0),
  controller: null as VehicleController | null,
  body: null as IBody | null,
  cameraRig: null as CameraRig | null,
  respawn: null as (() => void) | null,
  boostUntil: 0,
}
