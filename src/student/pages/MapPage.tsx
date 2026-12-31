import { useStudent } from '../store'
import { PLANET_LIST, PLANET_STATE } from '../data'

/** 探索地图按游戏里现有的四颗星球组织，不额外造学科地图 */
export function MapPage(): React.JSX.Element {
  const { selectedPlanet, setSelectedPlanet, enterGame, notify } = useStudent()
  return (
    <>
      <div className="st-page-head">
        <h1>探索地图</h1>
        <span className="st-page-sub">四颗星球 = 四类知识，跟 3D 星际世界里的名字一样</span>
      </div>
      <div className="st-card tight" style={{ marginBottom: 20 }}>
        <span className="st-meta">点「去这颗星球」会进入 3D 星际探索；先在地图上选好，飞过去就知道该找什么。</span>
      </div>
      <div className="st-planet-grid">
        {PLANET_LIST.map((p) => {
          const s = PLANET_STATE[p.key]
          const active = selectedPlanet === p.key
          return (
            <section className={`st-planet ${s.unlocked ? '' : 'locked'}`} key={p.key}>
              <div className="st-planet-top">
                <div className="st-planet-ico">{p.icon}</div>
                <div>
                  <div className="st-planet-name">{p.station}</div>
                  <div className="st-planet-label">{p.label}</div>
                </div>
                {active && <span className="st-tag blue">已选</span>}
                {!s.unlocked && <span className="st-tag">待解锁</span>}
              </div>
              <p className="st-planet-tagline">「{p.tagline}」</p>
              <div className="st-meta" style={{ marginBottom: 10 }}>
                知识星卡 {s.cards}/{s.total} · 星球能量 {s.energy}%
              </div>
              <div className="st-planet-foot">
                <div className="st-progress"><i style={{ width: `${s.energy}%` }} /></div>
                <button
                  className={`st-btn small ${active ? '' : 'ghost'}`}
                  disabled={!s.unlocked}
                  onClick={() => {
                    if (!s.unlocked) { notify('先完成前面的任务就能解锁'); return }
                    setSelectedPlanet(p.key)
                    enterGame(p.key)
                  }}
                >
                  {s.unlocked ? '去这颗星球' : '还没解锁'}
                </button>
              </div>
            </section>
          )
        })}
      </div>
    </>
  )
}
