import { AGENTS } from '../data'
import { useTeacher } from '../store'

/** 多 Agent 备课流程：作为备课页内的可展开状态条，不占一级导航 */
export function AgentFlow(): React.JSX.Element {
  const { stage, genStep, agentOpen, setAgentOpen } = useTeacher()
  const done = stage === 'generated' ? AGENTS.length : genStep
  return (
    <div className="tw-agents">
      <div className="tw-agents-head">
        <div>
          <div className="tw-panel-title">备课流程 · 4 个协作角色</div>
          <div className="tw-hint">后台实现方式，教师只需看结果与进度</div>
        </div>
        <button className="tw-btn secondary small" onClick={() => setAgentOpen(!agentOpen)}>{agentOpen ? '收起详情' : '展开详情'}</button>
      </div>
      <div className="tw-steps">
        {AGENTS.map((a, i) => {
          const cls = i < done ? 'done' : (stage === 'generating' && i === done ? 'running' : '')
          return (
            <div className={`tw-step ${cls}`} key={a.id}>
              <div className="tw-step-dot">{i < done ? '✓' : i + 1}</div>
              <div className="tw-step-name">{a.name}</div>
              <div className="tw-step-desc">{a.desc}</div>
            </div>
          )
        })}
      </div>
      {agentOpen && (
        <div className="tw-agent-log">
          {AGENTS.map((a, i) => (
            <div className="tw-agent-row" key={a.id}>
              <b>{a.name}</b><span>{a.output}</span>
              <em>{i < done ? '已完成' : (stage === 'generating' && i === done ? '执行中…' : '等待中')}</em>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
