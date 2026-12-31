/**
 * 星卡长图导出（纯 Canvas，零依赖）
 *
 * 750×1334 竖版，适配微信 / 朋友圈分享。孩子端不会出现这张图，
 * 它是「模式一」给大学生投稿者的成果卡片。
 */
import type { StarCard } from '../content'
import { hex } from '../config/palette'

export const POSTER_W = 750
export const POSTER_H = 1334

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

/** 不能出现在行首的中文标点（简单排版禁则） */
const NO_LINE_START = /^[）)】」』>，。、！？；：…%]/

/** 中文按字换行（不依赖 measureText 的语种处理） */
function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number): number {
  let line = ''
  let cy = y
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) {
      if (NO_LINE_START.test(ch)) {
        // 标点不能孤零零掉到下一行开头，宁可让本行略宽一点
        ctx.fillText(line + ch, x, cy)
        cy += lh
        line = ''
      } else {
        ctx.fillText(line, x, cy)
        cy += lh
        line = ch
      }
    } else line += ch
  }
  if (line) { ctx.fillText(line, x, cy); cy += lh }
  return cy
}

const FONT = '"PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", system-ui, sans-serif'

export function drawPoster(card: StarCard, canvas: HTMLCanvasElement): void {
  canvas.width = POSTER_W
  canvas.height = POSTER_H
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const accent = hex(card.colorKey)

  // 深空渐变
  const bg = ctx.createLinearGradient(0, 0, POSTER_W * 0.6, POSTER_H)
  bg.addColorStop(0, '#101740')
  bg.addColorStop(0.55, '#0A0E27')
  bg.addColorStop(1, '#070B20')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, POSTER_W, POSTER_H)

  // 星点 + 一点银河味的柔光（确定性，不随机闪烁）
  let seed = 20261128
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
  for (let i = 0; i < 190; i++) {
    const x = rnd() * POSTER_W
    const y = rnd() * POSTER_H
    const r = 0.6 + rnd() * 1.9
    ctx.globalAlpha = 0.18 + rnd() * 0.65
    ctx.fillStyle = i % 9 === 0 ? accent : '#F7EFE2'
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
  }
  ctx.globalAlpha = 1
  const glow = ctx.createRadialGradient(POSTER_W * 0.82, 210, 0, POSTER_W * 0.82, 210, 280)
  glow.addColorStop(0, `${accent}22`)
  glow.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, POSTER_W, 600)

  // 顶部品牌
  ctx.textBaseline = 'top'
  ctx.fillStyle = accent
  ctx.font = `700 22px ${FONT}`
  ctx.fillText('✦  Paper2Star · 论文摘星计划', 56, 54)
  ctx.fillStyle = 'rgba(247,239,226,.55)'
  ctx.font = `500 17px ${FONT}`
  ctx.fillText('把论文里的小发现，讲给明天的孩子听', 56, 90)

  // 主卡：奶油白圆角纸
  const cx = 48, cy = 150, cw = POSTER_W - 96, ch = 1000
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,.45)'
  ctx.shadowBlur = 40
  ctx.shadowOffsetY = 18
  roundRect(ctx, cx, cy, cw, ch, 42)
  ctx.fillStyle = '#F7EFE2'
  ctx.fill()
  ctx.restore()
  // 彩色顶边
  roundRect(ctx, cx, cy, cw, 14, 7)
  ctx.fillStyle = accent
  ctx.fill()

  const pad = cx + 48
  let y = cy + 56

  // 学科标签
  ctx.fillStyle = `${accent}22`
  roundRect(ctx, pad, y, 176, 38, 19)
  ctx.fill()
  ctx.fillStyle = '#3C4870'
  ctx.font = `700 18px ${FONT}`
  ctx.fillText(`${card.subjectIcon}  ${card.subject}`, pad + 18, y + 9)
  y += 62

  // 大 emoji
  ctx.font = '86px "Apple Color Emoji", "Segoe UI Emoji", sans-serif'
  ctx.fillText(card.emoji, pad, y)
  y += 116

  // 标题：长标题自动降字号，避免括号/标点被挤成孤字一行
  const titleSize = card.title.length > 16 ? 30 : card.title.length > 12 ? 34 : 38
  ctx.fillStyle = '#20294A'
  ctx.font = `800 ${titleSize}px ${FONT}`
  y = wrap(ctx, card.title, pad, y, cw - 96, titleSize + 14) + 18

  // 分隔虚线感
  ctx.strokeStyle = 'rgba(60,72,112,.18)'
  ctx.lineWidth = 2
  ctx.setLineDash([6, 10])
  ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(cx + cw - 48, y); ctx.stroke()
  ctx.setLineDash([])
  y += 36

  // 三段故事
  ctx.font = `600 23px ${FONT}`
  for (let i = 0; i < card.segments.length; i++) {
    const s = card.segments[i]
    ctx.font = '34px "Apple Color Emoji", "Segoe UI Emoji", sans-serif'
    ctx.fillText(s.icon, pad, y - 4)
    ctx.fillStyle = 'rgba(60,72,112,.55)'
    ctx.font = `700 16px ${FONT}`
    ctx.fillText(`第 ${i + 1} 拍`, pad + 50, y + 2)
    ctx.fillStyle = '#20294A'
    ctx.font = `600 23px ${FONT}`
    y = wrap(ctx, s.text, pad + 50, y + 32, cw - 150, 34) + 30
  }

  // 想一想（只放第一题，留悬念）
  if (card.quiz.length) {
    y += 6
    ctx.fillStyle = `${accent}18`
    roundRect(ctx, pad, y, cw - 96, 132, 24)
    ctx.fill()
    ctx.fillStyle = '#3C4870'
    ctx.font = `800 20px ${FONT}`
    ctx.fillText('🤔  想一想', pad + 24, y + 20)
    ctx.font = `600 21px ${FONT}`
    ctx.fillStyle = '#20294A'
    wrap(ctx, card.quiz[0].question, pad + 24, y + 58, cw - 144, 30)
    y += 152
  }

  // 署名（AI 通道成功时 from 已带「由 AI 协助改写 · 志愿者校对」，此处再补星星编号）
  ctx.fillStyle = 'rgba(60,72,112,.55)'
  ctx.font = `500 18px ${FONT}`
  ctx.fillText('讲述人', pad, y)
  ctx.fillStyle = '#20294A'
  ctx.font = `700 22px ${FONT}`
  ctx.fillText(`${card.avatar ?? '🧑‍🎓'}  ${card.from}`, pad, y + 28)
  if (card.aiAssisted) {
    ctx.fillStyle = 'rgba(60,72,112,.5)'
    ctx.font = `600 16px ${FONT}`
    ctx.fillText(
      `✦ ${typeof card.starNumber === 'number' ? `第 ${card.starNumber} 号星 · ` : ''}AI 协助改写 · 志愿者校对`,
      pad, y + 60,
    )
  }

  // 底部
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(247,239,226,.78)'
  ctx.font = `700 21px ${FONT}`
  ctx.fillText('🚀  开着豆荚飞船，去知识星球摘这颗星', POSTER_W / 2, 1200)
  ctx.fillStyle = 'rgba(247,239,226,.42)'
  ctx.font = `500 16px ${FONT}`
  ctx.fillText(`${new Date().toLocaleDateString('zh-CN')}  ·  示例改写稿，可替换为真实论文投稿`, POSTER_W / 2, 1244)
  ctx.textAlign = 'left'
}

export function downloadPoster(card: StarCard): void {
  const canvas = document.createElement('canvas')
  drawPoster(card, canvas)
  canvas.toBlob((blob) => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `paper2star-${card.id}.png`
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 2000)
  }, 'image/png')
}
