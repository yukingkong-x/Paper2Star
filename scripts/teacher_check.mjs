/**
 * 教师端首轮 5 页可点击 UI 原型回归（check:teacher）
 *
 *   A. 5 个一级导航与 5 个页面标题一一对应，顶栏标注「示例数据」
 *   B. 视觉方向：深蓝侧栏 / 浅灰主体 / 无渐变与玻璃拟态
 *   C. 假数据串起完整备课链：上传 → 识别 → 4 Agent 生成 → 审核 → 发布 → 总览/学情联动
 *   D. 审核页四个标签页、知识点可编辑、图表与教学建议可读
 *   F. 一句话输入命中关键词 → 识别结果 / 目标 / 知识点 / 审核页 / 发布任务名整套切换
 *   E. 0 控制台错误 / 0 失败请求
 */
import puppeteer from 'puppeteer-core'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const URL = 'http://127.0.0.1:4173/#/teacher'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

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
  await sleep(250)
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--window-size=1440,900'],
})
let page
try {
  page = await browser.newPage()
  await page.setViewport({ width: 1440, height: 900 })
  const errors = [], failed = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message))
  page.on('response', (r) => { if (r.status() >= 400) failed.push(r.status() + ' ' + r.url()) })

  await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 })
  await sleep(700)

  // ---- A. 导航与页面 ----
  const navs = await page.$$eval('.tw-nav button', (els) => els.map((e) => e.textContent.trim()))
  assert(JSON.stringify(navs) === JSON.stringify(['教学总览', 'AI 智能备课', '教材与知识库', '任务预览与发布', '学情分析']), '5 个一级导航', navs.join('|'))
  assert(await page.$eval('.tw-sample', (e) => e.textContent.includes('示例数据')), '顶栏标注示例数据')
  assert(await page.$eval('.tw-top-title', (e) => e.textContent.includes('教学总览')), '顶栏显示当前页面标题')

  const expectTitles = [
    ['教学总览', '早上好，李老师', 'docs/teacher-1-overview.png'],
    ['AI 智能备课', 'AI 智能备课', 'docs/teacher-2-planning.png'],
    ['教材与知识库', '教材与知识库', 'docs/teacher-3-library.png'],
    ['任务预览与发布', '任务预览与发布', 'docs/teacher-4-review.png'],
    ['学情分析', '学情分析', 'docs/teacher-5-analytics.png'],
  ]
  for (const [nav, title, shot] of expectTitles) {
    await clickText('.tw-nav button', nav)
    assert(await waitText(title, 4000), `页面可切换：${nav}`)
    await page.screenshot({ path: shot, fullPage: false })
  }

  // ---- B. 视觉方向：深蓝侧栏、无渐变/玻璃拟态 ----
  const style = await page.evaluate(() => {
    const side = getComputedStyle(document.querySelector('.tw-side'))
    const root = getComputedStyle(document.querySelector('.tw-root'))
    const bad = [...document.querySelectorAll('.tw-root *')].filter((el) => {
      const s = getComputedStyle(el)
      return s.backgroundImage !== 'none' || (s.backdropFilter && s.backdropFilter !== 'none')
    })
    return { nav: side.backgroundColor, bg: root.backgroundColor, bad: bad.map((e) => String(e.className)).slice(0, 5) }
  })
  assert(style.nav === 'rgb(15, 27, 51)', '侧栏为深墨蓝 #0F1B33', style.nav)
  assert(style.bg === 'rgb(245, 246, 248)', '主体为中性冷灰 #F5F6F8', style.bg)
  assert(style.bad.length === 0, '教师端无渐变 / 玻璃拟态', style.bad.join('|'))

  // ---- C. 完整备课链 ----
  await clickText('.tw-nav button', 'AI 智能备课')
  await clickText('.tw-drop', '点击载入示例材料')
  assert(await waitText('教科版《科学》三年级上册'), '上传入口载入示例材料')
  await clickText('button', '✧ 生成智能备课方案')
  assert(await waitText('AI 识别结果', 6000), '第一步：AI 识别结果出现')
  assert(await waitText('候选知识点'), '识别结果含候选知识点与来源')
  await page.screenshot({ path: 'docs/teacher-6-recognition.png', fullPage: false })
  await clickText('button', '✓ 确认并生成课程草稿')
  assert(await waitText('备课流程 · 4 个协作角色'), '第二步：多 Agent 备课流程条出现')
  assert(await waitText('课程草稿已生成', 9000), '4 个 Agent 依次执行完毕')
  await page.screenshot({ path: 'docs/teacher-7-agents.png', fullPage: false })
  await clickText('button', '去审核发布')
  assert(await waitText('任务预览与发布'), '第三步：进入审核发布页')

  // ---- D0. 第二轮精简：层级 / 无溢出 / 按钮状态 ----
  const ui = await page.evaluate(() => {
    const overflow = [...document.querySelectorAll('.tw-review *')]
      .filter((e) => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2)
      .map((e) => String(e.className)).slice(0, 5)
    const btn = [...document.querySelectorAll('.tw-publish-bar .tw-btn')].find((b) => b.textContent.includes('审核并发布'))
    return {
      course: document.querySelector('.tw-review-title')?.textContent?.trim() ?? null,
      eyebrow: document.querySelectorAll('.tw-review .tw-eyebrow').length,
      h1: document.querySelectorAll('.tw-body h1').length,
      meta: document.querySelectorAll('.tw-review-meta > span').length,
      recog: document.querySelectorAll('.tw-review .tw-recog').length,
      objText: document.querySelectorAll('.tw-obj-text').length,
      objInput: document.querySelectorAll('.tw-obj-input').length,
      publishHead: !!document.querySelector('.tw-publish-head'),
      status: document.querySelector('.tw-review-title-row .tw-tag')?.textContent?.trim() ?? null,
      statusTags: document.querySelectorAll('.tw-review .tw-tag').length,
      crumb: document.querySelector('.tw-top-crumb')?.textContent?.trim() ?? null,
      btnDisabled: btn ? btn.disabled : null,
      btnBg: btn ? getComputedStyle(btn).backgroundColor : null,
      greenBanner: document.querySelectorAll('.tw-success').length,
      docOverflow: document.documentElement.scrollWidth - window.innerWidth,
      overflow,
    }
  })
  console.log('D0) 精简核对:', JSON.stringify(ui))
  assert(ui.course === '种子的萌发', '第一眼是课程名称', ui.course)
  assert(ui.eyebrow === 0 && ui.h1 === 1, '英文装饰小标题已删、正文不与顶栏重复主标题')
  assert(ui.meta === 6 && ui.recog === 0, '六格信息改为紧凑概览', JSON.stringify(ui))
  assert(ui.objText === 3 && ui.objInput === 0, '教学目标默认文字、点击再编辑')
  assert(ui.publishHead && ui.status === '草稿 · 待教师审核', '独立发布设置区 + 统一审核状态')
  assert(ui.statusTags === 1 && !ui.crumb, '状态标签只有一处、顶栏不再重复「审核和发布」', JSON.stringify(ui))
  assert(ui.btnDisabled === false && ui.btnBg === 'rgb(43, 74, 139)', '发布按钮启用且为品牌强调色')
  assert(ui.greenBanner === 0 && ui.docOverflow <= 0 && ui.overflow.length === 0, '桌面端无绿色横幅 / 无文字溢出', JSON.stringify(ui.overflow))

  // ---- D. 审核页四标签 ----
  for (const [tab, text] of [['知识探索', '星卡 / 故事 / 讲解预览'], ['闯关设计', '关卡顺序'], ['学习预期', '学生完成后应能'], ['课程概览', '教学目标（可直接编辑）']]) {
    await clickText('.tw-tabs button', tab)
    assert(await waitText(text, 4000), `标签页：${tab}`)
  }
  const qBefore = await page.$eval('.tw-tabs button.active', (e) => e.textContent.trim())
  await clickText('.tw-tabs button', '闯关设计')
  const edited = await page.evaluate(() => {
    const i = document.querySelector('.tw-preview .tw-input')
    if (!i) return false
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(i, i.value + '（教师已修改）')
    i.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })
  assert(edited, '闯关题目可编辑（原型本地状态）')
  assert(qBefore === '课程概览', '标签页切换状态正确')

  await clickText('button', '审核并发布')
  assert(await waitText('任务已发布到'), '发布成功提示出现')
  const after = await page.evaluate(() => ({
    status: document.querySelector('.tw-review-title-row .tw-tag')?.textContent?.trim() ?? null,
    publishHint: document.querySelector('.tw-publish-head .tw-hint')?.textContent?.trim() ?? null,
    done: !!document.querySelector('.tw-publish-done'),
    publishBtn: document.querySelectorAll('.tw-publish-bar .tw-btn').length,
    greenBanner: document.querySelectorAll('.tw-success').length,
    noticeLinks: document.querySelectorAll('.tw-review-notice .tw-link').length,
    contradictory: /草稿|待审核|待教师审核/.test(document.querySelector('.tw-review')?.innerText ?? ''),
    docOverflow: document.documentElement.scrollWidth - window.innerWidth,
  }))
  console.log('D1) 发布后状态:', JSON.stringify(after))
  assert(after.status === '已发布' && after.publishHint.includes('任务已发布'), '页头状态与发布区文案一致')
  assert(after.done && after.publishBtn === 0 && !after.contradictory, '按钮按真实状态切换、无矛盾状态')
  assert(after.greenBanner === 0 && after.noticeLinks === 2, '轻量提示保留两个跳转、无大面积绿色横幅')
  assert(after.docOverflow <= 0, '发布后桌面端无横向溢出')
  await page.screenshot({ path: 'docs/teacher-8-published.png', fullPage: false })

  // ---- 联动：总览 / 学情 ----
  await clickText('.tw-nav button', '教学总览')
  assert(await waitText('本周已发布任务'), '回到教学总览')
  const publishedCount = await page.$eval('.tw-grid.tw-g4 .tw-stat-value', (e) => e.textContent.trim())
  assert(publishedCount === '2', '发布后总览已发布任务数联动 +1', publishedCount)
  assert(await page.$eval('.tw-table tbody', (e) => e.textContent.includes('（新）')), '最近任务出现新发布任务')
  await page.screenshot({ path: 'docs/teacher-9-after-publish.png', fullPage: false })
  await clickText('.tw-nav button', '学情分析')
  assert(await waitText('AI 教学建议') && await waitText('个人视图'), '学情分析含建议与个人视图')
  assert((await page.$$('.tw-chart')).length >= 1, 'SVG 图表已渲染')

  // ---- 知识库可编辑 ----
  await clickText('.tw-nav button', '教材与知识库')
  assert(await waitText('知识点结构'), '知识库页面可读')
  assert((await page.$$('.tw-kp-row')).length >= 5, '知识点索引行可见')
  await clickText('.tw-tree button', '水的三态变化')
  assert(await waitText('该范围暂无知识点索引'), '切换课时显示空状态而非错数据')

  // ---- F. 输入关键词 → 整条备课链换成对应示例课题 ----
  console.log('F. 一句话输入驱动示例课题切换')
  const p2 = await browser.newPage()
  await p2.setViewport({ width: 1440, height: 900 })
  p2.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  p2.on('pageerror', (e) => errors.push(String(e)))
  p2.on('requestfailed', (r) => failed.push(r.url()))
  await p2.goto(URL, { waitUntil: 'networkidle2' })
  await sleep(400)
  await p2.evaluate(() => [...document.querySelectorAll('.tw-nav button')].find((b) => b.textContent.includes('AI 智能备课')).click())
  await sleep(300)
  await p2.evaluate(() => {
    const ta = document.querySelector('.tw-textarea')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, '水的浮力')
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await sleep(200)
  await p2.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('生成智能备课方案')).click())
  await sleep(1400)
  const rec = await p2.evaluate(() => {
    const s = [...document.querySelectorAll('.tw-section')].find((e) => e.innerText.includes('AI 识别结果'))
    return s ? s.innerText.replace(/\s+/g, ' ') : ''
  })
  assert(rec.includes('水的浮力') && rec.includes('第二单元 · 水的变化') && !rec.includes('种子的萌发'), '识别结果整套随输入切换', rec.slice(0, 150))
  assert(rec.includes('水会向上托住放进去的物体') && rec.includes('说出物体在水里浮起来'), '教学目标与候选知识点同步切换')
  await p2.screenshot({ path: 'docs/teacher-10-water.png', fullPage: false })
  await p2.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('确认并生成课程草稿')).click())
  await sleep(3800)
  await p2.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('去审核发布')).click())
  await sleep(320)
  const course2 = await p2.$eval('.tw-review-title', (e) => e.textContent.trim())
  assert(course2 === '水的浮力', '审核发布页课程名跟着变', course2)
  await p2.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('审核并发布')).click())
  await sleep(320)
  const btitle = await p2.evaluate(() => JSON.parse(localStorage.getItem('p2s_bridge_v1') || '{}').tasks?.[0]?.title ?? '')
  assert(btitle.includes('水的浮力'), '发布到学生端的任务名跟着变', btitle)
  await p2.close()

  // ---- E. 零错误 ----
  console.log(`  · 控制台错误 ${errors.length} / 失败请求 ${failed.length}`)
  assert(errors.length === 0, '0 控制台错误', errors.join(' | '))
  assert(failed.length === 0, '0 失败请求', failed.join(' | '))
  console.log('\nTEACHER CHECK PASSED')
} finally {
  await browser.close()
}
