import { useStudent } from '../store'
import { BADGES, PLANET_LIST, PLANET_STATE, RECOMMEND, STUDENT_PROFILE } from '../data'
import { CATEGORIES } from '../../config/categories'

export function Growth(): React.JSX.Element {
  const { stars, enterGame, records } = useStudent()
  const got = BADGES.filter((b) => b.got).length
  const energy = Math.round(PLANET_LIST.reduce((n, p) => n + PLANET_STATE[p.key].energy, 0) / PLANET_LIST.length)

  return (
    <>
      <div className="st-page-head">
        <h1>成长中心</h1>
        <span className="st-page-sub">看得见的进步，答错不扣星星（示例数据）</span>
      </div>

      <div className="st-stats">
        <div className="st-stat"><b>{stars}</b><span>⭐ 累计星星</span></div>
        <div className="st-stat"><b>{got}</b><span>🏅 已得徽章</span></div>
        <div className="st-stat"><b>{energy}%</b><span>🪐 四星球平均能量</span></div>
      </div>

      <section className="st-card">
        <div className="st-section-title">我的徽章 <small>{got}/{BADGES.length}</small></div>
        <div className="st-badges">
          {BADGES.map((b) => (
            <div className={`st-badge ${b.got ? '' : 'miss'}`} key={b.id}>
              <div className="st-badge-ico">{b.icon}</div>
              <div className="st-badge-name">{b.name}</div>
              <div className="st-badge-note">{b.note}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="st-card">
        <div className="st-section-title">下一步建议 <small>示例：不是自适应结论</small></div>
        <div className="st-recommend">
          <div className="st-recommend-main">
            <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>{RECOMMEND.route}</div>
            <p className="st-meta">{RECOMMEND.reason} · {RECOMMEND.action}</p>
          </div>
          <button className="st-btn" onClick={() => enterGame()}>去星际探索练习</button>
        </div>
      </section>

      <section className="st-card">
        <div className="st-section-title">来自 3D 星际探索的学习记录 <small>本机同步 · {records.length} 条</small></div>
        {records.length === 0
          ? <div className="st-empty">还没有记录；带着老师的任务去 3D 星球收集一张星卡，就会同步到这里。</div>
          : records.slice(0, 5).map((r) => (
            <div className="st-task-item" key={`${r.taskId}-${r.cardId}`} style={{ padding: '12px 0' }}>
              <div className="st-task-main">
                <div style={{ fontSize: 16, fontWeight: 700 }}>📖 {r.cardTitle}</div>
                <div className="st-meta">{CATEGORIES[r.planet].station} · 答对 {r.correct} 题 · {r.at.slice(5, 16).replace('T', ' ')}</div>
              </div>
              <span className="st-tag good">已收进图鉴</span>
            </div>
          ))}
      </section>

      <p className="st-meta">{STUDENT_PROFILE.className} · {STUDENT_PROFILE.name} · 连续学习 {STUDENT_PROFILE.streak} 天</p>
    </>
  )
}
