/** 本地 HTML → A4 PDF（中文打印排版）。用法：node scripts/print_pdf.mjs <input.html> <output.pdf> */
import puppeteer from 'puppeteer-core'
import { pathToFileURL } from 'node:url'
import path from 'node:path'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const [, , input, output] = process.argv
if (!input || !output) {
  console.error('用法: node scripts/print_pdf.mjs <input.html> <output.pdf>')
  process.exit(1)
}

const fileUrl = pathToFileURL(path.resolve(input)).href
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--force-color-profile=srgb'],
})
const page = await browser.newPage()
await page.goto(fileUrl, { waitUntil: 'networkidle0', timeout: 60000 })
// 确保所有图片解码完成（本地 file 图片也应就绪）
await page.evaluate(async () => {
  const imgs = Array.from(document.images)
  await Promise.all(imgs.map((img) => (img.complete ? Promise.resolve() : new Promise((res) => {
    img.onload = res; img.onerror = res
  }))))
  if (document.fonts && document.fonts.ready) await document.fonts.ready
})
await new Promise((r) => setTimeout(r, 500))
await page.pdf({
  path: output,
  format: 'A4',
  printBackground: true,
  preferCSSPageSize: true,
  margin: { top: '0', bottom: '0', left: '0', right: '0' },
})
await browser.close()
console.log(`PDF_OK ${output}`)
