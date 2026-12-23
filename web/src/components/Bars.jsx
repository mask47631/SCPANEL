import { gaugeRatio, ratio, fmtPct } from '../lib/telemetry'

/**
 * 圆环量表
 *
 * 尺寸与按钮一致（--btn），外观也是圆角方形，
 * 但用**不同颜色**与按钮区分：按钮是「能按的」，圆环是「只能看的」。
 *
 * 两种语义沿用之前定的规则：
 *   segments 有值 → 分段圆环（可调量：护盾、燃料、推进储备）
 *   segments 为空 → 连续圆环（不可调量：船体、生命、氧气、饱食、口渴）
 *
 * 无数据（r === undefined）时环全暗、中间显示 '-'，
 * 与真实的 0% 区分开——proto3 零值不发送，缺字段不等于 0。
 */

const CX = 50
const CY = 50
const R = 38

/** 生成一段圆弧路径。角度以度计，-90 为正上方。 */
function arc(startDeg, endDeg) {
  const s = (startDeg * Math.PI) / 180
  const e = (endDeg * Math.PI) / 180
  const x1 = CX + R * Math.cos(s)
  const y1 = CY + R * Math.sin(s)
  const x2 = CX + R * Math.cos(e)
  const y2 = CY + R * Math.sin(e)
  const large = endDeg - startDeg > 180 ? 1 : 0
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${R} ${R} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
}

/**
 * 读数按字符数降字号。
 *
 * 环的内圈直径只有方块的一半多一点，「100%」四个字用正常字号会压到环上、
 * 甚至出框——之前就是这样。字号必须跟着字符数走，而不是固定一个值。
 */
function valClass(text) {
  const len = text.length
  return len >= 5 ? ' xs' : len === 4 ? ' s' : ''
}

function Ring({ label, r, segments, digits = 0 }) {
  const na = r === undefined
  const pct = na ? 0 : Math.max(0, Math.min(1, r))
  const text = na ? '-' : fmtPct(pct, digits)

  let shapes
  if (segments) {
    // 分段：每段之间留缝，填充段数 = round(比例 × 段数)
    const step = 360 / segments
    const gap = step * 0.22
    const on = na ? 0 : Math.round(pct * segments)
    shapes = []
    for (let i = 0; i < segments; i++) {
      const a0 = -90 + i * step + gap / 2
      const a1 = -90 + (i + 1) * step - gap / 2
      shapes.push(
        <path key={i} d={arc(a0, a1)} className={i < on ? 'ring-on' : 'ring-off'} />
      )
    }
  } else {
    // 连续：底环 + 按比例的弧。满圈时用 circle，避免 360° 弧不渲染。
    shapes = [<circle key="track" cx={CX} cy={CY} r={R} className="ring-track" />]
    if (pct >= 0.999) {
      shapes.push(<circle key="on" cx={CX} cy={CY} r={R} className="ring-on" />)
    } else if (pct > 0) {
      shapes.push(<path key="on" d={arc(-90, -90 + pct * 360)} className="ring-on" />)
    }
  }

  return (
    <div className={'ring' + (na ? ' na' : '')}>
      <div className="ring-box">
        <svg viewBox="0 0 100 100" className="ring-svg" aria-hidden="true">
          {shapes}
        </svg>
        <span className={'ring-val num' + (na ? '' : valClass(text))}>{text}</span>
      </div>
      <span className="ring-lbl">{label}</span>
    </div>
  )
}

/** 分段圆环：可调量（护盾、燃料、推进储备） */
export default function SegRing({ label, value, cells = 20, digits = 0 }) {
  return <Ring label={label} r={ratio(value)} segments={cells} digits={digits} />
}

/** 连续圆环：不可调量（船体等，值是 0–1 的比例） */
export function ContRing({ label, value, digits = 0 }) {
  return <Ring label={label} r={ratio(value)} digits={digits} />
}

/** 连续圆环：Gauge 结构（生命、氧气、饱食、口渴） */
export function GaugeRing({ label, gauge, digits = 0 }) {
  return <Ring label={label} r={gaugeRatio(gauge)} digits={digits} />
}

/**
 * 按已经算好的比例渲染。
 * 布局里的圆环组件用这个：取数在 lib/widgets.js，渲染只认比例。
 */
export function RatioRing({ label, r, segments, digits = 0 }) {
  return <Ring label={label} r={r} segments={segments} digits={digits} />
}
