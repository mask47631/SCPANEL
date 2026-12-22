import { useState, useEffect, useCallback } from 'react'
import Icon from './components/Icon'
import { loadInject, saveInject, applyInject, clearInject } from './lib/inject'

const APP_VERSION = __APP_VERSION__

/**
 * 设置界面
 *  - 外观：CSS 注入
 *  - 脚本：JS 注入
 *  - 关于：版本、连接信息、更新
 *
 * 注入内容存在本机 localStorage，并同步到 exe 侧配置（跨浏览器生效）。
 */
export default function Settings({ open, onClose, connInfo, onConnChange, onResetConn }) {
  const [tab, setTab] = useState('css')
  const [css, setCss] = useState('')
  const [js, setJs] = useState('')
  const [saved, setSaved] = useState(false)
  const [syncMsg, setSyncMsg] = useState('')

  useEffect(() => {
    if (!open) return
    const cur = loadInject()
    setCss(cur.css)
    setJs(cur.js)
    setSaved(false)
    setSyncMsg('')
  }, [open])

  const apply = useCallback(async () => {
    saveInject({ css, js })
    applyInject({ css, js })
    setSaved(true)

    // 同步到 exe 侧，让其他浏览器 / 设备也能拿到同一份注入
    if (connInfo && connInfo.host && connInfo.port) {
      try {
        const res = await fetch(
          `http://${connInfo.host}:${connInfo.port}/api/inject`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: 'Bearer ' + (connInfo.token || ''),
            },
            body: JSON.stringify({ css, js }),
          }
        )
        setSyncMsg(res.ok ? '已同步到 exe' : '本地已生效，同步到 exe 失败')
      } catch {
        setSyncMsg('本地已生效，未能同步到 exe')
      }
    }
  }, [css, js, connInfo])

  const reset = useCallback(() => {
    clearInject()
    setCss('')
    setJs('')
    setSaved(true)
    setSyncMsg('已清除')
  }, [])

  if (!open) return null

  return (
    <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="设置">
        <div className="modal-head">
          <Icon name="settings" className="" />
          <h2>设置</h2>
          <div className="spacer" style={{ flex: '1 1 auto' }} />
          <button className="icon-btn" onClick={onClose} aria-label="关闭">
            <Icon name="close" />
          </button>
        </div>

        <div className="modal-body">
          <div className="tabs">
            <button className={'tab' + (tab === 'css' ? ' on' : '')} onClick={() => setTab('css')}>
              外观 CSS
            </button>
            <button className={'tab' + (tab === 'js' ? ' on' : '')} onClick={() => setTab('js')}>
              脚本 JS
            </button>
            <button className={'tab' + (tab === 'conn' ? ' on' : '')} onClick={() => setTab('conn')}>
              连接
            </button>
            <button className={'tab' + (tab === 'about' ? ' on' : '')} onClick={() => setTab('about')}>
              关于
            </button>
          </div>

          {tab === 'css' && (
            <>
              <div className="sec-note">
                注入的 CSS 会追加在页面样式之后，可以覆盖任何规则。常用变量：
                <code>--fg</code> <code>--dim</code> <code>--cell-off</code>{' '}
                <code>--amber</code> <code>--red</code> <code>--bg</code>。
                例：<code>{':root{--fg:#7fd4ff}'}</code>
              </div>
              <textarea
                className="code-area"
                value={css}
                onChange={(e) => setCss(e.target.value)}
                spellCheck={false}
                placeholder="/* 在这里写 CSS，保存后立即生效 */"
              />
            </>
          )}

          {tab === 'js' && (
            <>
              <div className="sec-note">
                注入的脚本在页面加载后执行一次，作用域与页面脚本隔离。
                只在你自己的设备上运行，不会发给任何第三方。
              </div>
              <textarea
                className="code-area"
                value={js}
                onChange={(e) => setJs(e.target.value)}
                spellCheck={false}
                placeholder="// 在这里写 JS，保存后立即执行"
              />
            </>
          )}

          {tab === 'conn' && (
            <div className="about-wrap">
              <div className="about-grid">
                <div className="about-row">
                  <span className="k">exe 地址</span>
                  <span className="v">
                    {connInfo && connInfo.host ? `${connInfo.host}:${connInfo.port}` : '未连接'}
                  </span>
                </div>
                <div className="about-row">
                  <span className="k">令牌</span>
                  <span className="v">{connInfo && connInfo.token ? '已保存' : '未保存'}</span>
                </div>
                <div style={{ marginTop: '1rem' }}>
                  <button className="btn-text" onClick={onResetConn}>
                    断开并重新填写连接信息
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'about' && (
            <div className="about-wrap">
              <div className="about-grid">
                <div className="about-row">
                  <span className="k">面板版本</span>
                  <span className="v">{APP_VERSION}</span>
                </div>
                <div className="about-row">
                  <span className="k">exe 版本</span>
                  <span className="v">{connInfo && connInfo.exeVersion ? connInfo.exeVersion : '-'}</span>
                </div>
                <div className="about-row">
                  <span className="k">游戏版本</span>
                  <span className="v">{connInfo && connInfo.gameVersion ? connInfo.gameVersion : '-'}</span>
                </div>
                <div className="about-row">
                  <span className="k">遥测 API</span>
                  <span className="v">sc.game.telemetry.v1</span>
                </div>
              </div>
              <div className="disclaimer">
                SCPANEL 是非官方的第三方工具，与 Cloud Imperium Games 及 Roberts Space
                Industries 无关，未获其认可或支持。Star Citizen 是 Cloud Imperium Rights LLC
                的商标。
                <br />
                本工具只通过游戏官方提供的 Telemetry 接口读取状态并触发玩家主动发起的动作，
                不修改游戏文件、不读取游戏内存、不自动化玩法。
              </div>
            </div>
          )}
        </div>

        <div className="modal-foot">
          {syncMsg ? <span className="msg" style={{ margin: 0, marginRight: 'auto' }}>{syncMsg}</span> : null}
          {tab === 'css' || tab === 'js' ? (
            <>
              <button className="btn-text" onClick={reset}>
                清除注入
              </button>
              <button className="btn-text primary" onClick={apply}>
                {saved ? '已应用' : '保存并应用'}
              </button>
            </>
          ) : (
            <button className="btn-text primary" onClick={onClose}>
              完成
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
