/**
 * 世界坐标表 —— 四条 S 形曲径 + 三个徽章站点 + 一颗知识星球 + 路上事件
 *
 * 设计要点（视觉宪法 §5）：
 *  - 轨道是 S 形 / 绕到装饰星球背面，远处只看见信标光柱，看不见站点本体
 *  - 每 8~10 秒车程一个小惊喜
 *  - 高度分层：高处装饰 / 路面主角 / 低处碎片
 *  - 第四条路（story）走左下，刻意绕开另外三条，是新内容的「发现感」来源
 */
import * as THREE from 'three'
import type { WorldKey } from './palette'

export interface StationDef {
  key: WorldKey
  colorKey: string
  /** 站点中心（世界坐标 XZ 平面） */
  position: [number, number, number]
  /** 曲径控制点（从 hub 出发，最后一个点接站点） */
  path: [number, number, number][]
  /** 遮挡物：巨型装饰星球，切断"一眼看到底" */
  blockers: { position: [number, number, number]; radius: number; colorKey: string }[]
  /** 信标位置（远处给方向，不剧透站点） */
  beacon: [number, number, number]
  label: string
}

export const HUB: [number, number, number] = [0, 0, 0]
export const HUB_RADIUS = 7.2
/** 飞船飞行平面高度（平台表面 y=0） */
export const FLIGHT_Y = 0.55

export const STATIONS: StationDef[] = [
  {
    key: 'candy',
    colorKey: 'coral',
    position: [-46, 0, -34],
    path: [
      [-6, 0, -3], [-13, 0, -9], [-19, 0, -20], [-27, 0, -24],
      [-35, 0, -19], [-41, 0, -24], [-46, 0, -34],
    ],
    blockers: [
      { position: [-28, 0, -15], radius: 3.8, colorKey: 'plum' },
      { position: [-38, 0, -30], radius: 2.9, colorKey: 'slate' },
    ],
    beacon: [-17, 0, -12],
    label: '糖果星球',
  },
  {
    key: 'scifi',
    colorKey: 'sky',
    position: [48, 0, -28],
    path: [
      [6, 0, -3], [14, 0, -10], [21, 0, -8], [29, 0, -16],
      [36, 0, -13], [43, 0, -20], [48, 0, -28],
    ],
    blockers: [
      { position: [28, 0, -19], radius: 4.2, colorKey: 'slate' },
      { position: [41, 0, -9], radius: 3.0, colorKey: 'plum' },
    ],
    beacon: [17, 0, -11],
    label: '科幻基地',
  },
  {
    key: 'music',
    colorKey: 'lemon',
    position: [4, 0, 50],
    path: [
      [2, 0, 6], [10, 0, 14], [6, 0, 23], [-2, 0, 30],
      [2, 0, 39], [6, 0, 45], [4, 0, 50],
    ],
    blockers: [
      { position: [-10, 0, 25], radius: 3.6, colorKey: 'plum' },
      { position: [12, 0, 36], radius: 2.8, colorKey: 'slate' },
    ],
    beacon: [8, 0, 17],
    label: '音乐星球',
  },
  {
    key: 'story',
    colorKey: 'mint',
    position: [-42, 0, 28],
    path: [
      [-4, 0, 3], [-10, 0, 9], [-18, 0, 12], [-24, 0, 20],
      [-32, 0, 21], [-36, 0, 29], [-42, 0, 28],
    ],
    blockers: [
      { position: [-22, 0, 8], radius: 3.4, colorKey: 'plum' },
      { position: [-33, 0, 15], radius: 2.8, colorKey: 'slate' },
    ],
    beacon: [-12, 0, 10],
    label: '知识星球',
  },
]

/** 生成平滑曲线（CatmullRom，保证 S 形不打折） */
export function stationCurve(s: StationDef): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(
    s.path.map((p) => new THREE.Vector3(...p)),
    false,
    'catmullrom',
    0.5,
  )
}

/** 曲径总长度，用于按里程撒事件 */
export function stationLength(s: StationDef): number {
  return stationCurve(s).getLength()
}

export type RoadEventKind = 'rocks' | 'boost' | 'shards' | 'robot' | 'satellites' | 'gate' | 'secret'

export interface RoadEventDef {
  kind: RoadEventKind
  station: WorldKey
  t: number          // 0~1 沿曲线位置
  offset: number     // 侧向偏移
  scale: number
}

/** 每条路上的小惊喜（t 分布刻意不均匀，避免"程序化均匀撒"的假感） */
export const ROAD_EVENTS: RoadEventDef[] = [
  { kind: 'rocks',      station: 'candy', t: 0.16, offset: 1.9,  scale: 1.0 },
  { kind: 'robot',      station: 'candy', t: 0.30, offset: -2.2, scale: 1.0 },
  { kind: 'shards',     station: 'candy', t: 0.47, offset: 1.5,  scale: 1.0 },
  { kind: 'gate',       station: 'candy', t: 0.58, offset: 0,    scale: 1.0 },
  { kind: 'boost',      station: 'candy', t: 0.72, offset: 0,    scale: 1.0 },
  { kind: 'secret',     station: 'candy', t: 0.39, offset: 6.5,  scale: 1.0 },
  { kind: 'satellites', station: 'scifi', t: 0.18, offset: -3.4, scale: 1.0 },
  { kind: 'boost',      station: 'scifi', t: 0.34, offset: 0,    scale: 1.0 },
  { kind: 'rocks',      station: 'scifi', t: 0.52, offset: 2.3,  scale: 1.1 },
  { kind: 'robot',      station: 'scifi', t: 0.66, offset: -2.0, scale: 1.0 },
  { kind: 'gate',       station: 'scifi', t: 0.79, offset: 0,    scale: 1.0 },
  { kind: 'shards',     station: 'music', t: 0.14, offset: 2.0,  scale: 1.0 },
  { kind: 'robot',      station: 'music', t: 0.27, offset: -2.4, scale: 1.0 },
  { kind: 'satellites', station: 'music', t: 0.44, offset: 3.6,  scale: 1.0 },
  { kind: 'boost',      station: 'music', t: 0.61, offset: 0,    scale: 1.0 },
  { kind: 'gate',       station: 'music', t: 0.74, offset: 0,    scale: 1.0 },
  { kind: 'rocks',      station: 'music', t: 0.86, offset: -2.1, scale: 0.9 },
  { kind: 'shards',     station: 'story', t: 0.20, offset: 1.8,  scale: 1.0 },
  { kind: 'robot',      station: 'story', t: 0.38, offset: -2.2, scale: 1.0 },
  { kind: 'boost',      station: 'story', t: 0.58, offset: 0,    scale: 1.0 },
  { kind: 'gate',       station: 'story', t: 0.44, offset: 0,    scale: 1.0 },
]

/** 站点附近的判定半径（进入即触发互动 / 相机推进） */
export const STATION_TRIGGER_RADIUS = 9.5
export const STATION_PLATFORM_RADIUS = 6.4

/** 知识星球的世界坐标（HUD「飞过去」按钮用） */
export const STORY_STATION = STATIONS.find((s) => s.key === 'story')!
