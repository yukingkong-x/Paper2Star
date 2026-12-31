/**
 * 「大人入口 / 摘星工坊」共用的识别图标。
 * 柠檬黄圆盘 + 深靛蓝铅笔 + 小星星：与创作页 .cr-brand 的品牌黄同源，
 * 让孩子端与大人端在视觉上连得上，又不占用孩子区的玩具主色。
 */
export function AdultEntryIcon({ size = 22 }: { size?: number }): React.JSX.Element {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden>
      <circle cx="16" cy="16" r="15" fill="#FFD166" />
      <path d="M9.5 22.8l1.1-4.3 8.6-8.6a1.95 1.95 0 0 1 2.8 2.8l-8.6 8.6z" fill="#0A0E27" />
      <path d="M18.4 10.7l2.8 2.8" stroke="#FFD166" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M23.4 6.2l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="#0A0E27" />
    </svg>
  )
}
