import { useState } from 'react'
import Icon from './components/Icon'
import { defaultHostPort, isServedByExe } from './lib/conn'

/**
 * 连接界面
 * 页面由 exe 自己提供时，IP 与端口自动填好，用户只需补令牌。
 */
export default function Connect({ initial, onConnect, error }) {
  const def = defaultHostPort()
  const [host, setHost] = useState(initial?.host || def.host)
  const [port, setPort] = useState(initial?.port || def.port)
  const [token, setToken] = useState(initial?.token || '')

  const byExe = isServedByExe()

  const submit = (e) => {
    e.preventDefault()
    const h = host.trim()
    const p = port.trim()
    if (!h || !p) return
    onConnect({ host: h, port: p, token })
  }

  return (
    <div className="connect">
      <form className="connect-card" onSubmit={submit}>
        <h1>连接 SCPANEL</h1>
        <div className="sub">
          {byExe
            ? '本页由本机 exe 提供，地址已自动填好。输入访问令牌后连接。'
            : '填入 exe 界面上显示的 IP 与端口。局域网访问请填 exe 展示的局域网 IP。'}
        </div>

        <div className="field">
          <label htmlFor="host">IP 地址</label>
          <input
            id="host"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            placeholder="192.168.1.10 或 127.0.0.1"
            autoComplete="off"
            spellCheck={false}
          />
          <div className="hint">
            必须填 IP 字面量。用域名访问本页时，浏览器不会把域名当作本地地址，连接会被拦。
          </div>
        </div>

        <div className="field">
          <label htmlFor="port">端口</label>
          <input
            id="port"
            value={port}
            onChange={(e) => setPort(e.target.value)}
            placeholder="8787"
            inputMode="numeric"
            autoComplete="off"
          />
        </div>

        <div className="field">
          <label htmlFor="token">访问令牌</label>
          <input
            id="token"
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="exe 启动时显示的令牌"
            autoComplete="off"
          />
          <div className="hint">令牌只保存在本机浏览器，不会上传到任何服务器。</div>
        </div>

        <button className="btn btn-wide" type="submit">
          <Icon name="link" />
          <span className="lbl">连接</span>
        </button>

        {error ? <div className="msg err">{error}</div> : null}
      </form>
    </div>
  )
}
