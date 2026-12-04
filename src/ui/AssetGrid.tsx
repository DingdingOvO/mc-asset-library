import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react'

interface AssetGridProps {
  /** useVirtualGrid 返回的网格 ref */
  gridRef?: Ref<HTMLDivElement | null>
  /** 视口外上方占位高度 */
  padTop?: number
  /** 视口外下方占位高度 */
  padBottom?: number
  /** 列宽下限 */
  minWidth?: number
  label?: string
  /**
   * 列表的「来源」标识：搜索词、分类这类一变整张列表就重排的东西。
   * 传了之后，每次变化都会重新播一遍首屏交错入场。
   */
  resetKey?: unknown
  children: ReactNode
}

/**
 * 统一网格容器。
 *
 * @why 六个列表页各自实现滚动策略：两页用 usePaged 每次追加 180 个，
 *      三页用 useVirtualGrid，剩下的一页直接全量渲染。行为不一致，视觉也不一致
 *      （区块卡片有的带边框、有的贴在一起、有的名字两行把行高撑开）。
 *      现在网格只有这一个，卡片只有 .tile 一种。
 *
 * @constraint 虚拟化由页面调用 useVirtualGrid 驱动，不在组件内部做：
 *      方块页与物品页需要把「当前视口内的 id」传给分片加载器，
 *      组件内部藏一份 visible 就得多开一个回传通道。
 *
 * ## 交错入场
 * 卡片的入场动画只在 `.asset-grid.is-entering` 期间生效（见 motion.css）。
 * 这个类在「网格第一次出现卡片」约 100ms 后加上，1.2 秒后摘掉。
 *
 * @why 虚拟滚动每滚一行都会挂载新卡片，要是每张都播入场，往下滚时整屏都在闪。
 *      把动画限制在这个窗口里，只有首屏（以及筛选后重新出现的那一屏）会播。
 * @constraint 等 100ms 再开：筛选词每敲一个字都会让列表重排，立刻开窗口等于
 *      每个字符都重播一次；等一小下，连续输入时只有停下来那一次生效。
 */
export function AssetGrid({
  gridRef,
  padTop = 0,
  padBottom = 0,
  minWidth = 132,
  label,
  resetKey,
  children,
}: AssetGridProps) {
  const innerRef = useRef<HTMLDivElement | null>(null)
  const setRef = useCallback(
    (node: HTMLDivElement | null) => {
      innerRef.current = node
      if (typeof gridRef === 'function') gridRef(node)
      else if (gridRef) gridRef.current = node
    },
    [gridRef],
  )

  const [entering, setEntering] = useState(false)
  const armed = useRef(true)
  const lastKey = useRef(resetKey)

  useEffect(() => {
    if (lastKey.current === resetKey) return
    lastKey.current = resetKey
    armed.current = true
    setEntering(false)
  }, [resetKey])

  // 每次渲染后看一眼：网格第一次出现内容时开交错窗口
  useEffect(() => {
    if (!armed.current || entering) return
    const timer = window.setTimeout(() => {
      if (armed.current && innerRef.current?.childElementCount) {
        armed.current = false
        setEntering(true)
      }
    }, 100)
    return () => window.clearTimeout(timer)
  })

  useEffect(() => {
    if (!entering) return
    const timer = window.setTimeout(() => setEntering(false), 1200)
    return () => window.clearTimeout(timer)
  }, [entering])

  return (
    <div
      ref={setRef}
      className={`asset-grid${entering ? ' is-entering' : ''}`}
      style={
        {
          '--tile-min-base': `${minWidth}px`,
          paddingTop: padTop || undefined,
          paddingBottom: padBottom || undefined,
        } as CSSProperties
      }
      aria-label={label}
    >
      {children}
    </div>
  )
}
