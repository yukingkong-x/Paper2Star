/**
 * 知识星球（Paper2Star 星卡）全流程验证 + 跑道护栏回归
 * 真实 Chrome（SwiftShader 软渲染），抓控制台错误 / 失败请求 / 关键截图。
 */
import puppeteer from 'puppeteer-core'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const URL = 'http://127.0.0.1:4173/?debug=1'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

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

await page.evaluateOnNewDocument(() => {
  const Orig = window.AudioContext
  if (Orig) window.AudioContext = class extends Orig {
    constructor(...a) { super(...a); window.__audioCtx = this }
  }
})

// 多帧截图取最清晰的一张（软渲染瞬移后 1~2 秒会有空帧）
async function bestShot(path, frames = 4, gap = 700) {
  const fs = await import('node:fs')
  let best = -1, bestPath = ''
  for (let i = 0; i < frames; i++) {
    const p = path.replace('.png', `_f${i}.png`)
    await page.screenshot({ path: p })
    const sz = fs.statSync(p).size
    if (sz > best) { best = sz; bestPath = p }
    await sleep(gap)
  }
  fs.copyFileSync(bestPath, path)
  for (let i = 0; i < frames; i++) fs.rmSync(path.replace('.png', `_f${i}.png`), { force: true })
  return best
}

await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 })
await sleep(8000)

// ---- 1. 开始 ----
await page.click('.p2s-onboard-go')
await sleep(1500)
const started = await page.evaluate(() => ({
  onboardGone: !document.querySelector('.p2s-onboard'),
  audioState: window.__audioCtx?.state ?? 'none',
  todayVisible: !!document.querySelector('.p2s-today'),
  todayTitle: document.querySelector('.p2s-today-text b')?.textContent ?? null,
  objectiveStar: (() => {
    const icons = document.querySelectorAll('.p2s-objective-badges svg')
    return icons.length ? getComputedStyle(icons[icons.length - 1]).opacity : null
  })(),
}))
console.log('1) 开始 + 今日新星入口:', JSON.stringify(started))

// ---- 2. 飞到知识星球（先点「飞过去」确认巡航启动，再中断并传送，跳过软渲染长距离飞行） ----
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.p2s-today-btns button')].find((b) => b.textContent.includes('飞过去'))
  if (btn) btn.click()
})
await sleep(600)
// 关键：传送前必须结束巡航，否则航点会继续把飞船往路上拉，站点面板永远不展开
await page.evaluate(() => {
  window.__p2s?.cruise?.cancel()
  const s = window.__p2s
  if (s?.body) s.body.setTranslation({ x: -42, y: 0.95, z: 28 }, true)
})
await sleep(4000)
const atStory = await page.evaluate(() => ({
  storyPanel: !!document.querySelector('.p2s-story'),
  title: document.querySelector('.p2s-story-title')?.textContent ?? null,
  tag: document.querySelector('.p2s-story-tag')?.textContent?.trim() ?? null,
  dots: document.querySelectorAll('.p2s-story-dots i').length,
  quizOptions: document.querySelectorAll('.p2s-story-opts button').length,
  prompt: document.querySelector('.p2s-station-prompt')?.innerText ?? null,
  feedbacks: [...document.querySelectorAll('.p2s-feedback span')].map((x) => x.textContent),
}))
const bytesStory = await bestShot('docs/story-1-arrive.png', 5, 650)
console.log('2) 抵达知识星球:', JSON.stringify(atStory), 'shot bytes:', bytesStory)

// ---- 3. 听故事：连点推进三段，验证文字/圆点变化 ----
const listenTexts = []
for (let i = 0; i < 3; i++) {
  await page.evaluate(() => document.querySelector('.p2s-story-listen')?.click())
  await sleep(700)
  listenTexts.push(await page.evaluate(() => ({
    lines: document.querySelectorAll('.p2s-story-line').length,
    current: document.querySelector('.p2s-story-line.is-current > span:last-child')?.textContent ?? null,
    lit: [...document.querySelectorAll('.p2s-story-dots i')].filter((d) => {
      const bg = getComputedStyle(d).backgroundColor
      return bg !== 'rgba(0, 0, 0, 0)' && !bg.includes('247, 239, 226')
    }).length,
    btn: document.querySelector('.p2s-story-listen')?.textContent?.trim() ?? null,
  })))
}
console.log('3) 听故事三段:', JSON.stringify(listenTexts))
if (listenTexts.some((s) => s.lines !== 3)) throw new Error('三段故事应一次全显示，不再连点三次才凑齐')
if (new Set(listenTexts.map((s) => s.current)).size !== 3) throw new Error('当前段应随听故事逐段推进')

