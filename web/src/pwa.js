/**
 * PWA 注册与自更新
 *
 * 用 prompt 模式：发现新版本时不强行刷新，先问用户。
 * 面板可能正显示实时数据，擅自刷新会让用户丢失正在看的内容。
 */

import { registerSW } from 'virtual:pwa-register'

let updateReady = null

/**
 * @param {object} o
 * @param {(apply: () => void) => void} o.onNeedRefresh 发现新版本时回调，传入「立即更新」函数
 * @param {() => void} [o.onOfflineReady]
 */
export function initPWA({ onNeedRefresh, onOfflineReady }) {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return

  try {
    updateReady = registerSW({
      immediate: true,
      onNeedRefresh() {
        if (onNeedRefresh) onNeedRefresh(() => updateReady && updateReady(true))
      },
      onOfflineReady() {
        if (onOfflineReady) onOfflineReady()
      },
      onRegisteredSW(_url, reg) {
        // 每小时检查一次更新，面板可能开着很久
        if (reg && reg.active) {
          setInterval(() => {
            reg.update().catch(() => {})
          }, 60 * 60 * 1000)
        }
      },
    })
  } catch {
    /* 不支持或被禁用时静默降级，不影响面板功能 */
  }
}
