import { useTeacher } from '../store'
import { CLASSROOMS } from '../data'
import { LineChart } from '../components/Charts'

export function Overview(): React.JSX.Element {
  const { setPage, tasks, published, knowledge } = useTeacher()
  const publishedCount = tasks.filter((t) => t.status === '已发布').length
  const pending = tasks.filter((t) => t.status === '待审核').length
  const mastery = Math.round(knowledge.reduce((s, k) => s + k.mastery, 0) / knowledge.length)
  const size = CLASSROOMS.find((c) => c.name === '三年级（2）班')?.size ?? 32

  return (
    <>
      <div className="tw-page-head">
        <div>
          <h1 className="tw-h1">早上好，李老师</h1>
          <p className="tw-sub">今天有 {tasks.length} 项教学任务，{pending} 项等待审核。先看看班级情况，再开始备课。</p>
        </div>
        <button className="tw-btn" onClick={() => setPage('planning')}>＋ 开始智能备课</button>
      </div>

      <div className="tw-grid tw-g4">
        <div className="tw-panel tw-stat"><div className="tw-stat-label">本周已发布任务</div><div className="tw-stat-value">{publishedCount}</div><div className="tw-stat-foot">{published ? '含本次新发布任务' : '较上周 +1'}</div></div>
        <div className="tw-panel tw-stat"><div className="tw-stat-label">学生任务完成率</div><div className="tw-stat-value">78<span style={{ fontSize: 17 }}>%</span></div><div className="tw-stat-foot"><span className="up">↑ 6%</span> · 近 7 天</div></div>
        <div className="tw-panel tw-stat"><div className="tw-stat-label">班级知识掌握概览</div><div className="tw-stat-value">{mastery}<span style={{ fontSize: 17 }}>%</span></div><div className="tw-stat-foot">{knowledge.length} 个知识点 · {size} 名学生</div></div>
        <div className="tw-panel tw-stat"><div className="tw-stat-label">待处理任务</div><div className="tw-stat-value">{pending}</div><div className="tw-stat-foot">需教师审核后发布</div></div>
      </div>

      <div className="tw-section">
        <div className="tw-section-head"><h2 className="tw-h2">需要关注的教学问题</h2><span className="tw-hint">结论均附数据依据与样本量</span></div>
        <div className="tw-panel tw-alert">
          <div className="tw-alert-ico">!</div>
          <div>
            <div className="tw-alert-title">「萌发需要适宜的水分」答错集中</div>
            <div className="tw-alert-text">三年级（2）班在该知识点的 4 道关联题目上答错率 46%，明显高于班级平均；建议课前用一次对比观察实验补上直观经验。</div>
            <span className="tw-evidence">证据：随堂挑战 Q1 / Q4 · 28 人作答 · 更新于 12 月 29 日</span>
          </div>
          <button className="tw-btn secondary small" style={{ alignSelf: 'center', marginLeft: 'auto' }} onClick={() => setPage('analytics')}>查看学情 →</button>
        </div>
      </div>

      <div className="tw-section tw-split-wide">
        <div className="tw-panel">
          <div className="tw-panel-head"><span className="tw-panel-title">最近任务</span><button className="tw-link" onClick={() => setPage('review')}>去审核发布 →</button></div>
          <table className="tw-table">
            <thead><tr><th>课程 / 任务</th><th>年级 · 学科</th><th>班级</th><th style={{ width: 130 }}>完成进度</th><th>状态</th><th></th></tr></thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.id}>
                  <td><b>{t.title}</b><div className="tw-hint">截止 {t.deadline}</div></td>
                  <td>{t.grade} · {t.subject}</td>
                  <td>{t.classroom}</td>
                  <td><div className="tw-bar"><i style={{ width: `${t.progress}%` }} /></div><div className="tw-hint" style={{ marginTop: 4 }}>{t.progress}%</div></td>
                  <td><span className={`tw-tag ${t.status === '已发布' ? 'good' : t.status === '进行中' ? 'blue' : 'warn'}`}>{t.status}</span></td>
                  <td><button className="tw-link" onClick={() => setPage(t.status === '待审核' ? 'review' : 'analytics')}>{t.status === '待审核' ? '审核' : '查看'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="tw-panel">
          <div className="tw-panel-head"><span className="tw-panel-title">任务完成率趋势</span><span className="tw-tag gray">近 7 天</span></div>
          <div className="tw-panel-body"><LineChart /><div className="tw-note">示例数据 · 完成率按每日已提交学生数 / 应提交学生数统计</div></div>
        </div>
      </div>
    </>
  )
}
