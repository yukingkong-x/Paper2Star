/**
 * 「点飞过去」回归：真正沿曲径飞到站，而不是直线撞护栏后原地停下
 *
 * 覆盖：启动 → 经 hub 折返的航点队列 → 手动按 W 接管中断 → 自动抵达并展开面板
 *      → 从 A 站飞 B 站（跨站折返）→ 巡航进度条 → 0 控制台错误 / 0 失败请求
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

const click = (sel) => page.evaluate((s) => document.querySelector(s)?.click(), sel)
const cruise = () => page.evaluate(() => {
  const c = window.__p2s?.cruise
  const g = window.__p2s?.game
  return {
    active: c?.active ?? null, label: c?.label ?? null,
    waypoints: c?.waypointCount ?? null, index: c?.waypointIndex ?? null,
    progress: c?.progress ?? null, final: c?.final ?? null,
    bar: !!document.querySelector('.p2s-cruise'),
    barText: document.querySelector('.p2s-cruise-top')?.innerText?.replace(/\n/g, ' ') ?? null,
    station: g?.activeStation ?? null, storyOpen: g?.storyOpen ?? null,
    pos: window.__p2s?.position ? [+window.__p2s.position.x.toFixed(1), +window.__p2s.position.z.toFixed(1)] : null,
  }
})

await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 })
await sleep(8000)
await page.click('.p2s-onboard-go')
await sleep(1200)

// ---- 1. 点「今日新星 → 飞过去」：应启动沿曲径巡航，不是直线导航 ----
await click('.p2s-today-btns button')
await sleep(700)
const started = await cruise()
console.log('1) 点「飞过去」→ 巡航启动:', JSON.stringify(started))
await page.screenshot({ path: 'docs/cruise-progress.png' })

// ---- 2. 手动按 W：必须立刻让出控制权 ----
await page.keyboard.down('w')
await sleep(450)
await page.keyboard.up('w')
const taken = await cruise()
console.log('2) 按 W 自己开 → 巡航中断:', JSON.stringify(taken))

// ---- 3. 再点一次，等它自己飞到「今日新星所属的那颗星球」（软渲染慢，最多等 45 秒） ----
const labelByKey = { candy: '糖果星球', music: '音乐星球', story: '知识星球', scifi: '科幻基地' }
const keyByLabel = Object.fromEntries(Object.entries(labelByKey).map(([k, v]) => [v, k]))
const targetLabel = await page.evaluate(() =>
  [...document.querySelectorAll('.p2s-today-btns button')]
    .find((b) => b.textContent.includes('飞过去'))?.textContent.split('→')[1]?.trim() ?? '')
const expectKey = keyByLabel[targetLabel]
console.log('3) 今日新星目标:', targetLabel, '→', expectKey)
await click('.p2s-today-btns button')
let arrived = null
for (let i = 0; i < 90; i++) {
  await sleep(500)
  const s = await cruise()
  if (!s.active && s.station === expectKey) { arrived = { ...s, waitedMs: (i + 1) * 500 }; break }
}
console.log('3) 自动抵达目标星球:', JSON.stringify(arrived))
await page.screenshot({ path: 'docs/cruise-arrive.png' })

// ---- 4. 跨站折返：点亮糖果星球 → 过场卡点「飞过去」去科幻基地 ----
await page.evaluate(() => window.__p2s?.game?.earnBadge('candy'))
await sleep(500)
const handoff = await page.evaluate(() => ({
  nextstop: document.querySelector('.p2s-nextstop-body b')?.textContent ?? null,
  sub: document.querySelector('.p2s-nextstop-body small')?.textContent ?? null,
  btn: [...document.querySelectorAll('.p2s-nextstop-btns button')].map((b) => b.textContent.trim()),
}))
await click('.p2s-nextstop-btns button')
await sleep(700)
const crossStation = await cruise()
console.log('4) 跨站折返（糖果→科幻）:', JSON.stringify({ ...handoff, ...crossStation }))

console.log('=== 控制台错误:', errors.length)
errors.slice(0, 10).forEach((x) => console.log('   ', x.slice(0, 260)))
console.log('=== 失败请求:', failed.length)
failed.slice(0, 10).forEach((x) => console.log('   ', x))

await browser.close()
