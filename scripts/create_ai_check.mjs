/**
 * AI 显性化双通道回归（check:create_ai）
 *
 *   A. 有 endpoint + mock SSE：流式逐段渲染 → 完整草稿 → 单段重写 → 预览 → 投递
 *      → aiAssisted=true / starNumber / 署名两处生效 → 孩子端卡面署名
 *   B. 无 endpoint：走原逻辑，输出与 scripts/create_ai_baseline.json（改动前黄金快照）逐字节一致
 *   C. 降级通道：非流式 / 非法 JSON / HTTP 500 三种都回退本地模板，📴 状态条、隐藏按钮、署名不追加
 *
 * 断言 0 控制台错误 / 0 失败请求（A 主流程）。
 */
import puppeteer from 'puppeteer-core'
import { readFileSync } from 'node:fs'
import { startMockLLM } from './mock-llm.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const BASE = 'http://127.0.0.1:4173/'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

function assert(ok, label, extra = '') {
  if (!ok) throw new Error(`ASSERT FAILED: ${label} ${extra}`)
  console.log(`  ✓ ${label}`)
}

const baseline = JSON.parse(readFileSync('scripts/create_ai_baseline.json', 'utf8'))
const AI_ABSTRACT = '本研究通过月面观测与视差计算发现，月球与地球的平均距离约为三十八万公里，远大于日常步行尺度。结果表明在短距离移动时，观测者视角变化极小，月亮在视野中的方位几乎不变。因此行人会产生月亮持续伴随自身运动的错觉。'
const pickFields = (d) => ({ title: d.title, beats: d.beats, quizQ: d.quizQ, quizOpts: d.quizOpts })
const golden = JSON.stringify(pickFields(baseline.snap))

async function setAbstract(p, text) {
  await p.evaluate((a) => {
    const ta = document.querySelector('.cr-own textarea')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, a)
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  }, text)
}
async function setFrom(p, text) {
  await p.evaluate((v) => {
    const i = document.querySelector('input[placeholder="某某大学 · 小满学姐"]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, v)
    i.dispatchEvent(new Event('input', { bubbles: true }))
  }, text)
}
async function clickGenerate(p) {
  await p.evaluate(() => {
    const b = [...document.querySelectorAll('.cr-own-row button')].find((x) => x.textContent.includes('生成草稿'))
    b?.click()
  })
}
async function clickPreview(p) {
  await p.evaluate(() => [...document.querySelectorAll('.cr-actions button')]
    .find((b) => b.textContent.includes('预览这颗星'))?.click())
}
async function readDraft(p) {
  return p.evaluate(() => ({
    title: document.querySelector('.cr-field-title input')?.value ?? '',
    beats: [...document.querySelectorAll('.cr-three textarea')].map((t) => t.value),
    quizQ: [...document.querySelectorAll('.cr-quiz-q')].map((i) => i.value),
    quizOpts: [...document.querySelectorAll('.cr-quiz-o')].map((i) => i.value),
  }))
}

const mock = await startMockLLM(0)
const endpoint = `http://127.0.0.1:${mock.port}/llm`
console.log(`mock-llm: ${endpoint}`)

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--window-size=1440,900'],
})

