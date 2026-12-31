import { useSyncExternalStore } from 'react'
import { GameState, STATION_META } from '../interaction/state'
import { AudioBus } from '../audio/AudioBus'
import { isTouchDevice } from '../utils/device'
import { hex } from '../config/palette'
import { AdultEntryIcon } from './AdultEntryIcon'

function useGame() {
  useSyncExternalStore(GameState.subscribe, GameState.getSnapshot, GameState.getSnapshot)
  return GameState
}

/** 标签上的小图标：环状星球 / 故事书 / 星星 */
function TagIcon({ kind, color }: { kind: 'planet' | 'book' | 'star'; color: string }): React.JSX.Element {
  if (kind === 'planet') return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
      <circle cx="12" cy="12" r="6.5" fill={color} />
      <circle cx="10" cy="10" r="2" fill="#F7EFE2" opacity=".55" />
      <ellipse cx="12" cy="12" rx="10.5" ry="3.4" fill="none" stroke="#F7EFE2" strokeWidth="1.4" opacity=".8" transform="rotate(-16 12 12)" />
    </svg>
  )
  if (kind === 'book') return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
      <path d="M3 5.5 C6 4 9 4 12 5.8 C15 4 18 4 21 5.5 V18.5 C18 17 15 17 12 18.8 C9 17 6 17 3 18.5 Z" fill={color} />
      <path d="M12 5.8 V18.8" stroke="#0A0E27" strokeWidth="1.2" opacity=".4" />
    </svg>
  )
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
      <path d="M12 3 L14.6 9.4 L21.5 9.9 L16.2 14.3 L17.9 21 L12 17.4 L6.1 21 L7.8 14.3 L2.5 9.9 L9.4 9.4 Z" fill={color} />
    </svg>
  )
}

/** 星球表面的玻璃小徽章：书 / 星 / AI 节点（呼应「论文→星卡→AI」的产品链路） */
function PlanetChip({ kind }: { kind: 'book' | 'star' | 'ai' }): React.JSX.Element {
  if (kind === 'book') return (
    <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden>
      <path d="M4 6 C6.8 4.8 9.4 4.8 12 6.4 C14.6 4.8 17.2 4.8 20 6 V18 C17.2 16.8 14.6 16.8 12 18.4 C9.4 16.8 6.8 16.8 4 18 Z" fill="#FFFFFF" />
      <path d="M12 6.4 V18.4" stroke="#2A2470" strokeWidth="1.4" opacity=".55" />
    </svg>
  )
  if (kind === 'star') return (
    <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden>
      <path d="M12 3.5 L14.3 9.3 L20.5 9.7 L15.7 13.7 L17.2 19.8 L12 16.4 L6.8 19.8 L8.3 13.7 L3.5 9.7 L9.7 9.3 Z" fill="#FFD166" stroke="#FFFFFF" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  )
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden>
      <circle cx="12" cy="12" r="3.4" fill="#FFFFFF" />
      <circle cx="12" cy="12" r="1.5" fill="#5BC8FF" />
      <g stroke="#FFFFFF" strokeWidth="1.4" opacity=".95">
        <circle cx="5" cy="7" r="1.7" fill="none" /><path d="M6.5 8 L9.4 10.2" />
        <circle cx="19" cy="7" r="1.7" fill="none" /><path d="M17.5 8 L14.6 10.2" />
        <circle cx="12" cy="20" r="1.7" fill="none" /><path d="M12 18.4 V16.4" />
      </g>
    </svg>
  )
}

/**
 * 开场引导（海报式重设计）：
 * 全屏深空舞台 + 中央大星球 + 漂浮功能玻璃标签 + 底部渐变大按钮。
 * 仍保留核心职责：点击「开始探索」完成音频解锁手势。
 * 布局向截图稿「星知科普空间站」致意，文案与功能全部对齐本项目真实能力。
 */
