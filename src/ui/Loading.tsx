import { useSyncExternalStore } from 'react'
import { GameState } from '../interaction/state'
import { hex } from '../config/palette'

/** 加载页：零文字，只有呼吸的圆点 + 进度条 */
export function Loading({ progress }: { progress: number }): React.JSX.Element {
  useSyncExternalStore(GameState.subscribe, GameState.getSnapshot, GameState.getSnapshot)
  return (
    <div className="p2s-loading">
      <div className="p2s-loading-orbit">
        <span style={{ background: hex('coral') }} />
        <span style={{ background: hex('sky') }} />
        <span style={{ background: hex('lemon') }} />
      </div>
      <div className="p2s-loading-bar">
        <i style={{ width: `${Math.round(progress * 100)}%`, background: hex('cream') }} />
      </div>
    </div>
  )
}

export function Fatal({ message }: { message: string }): React.JSX.Element {
  return (
    <div className="p2s-fatal">
      <div className="p2s-fatal-dot" />
      <p>{message}</p>
    </div>
  )
}
