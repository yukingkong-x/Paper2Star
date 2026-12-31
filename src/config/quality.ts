/** 多端画质档位：桌面 60fps / 中端移动 30–45fps */
export type QualityLevel = 'low' | 'medium' | 'high'

export interface QualityProfile {
  dpr: [number, number]
  shadows: boolean
  shadowResolution: number
  bloom: boolean
  starCount: number
  dustCount: number
  sparkleCount: number
  /** 银河带的密集星点数量（零纹理方案，移动端减半） */
  galaxyBandCount: number
  /** 三层星点数量：近 / 中 / 远 */
  starLayers: [number, number, number]
  envResolution: number
  antialias: boolean
}

export const PROFILES: Record<QualityLevel, QualityProfile> = {
  low: {
    dpr: [1, 1], shadows: false, shadowResolution: 256, bloom: false,
    starCount: 900, dustCount: 90, sparkleCount: 24,
    galaxyBandCount: 700, starLayers: [600, 340, 120],
    envResolution: 64, antialias: false,
  },
  medium: {
    dpr: [1, 1.5], shadows: true, shadowResolution: 512, bloom: true,
    starCount: 1800, dustCount: 180, sparkleCount: 48,
    galaxyBandCount: 1400, starLayers: [1000, 600, 220],
    envResolution: 128, antialias: true,
  },
  high: {
    dpr: [1, 2], shadows: true, shadowResolution: 1024, bloom: true,
    starCount: 3200, dustCount: 320, sparkleCount: 90,
    galaxyBandCount: 2200, starLayers: [1600, 1000, 360],
    envResolution: 256, antialias: true,
  },
}

export function autoQuality(): QualityLevel {
  if (typeof navigator === 'undefined') return 'high'
  const ua = navigator.userAgent
  const mobile = /Android|iPhone|iPad|iPod|Mobile|Silk/i.test(ua)
  const cores = (navigator as Navigator & { hardwareConcurrency?: number }).hardwareConcurrency ?? 4
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4
  if (mobile) return cores >= 8 && mem >= 6 ? 'medium' : 'low'
  return cores >= 8 ? 'high' : 'medium'
}
