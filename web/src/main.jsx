import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/base.css'
import './styles/app.css'
import App from './App'
import { initPWA } from './pwa'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
)

// PWA：发现新版本时弹提示，用户确认后再更新
initPWA({
  onNeedRefresh(apply) {
    const ok = window.confirm('SCPANEL 有新版本可用，是否立即更新？\n\n更新会重新加载页面。')
    if (ok) apply()
  },
})
