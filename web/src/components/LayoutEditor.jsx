import { useRef, useState } from 'react'
import { SIZE_MIN, SIZE_MAX, SIZE_STEP, exportLayout, importLayout } from '../lib/layout'

/**
 * 布局编辑工具条
 *
 * 全局按钮大小 + 添加行 + 恢复默认 + 导出/导入 + 完成。
 * 「恢复默认」会丢掉用户摆好的布局，所以要点两次才生效。
 */
export default function LayoutEditor({ layout, onGlobalSize, onAddRow, onReset, onImport, onDone }) {
  const fileRef = useRef(null)
  const [msg, setMsg] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)

  const onFile = async (e) => {
    const f = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!f) return
    try {
      onImport(await importLayout(f))
      setMsg('已导入布局')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : '导入失败')
    }
  }

  return (
    <div className="layout-bar">
      <span className="layout-bar-t">布局编辑</span>

      <label className="row-ctl">
        全局按钮大小
        <input
          type="range"
          min={SIZE_MIN}
          max={SIZE_MAX}
          step={SIZE_STEP}
          value={layout.globalSize}
          aria-label="全局按钮大小"
          onChange={(e) => onGlobalSize(Number(e.target.value))}
        />
        <span className="num row-size-v">{layout.globalSize.toFixed(2)}rem</span>
      </label>

      <button className="btn-text" onClick={onAddRow}>
        + 添加一行
      </button>

      <span className="row-spacer" />

      {msg ? <span className="layout-msg">{msg}</span> : null}

      <button
        className={'btn-text' + (confirmReset ? ' danger-outline' : '')}
        onClick={() => {
          if (confirmReset) {
            onReset()
            setConfirmReset(false)
            setMsg('已恢复默认布局')
          } else {
            setConfirmReset(true)
          }
        }}
        onBlur={() => setConfirmReset(false)}
      >
        {confirmReset ? '再点一次确认恢复' : '恢复默认'}
      </button>

      <button className="btn-text" onClick={() => exportLayout(layout)}>
        导出
      </button>
      <button className="btn-text" onClick={() => fileRef.current && fileRef.current.click()}>
        导入
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        style={{ display: 'none' }}
        onChange={onFile}
      />

      <button className="btn-text primary" onClick={onDone}>
        完成
      </button>
    </div>
  )
}
