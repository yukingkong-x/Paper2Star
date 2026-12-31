import { useSyncExternalStore, useEffect, useRef, useCallback, useState } from 'react'
import { GameState, STATION_META } from '../interaction/state'
import { GuideTarget } from '../interaction/guide'
import { hex } from '../config/palette'
import type { WorldKey } from '../config/palette'
import { STATIONS } from '../config/world'
import { CATEGORIES, CATEGORY_ORDER } from '../config/categories'
import { STAR_CARDS, cardCategory, cardIndicesOfCategory } from '../content'
import { Cruise } from '../core/Cruise'
import { AudioBus } from '../audio/AudioBus'
import { stopStoryVoice } from '../audio/StoryVoice'
import { Input } from '../core/Input'
import { ShipRef } from '../scene/shipRef'
import { listenNext, plantFlower, answer, readQuiz } from '../interaction/storyActions'
import { Orbit, ORBIT_SLOTS } from '../interaction/orbit'
import { isTouchDevice } from '../utils/device'
import { AdultEntryIcon } from './AdultEntryIcon'

function useGame() {
  useSyncExternalStore(GameState.subscribe, GameState.getSnapshot, GameState.getSnapshot)
  return GameState
}

/** 一键飞去某站：走沿曲径的自动巡航（经星星广场折返），不再直线穿过虚空 */
function flyTo(key: WorldKey): void {
  const s = STATIONS.find((x) => x.key === key)
  if (!s) return
  stopStoryVoice()
  Cruise.start(key, ShipRef.position, s.label)
  AudioBus.ui()
  GameState.pushFeedback(`出发！去 ${s.label}`, s.colorKey, 'pokey')
}

/** 巡航进度条：只在开始/结束时重渲染，进度用 rAF 直接改 DOM，不每帧刷 React */
function CruiseBar(): React.JSX.Element | null {
  const g = useGame()
  const bar = useRef<HTMLDivElement>(null)
  const pct = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!g.cruiseLabel) return
    let raf = 0
    let last = 0
    const tick = (ts: number) => {
      if (ts - last > 66) {
        last = ts
        const p = Math.round(Cruise.progress * 100)
        if (bar.current) bar.current.style.width = `${p}%`
        if (pct.current) pct.current.textContent = `${p}%`
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [g.cruiseLabel])
  if (!g.cruiseLabel || !g.started) return null
  return (
    <div className="p2s-cruise" aria-live="polite">
      <div className="p2s-cruise-top">
        <span>🛸 正在飞往 <b>{g.cruiseLabel}</b></span>
        <span ref={pct}>0%</span>
      </div>
      <div className="p2s-cruise-track"><i ref={bar} /></div>
      <small>按 W 或点地面，随时自己开</small>
    </div>
  )
}

/** 形状图标：零文字引导（圆点 / 方块 / 音符 / 星星） */
function Icon({ kind, color, filled }: { kind: string; color: string; filled: boolean }): React.JSX.Element {
  const s = filled ? 1 : 0.42
  return (
    <svg width="24" height="24" viewBox="0 0 26 26" style={{ opacity: s }}>
      {kind === 'circle' && <circle cx="13" cy="13" r="8" fill={color} />}
      {kind === 'square' && <rect x="5" y="5" width="16" height="16" rx="4" fill={color} />}
      {kind === 'note' && (
        <g fill={color}>
          <ellipse cx="10" cy="18" rx="4.2" ry="3.2" />
          <rect x="13" y="5" width="2.6" height="13" rx="1.2" />
          <path d="M13 5 L21 7 L21 10 L13 8 Z" />
        </g>
      )}
      {kind === 'star' && <path d="M13 3 L16 10 L23 10 L17.5 14.5 L19.5 22 L13 17.5 L6.5 22 L8.5 14.5 L3 10 L10 10 Z" fill={color} />}
    </svg>
  )
}

