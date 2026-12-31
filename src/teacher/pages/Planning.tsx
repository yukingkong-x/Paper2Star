import { useTeacher } from '../store'
import { AgentFlow } from '../components/AgentFlow'
import { SUGGESTION_TEMPLATES } from '../data'

export function Planning(): React.JSX.Element {
  const {
    stage, lesson, source, fileName, phrase, setPhrase, selectUpload, useTemplate,
    startRecognize, confirmRecognition, resetPlan, setPage, objectives, knowledge,
  } = useTeacher()

  return (
    <>
      <div className="tw-page-head">
        <div>
          <h1 className="tw-h1">AI 智能备课</h1>
          <p className="tw-sub">上传教材 / 课件，或输入一句话。年级、学科、课时与知识点由 AI 自动识别。</p>
        </div>
        {stage !== 'idle' && <button className="tw-btn secondary small" onClick={resetPlan}>清空重来</button>}
      </div>

      <div className="tw-grid tw-g2">
        <div className={`tw-entry ${source === 'upload' ? 'active' : ''}`}>
          <div className="tw-entry-title"><span className="tw-entry-ico">↥</span>上传教材 / 课件</div>
          <p className="tw-entry-desc">支持 PDF / Word / PPT / 图片（原型阶段仅演示，不真实解析）</p>
          <div className="tw-drop" onClick={() => selectUpload('教科版《科学》三年级上册 · 第一单元.pdf')} style={{ cursor: 'pointer' }}>
            {fileName ? <><b>{fileName}</b><div style={{ marginTop: 4 }}>已载入 · 点击可更换</div></> : <>拖拽文件到此处，或 <b>点击载入示例材料</b></>}
          </div>
          <div className="tw-hint">解析状态：{fileName ? '已完成 · 目录 2 个单元 / 4 个课时' : '未导入'}</div>
        </div>

        <div className={`tw-entry ${source === 'phrase' ? 'active' : ''}`}>
          <div className="tw-entry-title"><span className="tw-entry-ico">✎</span>一句话描述教学主题</div>
          <p className="tw-entry-desc">不用填表，说清楚想上什么课就行</p>
          <textarea
            className="tw-textarea"
            placeholder="例如：帮我给小学三年级设计《种子的萌发》课前预习"
            value={phrase}
            onChange={(e) => setPhrase(e.target.value)}
          />
          <div className="tw-chips">
            {SUGGESTION_TEMPLATES.slice(1).map((t) => <button className="tw-chip" key={t} onClick={() => useTemplate(t)}>{t}</button>)}
          </div>
        </div>
      </div>

      <details className="tw-details" style={{ marginTop: 16 }}>
        <summary>高级设置（AI 已给出默认值，一般无需调整）</summary>
        <div className="tw-grid tw-g3" style={{ marginTop: 12 }}>
          <div className="tw-field"><span className="tw-label">预习时长</span><div className="tw-input" style={{ background: 'var(--tw-bg)', color: 'var(--tw-muted)' }}>{lesson.duration}（AI 建议）</div></div>
          <div className="tw-field"><span className="tw-label">难度倾向</span><div className="tw-input" style={{ background: 'var(--tw-bg)', color: 'var(--tw-muted)' }}>标准 · 3—4 年级</div></div>
          <div className="tw-field"><span className="tw-label">资源偏好</span><div className="tw-input" style={{ background: 'var(--tw-bg)', color: 'var(--tw-muted)' }}>星卡 + 故事 + 4 道闯关题</div></div>
        </div>
      </details>

      {stage === 'idle' && (
        <div style={{ marginTop: 18, display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="tw-btn" onClick={startRecognize}>✧ 生成智能备课方案</button>
          <span className="tw-hint">第一步：识别教学需求，不会直接生成或发布内容</span>
        </div>
      )}
      {stage === 'recognizing' && (
        <div className="tw-section tw-panel" style={{ padding: 20 }}>
          <div className="tw-panel-title">正在识别教学需求…</div>
          <div className="tw-hint" style={{ marginTop: 6 }}>格式校验 → 结构识别 → 知识提取（示例流程）</div>
        </div>
      )}

      {stage === 'recognized' && (
        <div className="tw-section">
          <div className="tw-section-head"><h2 className="tw-h2">AI 识别结果</h2><span className="tw-hint" style={{ maxWidth: 340, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{source === 'phrase' ? `识别自「${phrase}」` : '识别自教材目录'} · 低置信度项才需要教师确认</span></div>
          <div className="tw-recog">
            {([
              ['年级', lesson.grade, '教材封面 P1'],
              ['学科', lesson.subject, '教材封面 P1'],
              ['教材版本', lesson.textbook, '版权页 / 封面'],
              ['单元 / 课时', lesson.unit, '教材目录 P2'],
              ['本次课时', lesson.lesson, '教材目录 P2 · P10–18'],
              ['预计时长', lesson.duration, 'AI 建议 · 3—4 年级 10–15 分钟'],
            ] as const).map(([k, v, from]) => (
              <div className="tw-recog-cell" key={k}>
                <div className="tw-recog-k">{k}</div><div className="tw-recog-v">{v}</div>
                <div className="tw-recog-src">来源：{source === 'upload' ? from : (k === '预计时长' ? from : '教学需求文本 · AI 推断')}</div>
              </div>
            ))}
          </div>
          <div className="tw-grid tw-g2" style={{ marginTop: 16 }}>
            <div className="tw-panel">
              <div className="tw-panel-head"><span className="tw-panel-title">教学目标（AI 建议）</span><span className="tw-tag blue">3 条</span></div>
              <div className="tw-panel-body"><ul className="tw-list">{objectives.map((o) => <li key={o}>{o}</li>)}</ul></div>
            </div>
            <div className="tw-panel">
              <div className="tw-panel-head"><span className="tw-panel-title">候选知识点</span><span className="tw-tag blue">5 个 · 本次课时</span></div>
              <div className="tw-panel-body">
                <ul className="tw-list">
                  {knowledge.map((k) => <li key={k.id}>{k.name}<span className="tw-hint"> · 教材 {k.page}</span></li>)}
                </ul>
                <div className="tw-note">整本教材已建立索引，本次只检索《{lesson.lesson}》相关内容。</div>
              </div>
            </div>
          </div>
          <div style={{ marginTop: 18, display: 'flex', alignItems: 'center', gap: 12 }}>
            <button className="tw-btn" onClick={confirmRecognition}>✓ 确认并生成课程草稿</button>
            <span className="tw-hint">生成结果为草稿，教师审核后才能发布</span>
          </div>
        </div>
      )}

      {(stage === 'generating' || stage === 'generated') && (
        <div className="tw-section">
          <div className="tw-section-head"><h2 className="tw-h2">生成进度</h2><span className="tw-hint">多 Agent 协作 · 可展开查看每一步产出</span></div>
          <AgentFlow />
          {stage === 'generated' && (
            <div className="tw-success" style={{ marginTop: 14 }}>
              <span>✓</span>
              <span>课程草稿已生成（4 张星卡 · 1 段故事 · 4 道闯关题），等待教师审核</span>
              <button className="tw-btn small" style={{ marginLeft: 'auto' }} onClick={() => setPage('review')}>去审核发布 →</button>
            </div>
          )}
        </div>
      )}
    </>
  )
}
