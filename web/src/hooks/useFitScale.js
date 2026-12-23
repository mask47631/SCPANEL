import { useEffect, useRef } from 'react'

/**
 * 溢出适配：内容超出视口高度时，缩小根字号让整体等比缩小。
 *
 * 为什么不用 transform: scale()：
 *   transform 只缩放绘制，不改布局盒。内容向左上收缩后，
 *   右边和下边会空出一截——这正是「右边永远空一节」的成因。
 *
 * 为什么缩根字号可行：
 *   本项目所有尺寸都基于 rem。字号一小，整体等比缩小，
 *   而布局仍然是 100% 宽度，天然铺满，不会留空白。
 *
 * 两个必须注意的点：
 *   1. 每次测量都重新读 ref——组件挂载时可能还在渲染连接界面，
 *      面板节点尚未挂载；一次性取 ref 会让缩放永远不生效。
 *   2. 复位测量之后**必须无条件写回**。曾经因为「值没变就提前返回」
 *      导致字号停在复位后的未缩放状态，缩放等于只生效了一瞬间。
 *
 * enabled 为 false 时冻结根字号（编辑态用）：
 *   编辑条会让内容变高，一旦重新测量，按钮和方块就跟着变小，
 *   与正常态对不上——摆布局时看到的尺寸就不是实际尺寸了。
 *   所以编辑态沿用正常态最近一次算出的字号、不再测量，
 *   多出来的编辑条改为滚动，见 app.css 的 .app.editing。
 */
export default function useFitScale(enabled = true) {
  const wrapRef = useRef(null)
  const innerRef = useRef(null)
  // 最近一次算出来的根字号。编辑态要沿用它，而不是回到 CSS 基准：
  // 回到基准会让按钮和方块比正常态大一圈，摆布局时看到的就不是实际尺寸。
  const appliedRef = useRef('')

  useEffect(() => {
    const root = document.documentElement
    if (!enabled) {
      root.style.fontSize = appliedRef.current
      return
    }

    let applied = ''

    const measure = () => {
      const wrap = wrapRef.current
      const inner = innerRef.current
      if (!wrap || !inner) return

      // 复位到 CSS 的 clamp 基准，量出自然高度
      root.style.fontSize = ''
      const availH = wrap.clientHeight
      const needH = inner.scrollHeight
      const availW = wrap.clientWidth
      const needW = inner.scrollWidth
      if (availH <= 0 || needH <= 0 || availW <= 0 || needW <= 0) {
        root.style.fontSize = applied
        return
      }

      // 高度与宽度都要照顾：按钮组改成不换行后，窄视口会横向溢出。
      // 留 1.5% 余量：内容会随遥测变化，卡着刚好等于会时灵时不灵。
      const sH = needH > availH ? availH / needH : 1
      const sW = needW > availW ? availW / needW : 1
      const s = Math.min(sH, sW) * 0.985
      const base = parseFloat(getComputedStyle(root).fontSize) || 16
      const next = s < 0.995 ? (base * s).toFixed(2) + 'px' : ''

      // 无条件写回：上面已经复位过，不写回就会停在未缩放状态。
      // 复位与写回在同一同步任务内完成，中间不会重绘，所以没有闪烁。
      root.style.fontSize = next
      applied = next
      appliedRef.current = next
    }

    measure()
    // 定时兜底：节点晚挂载、内容区块增减都靠它跟上
    const timer = setInterval(measure, 1200)
    window.addEventListener('resize', measure)
    window.addEventListener('orientationchange', measure)

    return () => {
      clearInterval(timer)
      window.removeEventListener('resize', measure)
      window.removeEventListener('orientationchange', measure)
      root.style.fontSize = ''
    }
  }, [enabled])

  return { wrapRef, innerRef }
}