export function Onboarding(): React.JSX.Element | null {
  const g = useGame()
  if (g.started) return null

  const start = () => {
    AudioBus.unlock()
    AudioBus.welcome()
    GameState.setStarted(true)
  }

  return (
    <div className="p2s-onboard p2s-hero">
      {/* 背景层：流动蓝紫星云深空 + 闪烁星点 */}
      {/* 背景层：银河实拍底图（缓慢漂移）+ 流动光带 + 星光闪烁 */}
      <div className="p2s-hero-bgimg" aria-hidden />
      <div className="p2s-hero-aurora p2s-hero-aurora-a" aria-hidden />
      <div className="p2s-hero-aurora p2s-hero-aurora-b" aria-hidden />
      <div className="p2s-hero-stars" aria-hidden />
      <div className="p2s-hero-far" aria-hidden />

      {/* 左上标题 */}
      <header className="p2s-hero-head">
        <h1>论文<em>摘星</em>计划</h1>
        <p>论文拆成小知识，学长学姐讲给孩子听</p>
      </header>

      {/* 中央星球舞台 */}
      <div className="p2s-hero-stage">
        <div className="p2s-hero-planet-wrap" aria-hidden>
          <div className="p2s-hero-glow" />
          <div className="p2s-hero-ring p2s-hero-ring-back" />
          <div className="p2s-hero-planet">
            <span className="p2s-hero-texture" aria-hidden />
            <span className="p2s-hero-chip p2s-hero-chip-a"><PlanetChip kind="book" /></span>
            <span className="p2s-hero-chip p2s-hero-chip-b"><PlanetChip kind="ai" /></span>
            <span className="p2s-hero-chip p2s-hero-chip-c"><PlanetChip kind="star" /></span>
          </div>
          <div className="p2s-hero-ring p2s-hero-ring-front" />
          <div className="p2s-hero-moon p2s-hero-moon-a" />
          <div className="p2s-hero-moon p2s-hero-moon-b" />
        </div>

        {/* 漂浮功能标签（第 3 个是大人入口，可点） */}
        <div className="p2s-hero-tag p2s-hero-tag-1" style={{ animationDelay: '.35s' }}>
          <span className="p2s-hero-tag-ico" style={{ background: 'rgba(255, 143, 163, .16)' }}><TagIcon kind="planet" color={hex('coral')} /></span>
          <span className="p2s-hero-tag-txt"><strong>星球收集</strong><small>绕星球一圈捡星尘，点亮三颗星球</small></span>
        </div>
        <div className="p2s-hero-tag p2s-hero-tag-2" style={{ animationDelay: '.5s' }}>
          <span className="p2s-hero-tag-ico" style={{ background: 'rgba(122, 156, 255, .22)' }}><TagIcon kind="book" color="#A9BFFF" /></span>
          <span className="p2s-hero-tag-txt"><strong>知识星球</strong><small>听小外星人讲故事，答连答题</small></span>
        </div>
        <div className="p2s-hero-tag p2s-hero-tag-4" style={{ animationDelay: '.65s' }}>
          <span className="p2s-hero-tag-ico" style={{ background: 'rgba(178, 138, 255, .22)' }}><TagIcon kind="star" color="#D3B8FF" /></span>
          <span className="p2s-hero-tag-txt"><strong>毕业证书</strong><small>集齐 3 枚徽章，放一场烟花领取证书</small></span>
        </div>
        <button className="p2s-hero-tag p2s-hero-tag-3 p2s-hero-tag-btn" style={{ animationDelay: '.8s' }}
          onClick={() => { location.hash = '#/create' }}>
          <span className="p2s-hero-tag-ico" style={{ background: 'rgba(255, 209, 102, .18)' }}><AdultEntryIcon size={20} /></span>
          <span className="p2s-hero-tag-txt"><strong>摘星工坊 · 投稿入口</strong><small>大人贴论文摘要，做一张星卡投进来</small></span>
          <span className="p2s-hero-tag-arrow" aria-hidden>→</span>
        </button>
      </div>

      {/* 底部操作区 */}
      <div className="p2s-hero-foot">
        <div className="p2s-hero-hints">
          <span>{isTouchDevice() ? '摇杆 / 点地面 飞行' : 'WASD / 点地面 飞行'}</span>
          <span>跟着发光的路 不会迷路</span>
          <span>集 3 枚徽章 领毕业证书</span>
        </div>
        <div className="p2s-onboard-legend">
          {(Object.keys(STATION_META) as (keyof typeof STATION_META)[]).map((k) => (
            <span key={k} style={{ color: hex(STATION_META[k].colorKey) }}>
              <i style={{ background: hex(STATION_META[k].colorKey) }} />{STATION_META[k].label}
            </span>
          ))}
        </div>
        <button className="p2s-onboard-go" onClick={start}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d="M8 5 L19 12 L8 19 Z" fill="currentColor" /></svg>
          开启知识探索
        </button>
        <div className="p2s-hero-footnote">
          <span className="p2s-onboard-sound">
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
            建议打开声音
          </span>
          <span className="p2s-onboard-ctrl">{isTouchDevice() ? '触屏：摇杆 + 点地面' : '键盘：WASD / 方向键 · Shift 加速'}</span>
        </div>
      </div>
    </div>
  )
}
