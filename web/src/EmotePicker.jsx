import { useEffect, useRef } from 'react'
import { EMOTES, EMOTE_GROUPS } from './components/SystemButtons'

/**
 * 表情选择框。
 *
 * 表情有 34 个，做成 34 个按钮会占满整屏，所以收进弹窗：
 * 点「表情」按钮打开，选一个即触发并关闭。
 * 弹窗内按「动作 / 表情」分两组，避免 34 个混在一起难找。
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
  // 同样不做「清单为空就当作都有」的兜底：游戏没连上时全部置灰。
  const list = EMOTES.map((e) => ({ ...e, ok: have.has(e.action) }))

  return (
    <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal modal-emote"
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="选择动作或表情"
      >
        <div className="modal-head">
          <h2>选择动作或表情</h2>
          <button className="btn-text" onClick={onClose}>
            关闭
          </button>
        </div>
        <div className="modal-body">
          {EMOTE_GROUPS.map((g) => {
            const items = list.filter((e) => e.group === g.id)
            if (items.length === 0) return null
            return (
              <div className="emote-sec" key={g.id}>
                <div className="emote-sec-h">
                  {g.label}
                  <span className="emote-sec-n">{items.length}</span>
                </div>
                <div className="emote-grid">
                  {items.map((e) => (
                    <button
                      key={e.action}
                      type="button"
                      className={'btn btn-s' + (e.ok ? '' : ' off')}
                      disabled={!e.ok}
                      title={
                        have.size === 0
                          ? '未获取到游戏动作清单（游戏未运行或遥测未连接）'
                          : e.ok
                            ? e.label
                            : `当前游戏版本未提供 ${e.action}`
                      }
                      onClick={() => onPick(e.action)}
                    >
                      <span className="lbl">{e.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
