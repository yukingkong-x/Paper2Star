/**
 * 「转一圈然后呢」闭环回归：
 *   绕圈星尘 → 下一站过场卡 → 星卡图鉴/完成态 → 三枚徽章
 *   → 烟花（证书不能同帧盖住）→ 毕业证书 → 重放烟花 → 再飞一圈
 *
 * 真实 Chrome（SwiftShader 软渲染），抓控制台错误 / 失败请求 / 烟花与证书截图。
 * 依赖 URL 的 ?debug=1 把 GameState 挂到 window.__p2s.game，用于驱动徽章状态。
 */
import puppeteer from 'puppeteer-core'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const URL = 'http://127.0.0.1:4173/?debug=1'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const R = 4.35, SLOTS = 8
const STORY = { x: -42, z: 28 }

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

const q = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? null, sel)
const click = (sel) => page.evaluate((s) => document.querySelector(s)?.click(), sel)

async function bestShot(path, frames = 4, gap = 650) {
  const fs = await import('node:fs')
  let best = -1, bestPath = ''
  for (let i = 0; i < frames; i++) {
    const p = path.replace('.png', `_f${i}.png`)
    await page.screenshot({ path: p })
    const sz = fs.statSync(p).size
    if (sz > best) { best = sz; bestPath = p }
    await sleep(gap)
  }
  fs.copyFileSync(bestPath, path)
  for (let i = 0; i < frames; i++) fs.rmSync(path.replace('.png', `_f${i}.png`), { force: true })
  return best
}

await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 })
await sleep(8000)
await page.click('.p2s-onboard-go')
await sleep(1200)
console.log('0) 调试出口:', await page.evaluate(() => !!window.__p2s?.game))

// ---- 1. 绕知识星球一圈：8 颗星尘全部可捡，站台亮起 ----
await page.evaluate(({ x, z }) => window.__p2s?.body?.setTranslation({ x, y: 0.95, z }, true), STORY)
await sleep(800)
const perDust = []
for (let i = 0; i < SLOTS; i++) {
  const a = (i / SLOTS) * Math.PI * 2 + 0.22
  const x = STORY.x + Math.cos(a) * R
  const z = STORY.z + Math.sin(a) * R
  // 软渲染偶发掉帧会让瞬移没同步到位：以「这颗确实被吃到」为准重试（真机连续飞行无此问题）
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.evaluate((p) => window.__p2s?.body?.setTranslation({ x: p.x, y: 0.95, z: p.z }, true), { x, z })
    await sleep(480)
    const got = await page.evaluate(() => [...document.querySelectorAll('.p2s-orbit-dots i')].filter((d) => {
      const bg = getComputedStyle(d).backgroundColor
      return bg !== 'rgba(0, 0, 0, 0)' && !bg.includes('247, 239, 226')
    }).length)
    if (got >= i + 1) break
  }
  await sleep(320)
  perDust.push(await page.evaluate(() => {
    const dots = [...document.querySelectorAll('.p2s-orbit-dots i')].filter((d) => {
      const bg = getComputedStyle(d).backgroundColor
      return bg !== 'rgba(0, 0, 0, 0)' && !bg.includes('247, 239, 226')
    }).length
    const p = window.__p2s?.position
    return { dots, pos: p ? [+p.x.toFixed(1), +p.z.toFixed(1)] : null }
  }))
}
await sleep(600)
console.log('1a) 逐颗轨迹:', JSON.stringify(perDust))
const orbit = await page.evaluate(() => ({
  dots: [...document.querySelectorAll('.p2s-orbit-dots i')].filter((d) => {
    const bg = getComputedStyle(d).backgroundColor
    return bg !== 'rgba(0, 0, 0, 0)' && !bg.includes('247, 239, 226')
  }).length,
  orbitText: document.querySelector('.p2s-orbit')?.innerText?.replace(/\n/g, ' ') ?? null,
  nextstop: document.querySelector('.p2s-nextstop-body b')?.textContent ?? null,
  nextstopSub: document.querySelector('.p2s-nextstop-body small')?.textContent ?? null,
  flyBtn: [...document.querySelectorAll('.p2s-nextstop-btns button')].map((b) => b.textContent.trim()),
}))
console.log('1) 绕一圈收星尘:', JSON.stringify(orbit))

