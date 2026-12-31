import { useState } from 'react'
import { useTeacher } from '../store'
import { TEXTBOOK_TREE, type TextbookNode } from '../data'

const STATUS_LABEL = { good: '掌握较好', review: '需要巩固', weak: '尚未掌握' } as const

function Tree({ node, depth, selected, onSelect }: { node: TextbookNode; depth: number; selected: string; onSelect: (id: string, label: string) => void }): React.JSX.Element {
  return (
    <li>
      <button className={`depth-${depth} ${selected === node.id ? 'active' : ''}`} onClick={() => onSelect(node.id, node.label)}>
        <span>{node.label}</span>{node.page && <small>{node.page}</small>}
      </button>
      {node.children && (
        <ul className="tw-tree">
          {node.children.map((c) => <Tree key={c.id} node={c} depth={depth + 1} selected={selected} onSelect={onSelect} />)}
        </ul>
      )}
    </li>
  )
}

export function Library(): React.JSX.Element {
  const { knowledge, setKnowledgeName, librarySelection, setLibrarySelection, notify } = useTeacher()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  const [selectedLabel, setSelectedLabel] = useState('种子的萌发')

  const rows = knowledge.filter((k) => k.name.includes(query.trim()) || k.page.toLowerCase().includes(query.trim().toLowerCase()))
  const isLesson = librarySelection === 't3'

  return (
    <>
      <div className="tw-page-head">
        <div>
          <h1 className="tw-h1">教材与知识库</h1>
          <p className="tw-sub">整本教材建立索引，按课时检索知识点；每个知识点都保留教材出处。</p>
        </div>
        <button className="tw-btn secondary" onClick={() => notify('导入教材为原型演示，未接后端')}>＋ 导入教材</button>
      </div>

      <div className="tw-panel" style={{ padding: '14px 18px', display: 'flex', flexWrap: 'wrap', gap: 26 }}>
        <div><div className="tw-recog-k">当前教材</div><div className="tw-recog-v">教科版《科学》三年级上册</div></div>
        <div><div className="tw-recog-k">解析状态</div><div className="tw-recog-v"><span className="tw-tag good">已完成</span></div></div>
        <div><div className="tw-recog-k">结构索引</div><div className="tw-recog-v">2 个单元 · 4 个课时 · P1–46</div></div>
        <div><div className="tw-recog-k">知识点索引</div><div className="tw-recog-v">{knowledge.length} 个 · 已去重关联</div></div>
      </div>

      <div className="tw-section tw-split">
        <div className="tw-panel">
          <div className="tw-panel-head"><span className="tw-panel-title">教材目录树</span></div>
          <div style={{ padding: '8px 6px' }}>
            <ul className="tw-tree">
              <Tree node={TEXTBOOK_TREE} depth={0} selected={librarySelection} onSelect={(id, label) => { setLibrarySelection(id); setSelectedLabel(label) }} />
            </ul>
          </div>
          <div className="tw-note" style={{ padding: '0 14px 14px' }}>点击目录节点切换检索范围；课时页显示该课知识点索引。</div>
        </div>

        <div className="tw-panel">
          <div className="tw-panel-head">
            <div><span className="tw-panel-title">知识点结构 · {selectedLabel}</span><div className="tw-hint">可查看来源页码、修改知识点名称</div></div>
            <input className="tw-input" style={{ width: 200 }} placeholder="检索知识点 / 页码" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {!isLesson || rows.length === 0 ? (
            <div className="tw-empty">该范围暂无知识点索引{query ? '（或检索无结果）' : ''}，选择「种子的萌发」课时查看示例索引。</div>
          ) : (
            <>
              <div className="tw-kp-row head"><span>知识点</span><span>来源页码</span><span>掌握状态</span><span>关联题目</span><span>操作</span></div>
              {rows.map((k) => (
                <div className="tw-kp-row" key={k.id}>
                  {editing === k.id
                    ? <input className="tw-input" autoFocus value={draftName} onChange={(e) => setDraftName(e.target.value)} onBlur={() => { setKnowledgeName(k.id, draftName || k.name); setEditing(null); notify('已修改知识点名称（仅本地原型）') }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
                    : <span className="tw-kp-name">{k.name}</span>}
                  <span><button className="tw-link" onClick={() => notify(`教材出处：${k.source} · ${k.page}`)}>{k.page}</button></span>
                  <span><span className={`tw-tag ${k.status}`}>{STATUS_LABEL[k.status]}</span></span>
                  <span className="num">{k.questions} 道</span>
                  <span><button className="tw-link" onClick={() => { setEditing(k.id); setDraftName(k.name) }}>修改</button></span>
                </div>
              ))}
              <div className="tw-note" style={{ padding: '12px 14px' }}>示例数据 · 掌握状态来自 28 名学生近 7 天的作答记录，样本不足时会标注「样本不足」。</div>
            </>
          )}
        </div>
      </div>
    </>
  )
}
