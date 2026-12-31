// 一次性工具：把参考银河图裁掉底部水印区，存入 public/assets/bg-galaxy.jpg
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const SRC = 'C:/Users/吴思/.workbuddy/clipboard-images/clipboard-2026-11-30T07-28-21-412Z-e740d254.jpg'
const OUT = 'public/assets/bg-galaxy.jpg'

const b = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true, args: ['--no-sandbox'],
})
const p = await b.newPage()
const dataUrl = 'data:image/jpeg;base64,' + fs.readFileSync(SRC).toString('base64')
await p.setContent('<canvas id=c></canvas><img id=i src="' + dataUrl + '">')
const out = await p.evaluate(() => new Promise((res, rej) => {
  const img = document.getElementById('i')
  const run = () => {
    try {
      const cropH = Math.round(img.naturalHeight * 0.91) // 裁掉底部 9%（水印区）
      const c = document.getElementById('c')
      c.width = img.naturalWidth; c.height = cropH
      c.getContext('2d').drawImage(img, 0, 0, img.naturalWidth, cropH, 0, 0, img.naturalWidth, cropH)
      res(c.toDataURL('image/jpeg', 0.88))
    } catch (e) { rej(e) }
  }
  if (img.complete && img.naturalWidth) run()
  else { img.onload = run; img.onerror = rej }
}))
fs.writeFileSync(OUT, Buffer.from(out.split(',')[1], 'base64'))
console.log('saved bytes:', fs.statSync(OUT).size)
await b.close()