// ---- 2. 星卡完成 → 图鉴 + 完成态 + 「然后呢」过场 ----
await page.evaluate(() => window.__p2s?.game?.dismissAnnounce())
for (let i = 0; i < 3; i++) { await click('.p2s-story-listen'); await sleep(260) }
await click('.p2s-story-flower'); await sleep(260)
// 连答题库：每张卡第 1 个选项都是正确答案，一直点到题目全部答完
const quizSteps = []
for (let i = 0; i < 6; i++) {
  const has = await page.evaluate(() => !!document.querySelector('.p2s-story-opts button'))
  if (!has) break
  quizSteps.push(await q('.p2s-story-quiz-q'))
  await click('.p2s-story-opts button')
  await sleep(340)
}
await sleep(500)
console.log('2a) 连答题库逐题:', JSON.stringify(quizSteps))
// 书架默认收起，这里点开一次以便核对格数
await page.evaluate(() => document.querySelector('.p2s-dex-toggle')?.click())
await sleep(200)
const card = await page.evaluate(() => ({
  donePanel: !!document.querySelector('.p2s-story-done'),
  doneBtns: [...document.querySelectorAll('.p2s-story-done-btns button')].map((b) => b.textContent.trim()),
  dex: document.querySelector('.p2s-today-dex > span')?.textContent ?? null,
  quizAll: document.querySelector('.p2s-story-quiz-all')?.textContent?.trim() ?? null,
  quizHead: document.querySelector('.p2s-story-quiz-head em')?.textContent ?? null,
  dexCells: document.querySelectorAll('.p2s-dex-cell').length,
  switchBtn: document.querySelector('.p2s-story-switch')?.textContent?.trim() ?? null,
  starOpacity: (() => {
    const icons = [...document.querySelectorAll('.p2s-objective-badges svg')]
    return icons.length ? getComputedStyle(icons[icons.length - 1]).opacity : null
  })(),
  nextstop: document.querySelector('.p2s-nextstop-body b')?.textContent ?? null,
}))
console.log('2) 星卡收进图鉴:', JSON.stringify(card))

// 声音通道：讲述人署名 / 当前是真人录音还是温柔 TTS 兜底
const voice = await page.evaluate(() => ({
  mode: window.__p2sVoice?.mode ?? null,
  pickedVoice: window.__p2sVoice?.voice ?? null,
  dataset: document.documentElement.dataset.p2sVoice ?? null,
  teller: document.querySelector('.p2s-story-teller-txt b')?.textContent ?? null,
  listenBtn: document.querySelector('.p2s-story-listen')?.textContent?.trim() ?? null,
  realBadge: !!document.querySelector('.p2s-story-teller-real'),
}))
console.log('2b) 讲述人 / 声音通道:', JSON.stringify(voice))

// ---- 3. 换一张：进度重来，但图鉴保留 ----
await page.evaluate(() => window.__p2s?.game?.dismissAnnounce())
const titleBefore = await q('.p2s-story-title')
await click('.p2s-story-top-btns button')
await sleep(500)
const switched = await page.evaluate(() => ({
  title: document.querySelector('.p2s-story-title')?.textContent ?? null,
  donePanelGone: !document.querySelector('.p2s-story-done'),
  dex: document.querySelector('.p2s-today-dex > span')?.textContent ?? null,
}))
console.log('3) 换卡:', JSON.stringify({ before: titleBefore, ...switched }))

// ---- 4. 一站做完 → 下一站过场卡（candy → scifi → music） ----
const handoff = []
for (const key of ['candy', 'scifi']) {
  await page.evaluate((k) => window.__p2s?.game?.earnBadge(k), key)
  await sleep(450)
  handoff.push({
    key,
    title: await q('.p2s-nextstop-body b'),
    sub: await q('.p2s-nextstop-body small'),
    fly: await q('.p2s-nextstop-btns button'),
    badge: await q('.p2s-objective-count'),
  })
  await page.evaluate(() => window.__p2s?.game?.dismissAnnounce())
}
console.log('4) 下一站交接:', JSON.stringify(handoff))

