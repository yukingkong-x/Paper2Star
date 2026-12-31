/**
 * 程序化音频：零外部文件，WebAudio 合成
 *
 * 重要：浏览器策略要求「用户手势之后」AudioContext 才能 running。
 * 页面加载时创建会处于 suspended，所以 unlock() 必须可在每次手势里重复调用，
 * 并且每次都尝试 resume()，否则会全程静音（v1 的真实 bug）。
 */
import { GameState } from '../interaction/state'

type Ctx = AudioContext

class AudioBusImpl {
  private ctx: Ctx | null = null
  private master: GainNode | null = null
  private bgmTimer: number | null = null
  /** 最近一次音效时间，用于节流，避免每帧刷屏 */
  private lastAt: Record<string, number> = {}
  /** 朗读故事时压低 BGM / 音效，别让叮叮声盖住人声 */
  private voiceDucking = false

  /** 可在任意用户手势里反复调用；幂等创建 + 每次都尝试 resume */
  unlock(): void {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext()
        this.master = this.ctx.createGain()
        this.master.gain.value = GameState.audioOn ? 0.42 : 0
        this.master.connect(this.ctx.destination)
        this.startAmbient()
      }
      if (this.ctx.state !== 'running') {
        void this.ctx.resume()
          .then(() => GameState.setAudioReady(this.ctx?.state === 'running'))
          .catch(() => {})
      }
      GameState.setAudioReady(this.ctx.state === 'running')
    } catch (e) {
      console.warn('[audio] unavailable', e)
    }
  }

  get isRunning(): boolean { return !!this.ctx && this.ctx.state === 'running' }

  private get c(): Ctx | null { return this.ctx }
  private get out(): GainNode | null { return GameState.audioOn ? this.master : null }

  /** 节流：同一个 key 在 ms 内只响一次 */
  private throttle(key: string, ms: number): boolean {
    const now = performance.now()
    if (now - (this.lastAt[key] ?? -1e9) < ms) return false
    this.lastAt[key] = now
    return true
  }

  /** 单个软萌音符（正弦 + 轻微三角泛音，短 attack / 长 release） */
  note(freq: number, dur = 0.42, gain = 0.5, type: OscillatorType = 'sine'): void {
    const c = this.c, out = this.out
    if (!c || !out) return
    // resume 是异步的：解锁后立刻播的音（例如开场欢迎音）不能丢，延迟重试一次
    if (c.state !== 'running') {
      void c.resume().then(() => setTimeout(() => this.note(freq, dur, gain, type), 70)).catch(() => {})
      return
    }
    const t = c.currentTime
    const osc = c.createOscillator()
    const g = c.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    osc.frequency.exponentialRampToValueAtTime(freq * 1.012, t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(gain * 0.5, t + 0.018)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(g); g.connect(out)
    osc.start(t); osc.stop(t + dur + 0.02)

    const harm = c.createOscillator()
    const hg = c.createGain()
    harm.type = 'triangle'
    harm.frequency.value = freq * 2
    hg.gain.setValueAtTime(0.0001, t)
    hg.gain.exponentialRampToValueAtTime(gain * 0.12, t + 0.02)
    hg.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.7)
    harm.connect(hg); hg.connect(out)
    harm.start(t); harm.stop(t + dur)
  }

  /** 五声音阶：C D E G A，跨两个八度，儿童向不刺耳 */
  scale(index: number): void {
    const base = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 784.0, 880.0]
    this.note(base[index % base.length], 0.55, 0.55, 'sine')
    setTimeout(() => this.note(base[(index + 2) % base.length] * 0.5, 0.34, 0.2, 'triangle'), 70)
  }

  /** 开场欢迎音：点「开始探索」立刻给一个明确「有声音」的确认 */
  welcome(): void {
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      setTimeout(() => this.note(f, 0.6, 0.55), i * 105))
  }
  /** UI 轻点 */
  ui(): void { if (this.throttle('ui', 90)) this.note(880, 0.14, 0.28, 'sine') }
  /** 被护栏轻轻吸回：柔和下滑两音，不带惩罚感 */
  edge(): void {
    if (!this.throttle('edge', 1400)) return
    this.note(523.25, 0.2, 0.24, 'sine')
    setTimeout(() => this.note(392, 0.26, 0.2, 'sine'), 105)
  }
  /** 知识星球：小外星人讲一段故事（每段一个轻音，不盖住画面） */
  speak(step: number): void {
    if (!this.throttle('speak', 320)) return
    const base = [392, 440, 523.25, 587.33, 659.25]
    this.note(base[step % base.length], 0.34, 0.3, 'sine')
    setTimeout(() => this.note(base[(step + 2) % base.length] * 0.5, 0.24, 0.12, 'triangle'), 90)
  }
  /** 种下一朵小红花：清脆上行 */
  flower(): void {
    if (!this.throttle('flower', 260)) return
    [659.25, 880, 1046.5].forEach((f, i) => setTimeout(() => this.note(f, 0.34, 0.34), i * 70))
  }
  /** 答对开关：短促欢快琶音 */
  quizRight(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => setTimeout(() => this.note(f, 0.36, 0.42), i * 72))
  }
  /** 答错：柔和「再试一次」，绝不刺耳、不制造挫败 */
  quizAgain(): void {
    this.note(392, 0.22, 0.2, 'sine')
    setTimeout(() => this.note(349.23, 0.28, 0.16, 'sine'), 130)
  }
  /** 收集：上行琶音 */
  collect(): void {
    [523.25, 659.25, 783.99].forEach((f, i) => setTimeout(() => this.note(f, 0.3, 0.45), i * 65))
  }
  badge(): void {
    [392, 523.25, 659.25, 1046.5].forEach((f, i) => setTimeout(() => this.note(f, 0.52, 0.5), i * 90))
  }
  bounce(): void { this.note(220, 0.22, 0.32, 'sine'); setTimeout(() => this.note(330, 0.18, 0.22), 60) }
  /** 撞到陨石：软木 + 一点噪声感，短促不刺耳 */
  bump(): void {
    if (!this.throttle('bump', 130)) return
    this.note(150, 0.13, 0.3, 'triangle')
    setTimeout(() => this.note(110, 0.1, 0.16, 'sine'), 45)
  }
  /** 穿过星云门：轻柔上扬 */
  gate(): void {
    if (!this.throttle('gate', 900)) return
    [329.63, 440, 587.33].forEach((f, i) => setTimeout(() => this.note(f, 0.5, 0.3), i * 80))
  }
  /** 路标机器人挥手 / 卫星群打招呼 */
  wave(): void {
    if (!this.throttle('wave', 1200)) return
    this.note(587.33, 0.2, 0.28); setTimeout(() => this.note(784, 0.24, 0.24), 110)
  }
  boost(): void {
    const c = this.c, out = this.out
    if (!c || !out || c.state !== 'running' || !this.throttle('boost', 500)) return
    const t = c.currentTime
    const o = c.createOscillator(), g = c.createGain()
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(110, t)
    o.frequency.exponentialRampToValueAtTime(420, t + 0.3)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.03)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34)
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.36)
  }
  launch(): void {
    [196, 261.63, 329.63, 523.25].forEach((f, i) => setTimeout(() => this.note(f, 0.7, 0.4, 'triangle'), i * 110))
  }
  finale(): void {
    [261.63, 329.63, 392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      setTimeout(() => this.note(f, 1.1, 0.4), i * 115))
  }

  /** 极轻的环境铺底，避免死寂（v2 提高音量，让「有声音」可被察觉） */
  private startAmbient(): void {
    if (!this.c || !this.out || this.bgmTimer !== null) return
    const chords = [[130.81, 164.81, 196.0], [146.83, 174.61, 220.0], [110.0, 146.83, 174.61]]
    let i = 0
    const play = () => {
      if (!this.c || !this.out) return
      const t = this.c.currentTime
      chords[i % chords.length].forEach((f) => {
        const o = this.c!.createOscillator(), g = this.c!.createGain()
        o.type = 'sine'; o.frequency.value = f
        g.gain.setValueAtTime(0.0001, t)
        g.gain.exponentialRampToValueAtTime(0.05, t + 1.6)
        g.gain.exponentialRampToValueAtTime(0.0001, t + 5.2)
        o.connect(g); g.connect(this.out!)
        o.start(t); o.stop(t + 5.3)
      })
      i++
    }
    play()
    this.bgmTimer = window.setInterval(play, 5200)
  }

  /** 朗读故事时把 BGM / 音效压到 28%，讲完恢复 */
  duck(on: boolean): void {
    this.voiceDucking = on
    this.applyMaster()
  }
  private applyMaster(): void {
    if (!this.master || !this.ctx) return
    const base = GameState.audioOn ? 0.42 : 0
    this.master.gain.setTargetAtTime(base * (this.voiceDucking ? 0.28 : 1), this.ctx.currentTime, 0.1)
  }

  setEnabled(on: boolean): void {
    this.applyMaster()
    if (on) this.unlock()
  }
}

export const AudioBus = new AudioBusImpl()
