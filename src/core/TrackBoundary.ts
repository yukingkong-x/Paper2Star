/**
 * 可行驶区域（软边界 / 磁吸护栏）
 *
 * 允许区域 = hub 圆盘 ∪ 每条曲径的胶囊 ∪ 每个站点平台圆盘 ∪ 秘密小岛
 * 这正好对应画面里「看得见的路面」，所以边界和视觉是一一对应的。
 *
 * 设计要点（儿童向）：
 *  - 不设硬墙：越界时只压制「向外」的速度分量 + 加一个向心力，切向速度保留，
 *    飞船会像被护栏轻轻吸回路面，而不是被弹得晕头转向。
 *  - 极端越界（>3.2）才做一次性兜底拉回，防止飞进虚空回不来。
 *  - 点击导航的目标一律吸附到最近路段中心，点天空也不会算出 90 米外的目标。
 *
 * 纯 TS，不依赖 React / rapier；采样点在模块加载时预计算，每帧只做距离比较。
 */
import * as THREE from 'three'
import {
  STATIONS, HUB, HUB_RADIUS, STATION_PLATFORM_RADIUS,
  stationCurve, ROAD_EVENTS,
} from '../config/world'

/** 曲径可行驶半径（路面半宽 1.85 + 缓冲，比发光路沿略宽一点） */
export const ROAD_SAFE_RADIUS = 2.95
const STATION_SAFE_RADIUS = STATION_PLATFORM_RADIUS + 1.3
const SECRET_ISLAND_RADIUS = 3.1
/** 采样密度：每条曲线 72 段，4 条共约 290 段，每帧遍历可接受 */
const CURVE_SEGMENTS = 72

export interface CircleZone { kind: 'circle'; x: number; z: number; r: number; label: string }
export interface PathZone { kind: 'path'; pts: Float32Array; r: number; label: string }

function buildZones(): { circles: CircleZone[]; paths: PathZone[] } {
  const circles: CircleZone[] = [
    { kind: 'circle', x: HUB[0], z: HUB[2], r: HUB_RADIUS + 0.6, label: 'hub' },
  ]
  const paths: PathZone[] = []

  for (const s of STATIONS) {
    circles.push({ kind: 'circle', x: s.position[0], z: s.position[2], r: STATION_SAFE_RADIUS, label: s.key })
    const c = stationCurve(s)
    const pts = new Float32Array((CURVE_SEGMENTS + 1) * 2)
    for (let i = 0; i <= CURVE_SEGMENTS; i++) {
      const p = c.getPointAt(i / CURVE_SEGMENTS)
      pts[i * 2] = p.x
      pts[i * 2 + 1] = p.z
    }
    paths.push({ kind: 'path', pts, r: ROAD_SAFE_RADIUS, label: s.key })
  }

  // 侧偏很大的事件（隐藏岔路）单独给一块可停靠的小岛，
  // 否则「护栏」会让秘密彩蛋永远拿不到。
  for (const ev of ROAD_EVENTS) {
    if (Math.abs(ev.offset) < 2.6) continue
    const s = STATIONS.find((x) => x.key === ev.station)
    if (!s) continue
    const t = THREE.MathUtils.clamp(ev.t, 0, 1)
    const c = stationCurve(s)
    const p = c.getPointAt(t)
    const tan = c.getTangentAt(t).normalize()
    const side = new THREE.Vector3(-tan.z, 0, tan.x)
    circles.push({
      kind: 'circle',
      x: p.x + side.x * ev.offset,
      z: p.z + side.z * ev.offset,
      r: SECRET_ISLAND_RADIUS,
      label: 'secret',
    })
  }
  return { circles, paths }
}

const ZONES = buildZones()

/** 秘密小岛圆盘位置（供 Roads 画出可见的发光地面，避免「飞在虚空上」） */
export const SECRET_ISLANDS = ZONES.circles.filter((c) => c.label === 'secret')

export interface TrackSample {
  /** >0 表示越界距离；<=0 在可行驶区内 */
  over: number
  /** 由最近边界点指向当前位置的单位向量（向外） */
  nx: number
  nz: number
  /** 允许区域边界上的最近点 */
  bx: number
  bz: number
}

const _sample: TrackSample = { over: 0, nx: 0, nz: 1, bx: 0, bz: 0 }