/** 虚拟摇杆：单指拖动（触控端） */
function Joystick(): React.JSX.Element | null {
  const base = useRef<HTMLDivElement>(null)
  const knob = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!isTouchDevice()) return
    const el = base.current
    if (!el) return
    let active = false
    let cx = 0, cy = 0
    const start = (e: TouchEvent) => {
      active = true
      const r = el.getBoundingClientRect()
      cx = r.left + r.width / 2; cy = r.top + r.height / 2
      e.preventDefault()
    }
    const move = (e: TouchEvent) => {
      if (!active) return
      const t = e.touches[0]
      const dx = t.clientX - cx, dy = t.clientY - cy
      const len = Math.hypot(dx, dy) || 1
      const max = 42
      const k = Math.min(1, len / max)
      const nx = dx / len * k, ny = dy / len * k
      Input.setStick(nx, ny)
      if (knob.current) knob.current.style.transform = `translate(${nx * max}px, ${ny * max}px)`
      e.preventDefault()
    }
    const end = () => {
      active = false
      Input.setStick(0, 0)
      if (knob.current) knob.current.style.transform = 'translate(0,0)'
    }
    el.addEventListener('touchstart', start, { passive: false })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end)
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
    }
  }, [])
  if (!isTouchDevice()) return null
  return (
    <div ref={base} className="p2s-joy">
      <div ref={knob} className="p2s-joy-knob" />
      <span className="p2s-joy-label">拖动开飞船</span>
    </div>
  )
}

/** 屏幕方向箭头：rAF 直接读 GuideTarget 改 DOM，不触发 React 重渲染 */
function DirectionArrow(): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const arrow = useRef<SVGSVGElement>(null)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const el = box.current, t = tip.current, a = arrow.current
      const g = GuideTarget
      const show = GameState.started && !GameState.finished && !g.arrived && g.distance > 11
      if (el && t && a) {
        el.style.opacity = show ? '1' : '0'
        if (show) {
          el.style.left = `${(g.sx * 100).toFixed(2)}%`
          el.style.top = `${(g.sy * 100).toFixed(2)}%`
          el.style.setProperty('--guide-color', hex(g.colorKey))
          a.style.transform = `rotate(${g.angle.toFixed(3)}rad)`
          t.textContent = `去 ${g.label} · ${Math.round(g.distance)} 米`
          t.style.color = hex(g.colorKey)
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div ref={box} className="p2s-guide">
      <svg ref={arrow} viewBox="0 0 40 40" width="46" height="46" aria-hidden>
        <circle cx="20" cy="20" r="18" fill="rgba(10,14,39,.55)" stroke="var(--guide-color)" strokeWidth="2" />
        <path d="M12 20 L27 20 M21 13 L28 20 L21 27" fill="none" stroke="var(--guide-color)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span ref={tip} className="p2s-guide-tip" />
    </div>
  )
}

/** 当前任务条：单一任务焦点——站内讲当前星球，站外才讲下一枚徽章 */
/** 老师布置的任务：学生端带进 3D 世界后，游戏里给出明确落点与一键抵达 */
function TeacherTaskBar(): React.JSX.Element | null {
  const g = useGame()
  const t = g.bridgeTask
  if (!t) return null
  const cat = CATEGORIES[t.planet]
  return (
    <div className="p2s-teacher-task">
      <span className="p2s-teacher-task-ico">📋</span>
      <div className="p2s-teacher-task-text">
        <b>老师布置：{t.title}</b>
        <small>{cat.icon} {cat.station} · 截止 {t.deadline} · {t.points.length} 个学习目标</small>
      </div>
      <button onClick={() => flyTo(t.planet)} title="飞到任务所属星球">飞过去</button>
    </div>
  )
}

function ObjectiveBar(): React.JSX.Element {
  const g = useGame()
  const key = g.focusKey
  const meta = key ? STATION_META[key] : null
  const cat = key ? CATEGORIES[key] : null
  const inStation = g.activeStation !== null && !g.finished
  return (
    <div className="p2s-objective">
      <div className="p2s-objective-badges">
        <Icon kind="circle" color={hex('coral')} filled={g.badges.candy} />
        <Icon kind="square" color={hex('sky')} filled={g.badges.scifi} />
        <Icon kind="note" color={hex('lemon')} filled={g.badges.music} />
        <span className="p2s-objective-sep" />
        <Icon kind="star" color={hex('mint')} filled={g.cardDexCount > 0} />
        <span className="p2s-objective-count">{g.badgeCount}/3</span>
      </div>
      <div className="p2s-objective-text">
        {g.finished ? (
          g.fireworksPlaying
            ? <><b>🎆 放烟花啦！</b><small>放完给你证书</small></>
            : <><b>三颗星球都亮啦！</b><small>点 🏅 看证书</small></>
        ) : meta ? (
          inStation
            ? <>
                <b style={{ color: hex(meta.colorKey) }}>{meta.icon} {meta.label}</b>
                {cat && <small style={{ color: hex(cat.colorKey) }}>{cat.icon} {cat.label}</small>}
              </>
            : <><small>现在去</small><b style={{ color: hex(meta.colorKey) }}>{meta.icon} {meta.label}</b></>
        ) : null}
      </div>
    </div>
  )
}

