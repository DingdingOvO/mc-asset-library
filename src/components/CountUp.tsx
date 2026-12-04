import { useLayoutEffect, useRef, useState } from 'react'

const format = (n: number) => n.toLocaleString('zh-CN')

/**
 * 从上一个值滚到新值的数字。
 *
 * @why 首页统计从「索引里是多少」直接跳成 final，数据到达那一刻六个数字同时
 *      闪一下。滚上去之后视线能跟上「变了多少」，也顺手告诉用户数据是刚到的。
 *
 * @constraint 不用 CSS 计数器动画：数字要带千分位，且目标值在数据到达前未知。
 *      rAF 里每帧只写一个 textContent，不触发 React 重渲染。
 * @constraint effect 只依赖 value：StrictMode 下 effect 会跑两遍，第一遍的帧被
 *      cleanup 取消、第二遍从同一个起点重滚，不能靠「只播一次」的标记位——
 *      那样第二遍会把数字直接钉在终值，开发模式下永远看不到滚动。
 */
export function CountUp({ value, duration = 900 }: { value: number; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const fromRef = useRef(0)
  const [text, setText] = useState(() => format(value))

  useLayoutEffect(() => {
    const node = ref.current
    const from = fromRef.current
    const target = format(value)
    if (!node || value === from) {
      if (node) node.textContent = target
      return
    }

    // 首次到达从 0 起滚；数字变小（换版本）或系统要求减少动效时直接落定
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce || value < from) {
      fromRef.current = value
      node.textContent = target
      setText(target)
      return
    }

    let frame = 0
    const start = performance.now()
    const tick = (now: number) => {
      // @constraint 夹到 [0, 1]：rAF 的时间戳是「这一帧开始」的时刻，可能早于
      //      effect 里取的 start，t 会是负数，ease-out 在负数段上外推成负值
      const t = Math.min(1, Math.max(0, (now - start) / duration))
      // ease-out-cubic：前快后慢，数字在末尾「落定」而不是匀速停止
      const eased = 1 - Math.pow(1 - t, 3)
      const shown = format(Math.round(from + (value - from) * eased))
      // 直接写 DOM：setState 在值与状态相同时不会触发渲染，收尾不能只靠它
      node.textContent = shown
      if (t < 1) {
        frame = requestAnimationFrame(tick)
      } else {
        // 滚完才记起点：被 cleanup 打断时下一次仍从同一个起点重滚
        fromRef.current = value
        setText(shown)
      }
    }
    // 首帧先画起点值，再从下一帧开始滚
    node.textContent = format(from)
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value, duration])

  return (
    <span ref={ref} className="countup">
      {text}
    </span>
  )
}
