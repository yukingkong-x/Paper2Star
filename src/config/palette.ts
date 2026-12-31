import raw from './palette.json'

/** 色板单一真源：src/config/palette.json（Blender 批处理脚本读同一份） */
export const PAL = raw

export type ColorKey = keyof typeof PAL.toyColors
export type TierKey = keyof typeof PAL.materialTiers
export type StationKey = keyof typeof PAL.stationColors
/**
 * 世界里的站点 = 三颗徽章星球 + 知识星球。
 * 知识星球不进徽章闭环（3/3 完成逻辑不变），只是「世界里可发现的新内容」。
 */
export type WorldKey = StationKey | 'story'

export const COLORS: Record<string, string> = Object.fromEntries(
  Object.entries(PAL.toyColors).map(([k, v]) => [k, v.hex]),
)
COLORS.deepSpace = PAL.background.deepSpace
COLORS.nearSpace = PAL.background.nearSpace
COLORS.fog = PAL.background.fog

export const hex = (key: string): string => COLORS[key] ?? '#ffffff'

export const TIER = PAL.materialTiers
export const MOTION = PAL.motionRules
export const SHAPE = PAL.shapeRules
export const BLOOM = PAL.emissiveRules.bloom
export const STATION_COLORS = PAL.stationColors

export const FOG = {
  color: PAL.background.fog,
  near: PAL.background.fogNear,
  far: PAL.background.fogFar,
}
