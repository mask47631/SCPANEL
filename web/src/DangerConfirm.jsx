import { useState, useEffect, useRef } from 'react'
import Icon from './components/Icon'

/**
 * 危险动作二次确认
 *
 * 游戏端对这些动作没有确认机制，一旦触发立即执行。
 * 这里强制两步：先让人看清后果，再要求明确点「确认执行」。
 *
 * 取消任何一步都不会发出触发请求。
 */
export default function DangerConfirm({ action, onCancel, onConfirm }) {
  const [step, setStep] = useState(1)
  const cancelRef = useRef(null)

  useEffect(() => {
    setStep(1)
  }, [action])

  // 打开时把焦点放到「取消」上，避免误触确认
  useEffect(() => {
    if (cancelRef.current) cancelRef.current.focus()
  }, [step])

  // Esc 取消
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  if (!action) return null

  const isDanger = action.level === 'danger'

  return (
    <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="modal modal-danger" role="alertdialog" aria-modal="true" aria-label="危险操作确认">
        <div className="modal-head">
          <Icon name="warn" />
          <h2>{step === 1 ? '危险操作' : '最后确认'}</h2>
        </div>

        <div className="modal-body">
          <div className="danger-name">{action.label}</div>
          <div className="danger-desc">{action.desc}</div>

          {step === 1 ? (
            <div className="danger-note">
              游戏不会对这个操作再弹确认，一旦发出立即执行。
              <br />
              请确认你确实要这么做。
            </div>
          ) : (
            <div className="danger-note danger-final">
              即将执行 <b>{action.label}</b>。这是最后一步确认。
              <br />
              取消则不会发出任何指令。
            </div>
          )}

          <div className="danger-steps">
            <span className={'step-dot' + (step >= 1 ? ' on' : '')}>1</span>
            <span className="step-line" />
            <span className={'step-dot' + (step >= 2 ? ' on' : '')}>2</span>
            <span className="step-text">第 {step} 步，共 2 步</span>
          </div>
        </div>

        <div className="modal-foot">
          <button className="btn-text" ref={cancelRef} onClick={onCancel}>
            取消
          </button>
          {step === 1 ? (
            <button className="btn-text danger-outline" onClick={() => setStep(2)}>
              我已了解，继续
            </button>
          ) : (
            <button
              className={'btn-text danger-solid' + (isDanger ? '' : ' risky')}
              onClick={() => onConfirm(action.action)}
            >
              确认执行
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
