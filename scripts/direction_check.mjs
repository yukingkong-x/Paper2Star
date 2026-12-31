/** 方向验证：确认 WASD 与画面方向一致（相机默认从 -Z 朝 +Z 看） */
import puppeteer from 'puppeteer-core'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const URL = process.argv[2] || 'http://localhost:4173/?debug=1'

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1440,900'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
await page.goto(URL, { waitUntil: 'networkidle2', timeout: 90000 })
await new Promise((r) => setTimeout(r, 6000))
const go = await page.$('.p2s-onboard-go')
if (go) { await go.click(); await new Promise((r) => setTimeout(r, 1200)) }

const readPos = () => page.evaluate(() => {
  const p = (window).__p2s?.position
  return p ? { x: +p.x.toFixed(2), z: +p.z.toFixed(2) } : null
})

async function probe(key, ms = 1300) {
  // 每次都回到起点，避免护栏/站点干扰
  await page.evaluate(() => (window).__p2s?.respawn?.())
  await new Promise((r) => setTimeout(r, 700))
  const before = await readPos()
  await page.keyboard.down(key)
  await new Promise((r) => setTimeout(r, ms))
  await page.keyboard.up(key)
  const after = await readPos()
  const d = before && after ? { dx: +(after.x - before.x).toFixed(2), dz: +(after.z - before.z).toFixed(2) } : null
  return { key, before, after, d }
}

const results = []
for (const k of ['w', 's', 'a', 'd']) results.push(await probe(k))
console.log('相机约定：屏幕上方=世界 +Z，屏幕右=世界 -X')
for (const r of results) console.log(`${r.key.toUpperCase()}  位移 dx=${r.d?.dx} dz=${r.d?.dz}   (${JSON.stringify(r.before)} → ${JSON.stringify(r.after)})`)

const by = Object.fromEntries(results.map(r => [r.key, r.d]))
const expect = {
  w: 'Z+ (向画面远方/前进)', s: 'Z- (向画面近处/后退)',
  a: 'X+ (屏幕左)', d: 'X- (屏幕右)',
}
const ok =
  by.w.dz > 0.5 && by.s.dz < -0.5 && by.a.dx > 0.5 && by.d.dx < -0.5
console.log('\n结论:', ok ? '✅ 四个方向全部与画面一致' : '❌ 仍有方向异常')
console.log('期望:', JSON.stringify(expect))
await browser.close()
process.exit(ok ? 0 : 1)
