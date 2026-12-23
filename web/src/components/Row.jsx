import { ITEM_BY_ID, rowSize, SIZE_MIN, SIZE_MAX, SIZE_STEP } from '../lib/layout'
import Item from './Item'

/**
 * 一行
 *
 * 正常态只有内容：行名（如果有）+ 一串组件，放不下自动换行。
 * 编辑态多出编辑条：改行名、调这一行的按钮大小、上移下移、增删组件、
 * 以及对「已选组件」的前移 / 后移 / 移到别的行 / 移除。
 *
 * 排序只用按钮，不用拖拽：拖拽在触屏上不可靠，中间态也容易让人误以为改了。
 */
export default function Row({
  row,
  index,
  total,
  layout,
  frame,
  ctx,
  busy,
  onTrigger,
  onDanger,
  onEmote,
  editing,
  selected,
  onSelect,
  onRowPatch,
  onRowMove,
  onRowRemove,
  onOpenPicker,
  onItemMove,
  onItemToRow,
  onItemRemove,
}) {
  const size = rowSize(layout, row)
  const follow = row.size === null
  const selDef = selected && row.items.includes(selected) ? ITEM_BY_ID.get(selected) : null
  const selIndex = selected ? row.items.indexOf(selected) : -1
  const others = layout.rows.filter((r) => r.id !== row.id)

  return (
    <section className={'row-sec' + (editing ? ' editing' : '')}>
      {editing ? (
        <div className="row-edit">
          <div className="row-edit-head">
            <span className="row-idx">行 {index + 1}</span>
            <input
              className="row-name"
              value={row.name}
              maxLength={24}
              placeholder="行名"
              aria-label="行名"
              onChange={(e) => onRowPatch(row.id, { name: e.target.value })}
            />
            <label className="row-ctl">
              <input
                type="checkbox"
                checked={follow}
                onChange={(e) =>
                  onRowPatch(row.id, { size: e.target.checked ? null : layout.globalSize })
                }
              />
              跟随全局
            </label>
            <label className="row-ctl">
              <input
                type="range"
                min={SIZE_MIN}
                max={SIZE_MAX}
                step={SIZE_STEP}
                value={size}
                disabled={follow}
                aria-label="这一行的按钮大小"
                onChange={(e) => onRowPatch(row.id, { size: Number(e.target.value) })}
              />
              <span className="num row-size-v">{size.toFixed(2)}rem</span>
            </label>
            <span className="row-spacer" />
            <button className="btn-text" onClick={() => onRowMove(row.id, -1)} disabled={index === 0}>
              上移
            </button>
            <button
              className="btn-text"
              onClick={() => onRowMove(row.id, 1)}
              disabled={index === total - 1}
            >
              下移
            </button>
            <button className="btn-text" onClick={() => onOpenPicker(row.id)}>
              + 组件
            </button>
            <button className="btn-text danger-outline" onClick={() => onRowRemove(row.id)}>
              删除行
            </button>
          </div>

          {selDef && (
            <div className="row-sel">
              <span className="row-sel-name">已选：{selDef.label}</span>
              <button
                className="btn-text"
                onClick={() => onItemMove(selDef.id, -1)}
                disabled={selIndex <= 0}
              >
                前移
              </button>
              <button
                className="btn-text"
                onClick={() => onItemMove(selDef.id, 1)}
                disabled={selIndex >= row.items.length - 1}
              >
                后移
              </button>
              <label className="row-ctl">
                移到
                <select
                  className="row-select"
                  value=""
                  aria-label="移到其他行"
                  onChange={(e) => {
                    if (e.target.value) onItemToRow(selDef.id, e.target.value)
                  }}
                >
                  <option value="">选择行…</option>
                  {others.map((r, i) => (
                    <option key={r.id} value={r.id}>
                      {r.name || `未命名行 ${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn-text danger-outline" onClick={() => onItemRemove(selDef.id)}>
                移除
              </button>
            </div>
          )}
        </div>
      ) : row.name ? (
        <div className="block-h">{row.name}</div>
      ) : null}

      <div className="row" style={{ '--btn': size + 'rem' }}>
        {row.items.map((id) => (
          <Item
            key={id}
            id={id}
            frame={frame}
            ctx={ctx}
            busy={busy}
            onTrigger={onTrigger}
            onDanger={onDanger}
            onEmote={onEmote}
            editing={editing}
            selected={selected === id}
            onSelect={onSelect}
            onRemove={onItemRemove}
          />
        ))}
        {editing && row.items.length === 0 && (
          <div className="row-empty">这一行还没有组件，点「+ 组件」添加</div>
        )}
      </div>
    </section>
  )
}
