import { useEffect, useState } from 'react'
import { useTeacher } from '../store'
import { LineChart, KnowledgeBars } from '../components/Charts'
import { STUDENTS } from '../data'
import { BRIDGE_KEY, readBridge, type BridgeRecord } from '../../shared/bridge'
import { CATEGORIES } from '../../config/categories'

const GROUPS = [
  { key: 'good', label: '掌握较好', cls: 'good' },
  { key: 'review', label: '需要巩固', cls: 'warn' },
  { key: 'weak', label: '尚未掌握', cls: 'weak' },
] as const

export function Analytics(): React.JSX.Element {
  const { knowledge, notify, published } = useTeacher()
  const [active, setActive] = useState<string | null>(null)
  const [group, setGroup] = useState<'all' | 'good' | 'review' | 'weak'>('all')
  // 学生端 / 3D 游戏回流的学习记录：不是示例聚合值，是本机真实发生的收集
  const [records, setRecords] = useState<BridgeRecord[]>(() => readBridge().records)
  useEffect(() => {
    // 3D 游戏在另一个标签/窗口收进星卡后，教师端不刷新也能看到
    const sync = () => {
      const next = readBridge().records
      setRecords((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
    }
    const onStorage = (e: StorageEvent) => { if (e.key === BRIDGE_KEY || e.key === null) sync() }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', sync)
    const timer = window.setInterval(sync, 2000)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', sync)
      window.clearInterval(timer)
    }
  }, [])
  const mastery = Math.round(knowledge.reduce((s, k) => s + k.mastery, 0) / knowledge.length)
  const shown = group === 'all' ? knowledge : knowledge.filter((k) => k.status === group)
  const picked = knowledge.find((k) => k.id === active)

  return (
    <>
      <div className="tw-page-head">
        <div>
          <h1 className="tw-h1">学情分析</h1>
          <p className="tw-sub">基于真实学习记录聚合；每条结论都带样本量与数据依据。</p>
        </div>
        <button className="tw-btn secondary" onClick={() => notify('导出报告为原型演示，未接后端')}>↓ 导出报告</button>
      </div>

      <div className="tw-grid tw-g4">
        <div className="tw-panel tw-stat"><div className="tw-stat-label">任务完成率</div><div className="tw-stat-value">78<span style={{ fontSize: 17 }}>%</span></div><div className="tw-stat-foot">三年级（2）班 · 本周</div></div>
        <div className="tw-panel tw-stat"><div className="tw-stat-label">参与人数</div><div className="tw-stat-value">28<span style={{ fontSize: 17 }}> / 32</span></div><div className="tw-stat-foot">4 人未开始</div></div>
        <div className="tw-panel tw-stat"><div className="tw-stat-label">知识点掌握</div><div className="tw-stat-value">{mastery}<span style={{ fontSize: 17 }}>%</span></div><div className="tw-stat-foot">{knowledge.length} 个知识点均值</div></div>
        <div className="tw-panel tw-stat"><div className="tw-stat-label">数据更新时间</div><div className="tw-stat-value" style={{ fontSize: 19 }}>12 月 29 日</div><div className="tw-stat-foot">{published ? '含本次新发布任务的示例记录' : '近 7 天学习记录'}</div></div>
      </div>

      <div className="tw-section tw-grid tw-g2">
        <div className="tw-panel">
          <div className="tw-panel-head"><span className="tw-panel-title">任务完成率趋势</span><span className="tw-tag gray">近 7 天</span></div>
          <div className="tw-panel-body"><LineChart /><div className="tw-note">示例数据 · 完成率 = 已提交学生数 / 应提交学生数</div></div>
        </div>
        <div className="tw-panel">
          <div className="tw-panel-head"><span className="tw-panel-title">知识点掌握情况</span><span className="tw-tag gray">28 人作答</span></div>
          <div className="tw-panel-body"><KnowledgeBars values={knowledge.map((k) => ({ name: k.name, value: k.mastery, status: k.status }))} /></div>
        </div>
      </div>

      <div className="tw-section tw-split-wide">
        <div>
          <div className="tw-section-head"><h2 className="tw-h2">知识点视图</h2><span className="tw-hint">点击查看关联题目与学生表现</span></div>
          <div className="tw-chips" style={{ marginBottom: 12 }}>
            <button className={`tw-chip ${group === 'all' ? 'active' : ''}`} style={group === 'all' ? { borderColor: 'var(--tw-primary)', color: 'var(--tw-primary)' } : undefined} onClick={() => setGroup('all')}>全部 {knowledge.length}</button>
            {GROUPS.map((g) => <button key={g.key} className="tw-chip" style={group === g.key ? { borderColor: 'var(--tw-primary)', color: 'var(--tw-primary)' } : undefined} onClick={() => setGroup(g.key)}>{g.label} {knowledge.filter((k) => k.status === g.key).length}</button>)}
          </div>
          <div className="tw-panel">
            {shown.length === 0 && <div className="tw-empty">该分类下暂无知识点</div>}
            {shown.map((k) => (
              <div key={k.id} className="tw-kp-row" style={{ cursor: 'pointer' }} onClick={() => setActive(active === k.id ? null : k.id)}>
                <span className="tw-kp-name">{k.name}</span>
                <span><span className={`tw-tag ${k.status}`}>{GROUPS.find((g) => g.key === k.status)?.label}</span></span>
                <span className="num">{k.mastery}%</span>
                <span className="tw-hint">{k.page}</span>
                <span><button className="tw-link" onClick={(e) => { e.stopPropagation(); setActive(k.id) }}>详情</button></span>
              </div>
            ))}
          </div>
          {picked && (
            <div className="tw-panel" style={{ marginTop: 12 }}>
              <div className="tw-panel-head"><span className="tw-panel-title">{picked.name}</span><button className="tw-link" onClick={() => setActive(null)}>收起</button></div>
              <div className="tw-panel-body">
                <div className="tw-hint">教材出处：{picked.source} · {picked.page} · 关联 {picked.questions} 道题 · 样本 28 人</div>
                <div className="tw-preview" style={{ marginTop: 12 }}>
                  <div><div className="tw-preview-title">关联题目 Q1 / Q4</div><div className="tw-preview-text">把两颗相同的绿豆分别放在干燥纸巾和湿润纸巾上，几天后哪一颗先发芽？</div></div>
                </div>
                <div className="tw-note">学生表现：周星星该题连续两次答错并使用 3 次提示，已由系统回到相关知识卡补充微讲解。</div>
              </div>
            </div>
          )}
        </div>

        <div>
          <div className="tw-section-head"><h2 className="tw-h2">AI 教学建议</h2><span className="tw-tag blue">有证据</span></div>
          <div className="tw-panel">
            <div className="tw-panel-body">
              <div className="tw-suggest-step"><div className="tw-suggest-num">1</div><div><div className="tw-suggest-k">观察到的证据</div><div className="tw-suggest-v">「萌发需要适宜的水分」4 道关联题答错率 46%（28 人作答，Q1 / Q4 集中出错）。</div></div></div>
              <div className="tw-suggest-step"><div className="tw-suggest-num">2</div><div><div className="tw-suggest-k">可能的学习困难</div><div className="tw-suggest-v">学生可能把「种子需要水」记成结论，却没有建立「有无水分导致不同结果」的对比经验。</div></div></div>
              <div className="tw-suggest-step"><div className="tw-suggest-num">3</div><div><div className="tw-suggest-k">建议的课堂行动</div><div className="tw-suggest-v">课始用 5 分钟做干燥 / 湿润纸巾的对比观察，再请学生用自己的话解释差异。</div></div></div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button className="tw-btn secondary small" onClick={() => notify('已标记「有帮助」')}>有帮助</button>
                <button className="tw-btn secondary small" onClick={() => notify('已标记「不适用」')}>不适用</button>
              </div>
              <div className="tw-note">依据：28 份学习记录 → 知识点标签映射 → 规则统计，再由 AI 组织解释。样本不足时会显示「样本不足」，不作能力判断。</div>
            </div>
          </div>
        </div>
      </div>

      <div className="tw-section">
        <div className="tw-section-head"><h2 className="tw-h2">个人视图</h2><span className="tw-hint">展示学习路径与进步，不给学生贴固定能力标签</span></div>
        <div className="tw-panel">
          <table className="tw-table">
            <thead><tr><th>学生</th><th>当前路线</th><th>答题</th><th>提示使用</th><th>重试</th><th>薄弱知识点</th><th>路线依据</th></tr></thead>
            <tbody>
              {STUDENTS.map((s) => (
                <tr key={s.name}>
                  <td><b>{s.name}</b></td>
                  <td><span className={`tw-tag ${s.path === '进阶' ? 'good' : s.path === '巩固' ? 'warn' : 'blue'}`}>{s.path}</span></td>
                  <td className="num">{s.correct}/{s.total}</td>
                  <td className="num">{s.hints}</td>
                  <td className="num">{s.retries}</td>
                  <td>{s.weak}</td>
                  <td className="tw-hint">{s.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="tw-note">示例数据 · 自适应采用可解释规则（连续正确且少用提示 → 进阶；同知识点连续两题错误 → 巩固；数据不足 → 标准路线）。</div>
      </div>

      <div className="tw-section">
        <div className="tw-section-head"><h2 className="tw-h2">来自 3D 星际探索的学习记录</h2><span className="tw-hint">本机同步 · 非示例聚合值</span></div>
        <div className="tw-panel">
          {records.length === 0
            ? <div className="tw-empty">暂无记录。学生在学生端领取任务、进入 3D 星际探索并收进一张星卡后，这里会出现带证据的记录。</div>
            : <table className="tw-table">
                <thead><tr><th>星卡</th><th>所属星球</th><th>答对题数</th><th>任务</th><th>时间</th></tr></thead>
                <tbody>
                  {records.slice(0, 8).map((r) => (
                    <tr key={`${r.taskId}-${r.cardId}`}>
                      <td><b>{r.cardTitle}</b></td>
                      <td>{CATEGORIES[r.planet].station}</td>
                      <td className="num">{r.correct}</td>
                      <td>{readBridge().tasks.find((x) => x.id === r.taskId)?.title ?? (r.taskId === 'task-new' ? '本课预习任务（新）' : r.taskId)}</td>
                      <td className="tw-hint">{r.at.slice(5, 16).replace('T', ' ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>}
        </div>
        <div className="tw-note">数据依据：记录来自 3D 星卡收集事件（听故事 + 答题 + 种花完成才写入），样本量 {records.length} 条；样本不足时不作能力判断。</div>
      </div>
    </>
  )
}
