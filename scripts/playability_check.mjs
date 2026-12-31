/**
 * 可玩性验证：开场引导 → 点击开始 → 音频解锁 → 键盘移动 → 站点触发反馈
 * 用真实 Chrome（SwiftShader 软渲染），抓控制台错误与失败请求。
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

// 捕获 AudioContext 实例，验证它是否真的 running（v1 静音 bug 的关键证据）
await page.evaluateOnNewDocument(() => {
  const Orig = window.AudioContext
  if (Orig) {
    window.AudioContext = class extends Orig {
      constructor(...a) { super(...a); window.__audioCtx = this }
    }
  }
})

const readShip = () => page.evaluate(() => {
  const s = window.__p2s
  if (!s) return null
  return [+s.position.x.toFixed(2), +s.position.y.toFixed(2), +s.position.z.toFixed(2)]
})

await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 })
await sleep(8000)

// ---- 1. 开场引导 ----
const onboard = await page.evaluate(() => ({
  visible: !!document.querySelector('.p2s-onboard'),
  title: document.querySelector('.p2s-onboard h1')?.textContent ?? null,
  steps: document.querySelectorAll('.p2s-onboard-step').length,
  button: document.querySelector('.p2s-onboard-go')?.textContent?.trim() ?? null,
}))
await page.screenshot({ path: 'docs/check-1-onboarding.png' })
console.log('1) 开场引导:', JSON.stringify(onboard))

// ---- 2. 点「开始探索」→ 音频解锁 ----
await page.click('.p2s-onboard-go')
await sleep(1800)
const afterStart = await page.evaluate(() => ({
  onboardGone: !document.querySelector('.p2s-onboard'),
  audioState: window.__audioCtx?.state ?? 'none',
  audioTime: window.__audioCtx ? +window.__audioCtx.currentTime.toFixed(2) : null,
  objective: document.querySelector('.p2s-objective-text')?.innerText?.replace(/\n/g, ' ') ?? null,
  badgeCount: document.querySelector('.p2s-objective-count')?.textContent ?? null,
  controls: document.querySelector('.p2s-controls')?.innerText ?? null,
  audioTip: document.querySelector('.p2s-audio-tip')?.innerText ?? null,
  guideVisible: document.querySelector('.p2s-guide') ? getComputedStyle(document.querySelector('.p2s-guide')).opacity : null,
  guideTip: document.querySelector('.p2s-guide-tip')?.textContent ?? null,
}))
await page.screenshot({ path: 'docs/check-2-started.png' })
console.log('2) 开始后:', JSON.stringify(afterStart))

// ---- 3. 键盘移动 ----
const before = await readShip()
await page.keyboard.down('w')
await sleep(1700)
await page.keyboard.up('w')
const after = await readShip()
console.log('3) 按 W 坐标:', JSON.stringify(before), '->', JSON.stringify(after))

// ---- 4. 点击地面导航 ----
await page.mouse.click(730, 560)
await sleep(900)
const navMarker = await page.evaluate(() => ({
  canvas: !!document.querySelector('canvas'),
  feedbacks: [...document.querySelectorAll('.p2s-feedback span')].map((x) => x.textContent),
}))
console.log('4) 点击地面:', JSON.stringify(navMarker))
await page.screenshot({ path: 'docs/check-3-driving.png' })

// ---- 5. 传送到糖果星球，验证「到站点后明确告诉玩家点哪里」 ----
await page.evaluate(() => {
  const s = window.__p2s
  if (s?.body) s.body.setTranslation({ x: -46, y: 0.95, z: -34 }, true)
})
await sleep(2600)
const candy = await page.evaluate(() => ({
  prompt: document.querySelector('.p2s-station-prompt')?.innerText ?? null,
  objective: document.querySelector('.p2s-objective-text')?.innerText?.replace(/\n/g, ' ') ?? null,
  guideVisible: document.querySelector('.p2s-guide') ? getComputedStyle(document.querySelector('.p2s-guide')).opacity : null,
}))
await page.screenshot({ path: 'docs/check-4-candy.png' })
console.log('5) 糖果星球站内提示:', JSON.stringify(candy))

// ---- 6. 传送到科幻基地，验证靠近即触发反馈 + 徽章 ----
await page.evaluate(() => {
  const s = window.__p2s
  if (s?.body) s.body.setTranslation({ x: 48, y: 0.95, z: -28 }, true)
})
await sleep(550)
const early = await page.evaluate(() => ({
  feedbacks: [...document.querySelectorAll('.p2s-feedback span')].map((x) => x.textContent),
  badgeCount: document.querySelector('.p2s-objective-count')?.textContent ?? null,
  audioState: window.__audioCtx?.state ?? 'none',
}))
await page.screenshot({ path: 'docs/check-5-feedback.png' })
console.log('6) 科幻基地即时反馈:', JSON.stringify(early))
await sleep(1800)
const station = await page.evaluate(() => ({
  badgeCount: document.querySelector('.p2s-objective-count')?.textContent ?? null,
  objective: document.querySelector('.p2s-objective-text')?.innerText?.replace(/\n/g, ' ') ?? null,
  audioState: window.__audioCtx?.state ?? 'none',
}))
await page.screenshot({ path: 'docs/check-6-station.png' })
console.log('7) 站点状态:', JSON.stringify(station))

console.log('=== 控制台错误:', errors.length)
errors.slice(0, 10).forEach((x) => console.log('   ', x.slice(0, 260)))
console.log('=== 失败请求:', failed.length)
failed.slice(0, 10).forEach((x) => console.log('   ', x))

await browser.close()
