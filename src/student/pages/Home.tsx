import { useStudent } from '../store'
import { PLANET_LIST, PLANET_STATE, STUDENT_PROFILE } from '../data'

/** 静态星点，承接 3D 星际世界的主视觉；不用渐变 / 装饰图形遮挡任务入口 */
const DOTS: [number, number, number][] = [
  [8, 18, 3], [16, 72, 2], [24, 34, 2], [31, 84, 3], [38, 22, 2], [46, 62, 2],
  [55, 16, 3], [62, 78, 2], [70, 38, 2], [77, 88, 3], [84, 26, 2], [91, 66, 3],
  [12, 48, 2], [58, 48, 2], [88, 46, 2], [34, 54, 2],
]

export function Home(): React.JSX.Element {
  const { tasks, stars, selectedPlanet, enterGame } = useStudent()
  const today = tasks.find((t) => t.fromTeacher && t.status !== 'done')
    ?? tasks.find((t) => t.status === 'ongoing') ?? tasks[0]
  const fresh = tasks.find((t) => t.fromTeacher && t.status !== 'done')
  const learned = PLANET_LIST.reduce((n, p) => n + PLANET_STATE[p.key].cards, 0)

  return (
    <>
      <div className="st-page-head">
        <h1>星际首页</h1>
        <span className="st-page-sub">先看看今天要做什么，再坐上豆荚飞船出发</span>
      </div>

      <section className="st-hero">
        {DOTS.map(([x, y, s], i) => (
          <span key={i} className="st-hero-dot" style={{ left: `${x}%`, top: `${y}%`, width: s, height: s }} />
        ))}
        <div className="st-hero-badge">3D 星际探索 · 核心学习体验</div>
        <h2>星系在等你出发 🚀</h2>
        <p className="st-hero-desc">坐上豆荚飞船去四颗星球找知识星卡，听学长学姐讲故事，答对小问题就能把星星带回家。</p>
        <button className="st-hero-btn" onClick={() => enterGame()}>进入星际探索</button>
        <span className="st-hero-note">会打开完整的 3D 星际世界，这个页面只是出发前的任务框架</span>
      </section>

      {fresh && (
        <section className="st-card tight" style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 22 }}>📢</span>
          <div style={{ flex: 1, minWidth: 220 }}>
            <b>老师刚发布：{fresh.title}</b>
            <div className="st-meta">{fresh.teacher} · 截止 {fresh.deadline} · {fresh.points.length} 个学习目标</div>
          </div>
          <button className="st-btn small" onClick={() => enterGame(fresh.planet, fresh.id)}>去完成</button>
        </section>
      )}

      <section className="st-card">
        <div className="st-today-head">
          <div>
            <div className="st-section-title">今日任务 <small>老师发布</small></div>
            <div className="st-task-title">{today.title}</div>
          </div>
          <span className="st-tag blue">进行中</span>
        </div>
        <div className="st-task-meta">
          <span>{today.teacher} · {today.className}</span>
          <span>{today.duration}</span>
          <span>截止 {today.deadline}</span>
          <span>奖励 {today.reward} 颗星星</span>
        </div>
        <div className="st-chips" style={{ marginBottom: 16 }}>
          {today.points.map((p) => <span className="st-chip" key={p}>{p}</span>)}
        </div>
        <div className="st-task-row">
          <div className="st-progress"><i style={{ width: `${today.progress}%` }} /></div>
          <span className="st-task-num">已学 {today.progress}%</span>
          <button className="st-btn" onClick={() => enterGame(today.planet, today.fromTeacher ? today.id : null)}>继续学习</button>
        </div>
      </section>

      <div className="st-grid st-g3">
        <div className="st-card tight">
          <div className="st-section-title">我的星星</div>
          <div style={{ fontSize: 26, fontWeight: 800 }}>⭐ {stars}</div>
          <p className="st-meta">连续学习 {STUDENT_PROFILE.streak} 天</p>
        </div>
        <div className="st-card tight">
          <div className="st-section-title">知识星卡</div>
          <div style={{ fontSize: 26, fontWeight: 800 }}>📖 {learned} / 16</div>
          <p className="st-meta">在 3D 星球里收集</p>
        </div>
        <div className="st-card tight">
          <div className="st-section-title">下次想去</div>
          <div style={{ fontSize: 20, fontWeight: 800 }}>
            {selectedPlanet ? PLANET_LIST.find((p) => p.key === selectedPlanet)?.station : '还没选'}
          </div>
          <button className="st-btn ghost small" style={{ marginTop: 8 }} onClick={() => enterGame()}>去星际探索</button>
        </div>
      </div>
    </>
  )
}
