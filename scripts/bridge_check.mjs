/**
 * 双端数据桥回归（check:bridge）
 *
 *   A. 教师端发布 → localStorage 桥写入任务（含星球 / 学习目标 / 班级 / 截止时间）
 *   B. 学生端收到同一条任务，字段与教师端一致
 *   C. 带任务进 3D 游戏：任务条落点、一键飞到所属星球
 *   D. 星卡记录回流：学生端成长中心与教师端学情分析看到同一条记录
 *   F. 学生端链接：跨浏览器 / 跨设备也能收到任务（localStorage 不共享时的通道）
 *   F. 学生端链接：跨浏览器 / 跨设备也能收到任务（localStorage 不共享时的通道）
 *   E. 0 控制台错误 / 0 失败请求
 *
 * 注意：这是原型级本机联通（localStorage），不是后端同步。
 */
import puppeteer from 'puppeteer-core'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const BASE = 'http://127.0.0.1:4173/'
const KEY = 'p2s_bridge_v1'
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
const bridge = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), KEY)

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

  await page.goto(BASE + '#/teacher', { waitUntil: 'networkidle2' })
  await sleep(400)
  await page.evaluate((k) => localStorage.removeItem(k), KEY)
  await page.reload({ waitUntil: 'networkidle2' })
  await sleep(400)

  // A0：先打开学生端（此时桥里还没有任务），用于验证发布后「不刷新也能收到」
  const studentPage = await browser.newPage()
  await studentPage.setViewport({ width: 1440, height: 900 })
  studentPage.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  studentPage.on('pageerror', (e) => errors.push(String(e)))
  studentPage.on('requestfailed', (r) => failed.push(r.url()))
  await studentPage.goto(BASE + '#/student', { waitUntil: 'networkidle2' })
  await sleep(450)
  assert(!(await studentPage.evaluate(() => document.body.innerText)).includes('老师刚发布'), '发布前学生端无老师任务提示')

  console.log('A. 教师端发布写入数据桥')
  await clickText('.tw-nav button', '任务预览与发布')
  assert(await waitText('种子的萌发'), '审核发布页显示课程名')
  await clickText('button', '审核并发布')
  const s1 = await bridge()
  assert(s1 && s1.tasks.length === 1, '桥里出现 1 条发布任务', JSON.stringify(s1?.tasks?.length))
  const t = s1.tasks[0]
  assert(t.title.includes('种子的萌发'), '任务名与教师端一致', t.title)
  assert(t.planet === 'candy' && t.className === '三年级（2）班', '星球与班级一致', `${t.planet}/${t.className}`)
  assert(Array.isArray(t.points) && t.points.length === 3, '3 条学习目标随任务带过去', String(t.points))
  assert(typeof t.deadline === 'string' && t.deadline.length > 0, '截止时间随任务带过去', t.deadline)
  await page.screenshot({ path: 'docs/bridge-1-teacher-published.png', fullPage: false })

  console.log('A1. 已打开的学生端无需刷新，实时收到发布')
  let live = false
  try {
    await studentPage.waitForFunction(
      (title) => document.body.innerText.includes('老师刚发布') && document.body.innerText.includes(title),
      { timeout: 10000 }, t.title)
    live = true
  } catch { /* 超时即断言失败 */ }
  assert(live && studentPage.url().includes('#/student'), '教师端发布后，已打开的学生端自动出现老师任务（未刷新）')
  await studentPage.screenshot({ path: 'docs/bridge-2-live-student.png', fullPage: false })
  await studentPage.close()

  console.log('B. 学生端收到同一条任务')
  await page.goto(BASE + '#/student', { waitUntil: 'networkidle2' })
  await sleep(450)
  assert(await waitText('老师刚发布'), '星际首页提示老师新发布')
  assert(await waitText(t.title), '首页显示教师端发布的同一任务名')
  await page.evaluate(() => document.querySelectorAll('.st-tab')[2].click())
  await sleep(260)
  const items = await page.$$eval('.st-task-item', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ')))
  assert(items.some((x) => x.includes(t.title) && x.includes('老师发布')), '我的任务出现「老师发布」标记的同一任务')
  assert(items.length >= 3, '内置示例任务未被覆盖', String(items.length))
  await page.screenshot({ path: 'docs/bridge-2-student-task.png', fullPage: false })

  console.log('C. 带任务进入 3D 星际游戏')
  await page.evaluate((title) => {
    const item = [...document.querySelectorAll('.st-task-item')].find((e) => e.innerText.includes(title))
    ;[...item.querySelectorAll('button')].find((b) => /开始学习|继续学习/.test(b.textContent)).click()
  }, t.title)
  await page.waitForFunction(() => document.querySelector('.p2s-tools') !== null, { timeout: 30000 })
  // 开场卡会盖住 HUD，先进入探索再截图，任务条才看得见
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((e) => e.textContent.includes('开启知识探索'))
    if (b) b.click()
  })
  await sleep(700)
  const s2 = await bridge()
  assert(s2.activeTaskId === 'task-new', '游戏启动时带着 activeTaskId', String(s2.activeTaskId))
  assert(await waitText('老师布置'), '3D 游戏内显示老师任务条')
  const bar = await page.$eval('.p2s-teacher-task', (e) => e.innerText.replace(/\s+/g, ' '))
  assert(bar.includes(t.title) && bar.includes('糖果星球'), '任务条含任务名与目标星球', bar)
  await page.screenshot({ path: 'docs/bridge-3-game-task.png', fullPage: false })
  await clickText('.p2s-teacher-task button', '飞过去')
  assert(await waitText('出发！去 糖果星球', 6000) || await page.$('.p2s-cruise') !== null, '一键飞到任务所属星球')

  console.log('D. 学习记录回流到两端')
  // 原型验收：注入一条与游戏 checkStoryDone 同格式的记录，验证两端读取的是同一份数据
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k) || '{}')
    s.records = [{ taskId: 'task-new', cardId: 'seed', cardTitle: '小种子怎么知道往上长',
      planet: 'candy', correct: 2, at: new Date().toISOString() }, ...(s.records || [])]
    localStorage.setItem(k, JSON.stringify(s))
  }, KEY)
  await page.goto(BASE + '#/student', { waitUntil: 'networkidle2' })
  await sleep(450)
  await page.evaluate(() => document.querySelectorAll('.st-tab')[4].click())
  await sleep(260)
  assert(await waitText('来自 3D 星际探索的学习记录'), '成长中心有回流记录区')
  assert(await waitText('小种子怎么知道往上长'), '学生端看到 3D 游戏里收集的星卡')
  await page.screenshot({ path: 'docs/bridge-4-student-growth.png', fullPage: false })
  await page.goto(BASE + '#/teacher', { waitUntil: 'networkidle2' })
  await sleep(450)
  await clickText('.tw-nav button', '学情分析')
  assert(await waitText('来自 3D 星际探索的学习记录'), '学情分析有回流记录区')
  assert(await waitText('小种子怎么知道往上长'), '教师端看到同一张星卡记录')
  assert(await waitText('样本量 1 条'), '结论带样本量')
  await page.screenshot({ path: 'docs/bridge-5-teacher-analytics.png', fullPage: false })

  console.log('F. 学生端链接：跨浏览器 / 跨设备也能收到任务')
  // 重新走一次发布，拿到教师端生成的学生端链接
  await page.goto(BASE + '#/teacher', { waitUntil: 'networkidle2' })
  await sleep(450)
  await clickText('.tw-nav button', '任务预览与发布')
  await clickText('button', '审核并发布')
  const shareLink = await page.$eval('.tw-share .tw-input', (e) => e.value)
  assert(shareLink.includes('task=') && shareLink.endsWith('#/student'), '发布后生成学生端链接')
  const expectTitle = (await bridge()).tasks[0].title
  // 全新浏览器实例：等价于用户把教师端和学生端开在两个浏览器 / 无痕窗口 / 另一台设备
  const other = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--window-size=1440,900'] })
  try {
    const p2 = await other.newPage()
    await p2.setViewport({ width: 1440, height: 900 })
    await p2.goto(shareLink, { waitUntil: 'networkidle2' })
    await sleep(600)
    const got = await p2.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), KEY)
    assert(got?.tasks?.[0]?.title === expectTitle, '另一个浏览器打开链接后收到同一条任务', got?.tasks?.[0]?.title ?? 'null')
    const text = await p2.evaluate(() => document.body.innerText)
    assert(text.includes('老师刚发布'), '首页出现老师刚发布横幅')
    assert((await p2.$eval('.st-task-title', (e) => e.textContent)) === expectTitle, '今日任务切换成老师发布的任务')
    assert(!(await p2.evaluate(() => new URLSearchParams(location.search).has('task'))), '导入后清理 URL 参数')
    await p2.screenshot({ path: 'docs/bridge-6-link-student.png', fullPage: false })
  } finally { await other.close() }

  console.log('E. 控制台与请求')
  assert(errors.length === 0, '0 控制台错误', errors.slice(0, 3).join(' | '))
  assert(failed.length === 0, '0 失败请求', failed.slice(0, 3).join(' | '))
  console.log('\nBRIDGE CHECK PASSED')
} finally {
  await browser.close()
}
