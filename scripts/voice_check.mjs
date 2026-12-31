/**
 * 低龄上手 / 声音通道回归（check:voice）
 *
 *   A. 预置语音齐全：清单与 public/、dist/ 里的 mp3 一一对应，零 404
 *   B. 三段故事一次全显示；故事没开始时给「先听故事」引导、题目弱化
 *   C. 读题目走预置 mp3（new Audio，与音效同一条播放通道），不再依赖系统 TTS
 *   D. 听故事同样走预置 mp3
 *   E. 音频通道与 TTS 同时失效时，仍明确降级成「📖 看图读故事」，不假装有声
 *
 * 断言 0 控制台错误 / 0 失败请求。
 */
import puppeteer from 'puppeteer-core'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const URL = 'http://127.0.0.1:4173/?debug=1'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

function assert(ok, label, extra = '') {
  if (!ok) throw new Error(`ASSERT FAILED: ${label} ${extra}`)
  console.log(`  ✓ ${label}`)
}

// ---- A. 预置语音资产：清单、源码目录、构建产物三方一致 ----
const manifest = JSON.parse(readFileSync('src/content/voiceManifest.json', 'utf8'))
const files = manifest.files
const pub = readdirSync('public/assets/audio/voice').filter((f) => f.endsWith('.mp3')).sort()
const dist = existsSync('dist/assets/audio/voice')
  ? readdirSync('dist/assets/audio/voice').filter((f) => f.endsWith('.mp3')).sort()
  : []
