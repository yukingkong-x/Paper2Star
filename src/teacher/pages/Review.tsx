import { useState } from 'react'
import { useTeacher, type ReviewTab } from '../store'
import { CLASSROOMS } from '../data'

const TABS: { id: ReviewTab; label: string }[] = [
  { id: 'overview', label: '课程概览' },
  { id: 'explore', label: '知识探索' },
  { id: 'quiz', label: '闯关设计' },
  { id: 'expect', label: '学习预期' },
]

/** 教学目标：默认只展示文字，点击某条才切成输入框（仅视图状态，仍写回 store.setObjective）。 */
function ObjectiveList(): React.JSX.Element {
  const { objectives, setObjective, notify } = useTeacher()
  const [editing, setEditing] = useState<number | null>(null)
  return (
    <>
      <div className="tw-review-section-label">
        <span className="tw-label">教学目标（可直接编辑）</span>
        <span className="tw-hint">点击文字即可修改</span>
      </div>
      <ul className="tw-obj-list">
        {objectives.map((o, i) => (
          <li key={i}>
            {editing === i ? (
              <input
                className="tw-input tw-obj-input"
                autoFocus
                value={o}
                onChange={(e) => setObjective(i, e.target.value)}
                onBlur={() => setEditing(null)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setEditing(null) }}
              />
            ) : (
              <button className="tw-obj-text" onClick={() => setEditing(i)} title="点击编辑">
                <span className="tw-obj-num">{i + 1}</span>
                <span>{o}</span>
                <span className="tw-obj-edit">编辑</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      <button className="tw-btn secondary small" onClick={() => notify('课程概览已保存（原型本地状态）')}>保存目标</button>
    </>
  )
}

export function Review(): React.JSX.Element {
  const {
    lesson, reviewTab, setReviewTab, objectives, quiz, setQuestion, regenerate,
    knowledge, publishClass, setPublishClass, deadline, setDeadline, published, publish, studentLink,
    setPage, notify,
  } = useTeacher()

  // 状态只有一个真源：published。页头、发布区、按钮、成功提示统一读它，不再互相矛盾。
  const status = published ? '已发布' : '草稿 · 待教师审核'

  return (
    <div className="tw-review">
      {/* 去掉英文装饰小标题，也不重复顶栏的「任务预览与发布」；第一眼是课程名 + 审核状态 */}
      <div className="tw-review-head">
        <div className="tw-review-title-row">
          <h1 className="tw-h1 tw-review-title">{lesson.lesson}</h1>
          <span className={`tw-tag ${published ? 'good' : 'blue'}`}>{status}</span>
        </div>
        <p className="tw-sub tw-review-sub">
          {lesson.textbook} · {lesson.unit} · {lesson.duration}
        </p>
      </div>

      <div className="tw-panel tw-review-panel">
        <div className="tw-panel-head tw-review-panel-head" style={{ paddingBottom: 0, borderBottom: 0 }}>
          <div className="tw-tabs">
            {TABS.map((t) => <button key={t.id} className={reviewTab === t.id ? 'active' : ''} onClick={() => setReviewTab(t.id)}>{t.label}</button>)}
          </div>
          <span className="tw-hint">{lesson.lesson} · {lesson.grade}{lesson.subject}</span>
        </div>
        <div className="tw-panel-body tw-review-body" style={{ borderTop: '1px solid var(--tw-line)' }}>
          {reviewTab === 'overview' && (
            <>
              {/* 原六格信息 → 一行紧凑概览，无表格线、无独立卡片 */}
              <div className="tw-review-meta">
                {[
                  ['年级', lesson.grade], ['学科', lesson.subject],
                  ['教材版本', lesson.textbook], ['单元 / 课时', lesson.unit],
                  ['预计时长', lesson.duration], ['知识点数', `${knowledge.length} 个`],
                ].map(([k, v]) => <span key={k}><em>{k}</em>{v}</span>)}
              </div>
              <div className="tw-review-cols">
                <div>
                  <ObjectiveList />
                  <div className="tw-note">课程范围已确认：只按本次课时检索教材，不生成整本书内容。</div>
                </div>
                <div className="tw-review-aside">
                  <span className="tw-label">本次任务构成</span>
                  <p>知识点 {knowledge.length} 个 · 闯关 {quiz.length} 关 · 教学目标 {objectives.length} 条</p>
                  <p>内容均由 4 个 Agent 生成，教师可逐项修改后人工发布。</p>
                  <div className="tw-note">发布条件：确认目标与范围 → 选择班级和截止时间 → 人工点击发布。</div>
                </div>
              </div>
            </>
          )}

          {reviewTab === 'explore' && (
            <div className="tw-grid tw-g2">
              <div>
                <div className="tw-label" style={{ marginBottom: 10 }}>知识点与教材出处</div>
                {knowledge.map((k) => (
                  <div className="tw-preview" key={k.id}>
                    <div><div className="tw-preview-title">{k.name}</div><div className="tw-preview-meta">{k.source} · {k.page} · 关联 {k.questions} 道题</div></div>
                    <button className="tw-link" onClick={() => notify(`已定位教材 ${k.page}`)}>补充来源</button>
                  </div>
                ))}
              </div>
              <div>
                <div className="tw-label" style={{ marginBottom: 10 }}>星卡 / 故事 / 讲解预览</div>
                {[
                  { t: '星卡 · 小水滴的旅行', m: '对应知识点：萌发需要适宜的水分', x: '一颗种子睡着啦。小水滴钻进种皮，胚慢慢伸了个懒腰——原来发芽前，要先喝饱水。' },
                  { t: '科普故事 · 口袋里的绿豆', m: '情境导入 · 约 2 分钟', x: '小明把两颗绿豆分别放进口袋和湿纸巾里，一周后只有一颗冒出了小白芽。这是为什么呢？' },
                  { t: '微讲解 · 三个条件', m: '配套 4 张知识卡', x: '水分、空气、适宜的温度，缺一不可；对比实验每次只改变其中一个条件。' },
                ].map((p) => (
                  <div className="tw-preview" key={p.t}>
                    <div><div className="tw-preview-title">{p.t}</div><div className="tw-preview-meta">{p.m}</div><div className="tw-preview-text">{p.x}</div></div>
                    <button className="tw-link" onClick={() => notify('编辑功能为原型演示，未接后端')}>编辑</button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {reviewTab === 'quiz' && (
            <div>
              <div className="tw-section-head" style={{ marginBottom: 10 }}><span className="tw-label">关卡顺序 · {quiz.length} 关</span><span className="tw-hint">每道题都带知识点标签，用于学情分析</span></div>
              {quiz.map((q) => (
                <div className="tw-preview" key={q.id} style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <div><div className="tw-preview-title">{q.level}</div><div className="tw-preview-meta"><span className="tw-tag blue">{q.knowledge}</span> <span style={{ marginLeft: 6 }}>难度：基础</span></div></div>
                    <button className="tw-link" onClick={() => regenerate(q.id)}>重新生成本关</button>
                  </div>
                  <input className="tw-input" style={{ marginTop: 10 }} value={q.question} onChange={(e) => setQuestion(q.id, e.target.value)} />
                  <div className="tw-preview-text">选项：{q.options.join(' / ')}</div>
                  <div className="tw-preview-text">正确答案：<b>{q.options[q.answer]}</b> · 解析：{q.explanation}</div>
                </div>
              ))}
            </div>
          )}

          {reviewTab === 'expect' && (
            <div className="tw-grid tw-g2">
              <div>
                <div className="tw-label" style={{ marginBottom: 10 }}>学生完成后应能</div>
                <ul className="tw-list">{objectives.map((o) => <li key={o}>{o}</li>)}</ul>
                <div className="tw-note">发布条件：教师确认目标与范围 → 选择班级和截止时间 → 人工点击发布。</div>
              </div>
              <div className="tw-panel" style={{ padding: 16 }}>
                <div className="tw-panel-title" style={{ marginBottom: 8 }}>审核检查</div>
                {['知识点均标注教材出处', '题目答案与解析已核对', '内容适龄性检查通过', 'AI 不自动发布，需教师确认'].map((x) => (
                  <div key={x} style={{ fontSize: 13, padding: '5px 0' }}><span style={{ color: 'var(--tw-good)', fontWeight: 700, marginRight: 8 }}>✓</span>{x}</div>
                ))}
                <button className="tw-btn secondary small" style={{ marginTop: 12 }} onClick={() => notify('审核检查已完成（原型演示）')}>确认审核通过</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 班级 / 截止时间 / 发布动作收进独立的「发布设置」区 */}
      <div className="tw-panel tw-publish">
        <div className="tw-publish-head">
          <div>
            <div className="tw-publish-title">发布设置</div>
            <div className="tw-hint">{published ? '任务已发布，可在教学总览查看进度' : '发布前仍需教师确认 · 可记住上次班级选择'}</div>
          </div>
        </div>
        <div className="tw-publish-bar">
          <div className="tw-field"><span className="tw-label">发布班级</span>
            <select className="tw-select" value={publishClass} onChange={(e) => setPublishClass(e.target.value)}>
              {CLASSROOMS.map((c) => <option key={c.id} value={c.name}>{c.name}（{c.size} 人）</option>)}
            </select>
          </div>
          <div className="tw-field"><span className="tw-label">截止时间</span><input className="tw-input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></div>
          {published
            ? <span className="tw-publish-done">✓ 已发布</span>
            : <button className="tw-btn" onClick={publish}>审核并发布</button>}
        </div>
      </div>

      {/* 轻量提示，代替大面积绿色横幅 */}
      {published && (
        <div className="tw-review-notice">
          <span className="tw-review-notice-dot">✓</span>
          <span>任务已发布到 {publishClass}，学生端将收到今日任务（原型演示，未接后端）</span>
          <button className="tw-link" onClick={() => setPage('overview')}>看教学总览</button>
          <button className="tw-link" onClick={() => setPage('analytics')}>看学情分析</button>
        </div>
      )}

      {/* 学生端链接：localStorage 不跨浏览器共享，这条链接可让另一浏览器 / 设备也收到任务 */}
      {published && studentLink && (
        <div className="tw-share">
          <span className="tw-label">学生端链接</span>
          <input className="tw-input" readOnly value={studentLink} onFocus={(e) => e.currentTarget.select()} aria-label="学生端链接" />
          <button className="tw-btn small" onClick={() => {
            if (navigator.clipboard?.writeText) {
              navigator.clipboard.writeText(studentLink)
                .then(() => notify('链接已复制，发给学生打开就能收到任务'))
                .catch(() => notify('请手动选中并复制左侧链接'))
            } else notify('请手动选中并复制左侧链接')
          }}>复制链接</button>
          <span className="tw-hint">不同浏览器、无痕窗口或另一台设备打开这条链接也能收到任务；同一个浏览器里已打开的学生端会自动同步</span>
        </div>
      )}
    </div>
  )
}
