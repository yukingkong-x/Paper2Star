/**
 * 知识星球的共享互动动作。
 *
 * HUD 全息面板与 3D 世界里的可点物件都通过 GameState / StoryVoice 驱动，
 * 所以「点小外星人」和「点面板上的听故事按钮」是完全同一套行为：
 * 同一份进度、同一句朗读、同一条屏幕反馈，不会各说各话。
 * 3D 层（StoryStation）直接调用这里，避免把朗读/答题逻辑复制两遍。
 */
import { GameState } from './state'
import { AudioBus } from '../audio/AudioBus'
import { ShipRef } from '../scene/shipRef'
import { tellStory, stopStoryVoice } from '../audio/StoryVoice'
import { storyAudio, quizAudio } from '../content/voiceMap'
import { pilotTrack } from './pilot'

/** 当前设备能不能出人声；不能就靠图画气泡 + 一个极轻的翻页音降级 */
function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

/** 听下一段故事；讲完后再点则重播 */
export function listenNext(onSilent?: () => void): void {
  // 两个朗读通道互斥：切去听故事时把「正在读题目」收掉（stopStoryVoice 不会触发 onEnd）
  GameState.setQuizVoicePlaying(false)
  const card = GameState.currentCard
  const total = card.segments.length
  if (GameState.storySegment >= total) {
    stopStoryVoice()
    GameState.replayStory()
    AudioBus.ui()
    return
  }
  GameState.advanceStory()
  const seg = card.segments[GameState.storySegment - 1]
  if (!seg) return
  // 真人录音 > 云端音色 > 预置 mp3（与音效同一条播放通道）> 温柔 TTS > 静默降级
  const preset = storyAudio(card.id, GameState.storySegment - 1)

  if (seg.audio || preset || canSpeak()) {
    // 朗读期间 BGM 自动压低
    tellStory({
      text: seg.speech,
      audio: seg.audio,
      presetAudio: preset,
      onStart: () => GameState.setVoicePlaying(true),
      onEnd: () => GameState.setVoicePlaying(false),
      onSilent,
    })
  } else {
    // 完全没有语音能力：不假装在讲，只给一个轻音符当作「翻了一页」
    AudioBus.speak(GameState.storySegment - 1)
  }
}

/**
 * 把题目也读出来：5–7 岁孩子识字少，故事听得懂但题看不懂照样玩不下去。
 * 沿用同一套温柔音色，题干 + 三个选项逐句读，选项按钮跟着亮。
 */
export function readQuiz(onSilent?: () => void): void {
  const q = GameState.currentQuiz
  if (!q) return
  GameState.setVoicePlaying(false)
  GameState.setQuizVoicePlaying(false)
  const NUM = ['一', '二', '三', '四']
  // 题干自带问号、每个选项自带句号，交给 splitGentle 逐句切开；别再补一个孤立句号
  const text = `${q.question}${q.options.map((o, i) => `第${NUM[i] ?? i + 1}个，${o.label}。`).join('')}`
  tellStory({
    text,
    // 预置 mp3 与音效同路，读不到时再回退 TTS；清单里没有的投稿卡不会 404
    presetAudio: quizAudio(GameState.currentCard.id, GameState.storyQuizIndex),
    onStart: () => GameState.setQuizVoicePlaying(true),
    onEnd: () => GameState.setQuizVoicePlaying(false),
    onSilent,
  })
}

/** 种一朵小红花（可视化的累积由 StoryStation 的花坛负责画） */
export function plantFlower(): void {
  GameState.plantFlower()
  AudioBus.flower()
  GameState.pushFeedback('🌸 种下一朵小红花！', 'coral', 'flower')
}

/** 回答当前这道题的第 i 个选项；答对翻下一题，答错绝不惩罚。返回是否答对（供 3D 喷星星） */
export function answer(i: number): boolean {
  const quiz = GameState.currentQuiz
  if (!quiz) return false
  const opt = quiz.options[i]
  if (!opt) return false
  if (opt.correct) {
    GameState.solveQuiz()
    AudioBus.quizRight()
    const left = GameState.quizTotal - GameState.storyQuizIndex
    GameState.pushFeedback(
      left > 0 ? `${opt.icon} 答对啦！还有 ${left} 道题` : `${opt.icon} 全都答对啦！星球转了一圈`,
      GameState.currentCard.colorKey, 'quiz',
    )
    ShipRef.cameraRig?.shake(0.18)
    return true
  }
  pilotTrack('quizWrong')
  AudioBus.quizAgain()
  GameState.pushFeedback('再试一次～没关系', 'cream', 'quiz')
  return false
}