/** 采样某点到「允许区域并集」的有符号距离（返回共享对象，勿长期持有） */
export function sampleTrack(x: number, z: number): TrackSample {
  let best = Infinity
  let nx = 0, nz = 1, bx = x, bz = z

  for (const c of ZONES.circles) {
    const dx = x - c.x, dz = z - c.z
    const d = Math.hypot(dx, dz) || 1e-6
    const signed = d - c.r
    if (signed < best) {
      best = signed
      nx = dx / d; nz = dz / d
      bx = c.x + nx * c.r; bz = c.z + nz * c.r
    }
  }

  for (const p of ZONES.paths) {
    const pts = p.pts
    const n = pts.length / 2 - 1
    for (let i = 0; i < n; i++) {
      const ax = pts[i * 2], az = pts[i * 2 + 1]
      const sx = pts[i * 2 + 2] - ax, sz = pts[i * 2 + 3] - az
      const l2 = sx * sx + sz * sz
      let t = l2 > 1e-9 ? ((x - ax) * sx + (z - az) * sz) / l2 : 0
      t = t < 0 ? 0 : t > 1 ? 1 : t
      const qx = ax + t * sx, qz = az + t * sz
      const dx = x - qx, dz = z - qz
      const d = Math.hypot(dx, dz) || 1e-6
      const signed = d - p.r
      if (signed < best) {
        best = signed
        nx = dx / d; nz = dz / d
        bx = qx + nx * p.r; bz = qz + nz * p.r
      }
    }
  }

  _sample.over = best
  _sample.nx = nx; _sample.nz = nz
  _sample.bx = bx; _sample.bz = bz
  return _sample
}

/** 最近路段：属于哪条曲径、等弧长参数 t（0=hub 端，1=站点端）、到路中心线距离 */
export interface NearestPath { key: string; t: number; dist: number }

/**
 * 查询当前位置最靠近哪条曲径、以及沿路走到哪了。
 * 采样点是 getPointAt 等弧长采样，所以 (段号 + 段内比例)/总段数 就是曲线参数 t。
 * 自动巡航靠它构造「沿原路退回 hub → 再沿目标路出发」的航点队列。
 */
export function nearestPath(x: number, z: number): NearestPath | null {
  let best = Infinity
  let key = ''
  let tt = 0
  for (const p of ZONES.paths) {
    const pts = p.pts
    const n = pts.length / 2 - 1
    for (let i = 0; i < n; i++) {
      const ax = pts[i * 2], az = pts[i * 2 + 1]
      const sx = pts[i * 2 + 2] - ax, sz = pts[i * 2 + 3] - az
      const l2 = sx * sx + sz * sz
      let t = l2 > 1e-9 ? ((x - ax) * sx + (z - az) * sz) / l2 : 0
      t = t < 0 ? 0 : t > 1 ? 1 : t
      const dx = x - (ax + t * sx), dz = z - (az + t * sz)
      const d2 = dx * dx + dz * dz
      if (d2 < best) { best = d2; key = p.label; tt = (i + t) / n }
    }
  }
  return key ? { key, t: tt, dist: Math.sqrt(best) } : null
}

/**
 * 把点击目标吸附到最近的路段中心。
 * hub / 站点平台 / 秘密小岛内部保持原地（这些地方本来就可以自由活动）。
 */
export function clampNav(x: number, z: number): { x: number; z: number } {
  for (const c of ZONES.circles) {
    if (Math.hypot(x - c.x, z - c.z) < c.r - 0.6) return { x, z }
  }
  let best = Infinity
  let qx = x, qz = z
  for (const p of ZONES.paths) {
    const pts = p.pts
    const n = pts.length / 2 - 1
    for (let i = 0; i < n; i++) {
      const ax = pts[i * 2], az = pts[i * 2 + 1]
      const sx = pts[i * 2 + 2] - ax, sz = pts[i * 2 + 3] - az
      const l2 = sx * sx + sz * sz
      let t = l2 > 1e-9 ? ((x - ax) * sx + (z - az) * sz) / l2 : 0
      t = t < 0 ? 0 : t > 1 ? 1 : t
      const px = ax + t * sx, pz = az + t * sz
      const d2 = (x - px) ** 2 + (z - pz) ** 2
      if (d2 < best) { best = d2; qx = px; qz = pz }
    }
  }
  return { x: qx, z: qz }
}
