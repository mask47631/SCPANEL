import { ITEM_BY_ID } from '../lib/layout'
import { opt } from '../lib/telemetry'
import { Button } from './SystemButtons'
import { RatioRing } from './Bars'
import Annunciator from './Annunciator'
import Weapons from './Weapons'
import { Location, Contract } from './InfoBlocks'

/**
 * 单个组件
 *
 * 组件自己不知道被放在哪一行——它只负责「把这一项画出来」。
 * 编辑态下点击组件是「选中」，不会触发任何游戏动作。
 */

/** 数值方块：数值在上、标签在下，都在框内；数值越长字号越小 */
function Tile({ label, value }) {
  const text = value === undefined || value === null ? '-' : String(value)
  const len = text.length
  // 方块内宽约 4.9rem，等宽字一个字符约 0.6em：
  // 6 个字符起就要降一档，否则「212 m/s」这类值会折成两行。
  const size = len > 9 ? ' xs' : len > 5 ? ' s' : ''
  return (
    <div className="tile" title={`${label}：${text}`}>
      <span className={'tile-val num' + size}>{text}</span>
      <span className="tile-lbl">{label}</span>
    </div>
  )
}

function Block({ id, frame }) {
  if (id === 'annunciator') return <Annunciator vehicle={opt(frame, 'vehicle')} />
  if (id === 'weapons') return <Weapons frame={frame} />
  if (id === 'location') return <Location frame={frame} />
  if (id === 'contract') return <Contract frame={frame} />
  return null
}

export default function Item({
  id,
  frame,
  ctx,
  busy,
  onTrigger,
  onDanger,
  onEmote,
  editing,
  selected,
  onSelect,
  onRemove,
}) {
  const def = ITEM_BY_ID.get(id)
  if (!def) return null

  let content = null
  if (def.kind === 'button') {
    content = (
      <Button
        b={def.ref}
        ctx={ctx}
        isDanger={!!def.danger || (ctx.dangerSet ? ctx.dangerSet.has(def.ref.action) : false)}
        busy={busy}
        editing={editing}
        onTrigger={onTrigger}
        onDanger={onDanger}
        onEmote={onEmote}
      />
    )
  } else if (def.kind === 'ring') {
    content = <RatioRing label={def.ref.label} r={def.ref.get(frame)} segments={def.ref.segments} />
  } else if (def.kind === 'tile') {
    content = <Tile label={def.ref.label} value={def.ref.get(frame)} />
  } else if (def.kind === 'block') {
    content = <Block id={def.ref.id} frame={frame} />
  }

  const cls =
    'item' +
    (def.kind === 'block' ? ' item-block' : '') +
    (def.ref.full ? ' item-full' : '') +
    (editing ? ' editing' : '') +
    (selected ? ' sel' : '')

  return (
    <div
      className={cls}
      data-id={id}
      onClick={editing ? () => onSelect(id) : undefined}
      role={editing ? 'button' : undefined}
      tabIndex={editing ? 0 : undefined}
      onKeyDown={
        editing
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onSelect(id)
              }
            }
          : undefined
      }
    >
      {editing && (
        <button
          type="button"
          className="item-x"
          title="从这一行移除"
          aria-label="从这一行移除"
          onClick={(e) => {
            e.stopPropagation()
            onRemove(id)
          }}
        >
          ×
        </button>
      )}
      {content}
    </div>
  )
}
