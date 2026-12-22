/**
 * 自定义注入（CSS / JS）
 *
 * 持久化策略：
 *   1. localStorage 存一份，本机即改即生效
 *   2. 连上 exe 后同步到 exe 侧配置，跨浏览器 / 跨设备也能拿到同一份
 * 写入 exe 需要令牌；失败时不影响本地生效。
 *
 * 安全说明：注入内容是用户自己写的、在用户自己的浏览器里执行，
 * 面板不向任何第三方服务器发送它。
 */

const KEY_CSS = 'scpanel.inject.css'
const KEY_JS = 'scpanel.inject.js'
const STYLE_ID = 'scpanel-inject-css'
const SCRIPT_ID = 'scpanel-inject-js'

function read(key) {
  try {
    return localStorage.getItem(key) || ''
  } catch {
    return ''
  }
}

function write(key, val) {
  try {
    localStorage.setItem(key, val)
  } catch {
    /* 忽略 */
  }
}

export function loadInject() {
  return { css: read(KEY_CSS), js: read(KEY_JS) }
}

export function saveInject({ css, js }) {
  if (typeof css === 'string') write(KEY_CSS, css)
  if (typeof js === 'string') write(KEY_JS, js)
}

/** 应用注入。重复调用会先移除旧节点再插入，避免叠加。 */
export function applyInject({ css, js }) {
  applyCss(css || '')
  applyJs(js || '')
}

function applyCss(css) {
  let el = document.getElementById(STYLE_ID)
  if (!css.trim()) {
    if (el) el.remove()
    return
  }
  if (!el) {
    el = document.createElement('style')
    el.id = STYLE_ID
    document.head.appendChild(el)
  }
  el.textContent = css
}

function applyJs(js) {
  const old = document.getElementById(SCRIPT_ID)
  if (old) old.remove()
  if (!js.trim()) return

  // 用独立的 script 元素执行，作用域隔离，不污染打包后的模块代码。
  // 不用 eval：eval 会被 CSP 拦，script 元素更接近用户「注入脚本」的预期。
  const el = document.createElement('script')
  el.id = SCRIPT_ID
  el.textContent = js
  document.body.appendChild(el)
}

export function clearInject() {
  saveInject({ css: '', js: '' })
  applyInject({ css: '', js: '' })
}
