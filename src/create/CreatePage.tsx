import { useEffect, useRef, useState } from 'react'
import { loadSubmitted, removeSubmitted, submitCard, type StarCard } from '../content'
import { hex } from '../config/palette'
import { CATEGORIES, CATEGORY_ORDER, subjectsOfCategory } from '../config/categories'
import { AudioBus } from '../audio/AudioBus'
import { tellStory, stopStoryVoice } from '../audio/StoryVoice'
import { SAMPLES, SUBJECTS, COLOR_KEYS } from './samples'
import {
  detectLLM, draftFromAbstract, emptyDraft, generateDraft, longDraftWarnings,
  makeCard, newCardId, parseQuizText, rewriteBeat, sampleToDraft, validateDraft,
  type Draft, type DraftQuiz, type SectionKey,
} from './generator'
import { drawPoster, downloadPoster } from './Poster'
import { pilotClear, pilotDownload, pilotSessionCount } from '../interaction/pilot'
import './create.css'

const EMOJIS = ['✨', '🌱', '🌙', '🪐', '🔬', '🐝', '🌊', '🍄', '⚡', '🌈', '🧊', '🦋']
const AVATARS = ['🧑‍🎓', '👩‍🔬', '👨‍🔬', '👩‍🌾', '👨‍🚀', '👩‍⚕️']

type AiMode = 'ai' | 'fallback' | null
type StoryKey = 'story1' | 'story2' | 'story3'

function goBackToWorld(): void {
  // 去掉 #/create / ?create=1 并整页重载：孩子端 content/index.ts 会重新读 localStorage 里的投稿卡
  const u = new URL(location.href)
  u.hash = ''
  u.searchParams.delete('create')
  location.replace(u.toString())
}

