/**
 * 模式一「摘星工坊」回归：
 *   游戏内「大人投稿」入口 → 贴摘要生成草稿 → 选示例课题 → 逐句校对（改标题）
 *   → 预览星卡 / 生成 750×1334 长图 → 投递 → 回星球整页重载
 *   → 孩子端「今日新星」变成刚投的卡、图鉴总数 +1、书架多一格、带「新投稿」标记
 *   → 0 控制台错误 / 0 失败请求
 */
import puppeteer from 'puppeteer-core'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const BASE = 'http://127.0.0.1:4173/'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

function assert(ok, label, extra = '') {
  if (!ok) throw new Error(`ASSERT FAILED: ${label} ${extra}`)
  console.log(`  ✓ ${label}`)
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--window-size=1440,900'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
const errors = [], failed = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message))
page.on('response', (r) => { if (r.status() >= 400) failed.push(r.status() + ' ' + r.url()) })
const click = (sel) => page.evaluate((s) => document.querySelector(s)?.click(), sel)

// ---- 1. 游戏右下角的「大人入口」应能切到创作页（hash 路由，不重载） ----
await page.goto(BASE + '?debug=1', { waitUntil: 'networkidle2', timeout: 60000 })
await sleep(8000)
await page.click('.p2s-onboard-go')
await sleep(900)
const createBtn = await page.evaluate(() =>
  [...document.querySelectorAll('.p2s-tools button')].some((b) => b.classList.contains('p2s-tool-create')))
assert(createBtn, '游戏右下角有显眼的「大人投稿」摘星工坊入口')
await page.evaluate(() => document.querySelector('.p2s-tools button.p2s-tool-create')?.click())
// 软渲染下 rAF 被节流到约 1 帧/秒，waitForSelector 默认轮询会假超时；改定时轮询
let samplesReady = false
for (let i = 0; i < 40; i++) {
  await sleep(500)
  if (await page.evaluate(() => !!document.querySelector('.cr-sample'))) { samplesReady = true; break }
}
assert(samplesReady, '创作页示例课题已渲染')
const workshop = await page.evaluate(() => ({
  hash: location.hash,
  title: document.querySelector('.cr-hero h1')?.innerText?.replace(/\n/g, '') ?? null,
  mode: document.querySelector('.cr-mode')?.textContent ?? null,
  samples: document.querySelectorAll('.cr-sample').length,
  notice: document.querySelector('.cr-notice')?.innerText?.includes('不是任何真实论文的原文') ?? false,
  bodyScrollable: document.body.classList.contains('cr-body'),
}))
console.log('1) 创作页:', JSON.stringify(workshop))
assert(workshop.hash.startsWith('#/create'), 'URL 切到 #/create')
assert(workshop.samples === 8, '8 个推荐课题都在')
assert(workshop.notice, '明确标注示例改写稿、不冒充真实论文')
assert(workshop.bodyScrollable, '创作页可滚动（覆盖游戏的 overflow:hidden）')
await page.screenshot({ path: 'docs/create-1-workshop.png', fullPage: false })

// ---- 2. 自己贴摘要 → 本地模板生成草稿（不上传、不需要 Key） ----
await page.evaluate(() => {
  const ta = document.querySelector('.cr-own textarea')
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
  setter.call(ta, '本研究通过风洞实验发现，气流穿过冠毛后在其上方形成稳定的分离涡环。该涡环持续提供额外升力，使沉降速度显著低于同等质量的实心颗粒。结果显示种子因此能传播到数倍远的地方。')
  ta.dispatchEvent(new Event('input', { bubbles: true }))
})
await sleep(150)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.cr-own-row button')].find((b) => b.textContent.includes('生成草稿'))
  btn?.click()
})
await sleep(400)
const generated = await page.evaluate(() => {
  const beats = [...document.querySelectorAll('.cr-three textarea')].map((t) => t.value.trim())
  return {
    beats,
    quizQ: [...document.querySelectorAll('.cr-quiz-q')].map((i) => i.value.trim()),
    quizOpts: [...document.querySelectorAll('.cr-quiz-o')].map((i) => i.value.trim()).filter(Boolean).length,
    msg: document.querySelector('.cr-msg')?.textContent ?? null,
  }
})
console.log('2) 贴摘要生成草稿:', JSON.stringify(generated))
assert(generated.beats.length === 3 && generated.beats.every((b) => b.length > 4), '三拍故事都从摘要生成出来了')
assert(generated.quizQ.filter(Boolean).length === 3 && generated.quizOpts === 9, '自动生成 3 道题 × 3 选项')

// ---- 3. 选示例课题 → 校对（改标题）→ 预览 ----
await page.evaluate(() => document.querySelector('.cr-sample')?.click())
await sleep(400)
const filled = await page.evaluate(() => ({
  title: document.querySelector('.cr-field-title input')?.value ?? '',
  beats: [...document.querySelectorAll('.cr-three textarea')].map((t) => t.value.trim()),
  quizQ: [...document.querySelectorAll('.cr-quiz-q')].map((i) => i.value.trim()),
  from: [...document.querySelectorAll('.cr-field input')].map((i) => i.value),
}))
console.log('3) 示例课题一键填充:', JSON.stringify(filled))
assert(filled.title.includes('蒲公英'), '示例课题标题填入')
assert(filled.beats.every((b) => b.length > 6), '示例稿三拍完整')
assert(filled.quizQ.filter(Boolean).length === 3, '示例稿 3 道题完整')

