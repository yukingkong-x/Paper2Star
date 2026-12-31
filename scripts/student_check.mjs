/**
 * 学生端 5 页功能框架回归（check:student）
 *
 *   A. 方案 7.3 官方 5 页导航与页面标题一一对应，顶栏示例标签 / 学生信息 / 星星
 *   B. 明亮游戏化视觉 token；无渐变 / 玻璃拟态；桌面端无溢出
 *   C. 各页内容：星际首页、探索地图四星球、我的任务、知识图鉴、成长中心
 *   D. 框架 → 现有 3D 星际游戏 → 返回框架 的跳转闭环
 *   E. 0 控制台错误 / 0 失败请求
 */
import puppeteer from 'puppeteer-core'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const URL = 'http://127.0.0.1:4173/#/student'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
let page

function assert(ok, label, extra = '') {
  if (!ok) throw new Error(`ASSERT FAILED: ${label} ${extra}`)
  console.log(`  ✓ ${label}`)
}
async function waitText(text, timeout = 12000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    if (await page.evaluate((t) => document.body.innerText.includes(t), text)) return true
    await sleep(200)
  }
  return false
}
async function clickText(sel, text) {
  const ok = await page.evaluate((s, t) => {
    const el = [...document.querySelectorAll(s)].find((e) => (e.textContent || '').includes(t))
    if (el) { el.click(); return true }
    return false
  }, sel, text)
  assert(ok, `可点击：${text}`)
  await sleep(280)
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--window-size=1440,900'],
})
const errors = []
const failed = []
try {
  page = await browser.newPage()
  await page.setViewport({ width: 1440, height: 900 })
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('requestfailed', (r) => failed.push(r.url()))
  await page.goto(URL, { waitUntil: 'networkidle2' })
  await sleep(500)

  console.log('A. 官方 5 页导航')
  const nav = await page.$$eval('.st-tab', (els) => els.map((e) => e.textContent.trim()))
  assert(nav.length === 5, '恰好 5 个一级导航', nav.join(' / '))
  assert(nav.join('|') === '🏠星际首页|🪐探索地图|📋我的任务|📖知识图鉴|⭐成长中心', '命名与方案 7.3 一致', nav.join('|'))
  assert(await waitText('示例数据'), '顶栏常驻「示例数据」')
  assert(await waitText('小雨') && await waitText('三年级（2）班'), '顶栏保留学生信息')
  assert(await waitText('颗星星'), '顶栏显示星星数')

  const titles = ['星际首页', '探索地图', '我的任务', '知识图鉴', '成长中心']
  for (let i = 0; i < titles.length; i++) {
    await page.evaluate((idx) => document.querySelectorAll('.st-tab')[idx].click(), i)
    await sleep(220)
    const h1 = await page.$eval('.st-page-head h1', (e) => e.textContent.trim())
    assert(h1 === titles[i], `页面标题：${titles[i]}`, h1)
    await page.screenshot({ path: `docs/student-${i + 1}-${['home', 'map', 'tasks', 'dex', 'growth'][i]}.png`, fullPage: false })
  }

  console.log('B. 视觉与布局')
  const style = await page.evaluate(() => {
    const root = getComputedStyle(document.querySelector('.st-root'))
    // 只检查学生端实际渲染的元素：全局 CSS 里孩子端工具按钮带渐变 / 模糊，不算学生端
    const bad = [...document.querySelectorAll('.st-root, .st-root *')].filter((e) => {
      const s = getComputedStyle(e)
      return /gradient/.test(s.backgroundImage) || (s.backdropFilter && s.backdropFilter !== 'none')
    })
    const over = [...document.querySelectorAll('.st-main *')].filter((e) => e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0)
    return { bg: root.backgroundColor, hasGradient: bad.length > 0, hasBlur: bad.length > 0,
      docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1, overflows: over.length, bad: bad.length }
  })
  assert(style.bg === 'rgb(242, 247, 255)', '主体为明亮冷蓝 #F2F7FF', style.bg)
  assert(!style.hasGradient && !style.hasBlur, '学生端样式无渐变 / 玻璃拟态')
  assert(!style.docOverflow, '桌面端无横向溢出')
  assert(style.overflows === 0, '内容区无文字 / 元素溢出', String(style.overflows))

  console.log('C. 各页内容')
  await page.evaluate(() => document.querySelectorAll('.st-tab')[0].click())
  await sleep(220)
  assert(await waitText('进入星际探索'), '首页有明确的 3D 游戏入口')
  assert(await waitText('今日任务') && await waitText('种子的萌发'), '首页突出今日任务')
  assert((await page.$$eval('.st-chip', (e) => e.length)) >= 3, '首页展示知识点')
  await page.evaluate(() => document.querySelectorAll('.st-tab')[1].click()); await sleep(220)
  const planets = await page.$$eval('.st-planet-name', (e) => e.map((x) => x.textContent.trim()))
  assert(planets.join('|') === '糖果星球|音乐星球|知识星球|科幻基地', '探索地图沿用游戏里四颗星球', planets.join('|'))
  assert(await waitText('待解锁'), '已解锁 / 待探索状态可见')
  assert((await page.$$eval('.st-planet .st-btn', (e) => e.length)) === 4, '每颗星球都有进入 3D 世界的按钮')
  await page.evaluate(() => document.querySelectorAll('.st-tab')[2].click()); await sleep(220)
  assert((await page.$$eval('.st-task-item', (e) => e.length)) >= 3, '我的任务含 3 条内置示例（可叠加教师端发布的任务）')
  assert(await waitText('截止 今天 18:00') && await waitText('进行中'), '截止时间与状态可见')
  const starsBefore = await page.$eval('.st-star-chip', (e) => Number(e.textContent.replace(/\D/g, '')))
  await clickText('button', '标记完成')
  const starsAfter = await page.$eval('.st-star-chip', (e) => Number(e.textContent.replace(/\D/g, '')))
  assert(starsAfter > starsBefore, '标记完成后星星数联动', `${starsBefore} → ${starsAfter}`)
  await page.evaluate(() => document.querySelectorAll('.st-tab')[3].click()); await sleep(220)
  assert((await page.$$eval('.st-dex-group', (e) => e.length)) === 4, '知识图鉴按四类分组')
  assert(await waitText('小种子怎么知道往上长'), '图鉴复用 3D 游戏同一份星卡数据')
  await page.evaluate(() => document.querySelectorAll('.st-tab')[4].click()); await sleep(220)
  assert((await page.$$eval('.st-badge', (e) => e.length)) === 4, '成长中心 4 枚徽章')
  assert(await waitText('巩固路线') && await waitText('不是自适应结论'), '下一步建议明确标注示例')

  console.log('D. 框架 ↔ 3D 游戏跳转闭环')
  await page.evaluate(() => document.querySelectorAll('.st-tab')[0].click())
  await sleep(300)
  await clickText('.st-hero-btn', '进入星际探索')
  await page.waitForFunction(() => document.querySelector('.p2s-tools') !== null, { timeout: 30000 })
  assert(!page.url().includes('#/student'), '已进入现有 3D 星际游戏', page.url())
  assert(await page.$('.p2s-tool-student') !== null, '游戏内有「回到学生端」出口')
  await page.evaluate(() => document.querySelector('.p2s-tool-student').click())
  await page.waitForFunction(() => document.querySelector('.st-tab') !== null, { timeout: 12000 })
  assert(page.url().includes('#/student'), '可从游戏回到学生端框架', page.url())

  console.log('E. 控制台与请求')
  assert(errors.length === 0, '0 控制台错误', errors.slice(0, 3).join(' | '))
  assert(failed.length === 0, '0 失败请求', failed.slice(0, 3).join(' | '))
  console.log('\nSTUDENT CHECK PASSED')
} finally {
  await browser.close()
}