console.log('1) 预置语音:', JSON.stringify({ count: files.length, pub: pub.length, dist: dist.length }))
assert(files.length === 54, '30 段故事 + 24 道题共 54 段语音')
assert(JSON.stringify([...files].sort()) === JSON.stringify(pub), '清单与 public 目录一致')
assert(JSON.stringify([...files].sort()) === JSON.stringify(dist), '清单与 dist 构建产物一致')
assert(files.every((f) => statSync(`dist/assets/audio/voice/${f}`).size > 1024), '每段语音非空')
assert(files.filter((f) => f.includes('-s')).length === 30, '30 段故事')
assert(files.filter((f) => f.includes('-q')).length === 24, '24 道题目')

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
  await sleep(900)
  await page.evaluate(() => document.querySelector('.p2s-today-btns .ghost')?.click())
  await sleep(700)

  // 记录每一次 new Audio().play()，不改行为
  await page.evaluate(() => {
    window.__audioLog = []
    window.__origPlay = HTMLAudioElement.prototype.play
    HTMLAudioElement.prototype.play = function (...args) {
      window.__audioLog.push(this.src)
      return window.__origPlay.apply(this, args)
    }
  })

  // ---- B. 三段全显示 + 顺序引导 ----
  const intro = await page.evaluate(() => ({
    lines: [...document.querySelectorAll('.p2s-story-line')].map((e) => e.textContent.trim()),
    current: document.querySelectorAll('.p2s-story-line.is-current').length,
    seg: window.__p2s.game.storySegment,
    lead: document.querySelector('.p2s-story-quiz-lead')?.textContent?.trim() ?? null,
    beforeStory: document.querySelector('.p2s-story-quiz')?.classList.contains('is-before-story'),
    readBtn: document.querySelector('.p2s-story-quiz-read')?.textContent?.trim() ?? null,
    opts: document.querySelectorAll('.p2s-story-opts button').length,
    question: document.querySelector('.p2s-story-quiz-q')?.textContent ?? null,
  }))
  console.log('2) 打开面板:', JSON.stringify(intro))
  assert(intro.lines.length === 3, '三段故事一次全显示（不用连点三次）')
  assert(intro.seg === 0 && intro.current === 0, '封面态没有误标当前段')
  assert(!!intro.lead && intro.lead.includes('先听故事'), '故事没开始时给「先听故事」引导')
  assert(intro.beforeStory === true, '题目区在听故事前被弱化')
  assert(intro.opts === 3, '题目仍可点（不破坏既有玩法）')
  assert(intro.readBtn?.includes('读题目'), '答题区有「读题目」按钮')

  // ---- C. 读题目走预置 mp3（和音效同路） ----
  await page.evaluate(() => document.querySelector('.p2s-story-quiz-read')?.click())
  await sleep(1400)
  const reading = await page.evaluate(() => ({
    mode: document.documentElement.dataset.p2sVoice,
    voice: window.__p2sVoice?.mode ?? null,
    log: window.__audioLog.slice(),
    quizVoice: window.__p2s.game.quizVoicePlaying,
    btn: document.querySelector('.p2s-story-quiz-read')?.textContent?.trim() ?? null,
  }))
  console.log('3) 读题目:', JSON.stringify(reading))
  assert(reading.mode === 'audio' && reading.voice === 'audio', '读题目走音频文件通道，不再依赖系统 TTS')
  assert(reading.log.some((u) => /-q1\.mp3$/.test(u)), '播放的是第 1 题预置语音')
  assert(reading.quizVoice === true, '按钮反馈正在读题')
  assert(reading.btn?.includes('正在读题目'), '读题状态可见')
  await page.screenshot({ path: 'docs/voice-2-readquiz.png', fullPage: false })

  // ---- D. 听故事同样走预置 mp3 ----
  await page.evaluate(() => { window.__audioLog.length = 0 })
  await page.evaluate(() => document.querySelector('.p2s-story-listen')?.click())
  await sleep(1400)
  const telling = await page.evaluate(() => ({
    mode: document.documentElement.dataset.p2sVoice,
    log: window.__audioLog.slice(),
    seg: window.__p2s.game.storySegment,
    teller: document.querySelector('.p2s-story-teller-txt small')?.textContent ?? null,
    hint: !!document.querySelector('.p2s-story-silent'),
  }))
  console.log('4) 听故事:', JSON.stringify(telling))
  assert(telling.mode === 'audio', '听故事走音频文件通道')
  assert(telling.log.some((u) => /-s1\.mp3$/.test(u)), '播放的是第 1 段预置语音')
  assert(telling.seg === 1, '听故事进度照常推进')
  assert(!telling.hint, '有声音时不显示降级提示')

  // ---- E. 音频通道 + TTS 同时失效 → 明确降级，不假装在讲 ----
  await page.evaluate(() => {
    HTMLAudioElement.prototype.play = () => Promise.reject(new Error('blocked'))
    window.speechSynthesis.speak = () => {} // 永远不 onstart
  })
  await page.evaluate(() => document.querySelector('.p2s-story-listen')?.click())
  await sleep(2600)
  const silent = await page.evaluate(() => ({
    hint: document.querySelector('.p2s-story-silent')?.textContent?.trim() ?? null,
    teller: document.querySelector('.p2s-story-teller-txt small')?.textContent ?? null,
    voicePlaying: window.__p2s.game.voicePlaying,
    wave: !!document.querySelector('.p2s-story-teller-wave'),
    lines: document.querySelectorAll('.p2s-story-line').length,
    lineText: [...document.querySelectorAll('.p2s-story-line')].map((e) => e.textContent.trim()).join(''),
    seg: window.__p2s.game.storySegment,
    readBtn: document.querySelector('.p2s-story-quiz-read')?.textContent?.trim() ?? null,
  }))
  console.log('5) 双重失效降级:', JSON.stringify({ ...silent, lineText: silent.lineText.slice(0, 60) + '…' }))
  assert(!!silent.hint && silent.hint.includes('没听到声音'), '提示大人查音量 / 标签页静音')
  assert(silent.teller?.includes('看图读故事'), '讲述人条改为「看图读故事」')
  assert(silent.voicePlaying === false && !silent.wave, '不再显示假的「正在讲…」和波纹')
  // 今日新星按天轮换，不能硬编码某张卡的词；改为与刚打开时的三段文字逐字核对
  assert(
    silent.lines === 3 && silent.lineText === intro.lines.join('').trim(),
    '三段故事文字仍全部可读',
  )
  assert(!silent.readBtn?.includes('正在读题目'), '切去听故事后读题状态不残留')
  await page.screenshot({ path: 'docs/voice-1-silent.png', fullPage: false })

  // 恢复音频通道，确认降级态可以自己消失
  await page.evaluate(() => { HTMLAudioElement.prototype.play = window.__origPlay })
  await page.evaluate(() => document.querySelector('.p2s-story-listen')?.click())
  await sleep(1200)
  const recovered = await page.evaluate(() => ({
    hint: !!document.querySelector('.p2s-story-silent'),
    mode: document.documentElement.dataset.p2sVoice,
  }))
  console.log('6) 再点一次:', JSON.stringify(recovered))
  assert(!recovered.hint, '能出声时降级提示自动收起')

  console.log('\n控制台错误:', errors.length, errors.slice(0, 3))
  console.log('失败请求:', failed.length, failed.slice(0, 3))
  assert(errors.length === 0, '全程 0 控制台错误')
  assert(failed.length === 0, '全程 0 失败请求')
  await browser.close()
  console.log('\n✅ voice_check 全部通过')
} catch (e) {
  console.error('\n❌ voice_check 失败:', e.message)
  await browser.close()
  process.exit(1)
}