const NEW_TITLE = '蒲公英的小伞飞呀飞（回归测试）'
await page.evaluate((t) => {
  const input = document.querySelector('.cr-field-title input')
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  setter.call(input, t)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}, NEW_TITLE)
await sleep(200)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.cr-actions button')].find((x) => x.textContent.includes('预览这颗星'))
  b?.click()
})
await sleep(500)
const preview = await page.evaluate(() => {
  const cv = document.querySelector('.cr-poster-canvas')
  return {
    cardTitle: document.querySelector('.cr-card-head b')?.textContent ?? null,
    segs: document.querySelectorAll('.cr-card-seg').length,
    quizCount: document.querySelector('.cr-card-quiz b')?.textContent ?? null,
    narrator: document.querySelector('.cr-card-narrator')?.textContent?.trim() ?? null,
    posterW: cv?.width ?? 0, posterH: cv?.height ?? 0,
    posterBytes: cv ? cv.toDataURL('image/png').length : 0,
    msg: document.querySelector('.cr-msg')?.textContent ?? null,
  }
})
console.log('4) 预览与长图:', JSON.stringify(preview))
assert(preview.cardTitle === NEW_TITLE, '校对后的标题进入预览')
assert(preview.segs === 3, '预览里有 3 段故事')
assert(preview.posterW === 750 && preview.posterH === 1334, '长图尺寸 750×1334')
assert(preview.posterBytes > 10000, '长图确实画出了内容（非空白）')
await page.screenshot({ path: 'docs/create-2-preview.png', fullPage: false })

// ---- 4. 导出长图按钮不应报错 ----
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.cr-poster button')].find((x) => x.textContent.includes('下载 PNG'))
  b?.click()
})
await sleep(500)
assert(errors.length === 0, '导出长图后仍 0 控制台错误', errors.slice(0, 2).join(' | '))

// ---- 5. 投递 → localStorage + 故事墙 ----
await page.evaluate(() => document.querySelector('.cr-send')?.click())
await sleep(500)
const submitted = await page.evaluate(() => ({
  stored: JSON.parse(localStorage.getItem('p2s_submitted_cards_v1') || '[]'),
  wall: document.querySelectorAll('.cr-wall-card').length,
  msg: document.querySelector('.cr-msg')?.textContent ?? null,
  goBtn: !!document.querySelector('.cr-go'),
}))
console.log('5) 投递:', JSON.stringify({
  count: submitted.stored.length, id: submitted.stored[0]?.id,
  title: submitted.stored[0]?.title, wall: submitted.wall, msg: submitted.msg,
}))
assert(submitted.stored.length === 1, 'localStorage 里有 1 张投稿卡')
assert(submitted.stored[0].title === NEW_TITLE, '投稿卡带着校对后的标题')
assert(submitted.stored[0].segments.length === 3 && submitted.stored[0].quiz.length === 3, '投稿卡数据结构完整')
assert(submitted.wall === 1 && submitted.goBtn, '故事墙出现 1 张卡 + 回星球按钮')

// ---- 6. 回星球（整页重载）→ 孩子端把新卡作为今日新星 ----
await page.evaluate(() => document.querySelector('.cr-go')?.click())
// location.replace 触发整页重载；不依赖 waitForNavigation（容易和 evaluate 竞态）
await sleep(2500)
await page.waitForSelector('.p2s-onboard-go', { timeout: 30000 })
await sleep(7000)
await page.click('.p2s-onboard-go')
await sleep(1000)
const inWorld = await page.evaluate(() => ({
  url: location.href,
  today: document.querySelector('.p2s-today-text b')?.textContent ?? null,
  newTag: document.querySelector('.p2s-today-new')?.textContent ?? null,
  dex: document.querySelector('.p2s-today-dex > span')?.textContent ?? null,
  dots: document.querySelectorAll('.p2s-today-dex-dots i').length,
  onboardCreate: !!document.querySelector('.p2s-onboard-create'),
}))
console.log('6) 孩子端:', JSON.stringify(inWorld))
assert(!inWorld.url.includes('create'), 'URL 已回到游戏世界')
assert(inWorld.today === NEW_TITLE, '今日新星变成刚投递的卡')
assert(inWorld.newTag === '新投稿', '今日新星带「新投稿」标记')
assert(inWorld.dex?.includes('/11') && inWorld.dots === 11, '图鉴总数 10 → 11，圆点同步')
await page.screenshot({ path: 'docs/create-3-inworld.png', fullPage: false })

// ---- 7. 打开星卡面板，书架默认收起；点开后 11 格且新卡可玩 ----
await page.evaluate(() => document.querySelector('.p2s-today-btns .ghost')?.click())
await sleep(700)
const closedCells = await page.evaluate(() => document.querySelectorAll('.p2s-dex-cell').length)
assert(closedCells === 0, '书架默认收起')
await page.evaluate(() => document.querySelector('.p2s-dex-toggle')?.click())
await sleep(250)
const panel = await page.evaluate(() => ({
  open: !!document.querySelector('.p2s-story'),
  cells: document.querySelectorAll('.p2s-dex-cell').length,
  quizHead: document.querySelector('.p2s-story-quiz-head')?.textContent ?? null,
  opts: document.querySelectorAll('.p2s-story-opts button').length,
}))
console.log('7) 星卡面板:', JSON.stringify(panel))
assert(panel.cells === 11, '书架动态变 11 格（不再写死 10 列）')
assert(panel.opts === 3, '新卡的题目可以点')

// ---- 收尾 ----
console.log('\n控制台错误:', errors.length, errors.slice(0, 3))
console.log('失败请求:', failed.length, failed.slice(0, 3))
assert(errors.length === 0, '全程 0 控制台错误')
assert(failed.length === 0, '全程 0 失败请求')
await browser.close()
console.log('\n✅ create_check 全部通过')
