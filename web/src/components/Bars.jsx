import { opt, gaugeRatio, ratio, fmtPct } from '../lib/telemetry'

/**
 * 分段条：可调量
 * 格宽固定，格数按指标定 —— 条的长度反映精度差异。
 * r 为 undefined（无数据）时整条压暗，读数显示 '-'，与真实 0% 区分。
 */
export default function SegBar({ label, value, cells = 20, digits = 0 }) {
  const r = ratio(value)
  const na = r === undefined
  const on = na ? 0 : Math.round(r * cells)

  const items = []
  for (let i = 0; i < cells; i++) {
    items.push(<i key={i} className={i < on ? 'on' : undefined} />)
  }

  return (
    <div className="seg-row">
      <span className="k">{label}</span>
      <div className={'seg' + (na ? ' na' : '')}>{items}</div>
      <span className={'v' + (na ? ' na' : '')}>{na ? '-' : fmtPct(r, digits)}</span>
    </div>
  )
}

/**
 * 连续条：不可调量
 * 船体、生命、氧气等玩家无法直接调节的量，用连续填充。
 */
export function ContBar({ label, value, digits = 0, suffix = '%' }) {
  const r = ratio(value)
  const na = r === undefined

  return (
    <div className="bar-row">
      <span className="k">{label}</span>
      <div className="bar">
        <i style={{ width: na ? '0%' : (r * 100).toFixed(2) + '%' }} />
      </div>
      <span className="v">{na ? '-' : (r * 100).toFixed(digits) + suffix}</span>
    </div>
  )
}

/**
 * Gauge 结构的连续条（health / oxygen 等）。
 *
 * 读数统一用百分比：Gauge 的 max 语义不统一（体温 max=100 其实是摄氏度），
 * 显示 "100 / 100" 既啰嗦又容易误读。百分比对所有生命体征都成立。
 */
export function GaugeBar({ label, gauge, digits = 0 }) {
  const r = gaugeRatio(gauge)
  const na = r === undefined

  return (
    <div className="bar-row">
      <span className="k">{label}</span>
      <div className="bar">
        <i style={{ width: na ? '0%' : (r * 100).toFixed(2) + '%' }} />
      </div>
      <span className={'v' + (na ? ' na' : '')}>{na ? '-' : fmtPct(r, digits)}</span>
    </div>
  )
}