export default function CreatePage(): React.JSX.Element {
  const [draft, setDraft] = useState<Draft>(() => emptyDraft())
  const [picked, setPicked] = useState<string | null>(null)
  const [abstract, setAbstract] = useState('')
  const [subject, setSubject] = useState('生命科学')
  const [cards, setCards] = useState<StarCard[]>(() => loadSubmitted())
  const [preview, setPreview] = useState<StarCard | null>(null)
  const [posterCard, setPosterCard] = useState<StarCard | null>(null)
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null)
  const [listening, setListening] = useState(false)
  const [justSent, setJustSent] = useState<StarCard | null>(null)
  const [pilotCount, setPilotCount] = useState<number>(() => pilotSessionCount())
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  /** 同一份草稿始终用同一个 id：预览 / 试听 / 投递不会生成三张不同的卡 */
  const cardIdRef = useRef<string>(newCardId())

  /** 是否配置了 AI 改写代理（window.P2S_LLM_ENDPOINT） */
  const [llmConfigured] = useState<boolean>(() => detectLLM())
  /** 生成中状态条：ai=流式 / fallback=离线降级 / null=不显示 */
  const [genStatus, setGenStatus] = useState<'ai' | 'fallback' | null>(null)
  /** 完成提示条 */
  const [aiDone, setAiDone] = useState<'ai' | 'fallback' | null>(null)
  /** 只有 AI 通道成功且未降级时，才显示「换个说法」 */
  const [aiMode, setAiMode] = useState<AiMode>(null)
  /** 当前正在重写的段（只锁这一个按钮，不阻塞任何编辑/投递） */
  const [rewriting, setRewriting] = useState<StoryKey | null>(null)
  /** 逐段渲染：每个 section 首次到来时高亮闪现 */
  const [flashKey, setFlashKey] = useState<SectionKey | null>(null)
  const seenRef = useRef<Set<SectionKey>>(new Set())
  const flashTimer = useRef<number | null>(null)

  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }))
  /** 超长文本点名提示：clip() 不再硬截断，改由大人精简，内容一个字不丢 */
  const longNames = longDraftWarnings(draft)
  const patchBeat = (key: 'what' | 'how' | 'wow', v: string) =>
    setDraft((d) => (key === 'what' ? { ...d, what: v } : key === 'how' ? { ...d, how: v } : { ...d, wow: v }))
  const patchQuiz = (i: number, p: Partial<DraftQuiz>) =>
    setDraft((d) => ({ ...d, quiz: d.quiz.map((q, j) => (j === i ? { ...q, ...p } : q)) }))
  const patchOption = (i: number, k: number, v: string) =>
    setDraft((d) => ({
      ...d,
      quiz: d.quiz.map((q, j) => {
        if (j !== i) return q
        const opts = [...q.options] as [string, string, string]
        opts[k] = v
        return { ...q, options: opts }
      }),
    }))

  useEffect(() => {
    if (posterCard && canvasRef.current) drawPoster(posterCard, canvasRef.current)
  }, [posterCard])

  useEffect(() => () => {
    stopStoryVoice()
    if (flashTimer.current) window.clearTimeout(flashTimer.current)
  }, [])

  /** 打字机回调：每收到一个 section 就写入对应编辑框，并在首次到来时闪一下 */
  const onSection = (key: SectionKey, text: string) => {
    if (!seenRef.current.has(key)) {
      seenRef.current.add(key)
      setFlashKey(key)
      if (flashTimer.current) window.clearTimeout(flashTimer.current)
      flashTimer.current = window.setTimeout(() => setFlashKey(null), 1100)
    }
    if (key === 'title') patch({ title: text })
    else if (key === 'story1') patch({ what: text })
    else if (key === 'story2') patch({ how: text })
    else if (key === 'story3') patch({ wow: text })
    else {
      // quiz 的管道串在打字机中途是不完整的，等字段齐了再解析落到编辑框
      if (text.split('|').length < 4) return
      const i = Number(key.slice(-1)) - 1
      try { patchQuiz(i, parseQuizText(text)) } catch { /* 等最后一帧 */ }
    }
  }

  const resetAiUi = () => {
    setGenStatus(null)
    setAiDone(null)
    setAiMode(null)
    setRewriting(null)
    setFlashKey(null)
    seenRef.current = new Set()
  }

  const pickSample = (id: string) => {
    const s = SAMPLES.find((x) => x.id === id)
    if (!s) return
    setDraft(sampleToDraft(s))
    cardIdRef.current = newCardId()
    setPicked(id)
    setAbstract(s.abstract)
    setSubject(s.subject)
    setPreview(null)
    setMsg(null)
    resetAiUi()
    window.setTimeout(() => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
  }

  const generateFromAbstract = async () => {
    if (!abstract.trim() || abstract.trim().length < 12) {
      setMsg({ text: '先贴一段论文摘要（至少十几个字），我来拆成三拍', bad: true })
      return
    }
    const typedTitle = draft.title.trim()
    cardIdRef.current = newCardId()
    setPicked(null)
    setPreview(null)

    // ---- 通道 B：无配置，走原有本地模板逻辑，行为逐字节不变 ----
    if (!llmConfigured) {
      const gen = draftFromAbstract(subject, abstract)
      setDraft({ ...emptyDraft(), ...gen, ...(typedTitle ? { title: typedTitle } : {}) })
      resetAiUi()
      setMsg({ text: '草稿生成好了：标题先按摘要首句取了，建议改成孩子看得懂的问句；三句话和题目请逐句校对' })
      window.setTimeout(() => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
      return
    }

    // ---- 通道 A：AI 流式生成 ----
    const fromParts = draft.from.split(' · ')
    const university = (fromParts[0] ?? '').trim()
    const author = (fromParts[1] ?? '').trim()
    const subj = SUBJECTS.find((s) => s.name === subject)
    resetAiUi()
    setGenStatus('ai')
    setMsg(null)
    setDraft({
      ...emptyDraft(),
      subject: subj?.name ?? subject,
      subjectIcon: subj?.icon ?? '✨',
      emoji: draft.emoji,
      colorKey: draft.colorKey,
      avatar: draft.avatar,
      from: draft.from,
      abstract,
      ...(typedTitle ? { title: typedTitle } : {}),
    })
    window.setTimeout(() => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)

    const res = await generateDraft({ subject, abstract, university, author, onSection })
    // 收尾以完整结果为准，避免打字机最后一帧与服务端不一致
    setDraft((d) => ({
      ...d,
      ...res.draft,
      ...(typedTitle ? { title: typedTitle } : {}),
      aiAssisted: res.aiAssisted,
      fallback: res.fallback,
      starNumber: res.starNumber,
    }))
    setGenStatus(res.fallback ? 'fallback' : null)
    setAiDone(res.aiAssisted ? 'ai' : res.fallback ? 'fallback' : null)
    setAiMode(res.aiAssisted ? 'ai' : res.fallback ? 'fallback' : null)
  }

  /** ✏️ 换个说法：只带 rewrite 重新请求一段，失败时保留原文本 */
  const rewrite = async (key: StoryKey) => {
    if (aiMode !== 'ai' || rewriting) return
    const current = key === 'story1' ? draft.what : key === 'story2' ? draft.how : draft.wow
    const fromParts = draft.from.split(' · ')
    seenRef.current.delete(key)
    setRewriting(key)
    setMsg(null)
    const text = await rewriteBeat({
      section: key,
      current,
      abstract: draft.abstract || abstract,
      university: (fromParts[0] ?? '').trim(),
      author: (fromParts[1] ?? '').trim(),
      onSection,
    })
    setRewriting(null)
    if (text) {
      patchBeat(key === 'story1' ? 'what' : key === 'story2' ? 'how' : 'wow', text)
    } else {
      setMsg({ text: '这一段没能换个说法，先留着原来的句子吧（不影响继续编辑和投递）' })
    }
  }

  const buildCard = (): StarCard | null => {
    const errs = validateDraft(draft)
    if (errs.length) { setMsg({ text: `还差一点：${errs.join('、')}`, bad: true }); return null }
    return makeCard(draft, cardIdRef.current)
  }

  const doPreview = () => {
    const c = buildCard()
    if (!c) return
    setPreview(c)
    setPosterCard(c)
    setMsg(null)
  }

  const doListen = () => {
    const c = preview ?? buildCard()
    if (!c) return
    if (!preview) setPreview(c)
    AudioBus.unlock()
    if (listening) { stopStoryVoice(); setListening(false); return }
    setListening(true)
    tellStory({
      text: c.segments.map((s) => s.speech).join(' '),
      onStart: () => setListening(true),
      onEnd: () => setListening(false),
    })
  }

  const doSubmit = () => {
    const c = buildCard()
    if (!c) return
    submitCard(c)
    cardIdRef.current = newCardId()
    setCards(loadSubmitted())
    setPreview(c)
    setPosterCard(c)
    setJustSent(c)
    setMsg({ text: '投递成功！回到星球，它会成为今天的「今日新星」✦' })
  }

  const del = (id: string) => {
    removeSubmitted(id)
    setCards(loadSubmitted())
    if (posterCard?.id === id) setPosterCard(null)
    if (justSent?.id === id) setJustSent(null)
    setMsg({ text: '已从故事墙移除（孩子端刷新后不再显示）' })
  }

  const accent = hex(draft.colorKey)

  return (
    <div className="cr-root">
      <header className="cr-top">
        <div className="cr-brand"><span>✦</span> Paper2Star <i>/</i> 摘星工坊</div>
        <div className="cr-top-right">
          <span className="cr-mode">模式一 · 大学生投稿端</span>
          <button className="cr-back" onClick={goBackToWorld}>回到星球 →</button>
        </div>
      </header>

      <div className="cr-wrap">
        <section className="cr-hero">
          <h1>把论文里的小发现，<br />变成孩子能摘的一颗 <em>星</em></h1>
          <p>贴一段论文摘要，拆成三句孩子听得懂的话，配几道不打分的小问题，投递进 3D 世界。孩子第二天打开，就多一颗「今日新星」。</p>
          <div className="cr-steps">
            <span><b>01</b> 选课题 / 贴摘要</span><i>→</i>
            <span><b>02</b> 逐句校对</span><i>→</i>
            <span><b>03</b> 投递进世界</span>
          </div>
          <div className="cr-notice">
            <b>关于示例课题</b>：下面 8 个课题由本项目按真实儿童科普研究方向编写，用于演示完整流程，
            <strong>摘要文字是示例改写稿，不是任何真实论文的原文</strong>。拿到真实摘要后，直接在「自己贴摘要」里粘贴即可；
            署名也请替换成真实的学校与学长学姐信息。
          </div>
        </section>

        <div className="cr-cols">
          {/* ---------------- 左：输入与校对 ---------------- */}
          <div className="cr-left">
            <section className="cr-panel">
              <div className="cr-panel-head"><span className="cr-num">01</span><h2>挑一个课题，或贴自己的摘要</h2></div>
              <p className="cr-hint">点一张卡片，会把整张星卡草稿一键填好（含 3 段故事和 3 道小题），你可以直接改。</p>
              <div className="cr-samples">
                {SAMPLES.map((s) => (
                  <button
                    key={s.id}
                    className={`cr-sample${picked === s.id ? ' is-picked' : ''}`}
                    style={{ '--ac': hex(s.colorKey) } as React.CSSProperties}
                    onClick={() => pickSample(s.id)}
                  >
                    <span className="cr-sample-emoji">{s.emoji}</span>
                    <span className="cr-sample-title">{s.title}</span>
                    <span className="cr-sample-sub">{s.subjectIcon} {s.subject}</span>
                  </button>
                ))}
              </div>

              <div className="cr-own">
                <label>或者，粘贴一段真实的论文摘要</label>
                <textarea
                  value={abstract}
                  onChange={(e) => setAbstract(e.target.value)}
                  placeholder="例：本研究通过风洞实验发现，气流穿过冠毛后在其上方形成稳定的分离涡环……"
                  rows={3}
                />
                <div className="cr-own-row">
                  <select value={subject} onChange={(e) => setSubject(e.target.value)}>
                    {CATEGORY_ORDER.map((k) => (
                      <optgroup key={k} label={`${CATEGORIES[k].icon} ${CATEGORIES[k].station} · ${CATEGORIES[k].label}`}>
                        {subjectsOfCategory(k).map((s) => <option key={s.name} value={s.name}>{s.icon} {s.name}</option>)}
                      </optgroup>
                    ))}
                  </select>
                  <input
                    value={draft.title}
                    onChange={(e) => patch({ title: e.target.value })}
                    placeholder="给星卡起个名字（可留空自动生成）"
                  />
                  <button className="cr-primary" onClick={generateFromAbstract}>生成草稿 →</button>
                </div>
                <small>
                  {llmConfigured
                    ? '已接入 AI 改写代理：摘要会发给你配置的代理，流式逐段生成；失败自动回退本地模板。生成后请务必逐句校对。'
                    : '本地模板改写，不上传任何内容、不需要 Key；生成后请务必逐句校对。'}
                </small>
              </div>
            </section>

            <section className="cr-panel" ref={editorRef}>
              <div className="cr-panel-head"><span className="cr-num">02</span><h2>校对：给孩子看的三句话</h2></div>

              {/* AI 显性化：生成中状态条 + 完成提示条（纯 CSS 动画，不阻塞编辑） */}
              {genStatus && (
                <div className={`cr-ai-status is-${genStatus}`} role="status" aria-live="polite">
                  <span className="cr-ai-status-ico">{genStatus === 'ai' ? '🤖' : '📴'}</span>
                  <span>{genStatus === 'ai' ? 'AI 正在把论文翻译成孩子能懂的故事' : '离线模式生成'}</span>
                  {genStatus === 'ai' && <span className="cr-ai-dots"><i /><i /><i /></span>}
                </div>
              )}
              {aiDone && (
                <div className={`cr-ai-done is-${aiDone}`}>
                  {aiDone === 'ai'
                    ? '✨ 本卡由 AI 初稿生成，请人工校对后投递'
                    : '✨ 请校对离线草稿，确认无误后再投递'}
                </div>
              )}

              {longNames.length > 0 && (
                <div className="cr-long-hint" role="status">
                  ✂️ 这几句偏长，建议精简到 20 字以内再投递：{longNames.slice(0, 3).join('、')}
                  {longNames.length > 3 ? ` 等 ${longNames.length} 处` : ''}
                </div>
              )}

              <div className="cr-meta">
                <div className={`cr-field cr-field-title${flashKey === 'title' ? ' is-flash' : ''}`}>
                  <label>星卡名字</label>
                  <input value={draft.title} onChange={(e) => patch({ title: e.target.value })} placeholder="小种子怎么知道往上长" />
                </div>
                <div className="cr-field">
                  <label>学科</label>
                  <select
                    value={draft.subject}
                    onChange={(e) => {
                      const s = SUBJECTS.find((x) => x.name === e.target.value)
                      patch({ subject: e.target.value, subjectIcon: s?.icon ?? '✨' })
                    }}
                  >
                    {CATEGORY_ORDER.map((k) => (
                      <optgroup key={k} label={`${CATEGORIES[k].icon} ${CATEGORIES[k].station} · ${CATEGORIES[k].label}`}>
                        {subjectsOfCategory(k).map((s) => <option key={s.name} value={s.name}>{s.icon} {s.name}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div className="cr-field">
                  <label>星星图标</label>
                  <div className="cr-emoji-row">
                    {EMOJIS.map((e) => (
                      <button key={e} className={draft.emoji === e ? 'on' : ''} onClick={() => patch({ emoji: e })}>{e}</button>
                    ))}
                  </div>
                </div>
                <div className="cr-field">
                  <label>卡片颜色</label>
                  <div className="cr-color-row">
                    {COLOR_KEYS.map((k) => (
                      <button
                        key={k}
                        className={draft.colorKey === k ? 'on' : ''}
                        style={{ background: hex(k) }}
                        onClick={() => patch({ colorKey: k })}
                        aria-label={k}
                      />
                    ))}
                  </div>
                </div>
                <div className="cr-field">
                  <label>讲述人署名</label>
                  <input value={draft.from} onChange={(e) => patch({ from: e.target.value, demo: false })} placeholder="某某大学 · 小满学姐" />
                </div>
                <div className="cr-field">
                  <label>头像</label>
                  <div className="cr-emoji-row">
                    {AVATARS.map((a) => (
                      <button key={a} className={draft.avatar === a ? 'on' : ''} onClick={() => patch({ avatar: a })}>{a}</button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="cr-three">
                {([
                  { key: 'what' as const, sse: 'story1' as StoryKey, n: '第一拍', t: '你见过什么', icon: '👀', ph: '蒲公英的种子撑着小伞，风一吹就飘走啦' },
                  { key: 'how' as const, sse: 'story2' as StoryKey, n: '第二拍', t: '其实是因为什么', icon: '🔍', ph: '小伞上方有个看不见的空气小漩涡托着它' },
                  { key: 'wow' as const, sse: 'story3' as StoryKey, n: '第三拍', t: '所以会怎样', icon: '✨', ph: '它能比小石子多飞好几倍远，去远方安家' },
                ]).map((p) => (
                  <div className={`cr-beat${flashKey === p.sse ? ' is-flash' : ''}`} key={p.key}>
                    <div className="cr-beat-head">
                      <b>{p.n}</b><span>{p.icon} {p.t}</span>
                      {aiMode === 'ai' && (
                        <button
                          className="cr-rewrite"
                          title="让 AI 换一种说法"
                          disabled={rewriting === p.sse}
                          onClick={() => rewrite(p.sse)}
                        >
                          {rewriting === p.sse ? '✨ 换说法中' : '✏️ 换个说法'}
                        </button>
                      )}
                    </div>
                    <textarea
                      value={draft[p.key]}
                      onChange={(e) => patchBeat(p.key, e.target.value)}
                      placeholder={p.ph}
                      rows={2}
                    />
                  </div>
                ))}
              </div>

              <h3 className="cr-subhead">🤔 三道不打分的小问题 <small>每行第 1 个是正确答案，答错不惩罚</small></h3>
              <div className="cr-quiz">
                {draft.quiz.map((q, i) => (
                  <div className={`cr-quiz-row${flashKey === `quiz${i + 1}` ? ' is-flash' : ''}`} key={i}>
                    <span className="cr-quiz-n">Q{i + 1}</span>
                    <input className="cr-quiz-q" value={q.question} onChange={(e) => patchQuiz(i, { question: e.target.value })} placeholder="小问题" />
                    {q.options.map((o, k) => (
                      <input
                        key={k}
                        className={`cr-quiz-o${k === 0 ? ' right' : ''}`}
                        value={o}
                        onChange={(e) => patchOption(i, k, e.target.value)}
                        placeholder={k === 0 ? '正确答案' : `干扰项 ${k}`}
                      />
                    ))}
                  </div>
                ))}
              </div>

              {msg && <div className={`cr-msg${msg.bad ? ' bad' : ''}`}>{msg.text}</div>}

              <div className="cr-actions">
                <button className="cr-primary" onClick={doPreview}>预览这颗星 ✦</button>
                <button className="cr-ghost" onClick={doListen}>{listening ? '⏹ 停一下' : '🔊 听一遍'}</button>
                <button className="cr-ghost" onClick={() => { const c = preview ?? buildCard(); if (c) { setPosterCard(c); downloadPoster(c) } }}>⬇ 导出长图</button>
              </div>
            </section>

            <section className="cr-panel">
              <div className="cr-panel-head"><span className="cr-num">03</span><h2>故事墙 · 已投递 {cards.length} 颗星</h2></div>
              {cards.length === 0
                ? <p className="cr-empty">还没有投递过星卡。挑一个示例课题，预览后点「投递进世界」，孩子端就会多一颗今日新星。</p>
                : (
                  <div className="cr-wall">
                    {cards.map((c) => (
                      <div className="cr-wall-card" key={c.id} style={{ borderColor: hex(c.colorKey) }}>
                        <span className="cr-wall-emoji">{c.emoji}</span>
                        <div className="cr-wall-text">
                          <b>{c.title}</b>
                          <small>{c.subject} · {c.from}</small>
                          {c.demo && <i>示例改写稿</i>}
                          {c.aiAssisted && <i>AI 协助改写</i>}
                        </div>
                        <div className="cr-wall-btns">
                          <button onClick={() => setPosterCard(c)}>看长图</button>
                          <button onClick={() => downloadPoster(c)}>导出</button>
                          <button onClick={() => del(c.id)}>移除</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
            </section>
          </div>

          {/* ---------------- 右：预览 ---------------- */}
          <aside className="cr-right">
            <div className="cr-preview-sticky">
              <section className="cr-panel cr-preview">
                <div className="cr-panel-head"><span className="cr-num">✦</span><h2>孩子会看到的样子</h2></div>
                {preview ? (
                  <div className="cr-card-preview" style={{ '--ac': hex(preview.colorKey) } as React.CSSProperties}>
                    <div className="cr-card-head">
                      <span className="cr-card-emoji">{preview.emoji}</span>
                      <div><b>{preview.title}</b><small>{preview.subjectIcon} {preview.subject}</small></div>
                    </div>
                    <div className="cr-card-narrator">{preview.avatar} {preview.from} <i>正在讲给你听</i></div>
                    {preview.aiAssisted && (
                      <div className="cr-card-ai">
                        ✨ {typeof preview.starNumber === 'number' ? `第 ${preview.starNumber} 号星 · ` : ''}AI 协助改写 · 志愿者校对
                      </div>
                    )}
                    {preview.segments.map((s, i) => (
                      <div className="cr-card-seg" key={i}><span>{s.icon}</span><p>{s.text}</p></div>
                    ))}
                    <div className="cr-card-quiz">
                      <b>🤔 想一想 · 共 {preview.quiz.length} 题</b>
                      <small>{preview.quiz[0]?.question ?? ''}</small>
                    </div>
                    <div className="cr-card-foot">🌸 {preview.flowers} 朵小红花 · 大学生志愿者改写</div>
                  </div>
                ) : (
                  <div className="cr-preview-empty">
                    <span>✦</span>
                    <p>选一个课题，点「预览这颗星」<br />这里就会显示孩子端看到的样子</p>
                  </div>
                )}
                <button className="cr-send" onClick={doSubmit} style={{ background: accent }}>
                  ✦ 投递进世界
                </button>
                <p className="cr-send-note">只存在这台浏览器里（localStorage），不上传、不需登录。回到星球刷新即可看到。</p>
                {justSent && (
                  <button className="cr-go" onClick={goBackToWorld}>🚀 回到星球看看今日新星 →</button>
                )}
              </section>

              <section className="cr-panel cr-poster">
                <div className="cr-panel-head"><span className="cr-num">⬇</span><h2>分享长图预览</h2></div>
                {posterCard ? (
                  <>
                    <canvas ref={canvasRef} className="cr-poster-canvas" />
                    <button className="cr-ghost cr-block" onClick={() => downloadPoster(posterCard)}>下载 PNG（750×1334）</button>
                  </>
                ) : <p className="cr-empty">预览星卡后，这里会生成一张可分享的竖版长图。</p>}
              </section>
            </div>
          </aside>
        </div>

        <section className="cr-pilot">
          <div className="cr-pilot-txt">
            <b>试点记录</b>
            <small>本机匿名计数，不上传、不记姓名。已记录 {pilotCount} 次打开。</small>
          </div>
          <div className="cr-pilot-btns">
            <button className="cr-ghost" onClick={() => { pilotDownload(); setPilotCount(pilotSessionCount()) }}>导出试点数据 ↓</button>
            <button className="cr-pilot-clear" onClick={() => {
              if (!window.confirm('清空本机的匿名试点记录？游戏和星卡内容不受影响。')) return
              pilotClear(); setPilotCount(0)
            }}>清空</button>
          </div>
        </section>

        <footer className="cr-footer">
          <span>Paper2Star · 论文摘星计划</span>
          <span>模式一 摘星工坊（大学生端） → 模式二 星河故事墙（孩子端）</span>
          <span>{llmConfigured ? 'AI 双通道 · 零密钥 · 离线可降级' : '零后端 · 零密钥 · 离线可玩'}</span>
        </footer>
      </div>
    </div>
  )
}
