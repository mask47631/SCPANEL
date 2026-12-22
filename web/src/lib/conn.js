/**
 * 与 SCPANEL.exe 的连接管理
 *
 * 协议（JSON over WebSocket）：
 *   服务端 → 客户端
 *     { type: 'hello',  version, gameVersion, actions, blocked }
 *     { type: 'frame',  data }            遥测帧（protojson，零值字段缺失）
 *     { type: 'state',  state, message }  连接状态变化
 *     { type: 'actionResult', id, status, message }
 *     { type: 'pong' }
 *   客户端 → 服务端
 *     { type: 'action', id, name, hold_ms }
 *     { type: 'ping' }
 *
 * 鉴权：令牌放在 WebSocket URL 的 token 查询参数里。
 * exe 侧同时校验令牌与动作黑名单，前端不能绕过。
 */

const RECONNECT_MIN = 1000
const RECONNECT_MAX = 15000
const PING_INTERVAL = 20000

export const CONN = {
  IDLE: 'idle',
  CONNECTING: 'connecting',
  OPEN: 'open',
  CLOSED: 'closed',
}

export class Connection {
  constructor() {
    this.ws = null
    this.url = ''
    this.state = CONN.IDLE
    this.detail = ''
    this.listeners = new Set()
    this.frameListeners = new Set()
    this.actionWaiters = new Map()
    this.retry = 0
    this.retryTimer = null
    this.pingTimer = null
    this.seq = 0
    this.closedByUser = false
  }

  /** 订阅连接状态变化，返回取消函数 */
  onState(fn) {
    this.listeners.add(fn)
    fn(this.state, this.detail)
    return () => this.listeners.delete(fn)
  }

  /** 订阅遥测帧，返回取消函数 */
  onFrame(fn) {
    this.frameListeners.add(fn)
    return () => this.frameListeners.delete(fn)
  }

  emit(state, detail) {
    this.state = state
    this.detail = detail || ''
    for (const fn of this.listeners) fn(state, this.detail)
  }

  /**
   * 建立连接。
   * @param {object} o
   * @param {string} o.host  IP 或主机名
   * @param {number|string} o.port
   * @param {string} o.token 访问令牌
   * @param {boolean} [o.secure] 使用 wss（exe 未来支持 TLS 时用）
   */
  connect({ host, port, token, secure = false }) {
    this.close(true)
    this.closedByUser = false

    const scheme = secure ? 'wss' : 'ws'
    const q = token ? `?token=${encodeURIComponent(token)}` : ''
    this.url = `${scheme}://${host}:${port}/ws${q}`

    this.emit(CONN.CONNECTING, '')
    this.open()
  }

  open() {
    let ws
    try {
      ws = new WebSocket(this.url)
    } catch (err) {
      this.emit(CONN.CLOSED, '无法建立连接：' + (err && err.message ? err.message : String(err)))
      this.scheduleReconnect()
      return
    }
    this.ws = ws

    ws.onopen = () => {
      this.retry = 0
      this.emit(CONN.OPEN, '')
      this.startPing()
    }

    ws.onmessage = (ev) => {
      let msg
      try {
        msg = JSON.parse(ev.data)
      } catch {
        return
      }
      this.handle(msg)
    }

    ws.onerror = () => {
      // onclose 会紧随其后，错误信息在 onclose 里统一处理
    }

    ws.onclose = (ev) => {
      this.stopPing()
      this.ws = null

      // 拒绝连接时浏览器不给具体原因，统一给可读提示
      let detail = ''
      if (ev.code === 1006) {
        detail = '无法连接到 exe。请确认 exe 正在运行、IP 与端口正确、令牌无误。'
      } else if (ev.code === 1008 || ev.code === 4001) {
        detail = '令牌校验失败。'
      } else if (ev.code === 4003) {
        detail = '来源被拒绝。'
      } else if (ev.reason) {
        detail = ev.reason
      }

      this.emit(CONN.CLOSED, detail)

      // 握手阶段就失败（1006）通常说明地址或令牌不对，重连意义不大，
      // 但仍按退避重试，方便 exe 重启后自动恢复。
      if (!this.closedByUser) this.scheduleReconnect()
    }
  }