// ---- 5a. 第三枚 → 先放烟花：证书绝不能同帧盖住 3D 画面 ----
await page.evaluate(() => window.__p2s?.game?.earnBadge('music'))
await sleep(700)
const fw = await page.evaluate(() => ({
  cue: !!document.querySelector('.p2s-fw-card'),
  cueText: document.querySelector('.p2s-fw-body b')?.textContent ?? null,
  panelHidden: !document.querySelector('.p2s-finale-card'),
  playing: window.__p2s?.game?.fireworksPlaying ?? null,
  objective: document.querySelector('.p2s-objective-text')?.innerText?.replace(/\n/g, ' ') ?? null,
  trophyHidden: !document.querySelector('.p2s-tools button[aria-label="毕业证书"]'),
  token: window.__p2s?.game?.finaleToken ?? null,
}))
// 固定拍烟花那一刻：不能用 bestShot 选最大文件，否则会挑到 3.6s 后更复杂的证书帧
await page.screenshot({ path: 'docs/loop-fireworks.png' })
console.log('5a) 烟花现场（证书应缺席）:', JSON.stringify(fw))

// ---- 5b. 3.6 秒后毕业证书才出现 ----
// 轮询而不是固定 sleep：截图耗时随画面复杂度变化，写死 1900ms 会偶发提前断言
for (let i = 0; i < 24; i++) {
  if (await page.evaluate(() => !!document.querySelector('.p2s-finale-card'))) break
  await sleep(300)
}
const finale = await page.evaluate(() => ({
  panel: !!document.querySelector('.p2s-finale-card'),
  title: document.querySelector('.p2s-finale-card h1')?.textContent ?? null,
  stars: [...document.querySelectorAll('.p2s-finale-star small')].map((x) => x.textContent),
  stats: [...document.querySelectorAll('.p2s-finale-stats > div')].map((x) => x.innerText.replace(/\n/g, ':')),
  buttons: [...document.querySelectorAll('.p2s-finale-btns button')].map((b) => b.textContent.trim()),
  nextstopGone: !document.querySelector('.p2s-nextstop'),
  cueGone: !document.querySelector('.p2s-fw-card'),
  objective: document.querySelector('.p2s-objective-text')?.innerText?.replace(/\n/g, ' ') ?? null,
  token: window.__p2s?.game?.finaleToken ?? null,
}))
const shot = await bestShot('docs/loop-finale.png', 3, 520)
console.log('5b) 毕业证书:', JSON.stringify(finale), 'shot bytes:', shot)

// ---- 6. 收起 → 🏅 重新打开 → 重放烟花（证书暂时淡出） ----
await click('.p2s-finale-x')
await sleep(350)
const closed = await page.evaluate(() => ({
  panelGone: !document.querySelector('.p2s-finale-card'),
  trophy: !!document.querySelector('.p2s-tools button[aria-label="毕业证书"]'),
}))
await click('.p2s-tools button[aria-label="毕业证书"]')
await sleep(400)
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.p2s-finale-btns button')]
  const b = btns.find((x) => x.textContent.includes('再放一次烟花'))
  if (b) b.click()
})
await sleep(500)
const replay = await page.evaluate(() => ({
  token: window.__p2s?.game?.finaleToken ?? null,
  playing: window.__p2s?.game?.fireworksPlaying ?? null,
  peek: !!document.querySelector('.p2s-finale-wrap--peek'),
  cue: !!document.querySelector('.p2s-fw-card'),
}))
console.log('6) 收起/重开/重放烟花:', JSON.stringify({ ...closed, ...replay }))
await sleep(3400) // 等证书淡出结束、恢复可点击

// ---- 7. 再飞一圈：状态重置，图鉴保留 ----
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.p2s-finale-btns button')]
  const b = btns.find((x) => x.textContent.includes('再飞一圈'))
  if (b) b.click()
})
await sleep(700)
const replayRound = await page.evaluate(() => ({
  panelGone: !document.querySelector('.p2s-finale-card'),
  badge: document.querySelector('.p2s-objective-count')?.textContent ?? null,
  dex: document.querySelector('.p2s-today-dex > span')?.textContent ?? null,
  finished: window.__p2s?.game?.finished ?? null,
  fireworks: window.__p2s?.game?.fireworksPlaying ?? null,
  orbits: window.__p2s?.game?.orbitsDone?.length ?? null,
  starOpacity: (() => {
    const icons = [...document.querySelectorAll('.p2s-objective-badges svg')]
    return icons.length ? getComputedStyle(icons[icons.length - 1]).opacity : null
  })(),
}))
console.log('7) 再飞一圈:', JSON.stringify(replayRound))

console.log('=== 控制台错误:', errors.length)
errors.slice(0, 10).forEach((x) => console.log('   ', x.slice(0, 260)))
console.log('=== 失败请求:', failed.length)
failed.slice(0, 10).forEach((x) => console.log('   ', x))

await browser.close()
