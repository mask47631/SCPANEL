import { useEffect, useRef, useState } from 'react'
import { ITEMS, CATS } from '../lib/layout'

/**
 * 组件选择器
 *
 * 按分类列出全部组件，勾选后一次性加进目标行。
 * 已经放在别的行的组件不能重复添加——同一个组件只出现一次，
 * 否则同一项数据会在两处显示，容易误读。
 */
export default function ComponentPicker({ row, layout, onAdd, onClose }) {
  const [cat, setCat] = useState('button')
  const [picked, setPicked] = useState([])
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  const rowId = row ? row.id : ''

  // 只在「打开哪一行」变化时重置勾选。
  // 依赖里不能放 onClose：父组件传的是内联函数，身份每次渲染都变，
  // 那样每点一个组件就会立刻被清空，看起来就是「加不进去」。
  useEffect(() => {
    if (!rowId) return
    setPicked([])
    if (ref.current) ref.current.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rowId])

  if (!row) return null

  // 组件 → 所在行序号
  const placed = new Map()
  layout.rows.forEach((r, i) => r.items.forEach((id) => placed.set(id, i)))

  const items = ITEMS.filter((i) => i.kind === cat)
  const groups = [...new Set(items.map((i) => i.group))]

  const toggle = (id) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  return (
    <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal modal-picker"
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="选择要加入这一行的组件"
      >
        <div className="modal-head">
          <h2>添加到「{row.name || '未命名行'}」</h2>
          <div className="spacer" style={{ flex: '1 1 auto' }} />
          <button className="btn-text" onClick={onClose}>
            关闭
          </button>
        </div>

        <div className="modal-body">
          <div className="tabs">
            {CATS.map((c) => (
              <button
                key={c.id}
                className={'tab' + (cat === c.id ? ' on' : '')}
                onClick={() => setCat(c.id)}
              >
                {c.label} {ITEMS.filter((i) => i.kind === c.id).length}
              </button>
            ))}
          </div>

          <div className="pk-scroll">
            {groups.map((g) => (
              <div className="pk-sec" key={g}>
                <div className="pk-sec-h">{g}</div>
                <div className="pk-grid">
                  {items
                    .filter((i) => i.group === g)
                    .map((i) => {
                      const at = placed.get(i.id)
                      const used = at !== undefined
                      return (
                        <button
                          key={i.id}
                          type="button"
                          className={
                            'pk-chip' + (picked.includes(i.id) ? ' on' : '') + (used ? ' used' : '')
                          }
                          disabled={used}
                          title={
                            used
                              ? `已在「${layout.rows[at].name || '未命名行'}」，一个组件只能放一行`
                              : i.label
                          }
                          onClick={() => toggle(i.id)}
                        >
                          {i.label}
                          {used ? <em>行 {at + 1}</em> : null}
                        </button>
                      )
                    })}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="modal-foot">
          <span className="pk-count">已选 {picked.length} 项 · 组件只能出现在一行里</span>
          <button className="btn-text" onClick={onClose}>
            取消
          </button>
          <button
            className="btn-text primary"
            disabled={picked.length === 0}
            onClick={() => onAdd(row.id, picked)}
          >
            加入这一行
          </button>
        </div>
      </div>
    </div>
  )
}