  handle(msg) {
    switch (msg.type) {
      case 'frame':
        for (const fn of this.frameListeners) fn(msg.data)
        break
      case 'state':
        this.emit(this.state, msg.message || msg.state || '')
        break
      case 'actionResult': {
        const w = this.actionWaiters.get(msg.id)
        if (w) {
          this.actionWaiters.delete(msg.id)
          w(msg)
        }
        break
      }
      case 'pong':
      default:
        break
    }
  }

  startPing() {
    this.stopPing()
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }))
      }
    }, PING_INTERVAL)
  }

  stopPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer)
      this.pingTimer = null
    }
  }

  scheduleReconnect() {
    if (this.retryTimer) clearTimeout(this.retryTimer)
    const delay = Math.min(RECONNECT_MIN * Math.pow(1.6, this.retry), RECONNECT_MAX)
    this.retry += 1
    this.retryTimer = setTimeout(() => {
      if (!this.closedByUser) this.open()
    }, delay)
  }

  /**
   * 触发一个游戏动作。
   * 语义上严格对应「玩家点了一下」——每次调用只发一次，不循环、不定时。
   * @param {string} name 动作名
   * @param {number} [holdMs] 按住时长，仅 holdable 动作有效
   * @param {boolean} [confirmed] 是否已完成二次确认；危险动作必须为 true
   * @returns {Promise<{status:string,message:string}>}
   */
  trigger(name, holdMs, confirmed) {
    return new Promise((resolve) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        resolve({ status: 'FAILED', message: '未连接' })
        return
      }
      const id = String(++this.seq)
      const payload = { type: 'action', id, name }
      if (typeof holdMs === 'number' && holdMs > 0) payload.hold_ms = holdMs
      if (confirmed === true) payload.confirmed = true

      // 不让前端无限等待
      const timer = setTimeout(() => {
        if (this.actionWaiters.delete(id)) {
          resolve({ status: 'FAILED', message: '等待响应超时' })
        }
      }, 6000)

      this.actionWaiters.set(id, (msg) => {
        clearTimeout(timer)
        resolve({ status: msg.status, message: msg.message || '' })
      })

      try {
        this.ws.send(JSON.stringify(payload))
      } catch (err) {
        clearTimeout(timer)
        this.actionWaiters.delete(id)
        resolve({ status: 'FAILED', message: '发送失败' })
      }
    })
  }

  close(silent) {
    this.closedByUser = true
    this.stopPing()
    if (this.retryTimer) {
      clearTimeout(this.retryTimer)
      this.retryTimer = null
    }
    if (this.ws) {
      try {
        this.ws.close()
      } catch {
        /* 忽略 */
      }
      this.ws = null
    }
    // 清理等待中的动作请求
    for (const [, w] of this.actionWaiters) {
      w({ status: 'FAILED', message: '连接已关闭' })
    }
    this.actionWaiters.clear()
    this.retry = 0
    if (!silent) this.emit(CONN.IDLE, '')
  }
}

export const conn = new Connection()

/* ============================================================
   连接配置持久化
   令牌属敏感信息，只存在本机 localStorage，不上传任何服务器
   ============================================================ */

const KEY = 'scpanel.conn'

export function loadConnConfig() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const o = JSON.parse(raw)
    if (!o || typeof o !== 'object') return null
    return {
      host: typeof o.host === 'string' ? o.host : '',
      port: typeof o.port === 'string' || typeof o.port === 'number' ? String(o.port) : '',
      token: typeof o.token === 'string' ? o.token : '',
    }
  } catch {
    return null
  }
}

export function saveConnConfig(cfg) {
  try {
    localStorage.setItem(KEY, JSON.stringify(cfg))
  } catch {
    /* 隐私模式下可能写不进去，忽略 */
  }
}

/**
 * 页面由 exe 自己提供时（内嵌网页），地址与端口直接从 location 取，
 * 用户不需要手填。这种情况下令牌仍需输入。
 */
export function isServedByExe() {
  return typeof document !== 'undefined' && document.documentElement.dataset.scpanel === '1'
}

export function defaultHostPort() {
  if (isServedByExe()) {
    return { host: location.hostname, port: location.port || '80' }
  }
  return { host: '', port: '' }
}
