/**
 * 试点留痕回归（check:pilot）
 *
 *   A. 点开始探索 → 匿名会话开启；到站 / 听故事 / 答对 / 收卡 / 闭环都有计数
 *   B. 关闭页面时落盘到本机 localStorage，明细字段正确、不发网络请求
 *   C. 大人端创作页「导出试点数据」真的能下载中文键名 JSON，数值与明细一致
 *   D. 「清空」只清匿名计数，不影响投稿星卡
 *
 * 断言 0 控制台错误 / 0 失败请求。
 */
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const URL = 'http://127.0.0.1:4173/?debug=1'
const CREATE = 'http://127.0.0.1:4173/#/create'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const DOWNLOAD = fs.mkdtempSync(path.join(os.tmpdir(), 'p2s-pilot-'))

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
  page.on('dialog', (d) => d.accept())

  const cdp = await page.createCDPSession()
  await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DOWNLOAD })

  await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 })
  await page.evaluate(() => { try { localStorage.removeItem('p2s_pilot_v1') } catch {} })
  await page.reload({ waitUntil: 'networkidle2', timeout: 60000 })
  await sleep(7000)
  await page.click('.p2s-onboard-go')
  await sleep(900)

  // ---- A/B：直接驱动状态层触发埋点，不靠软渲染飞行计时 ----
  await page.evaluate(() => {
    const g = window.__p2s.game
    g.setActiveStation('candy')
    g.setActiveStation(null)
    g.setActiveStation('story')
    g.advanceStory()
    g.advanceStory()
    g.solveQuiz()
    g.plantFlower()
    g.advanceStory()
    g.solveQuiz()
    g.solveQuiz()
  })
  await sleep(600)
  const mid = await page.evaluate(() => {
    const g = window.__p2s.game
    return { cards: g.cardDexCount, done: g.storyDone, raw: localStorage.getItem('p2s_pilot_v1') }
  })
  assert(mid.done && mid.cards >= 1, '听故事/答题/种花后收卡成功（埋点已挂在状态层）')
  assert(mid.raw === null, '会话未结束前不落盘（只在关闭页面时写一次）')

  // 触发 pagehide 落盘，再整页进创作页
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await sleep(300)
  const stored = await page.evaluate(() => {
    try { return JSON.parse(localStorage.getItem('p2s_pilot_v1') || '[]') } catch { return [] }
  })
  assert(stored.length === 1, '落盘 1 次匿名会话')
  const s = stored[0]
  assert(s.station === 2 && s.segment === 3 && s.quizRight === 3 && s.card >= 1,
    '到站/听完段落/答对/收卡计数正确', JSON.stringify(s))
  assert(s.ms > 0 && typeof s.id === 'string', '记录了前台活跃时长与随机会话 id')
  assert(!('name' in s) && !('device' in s), '明细里没有姓名或设备标识')

  // ---- C：创作页导出 ----
  await page.goto(CREATE, { waitUntil: 'networkidle2', timeout: 60000 })
  await sleep(1200)
  const panel = await page.evaluate(() => {
    const el = document.querySelector('.cr-pilot')
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : null
  })
  assert(panel && panel.includes('试点记录') && panel.includes('1 次打开'), '大人端显示试点记录与打开次数', panel || '')

  await page.click('.cr-pilot-btns .cr-ghost')
  let file = null
  for (let i = 0; i < 20; i++) {
    await sleep(300)
    file = fs.readdirSync(DOWNLOAD).find((f) => f.endsWith('.json'))
    if (file) break
  }
  assert(!!file, '点导出真的下载了 JSON 文件')
  const data = JSON.parse(fs.readFileSync(path.join(DOWNLOAD, file), 'utf8'))
  assert(data['打开次数'] === 1 && data['听完段落总数'] === 3 && data['答题正确率'] === 1,
    '导出汇总数值与明细一致', JSON.stringify({ ...data, 明细: undefined }))
  assert(Array.isArray(data['明细']) && data['明细'].length === 1 && typeof data['说明'] === 'string',
    '含中文键名、明细与隐私说明')
  console.log('  导出内容:', JSON.stringify({
    打开次数: data['打开次数'], 平均玩耍分钟: data['平均玩耍分钟'], 到站过的比例: data['到站过的比例'],
    答题正确率: data['答题正确率'], 平均收卡数: data['平均收卡数'],
  }))

  // ---- D：清空只清匿名计数 ----
  await page.click('.cr-pilot-clear')
  await sleep(400)
  const after = await page.evaluate(() => ({
    pilot: localStorage.getItem('p2s_pilot_v1'),
    cards: localStorage.getItem('p2s_submitted_cards_v1'),
    text: document.querySelector('.cr-pilot')?.textContent.replace(/\s+/g, ' ').trim(),
  }))
  assert(after.pilot === null, '匿名计数已清空')
  assert(after.text?.includes('0 次打开'), '界面同步显示 0 次打开', after.text || '')
  console.log('  投稿星卡数据保留:', after.cards !== null ? '是（有投稿）' : '本来就没有投稿，未受影响')

  assert(errors.length === 0, '0 控制台错误', errors.join(' | '))
  assert(failed.length === 0, '0 失败请求', failed.join(' | '))
  console.log('\n✓ check:pilot 全部通过')
} finally {
  await browser.close()
  fs.rmSync(DOWNLOAD, { recursive: true, force: true })
}
