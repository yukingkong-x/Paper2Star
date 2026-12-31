/**
 * 四类知识领域回归（check:category）
 *
 *   A. 四类分布：内置 10 张卡按学科归到四颗星球 3/4/1/2
 *   B. 今日新星「飞过去」目标 = 这张卡所属的星球（原来写死 story）
 *   C. 进站后：顶部任务条/箭头焦点 = 当前星球，书架当前类别排最前，
 *      星卡自动定位到该类第一张未收集的卡（P0 单一任务焦点 bug 修复）
 *   D. 毕业证书四行 = 四类知识收集进度
 *
 * 断言 0 控制台错误 / 0 失败请求。
 */
import puppeteer from 'puppeteer-core'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const URL = 'http://127.0.0.1:4173/?debug=1'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

/** 验收基准独立一份：学科 → 星球，用来核对实现里的 SUBJECT_TO_CATEGORY 没有写错 */
const SUBJECT_TO_STATION = {
  '生命科学': 'candy', '动物行为': 'candy', '植物观察': 'candy',
  '光的秘密': 'music', '声音的秘密': 'music', '物态变化': 'music', '材料化学': 'music',
  '气体与浮力': 'story',
  '宇宙科学': 'scifi', '人工智能': 'scifi',
}
const STATION_LABEL = { candy: '糖果星球', music: '音乐星球', story: '知识星球', scifi: '科幻基地' }
const CATEGORY_LABEL = {
  candy: '会长大的东西', music: '看得见听得到的', story: '会飞会动的', scifi: '天上和人造的',
}

function assert(ok, label, extra = '') {
  if (!ok) throw new Error(`ASSERT FAILED: ${label} ${extra}`)
  console.log(`  ✓ ${label}`)
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--window-size=1440,900'],
})

