/** 线上公开链接真实运行验证：抓 console / pageerror / 网络失败 + 截图 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const URL = process.argv[2] || 'https://paper2star.app.workbuddy.host/?sharecode=7STPYW4Z7V'
const OUT = 'docs/online-check.png'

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
const failed = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message))
page.on('requestfailed', (r) => failed.push(`${r.url()} :: ${r.failure()?.errorText}`))

await page.goto(URL, { waitUntil: 'networkidle2', timeout: 90000 })
// 软渲染首屏 6-8 秒
await new Promise((r) => setTimeout(r, 10000))

const go = await page.$('.p2s-onboard-go')
if (go) { await go.click(); await new Promise((r) => setTimeout(r, 1500)) }

// 键盘移动 + 点击导航，验证交互链路
await page.keyboard.down('w')
await new Promise((r) => setTimeout(r, 700))
await page.keyboard.up('w')
await page.mouse.click(900, 520)
await new Promise((r) => setTimeout(r, 1500))

const state = await page.evaluate(() => ({
  bootHidden: (() => { const b = document.getElementById('boot'); return !b || getComputedStyle(b).display === 'none' })(),
  canvas: !!document.querySelector('canvas'),
  canvasSize: (() => { const c = document.querySelector('canvas'); return c ? [c.width, c.height] : null })(),
  onboardingGone: !document.querySelector('.p2s-onboard'),
  objective: document.querySelector('.p2s-objective-text')?.innerText?.replace(/\n/g, ' ') ?? null,
  fatal: document.querySelector('.p2s-fatal')?.textContent ?? null,
}))

let bestBuf = null
for (let i = 0; i < 6; i++) {
  const buf = await page.screenshot()
  if (!bestBuf || buf.length > bestBuf.length) bestBuf = buf
  await new Promise((r) => setTimeout(r, 550))
}
fs.writeFileSync(OUT, bestBuf)
fs.writeFileSync('docs/online-check.json', JSON.stringify({ state, errors: errors.slice(0, 30), failed: failed.slice(0, 20) }, null, 2))

console.log('=== STATE ===')
console.log(JSON.stringify(state, null, 2))
console.log('=== ERRORS (' + errors.length + ') ===')
errors.slice(0, 10).forEach((e) => console.log('  ', e.slice(0, 200)))
console.log('=== FAILED REQUESTS (' + failed.length + ') ===')
failed.slice(0, 10).forEach((e) => console.log('  ', e.slice(0, 200)))
console.log('=== SCREENSHOT ===', OUT, fs.statSync(OUT).size, 'bytes')
await browser.close()