try {
  // ================= A. AI 通道 =================
  const page = await browser.newPage()
  await page.setViewport({ width: 1440, height: 900 })
  await page.evaluateOnNewDocument((ep) => {
    window.P2S_LLM_ENDPOINT = ep
    // 页面内逐帧记录「非空题数」的变化：外部 CDP 轮询在软渲染下往返太慢，
    // 会漏掉 quiz 逐段到达的中间态（不是功能回归，是采样精度问题）。
    window.__quizCounts = []
    const tick = () => {
      const n = [...document.querySelectorAll('.cr-quiz-q')].filter((i) => i.value).length
      if (n > 0 && window.__quizCounts[window.__quizCounts.length - 1] !== n) window.__quizCounts.push(n)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, endpoint)
  const errors = [], failed = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message))
  page.on('response', (r) => { if (r.status() >= 400) failed.push(r.status() + ' ' + r.url()) })

  await page.goto(BASE + '#/create', { waitUntil: 'networkidle2', timeout: 60000 })
  await page.waitForSelector('.cr-own textarea', { timeout: 20000 })
  const hint = await page.evaluate(() => document.querySelector('.cr-own small')?.textContent ?? '')
  assert(hint.includes('已接入 AI 改写代理'), '配置了 endpoint 时提示显性化')

  await setAbstract(page, AI_ABSTRACT)
  await setFrom(page, 'xx大学 · 小满学姐')
  await sleep(150)
  await clickGenerate(page)

  await page.waitForSelector('.cr-ai-status.is-ai', { timeout: 6000 })
  const statusText = await page.evaluate(() => document.querySelector('.cr-ai-status')?.textContent ?? '')
  assert(statusText.includes('AI 正在把论文翻译成孩子能懂的故事'), '流式生成中显示 🤖 AI 状态条')
  assert((await page.evaluate(() => document.querySelectorAll('.cr-ai-dots i').length)) === 3, '状态条有省略号循环动画')

  // 轮询快照：验证「逐段」而不是一次性全部出现
  const snaps = []
  let streamShot = false
  for (let i = 0; i < 220; i++) {
    const s = await page.evaluate(() => ({
      title: document.querySelector('.cr-field-title input')?.value ?? '',
      beats: [...document.querySelectorAll('.cr-three textarea')].map((t) => t.value),
      quizQ: [...document.querySelectorAll('.cr-quiz-q')].map((i) => i.value),
      flash: document.querySelectorAll('.is-flash').length,
      aiStatus: !!document.querySelector('.cr-ai-status.is-ai'),
      done: document.querySelector('.cr-ai-done')?.textContent ?? null,
    }))
    snaps.push(s)
    if (!streamShot && s.beats[0] && !s.beats[2]) {
      await page.screenshot({ path: 'docs/create-ai-1-stream.png', fullPage: false })
      streamShot = true
    }
    if (s.done) break
    await sleep(20)
  }
  assert(streamShot, '抓到了「第一拍已出现、第三拍还空着」的流式中间态')
  assert(snaps.some((s) => s.aiStatus), '流式过程中 AI 状态条持续可见')
  assert(snaps.some((s) => s.flash > 0), '每收到 section 有高亮闪现')
  const quizCounts = await page.evaluate(() => window.__quizCounts ?? [])
  console.log('   quiz 非空题数变化:', JSON.stringify(quizCounts))
  assert(quizCounts.includes(1) || quizCounts.includes(2), '题目也是逐段到达')

  await page.waitForSelector('.cr-ai-done.is-ai', { timeout: 6000 })
  const doneText = await page.evaluate(() => document.querySelector('.cr-ai-done')?.textContent ?? '')
  assert(doneText.includes('本卡由 AI 初稿生成，请人工校对后投递'), '完成后提示「AI 初稿 / 请人工校对」')
  assert(!(await page.$('.cr-ai-status')), '成功后生成中状态条收起')

  const d1 = await readDraft(page)
  console.log('1) 流式完整草稿:', JSON.stringify(d1))
  assert(d1.title === '月亮为什么跟着我走呀？', 'AI 标题落地')
  assert(d1.beats.length === 3 && d1.beats.every((b) => b.length > 4), 'AI 三段故事完整')
  assert(d1.quizQ.length === 3 && d1.quizOpts.length === 9, 'AI 三道题 × 三选项')
  assert(d1.quizOpts[0] === '它离得太远啦' && d1.quizOpts[2] === '都不是哦', '短形式 quiz 补齐第 3 项、正确项在第 1 位')
  assert(d1.quizOpts[3] === '变得特别大', '正确序号=2 被旋转到 options[0]（与现有 schema 一致）')

  // 请求契约
  const req0 = mock.requests.find((r) => r.body?.task === 'kid_story' && !r.body?.rewrite)
  assert(!!req0, '代理收到 kid_story 请求')
  assert(req0.body.abstract === AI_ABSTRACT, '摘要原文透传')
  assert(req0.body.meta.university === 'xx大学' && req0.body.meta.author === '小满学姐', '署名 meta 透传')
  assert(typeof req0.body.rewrite === 'undefined', '整卡生成不带 rewrite')

  const rwCount = await page.evaluate(() => document.querySelectorAll('.cr-rewrite').length)
  assert(rwCount === 3, '三段故事各有一个 ✏️ 换个说法')

  // 单段重写
  const before = d1.beats
  await page.evaluate(() => document.querySelectorAll('.cr-rewrite')[1]?.click())
  await page.waitForFunction((old) => {
    const t = document.querySelectorAll('.cr-three textarea')[1]
    return t && t.value !== old && t.value.length > 4
  }, { timeout: 8000 }, before[1])
  await sleep(250)
  const d2 = await readDraft(page)
  assert(d2.beats[1] !== before[1] && d2.beats[1].includes('换一种说法'), '单段重写替换第二段')
  assert(d2.beats[0] === before[0] && d2.beats[2] === before[2], '其余两段不变（只替换该段）')
  const rwReq = [...mock.requests].reverse().find((r) => r.body?.rewrite)
  assert(rwReq?.body.rewrite.section === 'story2', 'rewrite.section = story2')
  assert(rwReq?.body.rewrite.current === before[1], 'rewrite.current 携带该段现有文本')

  // 预览 + 长图
  await clickPreview(page)
  await sleep(500)
  const preview = await page.evaluate(() => {
    const cv = document.querySelector('.cr-poster-canvas')
    return {
      narrator: document.querySelector('.cr-card-narrator')?.textContent ?? '',
      ai: document.querySelector('.cr-card-ai')?.textContent ?? '',
      posterW: cv?.width ?? 0, posterH: cv?.height ?? 0,
      posterBytes: cv ? cv.toDataURL('image/png').length : 0,
    }
  })
  console.log('2) 预览:', JSON.stringify({ narrator: preview.narrator, ai: preview.ai }))
  assert(preview.narrator.includes('由 AI 协助改写 · 志愿者校对'), '创作页卡面署名追加 AI 说明')
  assert(preview.ai.includes('第 17 号星'), '星星编号 starNumber 展示')
  assert(preview.posterW === 750 && preview.posterH === 1334 && preview.posterBytes > 10000, '长图 750×1334 且非空白')
  await page.screenshot({ path: 'docs/create-ai-2-preview.png', fullPage: false })

  // 投递
  await page.evaluate(() => document.querySelector('.cr-send')?.click())
  await sleep(500)
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('p2s_submitted_cards_v1') || '[]'))
  console.log('3) 投递:', JSON.stringify({ count: stored.length, aiAssisted: stored[0]?.aiAssisted, starNumber: stored[0]?.starNumber, from: stored[0]?.from }))
  assert(stored.length === 1, '投递成功 1 张卡')
  const c = stored[0]
  assert(c.aiAssisted === true, '星卡 aiAssisted = true')
  assert(c.starNumber === 17, 'starNumber 写入星卡')
  assert(c.from.includes('由 AI 协助改写 · 志愿者校对'), '署名写入星卡数据')
  assert(c.quiz.length === 3 && c.quiz.every((q) => q.options[0]?.correct === true), '答题结构与现有 schema 一致（第 1 项正确）')
  const wall = await page.evaluate(() => [...document.querySelectorAll('.cr-wall-text i')].map((i) => i.textContent))
  assert(wall.some((t) => t.includes('AI 协助改写')), '故事墙标记 AI 协助')

  // 孩子端卡面署名（数据层生效，未改 / 路由渲染）
  await page.evaluate(() => document.querySelector('.cr-go')?.click())
  await sleep(2500)
  await page.waitForSelector('.p2s-onboard-go', { timeout: 30000 })
  await sleep(7000)
  await page.click('.p2s-onboard-go')
  await sleep(1000)
  await page.evaluate(() => document.querySelector('.p2s-today-btns .ghost')?.click())
  await sleep(700)
  const teller = await page.evaluate(() => document.querySelector('.p2s-story-teller b')?.textContent ?? '')
  assert(teller.includes('由 AI 协助改写 · 志愿者校对'), '孩子端卡面讲述人署名同样生效')
  await page.screenshot({ path: 'docs/create-ai-3-inworld.png', fullPage: false })

  console.log('\nA) 控制台错误:', errors.length, errors.slice(0, 3))
  console.log('A) 失败请求:', failed.length, failed.slice(0, 3))
  assert(errors.length === 0, 'AI 主流程 0 控制台错误', errors.slice(0, 2).join(' | '))
  assert(failed.length === 0, 'AI 主流程 0 失败请求', failed.slice(0, 2).join(' | '))
  await page.close()

  // ================= B. 无 endpoint → 原逻辑逐字节一致 =================
  const reqBefore = mock.requests.length
  const p2 = await browser.newPage()
  await p2.setViewport({ width: 1440, height: 900 })
  await p2.goto(BASE + '#/create', { waitUntil: 'networkidle2', timeout: 60000 })
  await p2.waitForSelector('.cr-own textarea', { timeout: 20000 })
  assert((await p2.evaluate(() => document.querySelector('.cr-own small')?.textContent ?? '')).includes('本地模板改写'), '无 endpoint 保持原提示')
  await setAbstract(p2, baseline.ABSTRACT)
  await sleep(150)
  await clickGenerate(p2)
  await sleep(600)
  const d3 = await readDraft(p2)
  assert(JSON.stringify(pickFields(d3)) === golden, '无 endpoint 输出与改动前黄金快照逐字节一致')
  const msg2 = await p2.evaluate(() => document.querySelector('.cr-msg')?.textContent ?? '')
  assert(msg2 === baseline.snap.msg, '无 endpoint 完成提示逐字节不变')
  const aiUi = await p2.evaluate(() => ({
    status: !!document.querySelector('.cr-ai-status'),
    done: !!document.querySelector('.cr-ai-done'),
    rewrite: document.querySelectorAll('.cr-rewrite').length,
  }))
  assert(!aiUi.status && !aiUi.done && aiUi.rewrite === 0, '无 endpoint 不显示任何 AI 文案与按钮')
  assert(mock.requests.length === reqBefore, '无 endpoint 不发出任何代理请求')
  await p2.close()

  // ================= C. 降级通道 =================
  const cases = [
    { name: '非流式', ep: `${endpoint}?mode=nonstream` },
    { name: '非法 JSON', ep: `${endpoint}?mode=badjson` },
    { name: 'HTTP 500', ep: `${endpoint}?mode=fail` },
  ]
  for (const [i, kase] of cases.entries()) {
    const p = await browser.newPage()
    await p.setViewport({ width: 1440, height: 900 })
    await p.evaluateOnNewDocument((ep) => { window.P2S_LLM_ENDPOINT = ep }, kase.ep)
    await p.goto(BASE + '#/create', { waitUntil: 'networkidle2', timeout: 60000 })
    await p.waitForSelector('.cr-own textarea', { timeout: 20000 })
    await setAbstract(p, baseline.ABSTRACT)
    await sleep(120)
    await clickGenerate(p)
    await p.waitForSelector('.cr-ai-status.is-fallback', { timeout: 8000 })
    await sleep(350)
    const st = await p.evaluate(() => ({
      status: document.querySelector('.cr-ai-status')?.textContent ?? '',
      done: document.querySelector('.cr-ai-done')?.textContent ?? '',
      rewrite: document.querySelectorAll('.cr-rewrite').length,
    }))
    assert(st.status.includes('离线模式生成'), `${kase.name} → 📴 离线模式生成`)
    assert(st.done.includes('请校对离线草稿'), `${kase.name} → 完成提示改为请校对离线草稿`)
    assert(st.rewrite === 0, `${kase.name} → 换个说法按钮隐藏`)
    const d = await readDraft(p)
    assert(JSON.stringify(pickFields(d)) === golden, `${kase.name} → 回退本地模板且输出与改动前一致`)
    await clickPreview(p)
    await sleep(300)
    const nar = await p.evaluate(() => document.querySelector('.cr-card-narrator')?.textContent ?? '')
    assert(!nar.includes('由 AI 协助改写'), `${kase.name} → 署名保持现状（不追加 AI 字样）`)
    if (i === 0) await p.screenshot({ path: 'docs/create-ai-4-fallback.png', fullPage: false })
    await p.close()
  }

  console.log('\n✅ create_ai_check 全部通过')
} finally {
  await browser.close()
  await mock.close()
}
