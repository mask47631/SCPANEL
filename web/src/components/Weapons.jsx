import { opt, weaponName, enumName, fmtInt } from '../lib/telemetry'

/**
 * 武器
 *
 * 与圆环量表、数值方块同一套语言：按钮大小、圆角方形、蓝色（--val），
 * 蓝色表示「只能看」——武器状态不可点。
 *
 * 每门武器一块，框内三行：短名 / 尺寸 / 状态。
 *   可开火   → 状态行蓝色
 *   已通电   → 状态行灰色（通电但被安全锁等挡住）
 *   断电     → 整块压暗
 *   不在预设 → 虚线边框（只改线型，不引入新颜色）
 *
 * 完整名与原始类名放进悬停提示：方块里放不下，但核对时要看得到。
 */

/** 短名超过 4 个字就降字号，超过 6 个字再降一档；再长由省略号截断 */
function nameClass(text) {
  const len = text.length
  return len > 6 ? ' xs' : len > 4 ? ' s' : ''
}

function WeaponTile({ it }) {
  const raw = (it && it.name) || ''
  const { name, size, short } = weaponName(raw)
  const isPowered = it && it.is_powered === true
  const ready = it && it.ready_to_fire === true
  const inPreset = it && it.contained_in_preset === true
  const state = ready ? '可开火' : isPowered ? '已通电' : '断电'

  return (
    <div
      className={'wtile' + (isPowered ? '' : ' na') + (inPreset ? '' : ' out')}
      title={
        `${name}${size ? ' · ' + size : ''}\n` +
        `${state} · ${inPreset ? '在预设' : '不在预设'}\n` +
        `${raw || '-'}`
      }
    >
      <span className={'wtile-name' + nameClass(short)}>{short}</span>
      <span className="wtile-size num">{size || '-'}</span>
      <span className={'wtile-state' + (ready ? ' on' : '')}>{state}</span>
    </div>
  )
}

/** 干扰弹：数值方块，结构与飞行/性能区块完全一致 */
function CounterTile({ c }) {
  const label = enumName('countermeasure', c && c.type)
  return (
    <div className="tile" title={`${label}：${fmtInt(c && c.amount)}`}>
      <span className="tile-val num">{fmtInt(c && c.amount)}</span>
      <span className="tile-lbl">{label}</span>
    </div>
  )
}

export default function Weapons({ frame }) {
  const w = opt(frame, 'weapons')
  const list = w && Array.isArray(w.weapons) ? w.weapons : []
  const cms = w && Array.isArray(w.countermeasures) ? w.countermeasures : []
  const powered = list.filter((x) => x && x.is_powered === true).length
  const preset = w && w.preset_name ? String(w.preset_name) : ''

  // 无数据时渲染占位块而不是整块消失：整块消失会让上下飞船时布局跳动。
  if (list.length === 0 && cms.length === 0) {
    return (
      <div className="block">
        <div className="block-h">武器</div>
        <div className="block-empty">未乘载具</div>
      </div>
    )
  }

  const head = ['武器']
  if (list.length) head.push(`${list.length} 门`, powered ? `${powered} 门通电` : '未通电')
  if (preset) head.push(`预设 ${preset}`)

  return (
    <div className="block">
      <div className="block-h block-h-ellipsis" title={head.join(' · ')}>
        {head.join(' · ')}
      </div>

      {/* 干扰弹与武器共用同一个网格：放得下就排在同一行，省一整行高度 */}
      {list.length > 0 ? (
        <div className="wtiles">
          {list.map((it, i) => (
            <WeaponTile key={(it && it.name) || i} it={it} />
          ))}
          {cms.map((c, i) => (
            <CounterTile key={'cm' + i} c={c} />
          ))}
        </div>
      ) : cms.length > 0 ? (
        <div className="tiles">
          {cms.map((c, i) => (
            <CounterTile key={i} c={c} />
          ))}
        </div>
      ) : null}
    </div>
  )
}
