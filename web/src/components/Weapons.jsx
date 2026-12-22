import { opt, weaponName, enumName, fmtInt } from '../lib/telemetry'

/**
 * 武器列表
 * 遥测的 name 是带实例后缀的内部类名，不是显示名。
 * 主行显示可读名，副行保留原始类名便于核对。
 */
export default function Weapons({ frame }) {
  const w = opt(frame, 'weapons')
  const list = w && Array.isArray(w.weapons) ? w.weapons : []
  const cms = w && Array.isArray(w.countermeasures) ? w.countermeasures : []
  const powered = list.filter((x) => x && x.is_powered === true).length

  // 无数据时渲染占位块而不是整块消失：整块消失会让上下飞船时布局跳动。
  if (list.length === 0 && cms.length === 0) {
    return (
      <div className="block">
        <div className="block-h">武器</div>
        <div className="block-empty">未乘载具</div>
      </div>
    )
  }

  return (
    <div className="block">
      <div className="block-h">
        武器{list.length ? ` · ${list.length} 门` : ''}
        {list.length ? ` · ${powered ? `${powered} 门通电` : '未通电'}` : ''}
      </div>

      {list.length > 0 && (
        <div className="wpn">
          {list.map((it, i) => {
            const { name, size } = weaponName(it && it.name)
            const inPreset = it && it.contained_in_preset === true
            const isPowered = it && it.is_powered === true
            const ready = it && it.ready_to_fire === true
            return (
              <div className="wpn-row" key={(it && it.name) || i}>
                <div className="wpn-main">
                  <div className="wpn-name">
                    {name}
                    {size ? <span className="wpn-size">{size}</span> : null}
                  </div>
                  <div className="wpn-raw">{it && it.name ? it.name : '-'}</div>
                </div>
                <span className={'tag' + (inPreset ? ' on' : '')}>{inPreset ? '在预设' : '不在预设'}</span>
                <span className={'tag' + (ready ? ' on' : '')}>
                  {ready ? '可开火' : isPowered ? '已通电' : '断电'}
                </span>
              </div>
            )
          })}
        </div>
      )}

      {cms.length > 0 && (
        <div className="cms">
          {cms.map((c, i) => (
            <div className="cms-item" key={i}>
              <span className="cms-k">{enumName('countermeasure', c && c.type)}</span>
              <span className="cms-v num">{fmtInt(c && c.amount)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
