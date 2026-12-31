/**
 * 预置语音索引：把「讲故事 / 读题目」从系统 TTS 通道挪到网页音频通道。
 *
 * 背景：音效（WebAudio）走默认播放设备，speechSynthesis 走系统语音输出（常是
 * 「默认通信设备」），两者可能一个响一个哑。预置 mp3 用 new Audio() 播放，
 * 与音效同路，因此不依赖系统语音设备；清单外的卡（大人投稿卡）不返回路径，
 * 自然回退到原有 TTS / 静默降级，也不会产生 404 失败请求。
 *
 * 生成：python scripts/build_voice.py（构建期一次，运行时零网络、零后端）
 */
import manifest from './voiceManifest.json'

const FILES = new Set<string>(manifest.files)
const BASE = './assets/audio/voice/'

export const VOICE_FILE_COUNT = manifest.files.length

/** 第 segIndex 段故事（0 起）的预置语音；无则返回 undefined 让上层回退 */
export function storyAudio(cardId: string, segIndex: number): string | undefined {
  const f = `${cardId}-s${segIndex + 1}.mp3`
  return FILES.has(f) ? BASE + f : undefined
}

/** 第 quizIndex 道题（0 起）的预置语音 */
export function quizAudio(cardId: string, quizIndex: number): string | undefined {
  const f = `${cardId}-q${quizIndex + 1}.mp3`
  return FILES.has(f) ? BASE + f : undefined
}