// ---- 4. 种花 ----
const flowerBefore = await page.evaluate(() => document.querySelector('.p2s-story-count')?.textContent ?? null)
await page.evaluate(() => document.querySelector('.p2s-story-flower')?.click())
await sleep(700)
const flowerAfter = await page.evaluate(() => ({
  count: document.querySelector('.p2s-story-count')?.textContent ?? null,
  feedbacks: [...document.querySelectorAll('.p2s-feedback span')].map((x) => x.textContent),
}))
console.log('4) 种花:', flowerBefore, '->', JSON.stringify(flowerAfter))

// ---- 5. 连答题库：每张卡第 1 个选项都是正确答案，一直点到全部答完 ----
const quizQ = []
for (let i = 0; i < 6; i++) {
  const has = await page.evaluate(() => !!document.querySelector('.p2s-story-opts button'))
  if (!has) break
  quizQ.push(await page.evaluate(() => document.querySelector('.p2s-story-quiz-q')?.textContent ?? null))
  await page.evaluate(() => document.querySelector('.p2s-story-opts button')?.click())
  await sleep(500)
}
const quiz = await page.evaluate(() => ({
  head: document.querySelector('.p2s-story-quiz-head em')?.textContent ?? null,
  allDone: document.querySelector('.p2s-story-quiz-all')?.textContent?.trim() ?? null,
  feedbacks: [...document.querySelectorAll('.p2s-feedback span')].map((x) => x.textContent),
}))
console.log('5) 连答全对:', JSON.stringify({ questions: quizQ, ...quiz }))

// ---- 6. 完成闭环：第 4 颗星点亮 ----
await sleep(600)
const done = await page.evaluate(() => {
  const icons = [...document.querySelectorAll('.p2s-objective-badges svg')]
  const star = icons[icons.length - 1]
  return {
    starOpacity: star ? getComputedStyle(star).opacity : null,
    starFilled: star ? star.getAttribute('style') : null,
    badgeCount: document.querySelector('.p2s-objective-count')?.textContent ?? null,
  }
})
const bytesDone = await bestShot('docs/story-2-done.png', 4, 650)
console.log('6) 第 4 颗星点亮:', JSON.stringify(done), 'shot bytes:', bytesDone)

// ---- 7. 换星卡 ----
const titleBefore = await page.evaluate(() => document.querySelector('.p2s-story-title')?.textContent)
await page.evaluate(() => {
  const btns = document.querySelectorAll('.p2s-story-top-btns button')
  if (btns[0]) btns[0].click()
})
await sleep(700)
const titleAfter = await page.evaluate(() => document.querySelector('.p2s-story-title')?.textContent)
console.log('7) 换卡:', JSON.stringify({ before: titleBefore, after: titleAfter, changed: titleBefore !== titleAfter }))

// ---- 8. 跑道护栏回归：扔到虚空应被拉回允许区域 ----
await page.evaluate(() => {
  const s = window.__p2s
  if (s?.body) s.body.setTranslation({ x: 200, y: 0.95, z: 200 }, true)
})
await sleep(2200)
const guard = await page.evaluate(() => {
  const s = window.__p2s
  return s ? [+s.position.x.toFixed(1), +s.position.z.toFixed(1)] : null
})
console.log('8) 护栏：扔到 (200,200) 后 ->', JSON.stringify(guard))

console.log('=== 控制台错误:', errors.length)
errors.slice(0, 10).forEach((x) => console.log('   ', x.slice(0, 260)))
console.log('=== 失败请求:', failed.length)
failed.slice(0, 10).forEach((x) => console.log('   ', x))

await browser.close()
