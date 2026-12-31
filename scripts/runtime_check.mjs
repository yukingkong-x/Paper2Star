/** 无头 Chrome 真实运行验证：抓 console / pageerror / 网络失败 + 截图 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const URL = 'http://127.0.0.1:4173/'
const OUT = 'docs/runtime-check.png'

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--no-sandbox', '--disable-setuid-sandbox',
    '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--disable-gpu-sandbox',
    '--window-size=1440,900',
  ],
})
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })

const errors = []
const warns = []
const failed = []
page.on('console', (m) => {
  const t = m.type()
  if (t === 'error') errors.push(m.text())
  else if (t === 'warning') warns.push(m.text())
})
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message))
page.on('requestfailed', (r) => failed.push(`${r.url()} :: ${r.failure()?.errorText}`))

await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 })
// 等待加载完成（boot 隐藏）+ 场景渲染几帧
await new Promise((r) => setTimeout(r, 8000))

// 点「开始探索」：这一步同时是浏览器的音频解锁手势
const go = await page.$('.p2s-onboard-go')
if (go) { await go.click(); await new Promise((r) => setTimeout(r, 1200)) }

// 模拟一次键盘移动和点击导航，验证交互链路不报错
await page.keyboard.down('w')
await new Promise((r) => setTimeout(r, 700))
await page.keyboard.up('w')
await page.mouse.click(900, 520)
await new Promise((r) => setTimeout(r, 1200))

const state = await page.evaluate(() => ({
  bootHidden: (() => { const b = document.getElementById('boot'); return !b || getComputedStyle(b).display === 'none' })(),
  canvas: !!document.querySelector('canvas'),
  canvasSize: (() => { const c = document.querySelector('canvas'); return c ? [c.width, c.height] : null })(),
  loadingVisible: !!document.querySelector('.p2s-loading'),
  onboardingGone: !document.querySelector('.p2s-onboard'),
  objective: document.querySelector('.p2s-objective-text')?.innerText?.replace(/\n/g, ' ') ?? null,
  guideTip: document.querySelector('.p2s-guide-tip')?.textContent ?? null,
  debug: document.querySelector('.p2s-debug')?.textContent ?? null,
  fatal: document.querySelector('.p2s-fatal')?.textContent ?? null,
}))

// 软渲染会偶发空帧：连拍数帧，取文件最大（内容最丰富）的一张作为交付截图
let bestBuf = null
for (let i = 0; i < 6; i++) {
  const buf = await page.screenshot()
  if (!bestBuf || buf.length > bestBuf.length) bestBuf = buf
  await new Promise((r) => setTimeout(r, 550))
}
fs.writeFileSync(OUT, bestBuf)

fs.writeFileSync('docs/runtime-check.json', JSON.stringify({ state, errors, warns: warns.slice(0, 20), failed }, null, 2))

console.log('=== STATE ===')
console.log(JSON.stringify(state, null, 2))
console.log('=== ERRORS (' + errors.length + ') ===')
errors.slice(0, 30).forEach((e) => console.log('  ', e.slice(0, 300)))
console.log('=== FAILED REQUESTS (' + failed.length + ') ===')
failed.slice(0, 20).forEach((e) => console.log('  ', e))
console.log('=== WARNS (' + warns.length + ') ===')
warns.slice(0, 8).forEach((e) => console.log('  ', e.slice(0, 200)))
console.log('=== SCREENSHOT ===', OUT, fs.statSync(OUT).size, 'bytes')
await browser.close()
