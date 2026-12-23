import { useEffect, useState } from 'react'
import { opt, splitShipName, enumName } from '../lib/telemetry'
import { buildCtx, Button, shipChips } from './SystemButtons'
import Row from './Row'
import LayoutEditor from './LayoutEditor'
import ComponentPicker from './ComponentPicker'
import {
  defaultLayout,
  unplacedDanger,
  placedRowIndex,
  setGlobalSize,
  patchRow,
  addRow,
  removeRow,
  moveRow,
  removeItem,
  moveItemToRow,
  addItemsToRow,
  moveItemInRow,
} from '../lib/layout'

/**
 * 面板主体
 *
 * 标题栏固定，中间是用户自己摆的若干「行」，底部是没被放进任何一行的危险按钮。
 * 行内放不下会自动换行；整体超出视口时由 useFitScale 等比缩小兜底。
 *
 * 编辑态下按钮不可触发——摆布局时误触游戏动作是不可接受的。
 */
export default function Panel({
  frame,
  actions,
  dangerous,
  onTrigger,
  onDanger,
  onEmote,
  busy,
  layout,
  onLayout,
  editing,
  onDoneEdit,
}) {
  const [selected, setSelected] = useState('')
  const [pickerRowId, setPickerRowId] = useState('')

  const vehicle = opt(frame, 'vehicle')
  const actor = opt(frame, 'actor')
  const game = opt(frame, 'game')
  const ctx = { ...buildCtx(frame, actions), dangerSet: new Set(dangerous || []) }

  const ship = splitShipName(opt(vehicle, 'state', 'name'))
  const maker = opt(vehicle, 'state', 'manufacturer')
  const cls = opt(vehicle, 'state', 'class_name')
  const vtype = enumName('vehicleType', opt(vehicle, 'state', 'type'))
  const chips = shipChips(frame)
  const inGame = opt(game, 'state') === 'GAME_STATE_IN_GAME'

  // 正常态不显示空行：留着一块空白只会让人以为界面坏了。
  const rows = editing ? layout.rows : layout.rows.filter((r) => r.items.length > 0)
  const pickerRow = layout.rows.find((r) => r.id === pickerRowId) || null
  const dangerLeft = unplacedDanger(layout)

  // 选中的组件被移走后取消选中
  useEffect(() => {
    if (selected && placedRowIndex(layout, selected) < 0) setSelected('')
  }, [layout, selected])

  useEffect(() => {
    if (!editing) {
      setSelected('')
      setPickerRowId('')
    }
  }, [editing])

  return (
    <div className="panel">
      {/* 标题栏 */}
      <header className="p-head">
        <div className="p-title">
          {vehicle ? (
            <>
              <div className="ship-name">
                {ship.main}
                {ship.sub && <span className="ship-en">{ship.sub}</span>}
              </div>
              <div className="ship-meta">
                {[maker, cls, vtype].filter((x) => x && x !== '-').join(' · ')}
              </div>
            </>
          ) : (
            <>
              <div className="ship-name">
                {inGame ? (actor ? '未乘载具' : '等待角色') : enumName('gameState', opt(game, 'state'))}
              </div>
              <div className="ship-meta">
                {opt(actor, 'state', 'player_name') || (inGame ? '' : '未进入游戏')}
              </div>
            </>
          )}
        </div>
        <div className="chips">
          {chips.map((c, i) => (
            <span key={i} className={'chip' + (c.hollow ? ' hollow' : '')}>
              {c.text}
            </span>
          ))}
        </div>
      </header>

      {editing && (
        <LayoutEditor
          layout={layout}
          onGlobalSize={(size) => onLayout(setGlobalSize(layout, size))}
          onAddRow={() => onLayout(addRow(layout))}
          onReset={() => onLayout(defaultLayout())}
          onImport={(next) => onLayout(next)}
          onDone={onDoneEdit}
        />
      )}

      {rows.map((row, i) => (
        <Row
          key={row.id}
          row={row}
          index={i}
          total={rows.length}
          layout={layout}
          frame={frame}
          ctx={ctx}
          busy={busy}
          onTrigger={onTrigger}
          onDanger={onDanger}
          onEmote={onEmote}
          editing={editing}
          selected={selected}
          onSelect={setSelected}
          onRowPatch={(rowId, patch) => onLayout(patchRow(layout, rowId, patch))}
          onRowMove={(rowId, dir) => onLayout(moveRow(layout, rowId, dir))}
          onRowRemove={(rowId) => onLayout(removeRow(layout, rowId))}
          onOpenPicker={(rowId) => setPickerRowId(rowId)}
          onItemMove={(id, dir) => onLayout(moveItemInRow(layout, id, dir))}
          onItemToRow={(id, rowId) => onLayout(moveItemToRow(layout, id, rowId))}
          onItemRemove={(id) => onLayout(removeItem(layout, id))}
        />
      ))}

      {editing && rows.length === 0 && (
        <div className="block-empty">还没有行，点「+ 添加一行」开始</div>
      )}

      {/* 没被放进任何一行的危险按钮留在底部：离常用按钮远，降低误点概率 */}
      {dangerLeft.length > 0 && (
        <section className="p-sec p-sec-danger">
          <div className="block-h block-h-danger">
            危险操作 · 需二次确认
            {editing ? <span className="block-h-note">可在「+ 组件」里移到任意一行</span> : null}
          </div>
          <div className="row" style={{ '--btn': layout.globalSize + 'rem' }}>
            {dangerLeft.map((b) => (
              <Button
                key={b.id}
                b={b}
                ctx={ctx}
                isDanger={ctx.dangerSet.has(b.action)}
                busy={busy}
                editing={editing}
                onTrigger={onTrigger}
                onDanger={onDanger}
                onEmote={onEmote}
              />
            ))}
          </div>
        </section>
      )}

      <ComponentPicker
        row={pickerRow}
        layout={layout}
        onAdd={(rowId, ids) => {
          onLayout(addItemsToRow(layout, rowId, ids))
          setPickerRowId('')
        }}
        onClose={() => setPickerRowId('')}
      />
    </div>
  )
}