/** 今日新星：常驻入口 + 星卡图鉴进度，解决「不知道还有新故事」 */
function TodayStar(): React.JSX.Element | null {
  const g = useGame()
  if (!g.started) return null
  const card = g.currentCard
  const color = hex(card.colorKey)
  const cat = cardCategory(card)
  const dest = STATION_META[cat].label
  const open = () => { GameState.openStory(); AudioBus.ui() }
  return (
    <div className="p2s-today" style={{ borderColor: color }}>
      <div className="p2s-today-head">
        <span className="p2s-today-spark">✦</span> 今日新星
        {card.origin === 'submitted' && <em className="p2s-today-new">新投稿</em>}
      </div>
      <div className="p2s-today-card">
        <span className="p2s-today-emoji">{card.emoji}</span>
        <div className="p2s-today-text">
          <b>{card.title}</b>
          <small style={{ color: hex(CATEGORIES[cat].colorKey) }}>
            {CATEGORIES[cat].icon} {CATEGORIES[cat].label} · {g.totalFlowers} 🌸
          </small>
        </div>
      </div>
      <div className="p2s-today-btns">
        <button onClick={() => flyTo(cat)} style={{ color }}>飞过去 → {dest}</button>
        <button onClick={open} className="ghost">先看看</button>
      </div>
      <div className="p2s-today-dex">
        <span>星卡图鉴 {g.cardDexCount}/{g.cardCount}</span>
        <div className="p2s-today-dex-dots">
          {Array.from({ length: g.cardCount }, (_, i) => (
            <i key={i} style={{ background: i < g.cardDexCount ? hex('mint') : 'rgba(247,239,226,.2)' }} />
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * 星卡书架：默认只留一个大按钮，点开才出现四组格子。
 * 放在面板最后、选完卡自动收回——孩子打开面板先看见故事，不是一整屏小字。
 */
function CardShelf(): React.JSX.Element {
  const g = useGame()
  const shelf = useRef<HTMLDivElement>(null)
  const activeCat = g.activeStation
  const dexOrder = activeCat
    ? [activeCat, ...CATEGORY_ORDER.filter((k) => k !== activeCat)]
    : CATEGORY_ORDER
  // 点「翻开」立刻把书架滚进视野，否则分组在面板下方，孩子会以为按钮没反应
  useEffect(() => {
    if (!g.dexOpen) return
    const el = shelf.current
    const panel = el?.closest('.p2s-story') as HTMLElement | null
    if (el && panel) panel.scrollTo({ top: Math.max(0, el.offsetTop - 8), behavior: 'smooth' })
  }, [g.dexOpen])
  return (
    <div className={`p2s-dex${g.dexOpen ? ' is-open' : ''}`} ref={shelf}>
      <button
        className={`p2s-dex-toggle${g.dexOpen ? ' is-open' : ''}`}
        aria-expanded={g.dexOpen}
        onClick={() => { GameState.toggleDex(); AudioBus.ui() }}
      >
        <span>📖 星卡书架 {g.cardDexCount}/{g.cardCount}</span>
        <em>{g.dexOpen ? '收起 ▴' : '翻开 ▾'}</em>
      </button>
      {g.dexOpen && dexOrder.map((k) => {
        const idx = cardIndicesOfCategory(k)
        if (!idx.length) return null
        const p = g.categoryProgress(k)
        const c = CATEGORIES[k]
        return (
          <div className="p2s-dex-group" key={k}>
            <div className="p2s-dex-group-head" style={{ color: hex(c.colorKey) }} title={`${c.label} · ${c.tagline}`}>
              <span>{c.icon} {c.station}</span>
              <em>{p.collected}/{p.total}</em>
            </div>
            <div className="p2s-dex-grid">
              {idx.map((i) => {
                const sc = STAR_CARDS[i]
                return (
                  <button
                    key={sc.id}
                    className={`p2s-dex-cell${i === g.starCardIndex ? ' is-current' : ''}`}
                    style={i === g.starCardIndex ? { borderColor: hex(sc.colorKey), boxShadow: `0 0 10px ${hex(sc.colorKey)}` } : undefined}
                    title={sc.title}
                    aria-label={sc.title}
                    onClick={() => { stopStoryVoice(); GameState.setStarCard(i); GameState.closeDex(); AudioBus.ui() }}
                  >
                    <span>{sc.emoji}</span>
                    {g.cardCollected(sc.id) && <i>✦</i>}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** 星卡全息面板：靠近任意星球自动从右侧升起，深色玻璃 + 青蓝边缘光，沿用世界色板 */
function StoryPanel(): React.JSX.Element | null {
  const g = useGame()
  /** 声音没真正出来时，明确切成「看图读故事」，不再显示假的「正在讲…」 */
  const [soundHint, setSoundHint] = useState(false)
  if (!g.storyOpen || !g.started) return null
  const card = g.currentCard
  const color = hex(card.colorKey)
  const cat = cardCategory(card)
  const seg = g.storySegment
  const total = card.segments.length
  const cur = seg > 0 ? card.segments[seg - 1] : null
  const atEnd = seg >= total
  const nextKey = g.targetKey
  const isRealVoice = !!cur?.audio

  // 与 3D 世界里的小外星人 / 花坛 / 彩色开关共用同一套动作（storyActions）
  const onListen = () => { setSoundHint(false); listenNext(() => setSoundHint(true)) }
  const onReadQuiz = () => { setSoundHint(false); readQuiz(() => setSoundHint(true)) }
  const onFlower = () => plantFlower()
  const onAnswer = (i: number) => answer(i)
  const onSwitch = () => { setSoundHint(false); stopStoryVoice(); GameState.setStarCard(g.starCardIndex + 1); AudioBus.ui() }
  const onClose = () => { setSoundHint(false); stopStoryVoice(); GameState.closeStory() }

  return (
    <div className="p2s-story" style={{ borderColor: color }}>
      <div className="p2s-story-top">
        <span className="p2s-story-tag" style={{ background: hex(CATEGORIES[cat].colorKey) }}>
          {CATEGORIES[cat].icon} {CATEGORIES[cat].label}
        </span>
        <div className="p2s-story-top-btns">
          <button onClick={onSwitch} title="换一张星卡">↻</button>
          <button onClick={onClose} title="收起">×</button>
        </div>
      </div>

      <div className="p2s-story-visual">
        <span key={`${card.id}-${seg}`} className="p2s-story-emoji">{cur ? cur.icon : card.emoji}</span>
        <div className="p2s-story-dots">
          {Array.from({ length: total }, (_, i) => (
            <i key={i} style={{ background: i < seg ? color : 'rgba(247,239,226,.22)' }} />
          ))}
        </div>
      </div>

      {/* 讲述人：让「是谁在讲」看得见，比调音色更能去掉机器感 */}
      <div className="p2s-story-teller">
        <span className="p2s-story-teller-avatar" style={{ borderColor: color }}>{card.avatar ?? '👩‍🎓'}</span>
        <div className="p2s-story-teller-txt">
          <b>{card.from}</b>
          <small>{soundHint ? '📖 看图读故事' : g.voicePlaying ? '正在讲…' : seg > 0 ? '点按钮继续听' : '想给你讲个故事'}</small>
        </div>
        {g.voicePlaying && <span className="p2s-story-teller-wave"><i /><i /><i /></span>}
        {isRealVoice && <span className="p2s-story-teller-real">真人录音</span>}
      </div>

      <h2 className="p2s-story-title">{card.title}</h2>
      {/* 三段一次全显示：声音没出来也能看图读，不用连点三次才凑齐一个故事 */}
      <div className={`p2s-story-text p2s-story-lines${seg === 0 ? ' is-intro' : ''}`}>
        {card.segments.map((s, i) => (
          <p
            key={i}
            className={`p2s-story-line${seg - 1 === i ? ' is-current' : ''}${g.voicePlaying && seg - 1 === i ? ' is-speaking' : ''}`}
          >
            <span className="p2s-story-line-ico">{s.icon}</span>
            <span>{s.text}</span>
          </p>
        ))}
      </div>

      <button className="p2s-story-listen" onClick={onListen} style={{ background: color }}>
        {seg === 0 ? '🔊 听故事' : atEnd ? '↻ 再听一遍' : '🔊 听下一段'}
      </button>
      {soundHint && (
        <div className="p2s-story-silent">📖 没听到声音？看图也能读故事 · 大人请查音量或标签页是否被静音</div>
      )}

      {/* 完成态：明确回答「这张卡玩完然后呢」——换一张 / 去下一站 */}
      {g.storyDone && (
        <div className="p2s-story-done" style={{ borderColor: color }}>
          <b>✦ 收进图鉴啦！</b>
          <small>换一张，或去下一颗星球</small>
          <div className="p2s-story-done-btns">
            <button onClick={onSwitch} style={{ color }}>换一张星卡 →</button>
            {nextKey && <button onClick={() => flyTo(nextKey)} style={{ color }}>去下一站 →</button>}
          </div>
        </div>
      )}

      {/* 连答题库：一题一题出，答错不惩罚，全答完才收进图鉴 */}
      <div className={`p2s-story-quiz${seg === 0 ? ' is-before-story' : ''}`}>
        <div className="p2s-story-quiz-head">
          <span>🤔 想一想</span>
          <em>第 {Math.min(g.storyQuizIndex + 1, g.quizTotal)}/{g.quizTotal} 题</em>
        </div>
        {seg === 0 && !g.voicePlaying && !g.quizVoicePlaying && (
          <button className="p2s-story-quiz-lead" onClick={onListen}>👆 先听故事，再答题 →</button>
        )}
        {g.currentQuiz ? (
          <>
            <div className="p2s-story-quiz-q" key={`${card.id}-q${g.storyQuizIndex}`}>{g.currentQuiz.question}</div>
            {/* 题干和选项也读出来：5–7 岁不用自己认字就能答 */}
            <button className="p2s-story-quiz-read" onClick={onReadQuiz}>
              {g.quizVoicePlaying ? '🔊 正在读题目…' : '🔊 读题目'}
            </button>
            <div className="p2s-story-opts">
              {g.currentQuiz.options.map((o, i) => (
                <button key={i} onClick={() => onAnswer(i)}>
                  <span>{o.icon}</span>{o.label}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="p2s-story-quiz-all">✦ 全答对啦！</div>
        )}
      </div>

      <div className="p2s-story-foot">
        <button className="p2s-story-flower" onClick={onFlower}>🌸 送朵小红花</button>
        <span className="p2s-story-count">{g.totalFlowers} 朵</span>
        <small>✦ 大学生志愿者改写</small>
      </div>

      {/* 显眼的换卡出口：原来只有一个 ↻ 小图标，孩子根本找不到第二张卡 */}
      <button className="p2s-story-switch" onClick={onSwitch} style={{ borderColor: color, color }}>
        ↻ 换一个故事 →
      </button>

      {/* 书架放最后且默认收起：不占第一屏，想翻卡再点开 */}
      <CardShelf />
    </div>
  )
}

/** 「然后呢」过场卡：一站做完明确交接下一站，可直接一键飞过去 */
function NextStopCard(): React.JSX.Element | null {
  const g = useGame()
  const a = g.announce
  useEffect(() => {
    const id = a?.id
    if (id === undefined) return
    // 原来 5.2 秒就自动消失，孩子还没看清「飞过去」按钮卡片就没了
    const timer = window.setTimeout(() => GameState.dismissAnnounce(id), 9000)
    return () => window.clearTimeout(timer)
  }, [a?.id])
  if (!a || !g.started || g.finaleOpen) return null
  const color = hex(a.colorKey)
  const nextKey = a.nextKey
  return (
    <div key={a.id} className="p2s-nextstop" style={{ borderColor: color }}>
      <div className="p2s-nextstop-ico" style={{ background: color }}>
        {a.kind === 'orbit' ? '🌀' : a.kind === 'card' ? '✦' : '★'}
      </div>
      <div className="p2s-nextstop-body">
        <b>{a.title}</b>
        <small>{a.subtitle}</small>
      </div>
      <div className="p2s-nextstop-btns">
        {nextKey && (
          <button style={{ background: color }} onClick={() => { flyTo(nextKey); GameState.dismissAnnounce(a.id) }}>
            飞过去 →
          </button>
        )}
        {a.kind === 'card' && (
          <button className="ghost" onClick={() => { stopStoryVoice(); GameState.setStarCard(g.starCardIndex + 1); AudioBus.ui(); GameState.dismissAnnounce(a.id) }}>
            换张星卡
          </button>
        )}
        <button className="ghost" onClick={() => GameState.dismissAnnounce(a.id)}>我自己逛逛</button>
      </div>
    </div>
  )
}

/** 绕圈进度：站内常驻，告诉孩子「绕一圈是有东西可以收的」 */
function OrbitProgress(): React.JSX.Element | null {
  const g = useGame()
  const k = g.activeStation
  if (!k || !g.started || g.finaleOpen) return null
  const n = Orbit.count(k)
  const done = Orbit.complete(k)
  return (
    <div className="p2s-orbit">
      <span className="p2s-orbit-ico">🌀</span>
      <b>绕一圈收星尘</b>
      <span className="p2s-orbit-dots">
        {Array.from({ length: ORBIT_SLOTS }, (_, i) => (
          <i key={i} style={{ background: i < n ? hex('lemon') : 'rgba(247,239,226,.2)' }} />
        ))}
      </span>
      <em>{n}/{ORBIT_SLOTS}</em>
      <small>{done ? '星球亮起来啦！' : '飞近亮晶晶的小石头'}</small>
    </div>
  )
}

/** 烟花现场：明确「看哪儿」，并用屏幕光斑兜底（3D 万一被挡也看得见） */
function FireworksCue(): React.JSX.Element | null {
  const g = useGame()
  useEffect(() => {
    if (g.fireworksPlaying) AudioBus.finale()
  }, [g.fireworksPlaying])
  if (!g.fireworksPlaying || !g.started) return null
  const colors = ['coral', 'lemon', 'mint', 'sky', 'plum'] as const
  return (
    <div className="p2s-fw" aria-live="polite">
      <div className="p2s-fw-sparks" aria-hidden>
        {Array.from({ length: 14 }, (_, i) => (
          <i key={i} style={{
            '--a': `${(i / 14) * 360}deg`,
            '--d': `${110 + (i % 4) * 52}px`,
            '--c': hex(colors[i % colors.length]),
            animationDelay: `${(i % 7) * 0.18}s`,
          } as React.CSSProperties} />
        ))}
      </div>
      <div className="p2s-fw-card">
        <span className="p2s-fw-ico">🎆</span>
        <div className="p2s-fw-body">
          <b>快抬头看！三颗星球一起放烟花啦</b>
          <small>就在你眼前，放完给你证书 ✦</small>
        </div>
        <button onClick={() => GameState.skipFireworks()}>直接看证书 →</button>
      </div>
    </div>
  )
}

/** 毕业证书：3 枚徽章集齐后的终点，也是「再飞一圈」的入口 */
function FinalePanel(): React.JSX.Element | null {
  const g = useGame()
  if (!g.finished || !g.finaleOpen) return null

  // 四行改成四类知识的收集进度：毕业证书也看得见「了解到哪些类型的知识」
  const stars = CATEGORY_ORDER.map((k) => {
    const p = g.categoryProgress(k)
    return {
      label: `${CATEGORIES[k].label} ${p.collected}/${p.total}`,
      color: CATEGORIES[k].colorKey,
      on: p.collected > 0,
    }
  })
  const stats = [
    { icon: '✦', label: '星尘', value: String(g.shards) },
    { icon: '🌀', label: '绕满星球', value: `${g.orbitsDone.length}/4` },
    { icon: '🌸', label: '小红花', value: String(g.totalFlowers) },
    { icon: '📖', label: '星卡图鉴', value: `${g.cardDexCount}/${g.cardCount}` },
  ]
  return (
    <div className={`p2s-finale-wrap${g.fireworksPlaying ? ' p2s-finale-wrap--peek' : ''}`}>
      <div className="p2s-finale-card">
        <button className="p2s-finale-x" onClick={() => GameState.closeFinale()} aria-label="收起毕业证书">×</button>
        <div className="p2s-finale-badge">🏅</div>
        <h1>毕业啦，摘星小船长！</h1>
        <p>三颗星球都亮了，这是你的太空毕业证书 ✦</p>

        <div className="p2s-finale-stars">
          {stars.map((s) => (
            <div key={s.label} className="p2s-finale-star" style={{ opacity: s.on ? 1 : 0.4 }}>
              <span style={{ background: hex(s.color), boxShadow: `0 0 18px ${hex(s.color)}` }}>★</span>
              <small>{s.label}</small>
            </div>
          ))}
        </div>

        <div className="p2s-finale-stats">
          {stats.map((s) => (
            <div key={s.label}>
              <b>{s.icon} {s.value}</b>
              <small>{s.label}</small>
            </div>
          ))}
        </div>

        <div className="p2s-finale-btns">
          <button className="primary" onClick={() => {
            stopStoryVoice()
            GameState.reset()
            ShipRef.respawn?.()
            AudioBus.welcome()
          }}>🚀 再飞一圈</button>
          <button onClick={() => { GameState.replayFinale() }}>🎆 再放一次烟花</button>
          <button className="ghost" onClick={() => GameState.closeFinale()}>继续自由探索</button>
        </div>
        <small className="p2s-finale-foot">星卡图鉴会一直留着，明天还有新的今日新星 ✦</small>
      </div>
    </div>
  )
}

/** 到达站点后的行动提示：不让人站在那里发呆 */
function StationPrompt(): React.JSX.Element | null {
  const g = useGame()
  const k = g.activeStation
  if (!k || g.finished) return null
  const meta = STATION_META[k]
  const cat = CATEGORIES[k]
  const p = g.categoryProgress(k)
  const done = k === 'story' ? g.cardCollected(g.currentCard.id) : g.badges[k]
  return (
    <div className="p2s-station-prompt" style={{ borderColor: hex(meta.colorKey), color: hex(meta.colorKey) }}>
      <span className="p2s-station-prompt-ico" style={{ background: hex(meta.colorKey) }}>{meta.icon}</span>
      <span>{done ? `${meta.label} 点亮啦，继续翻故事` : meta.poke}</span>
      <span className="p2s-station-cat" style={{ color: hex(cat.colorKey) }}>
        {cat.icon} {cat.label} · {p.collected}/{p.total}
      </span>
    </div>
  )
}

export function Hud(): React.JSX.Element {
  const g = useGame()
  const onRespawn = useCallback(() => { ShipRef.respawn?.(); AudioBus.ui() }, [])
  const onAudio = useCallback(() => {
    GameState.toggleAudio()
    AudioBus.setEnabled(GameState.audioOn)
    if (GameState.audioOn) AudioBus.ui()
  }, [])
  const onQuality = useCallback(() => {
    const order = ['low', 'medium', 'high'] as const
    const i = order.indexOf(g.quality)
    GameState.setQuality(order[(i + 1) % 3])
    AudioBus.ui()
  }, [g.quality])
  const onHelp = useCallback(() => { stopStoryVoice(); GameState.setStarted(false); AudioBus.ui() }, [])

  return (
    <>
      {/* 顶部：当前任务 + 徽章进度 */}
      <ObjectiveBar />
      <TeacherTaskBar />

      {/* 左上：收集计数 */}
      <div className="p2s-shards">
        <Icon kind="star" color={hex('lemon')} filled />
        <div className="p2s-dots">
          {Array.from({ length: Math.min(8, g.shards) }, (_, i) => (
            <span key={i} style={{ background: hex('lemon') }} />
          ))}
        </div>
        <span className="p2s-shards-num">{g.shards}</span>
      </div>

      {/* 今日新星 + 星卡全息面板 */}
      <TodayStar />
      <StoryPanel />

      {/* 「然后呢」三层：绕圈进度 / 下一站交接 / 烟花 / 毕业证书 */}
      <OrbitProgress />
      <CruiseBar />
      <NextStopCard />
      <FireworksCue />
      <FinalePanel />

      {/* 方向箭头 */}
      <DirectionArrow />

      {/* 站内行动提示 */}
      <StationPrompt />

      {/* 碰到东西的即时反馈（文字 + 颜色，一眼看见） */}
      <div className="p2s-feedback">
        {g.feedback.map((f) => (
          <span key={f.id} style={{ color: hex(f.colorKey), borderColor: hex(f.colorKey) }}>{f.text}</span>
        ))}
      </div>

      {/* 收集 / 徽章的光点 */}
      <div className="p2s-toasts">
        {g.toasts.map((t) => <span key={t.id} style={{ background: hex(t.colorKey) }} />)}
      </div>

      {/* 右下：帮助 / 脱困 / 音效 / 画质 / 毕业证书 */}
      <div className="p2s-tools">
        {g.finished && !g.finaleOpen && !g.fireworksPlaying && (
          <button onClick={() => GameState.openFinale()} title="毕业证书" aria-label="毕业证书">🏅</button>
        )}
        <button onClick={onHelp} title="怎么看玩法" aria-label="玩法说明">
          <svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2"/><path d="M9.5 9a2.6 2.6 0 1 1 3.4 2.5c-.8.3-1.4.9-1.4 1.8v.4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><circle cx="12" cy="17.3" r="1.2" fill="currentColor"/></svg>
        </button>
        <button onClick={onRespawn} title="回到起点" aria-label="回到起点">
          <svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 4a8 8 0 1 1-7.5 5.2" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/><path d="M4 3v6h6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </button>
        <button onClick={onAudio} title={g.audioOn ? '声音：开' : '声音：关'} aria-label="声音开关" className={g.audioOn ? 'on' : 'off'}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
            <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
            {g.audioOn
              ? <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              : <path d="M17 9l5 6M22 9l-5 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
          </svg>
        </button>
        <button onClick={onQuality} title="画质" aria-label="画质">
          {g.quality === 'low' ? '·' : g.quality === 'medium' ? '··' : '···'}
        </button>
        {/* 学生端 5 页框架的返回出口：不干扰 3D 探索，点一下才离开 */}
        <button
          className="p2s-tool-student"
          onClick={() => { location.hash = '#/student' }}
          title="回到学生端"
          aria-label="回到学生端"
        >📋</button>
        {/* 模式一入口：常驻但明显区别于工具按钮，柠檬黄与创作页品牌同源 */}
        <button
          className="p2s-tool-create"
          onClick={() => { location.hash = '#/create' }}
          title="摘星工坊 · 大人投稿星卡"
          aria-label="摘星工坊 · 大人投稿"
        >
          <AdultEntryIcon size={21} />
          <span>大人投稿</span>
        </button>
      </div>

      <Joystick />

      {/* 常驻操作提示 */}
      {!isTouchDevice() && (
        <div className="p2s-controls">
          <span className="p2s-keys"><i>W</i><i>A</i><i>S</i><i>D</i></span>
          <span>开飞船</span>
          <em>·</em>
          <span className="p2s-mouse"><svg viewBox="0 0 24 24" width="17" height="17"><rect x="6" y="2.5" width="12" height="19" rx="6" fill="none" stroke="currentColor" strokeWidth="1.8"/><path d="M12 3v6" stroke="currentColor" strokeWidth="1.8"/></svg></span>
          <span>点地面自动飞</span>
          <em>·</em>
          <span className="p2s-keys"><i>Shift</i></span>
          <span>加速</span>
        </div>
      )}
      {isTouchDevice() && (
        <div className="p2s-controls p2s-controls-touch">拖摇杆开飞船 · 点地面自动飞 · 点星球玩彩蛋</div>
      )}

      {g.finished && g.finaleOpen && !g.fireworksPlaying && <div className="p2s-finale-halo" />}

      {g.started && g.audioOn && !g.audioReady && (
        <div className="p2s-audio-tip">点一下画面，开启音乐和音效</div>
      )}
    </>
  )
}
