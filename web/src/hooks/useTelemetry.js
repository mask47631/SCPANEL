import { useEffect, useRef, useState, useCallback } from 'react'
import { conn, CONN } from '../lib/conn'

/**
 * 订阅连接状态与遥测帧。
 * 返回 { state, detail, frame, hello, trigger }
 */
export function useTelemetry() {
  const [state, setState] = useState(conn.state)
  const [detail, setDetail] = useState('')
  const [frame, setFrame] = useState(null)
  const [hello, setHello] = useState(null)
  const rafRef = useRef(0)
  const pendingRef = useRef(null)

  useEffect(() => {
    const offState = conn.onState((s, d) => {
      setState(s)
      setDetail(d || '')
    })

    const offFrame = conn.onFrame((data) => {
      // 遥测 20Hz，React 没必要每次都重渲染。
      // 用 rAF 合并到屏幕刷新节奏，既不丢最新值，也不做无谓渲染。
      pendingRef.current = data
      if (rafRef.current) return
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0
        if (pendingRef.current) {
          setFrame(pendingRef.current)
          pendingRef.current = null
        }
      })
    })

    return () => {
      offState()
      offFrame()
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const trigger = useCallback((name, holdMs) => conn.trigger(name, holdMs), [])

  return { state, detail, frame, hello, setHello, trigger, connected: state === CONN.OPEN }
}

/**
 * 监听 hello 消息（动作清单等握手信息）。
 * 单独一个 hook，避免把 hello 塞进高频的 frame 通道。
 */
export function useHello() {
  const [hello, setHello] = useState(null)
  const [actions, setActions] = useState([])
  const [dangerous, setDangerous] = useState([])

  useEffect(() => {
    const orig = conn.handle.bind(conn)
    conn.handle = (msg) => {
      if (msg && msg.type === 'hello') {
        setHello(msg)
        setActions(Array.isArray(msg.actions) ? msg.actions : [])
        setDangerous(Array.isArray(msg.dangerous) ? msg.dangerous : [])
      }
      orig(msg)
    }
    return () => {
      conn.handle = orig
    }
  }, [])

  return { hello, actions, dangerous }
}
