/** 轻量 SVG 图表：原型不引第三方图表库 */
import { COMPLETION_TREND, TREND_LABELS } from '../data'

export function LineChart(): React.JSX.Element {
  const w = 620, h = 190, pad = { l: 38, r: 14, t: 14, b: 28 }
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b
  const max = 100
  const pts = COMPLETION_TREND.map((v, i) => {
    const x = pad.l + (i / (COMPLETION_TREND.length - 1)) * iw
    const y = pad.t + (1 - v / max) * ih
    return [x, y] as const
  })
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${pad.t + ih} L${pts[0][0].toFixed(1)},${pad.t + ih} Z`
  return (
    <svg className="tw-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="任务完成率趋势折线图">
      {[0, 25, 50, 75, 100].map((v) => {
        const y = pad.t + (1 - v / max) * ih
        return <g key={v}>
          <line x1={pad.l} y1={y} x2={w - pad.r} y2={y} stroke="#E6E9EF" strokeWidth="1" />
          <text x={pad.l - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#77808F">{v}%</text>
        </g>
      })}
      <path d={area} fill="#EDF1F8" />
      <path d={line} fill="none" stroke="#2B4A8B" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
      {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.4" fill="#fff" stroke="#2B4A8B" strokeWidth="2" />)}
      {TREND_LABELS.map((t, i) => (
        <text key={t} x={pad.l + (i / (TREND_LABELS.length - 1)) * iw} y={h - 8} textAnchor="middle" fontSize="10" fill="#77808F">{t}</text>
      ))}
    </svg>
  )
}

export function KnowledgeBars({ values }: { values: { name: string; value: number; status: string }[] }): React.JSX.Element {
  const color: Record<string, string> = { good: '#3C7A6B', review: '#9A7433', weak: '#A95555' }
  return (
    <div>
      {values.map((k) => (
        <div key={k.name} style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 5 }}>
            <span>{k.name}</span><b style={{ fontVariantNumeric: 'tabular-nums' }}>{k.value}%</b>
          </div>
          <div className={`tw-bar ${k.status}`}><i style={{ width: `${k.value}%`, background: color[k.status] }} /></div>
        </div>
      ))}
      <div className="tw-chart-legend">
        <span><i style={{ background: '#3C7A6B' }} />掌握较好</span>
        <span><i style={{ background: '#9A7433' }} />需要巩固</span>
        <span><i style={{ background: '#A95555' }} />尚未掌握</span>
      </div>
    </div>
  )
}