try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1440, height: 900 })
  const errors = [], failed = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message))
  page.on('response', (r) => { if (r.status() >= 400) failed.push(r.status() + ' ' + r.url()) })

  await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 })
  await sleep(8000)
  await page.click('.p2s-onboard-go')
  await sleep(1000)

  // ---- A. 四类分布 ----
  const dist = await page.evaluate(() => {
    const g = window.__p2s.game
    return ['candy', 'music', 'story', 'scifi'].map((k) => ({ k, ...g.categoryProgress(k) }))
  })
  console.log('1) 四类分布:', JSON.stringify(dist))
  assert(JSON.stringify(dist.map((d) => d.total)) === '[3,4,1,2]', '内置 10 张卡分成 3/4/1/2 四类')
  assert(dist.reduce((s, d) => s + d.total, 0) === 10, '四类合计 = 全部星卡')

  // ---- B. 今日新星飞到所属星球 ----
  const today = await page.evaluate(() => ({
    id: window.__p2s.game.currentCard.id,
    subject: window.__p2s.game.currentCard.subject,
    btn: [...document.querySelectorAll('.p2s-today-btns button')]
      .find((b) => b.textContent.includes('飞过去'))?.textContent?.trim() ?? '',
  }))
  const todayCat = SUBJECT_TO_STATION[today.subject]
  assert(!!todayCat, `今日新星的学科能归类：${today.subject}`)
  assert(today.btn.includes(STATION_LABEL[todayCat]), `飞过去按钮标出目标星球：${today.btn}`)
  await page.evaluate(() => [...document.querySelectorAll('.p2s-today-btns button')]
    .find((b) => b.textContent.includes('飞过去'))?.click())
  await sleep(350)
  const cruiseKey = await page.evaluate(() => window.__p2s.cruise.key)
  console.log('2) 今日新星:', JSON.stringify({ ...today, expect: todayCat, cruiseKey }))
  assert(cruiseKey === todayCat, '点飞过去 → 巡航目标 = 该卡所属星球（不再写死 story）')

  // ---- C. 进站：焦点、书架、定位 ----
  await page.evaluate(() => {
    window.__p2s.cruise?.cancel()
    const s = window.__p2s
    if (s?.body) s.body.setTranslation({ x: -42, y: 0.95, z: 28 }, true)
  })
  // 软渲染下 rAF 会被节流到 ~1fps，轮询必须走定时器，不能挂 rAF
  await page.waitForFunction(() => window.__p2s?.game?.activeStation === 'story', { polling: 100, timeout: 45000 })
  await sleep(600)
  // 书架默认收起：第一屏不该是一整屏格子
  const shelfClosed = await page.evaluate(() => ({
    cells: document.querySelectorAll('.p2s-dex-cell').length,
    toggle: document.querySelector('.p2s-dex-toggle')?.textContent?.trim() ?? '',
  }))
  console.log('3a) 书架默认:', JSON.stringify(shelfClosed))
  assert(shelfClosed.cells === 0, '书架默认收起，不一直出现')
  assert(shelfClosed.toggle.includes('星卡书架'), '留一个显眼的翻开按钮')
  await page.click('.p2s-dex-toggle')
  await sleep(250)
  const atStation = await page.evaluate(() => {
    const g = window.__p2s.game
    return {
      focusKey: g.focusKey, focusLabel: g.focusLabel, targetKey: g.targetKey,
      objective: document.querySelector('.p2s-objective-text')?.innerText ?? '',
      panel: !!document.querySelector('.p2s-story'),
      groups: [...document.querySelectorAll('.p2s-dex-group-head span')].map((x) => x.textContent),
      cells: document.querySelectorAll('.p2s-dex-cell').length,
      prompt: document.querySelector('.p2s-station-prompt')?.innerText ?? '',
      currentId: g.currentCard.id,
    }
  })
  console.log('3) 抵达知识星球:', JSON.stringify(atStation))
  assert(atStation.focusKey === 'story' && atStation.targetKey === 'candy',
    '站内焦点 = 当前星球，徽章闭环仍指向下一枚徽章')
  assert(atStation.objective.includes('知识星球') && !atStation.objective.includes('现在去'),
    '顶部任务条讲当前星球（P0：不再误报糖果星球）')
  assert(atStation.objective.includes('会飞会动的'), '顶部显示这一类的孩子话标签')
  assert(atStation.panel, '靠近任意星球自动展开星卡面板')
  assert(atStation.groups.length === 4, '书架展开后分成 4 组')
  assert(atStation.groups[0].includes('知识星球'), '当前星球那组排最前，标题只留星球名')
  assert(atStation.groups.every((s) => !s.includes('·')), '分组标题去掉重复的类别长串')
  assert(atStation.cells === 10, '全部 10 张卡仍可点，不锁死')
  await page.screenshot({ path: 'docs/ui-shelf-open.png', fullPage: false })
  assert(atStation.prompt.includes('会飞会动的'), '进站提示写明这颗星球讲哪类知识')
  assert(atStation.currentId === 'balloon', '自动定位到该类第一张未收集的卡')

  // 选完卡自动收回书架；顺便验收字号确实放大了
  await page.click('.p2s-dex-cell')
  await sleep(250)
  const shelfAfterPick = await page.evaluate(() => ({
    dexOpen: window.__p2s.game.dexOpen,
    cells: document.querySelectorAll('.p2s-dex-cell').length,
    textSize: getComputedStyle(document.querySelector('.p2s-story-text')).fontSize,
    quizSize: getComputedStyle(document.querySelector('.p2s-story-quiz-q') ?? document.querySelector('.p2s-story-text')).fontSize,
    optSize: getComputedStyle(document.querySelector('.p2s-story-opts button')).fontSize,
  }))
  console.log('3b) 选卡后 / 字号:', JSON.stringify(shelfAfterPick))
  assert(!shelfAfterPick.dexOpen && shelfAfterPick.cells === 0, '选完卡书架自动收回，画面回到故事')
  assert(parseFloat(shelfAfterPick.textSize) >= 15 && parseFloat(shelfAfterPick.quizSize) >= 15 && parseFloat(shelfAfterPick.optSize) >= 15,
    '正文 / 题目 / 选项字号都放大到 15px 以上')
  await page.screenshot({ path: 'docs/category-1-station.png', fullPage: false })

  // ---- D. 毕业证书四类进度 ----
  await page.evaluate(() => {
    const g = window.__p2s.game
    g.earnBadge('candy'); g.earnBadge('scifi'); g.earnBadge('music')
    g.skipFireworks()
  })
  await sleep(500)
  const finale = await page.evaluate(() => ({
    open: !!document.querySelector('.p2s-finale-card'),
    stars: [...document.querySelectorAll('.p2s-finale-stars small')].map((x) => x.textContent),
  }))
  console.log('4) 毕业证书:', JSON.stringify(finale))
  assert(finale.open, '三枚徽章齐了弹毕业证书')
  assert(finale.stars.length === 4, '证书四行仍是四行')
  assert(finale.stars.every((s, i) => s.includes(CATEGORY_LABEL[['candy', 'music', 'story', 'scifi'][i]])),
    '四行改成四类知识的收集进度')
  await page.screenshot({ path: 'docs/category-2-finale.png', fullPage: false })

  console.log('\n控制台错误:', errors.length, errors.slice(0, 3))
  console.log('失败请求:', failed.length, failed.slice(0, 3))
  assert(errors.length === 0, '0 控制台错误')
  assert(failed.length === 0, '0 失败请求')
  await page.close()
  console.log('\n✅ category_check 全部通过')
} finally {
  await browser.close()
}
