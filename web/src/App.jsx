import { useEffect, useState, useCallback, useRef } from 'react'
import { conn, CONN, loadConnConfig, saveConnConfig } from './lib/conn'
import { useTelemetry, useHello } from './hooks/useTelemetry'
import useFitScale from './hooks/useFitScale'
import { loadInject, applyInject } from './lib/inject'
import { loadLayout, saveLayout } from './lib/layout'
import Panel from './components/Panel'
import Connect from './Connect'
import Settings from './Settings'
import DangerConfirm from './DangerConfirm'
import EmotePicker from './EmotePicker'
import Icon from './components/Icon'

const APP_VERSION = __APP_VERSION__

export default function App() {
  const [cfg, setCfg] = useState(() => loadConnConfig())
  const [connErr, setConnErr] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [toast, setToast] = useState(null)
  const [busy, setBusy] = useState('')
  const [exeInfo, setExeInfo] = useState(null)
  const [dangerPending, setDangerPending] = useState(null)
  const [emoteOpen, setEmoteOpen] = useState(false)
  const [isFull, setIsFull] = useState(false)
  const [layout, setLayout] = useState(() => loadLayout())
  const [editing, setEditing] = useState(false)

  const { state, detail, frame } = useTelemetry()
  const { hello, actions, dangerous } = useHello()
  const toastTimer = useRef(0)

  // 布局改动立即落盘：只存本机浏览器，不上传、不同步
  useEffect(() => {
    saveLayout(layout)
  }, [layout])

  const showToast = useCallback((text, isErr) => {
    setToast({ text, err: !!isErr })
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 2600)
  }, [])

  // 全屏状态以浏览器为准：用户按 Esc 退出时也要跟着变，
  // 所以监听 fullscreenchange 而不是只靠自己的点击。
  useEffect(() => {
    const sync = () => setIsFull(!!document.fullscreenElement)
    sync()
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  const enterFull = useCallback(async () => {
    try {
      await document.documentElement.requestFullscreen()
    } catch {
      showToast('浏览器拒绝了全屏请求', true)
    }
  }, [showToast])

  const exitFull = useCallback(async () => {
    try {
      await document.exitFullscreen()
    } catch {
      showToast('退出全屏失败', true)
    }
  }, [showToast])

  // 启动时应用已保存的注入
  useEffect(() => {
    applyInject(loadInject())
  }, [])

  // 有保存的连接配置就自动连
  useEffect(() => {
    if (cfg && cfg.host && cfg.port) {
      conn.connect(cfg)
    }
    return () => conn.close(true)
    // 只在挂载时执行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (hello) {
      setExeInfo({
        exeVersion: hello.version || '',
        gameVersion: hello.gameVersion || '',
      })
    }
  }, [hello])

  const handleConnect = useCallback((next) => {
    setConnErr('')
    saveConnConfig(next)
    setCfg(next)
    conn.connect(next)
  }, [])

  const handleResetConn = useCallback(() => {
    conn.close()
    setSettingsOpen(false)
    setCfg(null)
    try {
      localStorage.removeItem('scpanel.conn')
    } catch {
      /* 忽略 */
    }
  }, [])

  /**
   * 触发动作。
   * 语义严格对应「玩家点了一下」：一次点击 → 一次触发，
   * 不排队、不重试、不循环、不定时。
   */
  const handleTrigger = useCallback(
    async (name, holdable, confirmed) => {
      // 只防同一个动作被重复点击。
      // 原来写成 if (busy) return：一个按钮响应慢会连带阻塞全部按钮，
      // 与按钮的 disabled 判定（只禁用同一个动作）不一致。
      if (busy === name) return
      setBusy(name)
      // 只有 5 个动作支持按住；按住时长取一个短值，避免长按被误当成循环
      const res = await conn.trigger(name, holdable ? 600 : 0, confirmed === true)
      setBusy('')

      if (res.status === 'OK' || res.status === 'TRIGGER_GAME_ACTION_STATUS_OK') {
        showToast('已触发')
      } else if (res.status === 'RATE_LIMITED' || res.status === 'TRIGGER_GAME_ACTION_STATUS_RATE_LIMITED') {
        showToast('操作过快，游戏暂时拒绝了这次触发', true)
      } else if (res.status === 'MAP_INACTIVE' || res.status === 'TRIGGER_GAME_ACTION_STATUS_MAP_INACTIVE') {
        showToast('当前情境下该动作不可用', true)
      } else if (res.status === 'FILTERED' || res.status === 'TRIGGER_GAME_ACTION_STATUS_FILTERED') {
        showToast('游戏当前阻止了该动作', true)
      } else if (res.status === 'UNKNOWN_ACTION' || res.status === 'TRIGGER_GAME_ACTION_STATUS_UNKNOWN_ACTION') {
        showToast('当前游戏版本没有这个动作', true)
      } else if (res.status === 'NEED_CONFIRM') {
        showToast('该动作需要二次确认', true)
      } else {
        showToast(res.message || '触发失败', true)
      }
    },
    [busy, showToast]
  )

  // 危险动作：打开确认框，确认框内部走完两步才会调用 handleTrigger
  const handleDanger = useCallback((btn) => {
    setDangerPending(btn)
  }, [])

  // 表情：点「表情」按钮只打开选择框，选中具体表情后才触发一次动作
  const handleEmoteOpen = useCallback(() => {
    setEmoteOpen(true)
  }, [])

  const handleEmotePick = useCallback(
    async (name) => {
      setEmoteOpen(false)
      await handleTrigger(name, false)
    },
    [handleTrigger]
  )

  const handleDangerConfirm = useCallback(
    async (name) => {
      setDangerPending(null)
      await handleTrigger(name, false, true)
    },
    [handleTrigger]
  )

  const connected = state === CONN.OPEN

  // 连接界面出现的条件：还没有配置，或者连接已断开。
  // 注意不能用「正在连接」标志位判断——连接失败后必须能回到表单改地址和令牌，
  // 否则用户会卡在断开页面上无从下手。
  const showConnect = !cfg || state === CONN.IDLE || state === CONN.CLOSED

  // 溢出安全网：内容超出视口时等比缩小。
  // 编辑态必须冻结：编辑条会让内容变高，缩小后按钮和方块就与正常态对不上了。
  const { wrapRef, innerRef } = useFitScale(!editing)

  if (showConnect) {
    return (
      <div className="app">
        <Connect
          initial={cfg}
          onConnect={handleConnect}
          error={state === CONN.CLOSED ? detail : connErr}
        />
      </div>
    )
  }

  return (
    <div className={'app' + (editing ? ' editing' : '')}>
      <div className="topbar">
        <div className="status">
          <span className={'dot' + (connected ? ' ok' : state === CONN.CLOSED ? ' bad' : '')} />
          <span>
            {connected ? '已连接' : state === CONN.CONNECTING ? '连接中' : '已断开'}
            {detail ? ` · ${detail}` : ''}
          </span>
        </div>
        <div className="spacer" />
        <span className="ver">v{APP_VERSION}</span>
        {/* 两个按钮互斥：已在全屏时「进入」置灰，未在全屏时「退出」置灰 */}
        <button
          className={'icon-btn' + (isFull ? ' off' : '')}
          onClick={enterFull}
          disabled={isFull}
          aria-label="进入全屏"
          title={isFull ? '已在全屏' : '进入全屏'}
        >
          <Icon name="fullscreen" />
        </button>
        <button
          className={'icon-btn' + (isFull ? '' : ' off')}
          onClick={exitFull}
          disabled={!isFull}
          aria-label="退出全屏"
          title={isFull ? '退出全屏' : '当前不在全屏'}
        >
          <Icon name="fullscreenExit" />
        </button>
        {/* 布局编辑：进入后按钮不会触发游戏动作 */}
        <button
          className={'icon-btn' + (editing ? ' on' : '')}
          onClick={() => {
            const next = !editing
            setEditing(next)
            showToast(next ? '布局编辑中：按钮不会触发动作' : '布局已保存')
          }}
          aria-label={editing ? '退出布局编辑' : '布局编辑'}
          title={editing ? '退出布局编辑' : '布局编辑'}
        >
          <Icon name="layout" />
        </button>
        <button className="icon-btn" onClick={() => setSettingsOpen(true)} aria-label="设置">
          <Icon name="settings" />
        </button>
      </div>

      <div className="fit-wrap" ref={wrapRef}>
        <div className="fit-inner" ref={innerRef}>
          {connected ? (
            <Panel
              frame={frame}
              actions={actions}
              dangerous={dangerous}
              onTrigger={handleTrigger}
              onDanger={handleDanger}
              onEmote={handleEmoteOpen}
              busy={busy}
              layout={layout}
              onLayout={setLayout}
              editing={editing}
              onDoneEdit={() => setEditing(false)}
            />
          ) : (
            <div className="connect">
              <div className="connect-card">
                <h1>{state === CONN.CONNECTING ? '正在连接…' : '连接已断开'}</h1>
                <div className="sub">{detail || '正在尝试重新连接。'}</div>
              </div>
            </div>
          )}
        </div>

        {toast ? <div className={'toast' + (toast.err ? ' err' : '')}>{toast.text}</div> : null}
      </div>

      <EmotePicker
        open={emoteOpen}
        actions={actions}
        onPick={handleEmotePick}
        onClose={() => setEmoteOpen(false)}
      />

      <DangerConfirm
        action={dangerPending}
        onCancel={() => setDangerPending(null)}
        onConfirm={handleDangerConfirm}
      />

      <Settings
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        connInfo={{ ...cfg, ...exeInfo }}
        onConnChange={setCfg}
        onResetConn={handleResetConn}
      />
    </div>
  )
}
