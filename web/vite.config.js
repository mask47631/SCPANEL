import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }

// base 用相对路径：同一份产物既能内嵌进 exe（根路径），
// 也能部署到 GitHub Pages 的 /SCPANEL/ 子路径下。
export default defineConfig({
  base: './',
  define: {
    // 版本号注入到前端，界面角落显示
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    VitePWA({
      // prompt：发现新版本时由前端提示用户，用户确认后再更新。
      // 不用 autoUpdate，避免用户正在看面板时被强行刷新。
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'SCPANEL',
        short_name: 'SCPANEL',
        description: '星际公民遥测面板（非官方）',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        orientation: 'landscape',
        start_url: './',
        scope: './',
        icons: [
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any'
          },
          {
            src: 'icon-maskable.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        // 面板数据来自 WebSocket，不能被缓存拦截
        navigateFallbackDenylist: [/\/api\//, /\/ws/],
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: false
      },
      devOptions: {
        enabled: false
      }
    })
  ],
  build: {
    // 产物要内嵌进 Go 二进制，体积越小越好
    target: 'es2022',
    cssCodeSplit: false,
    assetsInlineLimit: 8192,
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks: undefined
      }
    }
  },
  server: {
    port: 5173,
    strictPort: false
  }
})
