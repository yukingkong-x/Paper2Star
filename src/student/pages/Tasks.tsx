import { useStudent } from '../store'
import { TASK_STATUS_TEXT, type TaskStatus } from '../data'
import { CATEGORIES } from '../../config/categories'

const ORDER: Record<TaskStatus, number> = { ongoing: 0, todo: 1, done: 2 }
const TAG_CLASS: Record<TaskStatus, string> = { ongoing: 'blue', todo: 'warm', done: 'good' }

export function Tasks(): React.JSX.Element {
  const { tasks, enterGame, markDone } = useStudent()
  const sorted = [...tasks].sort((a, b) => ORDER[a.status] - ORDER[b.status])

  return (
    <>
      <div className="st-page-head">
        <h1>我的任务</h1>
        <span className="st-page-sub">老师发布的任务、截止时间和完成状态（示例数据）</span>
      </div>
      <section className="st-card">
        {sorted.map((t) => (
          <div className="st-task-item" key={t.id}>
            <div className="st-task-main">
              <div className="st-task-head">
                <span className="st-task-title">{t.title}</span>
                {t.fromTeacher && <span className="st-tag blue">老师发布</span>}
                <span className={`st-tag ${TAG_CLASS[t.status]}`}>{TASK_STATUS_TEXT[t.status]}</span>
                <span className="st-tag">{CATEGORIES[t.planet].station}</span>
              </div>
              <div className="st-task-meta">
                <span>{t.teacher} · {t.className}</span>
                <span>{t.duration}</span>
                <span>截止 {t.deadline}</span>
                <span>知识点 {t.points.length} 个</span>
              </div>
              <div className="st-chips">
                {t.points.map((p) => <span className="st-chip" key={p}>{p}</span>)}
              </div>
            </div>
            <div className="st-task-actions">
              <button className="st-btn small" onClick={() => enterGame(t.planet, t.fromTeacher ? t.id : null)}>
                {t.status === 'done' ? '再看一遍' : t.status === 'ongoing' ? '继续学习' : '开始学习'}
              </button>
              {t.status !== 'done' && (
                <button className="st-btn ghost small" onClick={() => markDone(t.id)}>标记完成</button>
              )}
            </div>
          </div>
        ))}
      </section>
      <p className="st-meta">点「开始学习 / 继续学习」会进入 3D 星际探索；任务内容仍由框架展示，真正的作答在 3D 世界里完成。</p>
    </>
  )
}
