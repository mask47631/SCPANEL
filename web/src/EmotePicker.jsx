import { useEffect, useRef } from 'react'
import { EMOTES } from './components/SystemButtons'

/**
 * 表情选择框。
 *
 * 表情有 34 个，做成 34 个按钮会占满整屏，所以收进弹窗：
 * 点「表情」按钮打开，选一个即触发并关闭。
 *
 * 点击只触发一次动作，不含任何循环或定时逻辑。
 */
export default function EmotePicker({ open, actions, onPick, onClose }) {
  const ref = useRef(null)

  // 打开时把焦点移进弹窗，Esc 关闭
  useEffect(() => {
    if (!open) return
    const el = ref.current
    if (el) el.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  // 运行时清单里没有的表情置灰——游戏版本更新可能增删
  const have = new Set(
    (actions || []).map((a) => (typeof a === 'string' ? a : a.action_name))
  )
  const list = EMOTES.map((e) => ({ ...e, ok: have.size === 0 || have.has(e.action) }))

  return (
    <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal modal-emote"
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="选择表情"
      >
        <div className="modal-head">
          <h2>选择表情</h2>
          <button className="btn-text" onClick={onClose}>
            关闭
          </button>
        </div>
        <div className="modal-body">
          <div className="emote-grid">
            {list.map((e) => (
              <button
                key={e.action}
                type="button"
                className={'btn btn-s' + (e.ok ? '' : ' off')}
                disabled={!e.ok}
                title={e.ok ? e.action : `当前游戏版本未提供 ${e.action}`}
                onClick={() => onPick(e.action)}
              >
                <span className="lbl">{e.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
