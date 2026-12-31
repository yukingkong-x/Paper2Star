/** 入口界面截图验证：本地预览服务器 → 截「开始探索」之前的引导画面 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const URL = process.argv[2] || 'http://localhost:4173/'
const OUT = process.argv[3] || 'docs/onboarding-hero.png'

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1440,900'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.goto(URL, { waitUntil: 'networkidle2', timeout: 90000 })
await new Promise((r) => setTimeout(r, 5000))
await page.screenshot({ path: OUT })
console.log('saved', OUT, fs.statSync(OUT).size, 'bytes; pageerrors:', errors.length, errors.slice(0, 3))
await browser.close()
