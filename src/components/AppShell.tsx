import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ThemeToggle } from './ThemeToggle'
import { GlobalSearchButton } from './GlobalSearch'
import { useLibrary } from '@/lib/useLibrary'
import './globalsearch.css'

/**
 * 一级导航。
 * @why 抽成数据：顶栏与后续可能加的移动端菜单、页脚都需要同一份清单，
 *      写两遍必然漏一项。
 */
const NAV = [
  { to: '/items', label: '物品' },
  { to: '/blocks', label: '方块' },
  { to: '/entities', label: '生物' },
  { to: '/particles', label: '粒子' },
  { to: '/structures', label: '结构' },
  { to: '/browse', label: '贴图' },
  { to: '/paintings', label: '画' },
  { to: '/trims', label: '纹饰' },
  { to: '/celestial', label: '天体' },
  { to: '/mapicons', label: '地图' },
  { to: '/effects', label: '效果' },
  { to: '/banners', label: '旗帜' },
  { to: '/ui', label: '界面' },
  { to: '/text3d', label: '立体字' },
  { to: '/wall', label: '背景墙' },
  { to: '/data', label: '数据' },
  { to: '/sounds', label: '音效' },
] as const

export function AppShell() {
  const { version } = useLibrary()
  /**
   * @why 给 main 换 key：路由一变就重建这个容器，入场动画才会重放。
   *      只靠 CSS transition 没有可过渡的初末状态——旧页面在同一帧被卸载了。
   * @constraint key 只取 pathname，不能带上 search：搜索框每敲一个字都会改
   *      query，带上就会让整页闪一下。
   */
  const { pathname } = useLocation()

  /**
   * 导航里那块跟着当前页走的「药丸」。
   *
   * @why 它是绝对定位在 nav 里的一个独立元素，而不是给 .active 加背景：
   *      背景只能在一处瞬变，独立元素才能用 translate/width 从旧位置滑到新位置。
   *      首次渲染（direct: true）不播动画，否则刷新后药丸会从最左边飞过来。
   *
   * @constraint 用 offsetLeft 而不是 getBoundingClientRect：nav 在窄屏上可横向
   *      滚动，药丸是 nav 的子元素、跟着内容一起滚，所以需要的是相对内容的坐标。
   * @constraint 字体 swap 会让链接宽度在首帧后变化，fonts.ready 后必须再量一次。
   */
  const navRef = useRef<HTMLElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const firstMeasure = useRef(true)

  const measurePill = useCallback(() => {
    const nav = navRef.current
    const pill = pillRef.current
    const active = nav?.querySelector<HTMLElement>('.topbar__link.active')
    if (!nav || !pill) return
    if (!active) {
      pill.style.opacity = '0'
      return
    }
    /**
     * @constraint 先把当前项滚进可视区，再量药丸。
     *
     * 手机端十个导航项放不进 390px，导航是横向滚动的：直接打开 /sounds 时
     * 滚动位置停在最左，「音效」这一项在屏幕外——顶栏上看得见的最右一项是
     * 「界面」，用户无法判断自己在哪一页，也不知道右边还有内容。
     *
     * @constraint 用赋值而不是 scrollIntoView({behavior:'smooth'})：后者是异步的，
     * 量药丸时会读到滚动中途的坐标。offsetLeft 是相对内容算的，滚动本身不影响它。
     */
    if (nav.scrollWidth > nav.clientWidth + 1) {
      const target = active.offsetLeft + active.offsetWidth / 2 - nav.clientWidth / 2
      nav.scrollLeft = Math.max(0, Math.min(target, nav.scrollWidth - nav.clientWidth))
    }
    pill.style.opacity = '1'
    pill.style.translate = `${active.offsetLeft}px 0`
    pill.style.width = `${active.offsetWidth}px`
  }, [])

  useLayoutEffect(() => {
    measurePill()
    firstMeasure.current = false
  }, [pathname, measurePill])

  useEffect(() => {
    measurePill()
    const nav = navRef.current
    if (!nav) return
    // 窄屏上手动横滚导航时不该重新量（坐标相对内容没变），但字体就绪要量
    document.fonts?.ready.then(measurePill)
    window.addEventListener('resize', measurePill)
    const observer = new ResizeObserver(measurePill)
    observer.observe(nav)
    return () => {
      window.removeEventListener('resize', measurePill)
      observer.disconnect()
    }
  }, [measurePill])

  /**
   * 顶栏底色：页面滚过 8px 才挂 .topbar--scrolled（见 layout.css 的注释）。
   * @constraint 用 passive 监听 + 布尔短路：滚动每帧都进这个回调，
   *      状态不变时一行比较就返回，不 setState。
   */
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => {
      const next = window.scrollY > 8
      setScrolled((prev) => (prev === next ? prev : next))
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  /**
   * 工作台页面占满视口，不显示页脚。
   * @why 这些页面的外壳高度是 `100dvh - 顶栏`，页脚再占 60px 就会多出一条滚动条，
   *      画布也会被顶矮一截——`/wall` 漏在名单外时就是这样：整页多滚 59px，
   *      右下的说明文字一半压在折线外。
   */
  const fullBleed = pathname === '/ui' || pathname === '/text3d' || pathname === '/wall'

  return (
    <div className={fullBleed ? 'shell shell--full' : 'shell'}>
      <header className={scrolled ? 'topbar topbar--scrolled' : 'topbar'}>
        <Link to="/" className="topbar__brand">
          <span className="topbar__mark" aria-hidden="true">
            M
          </span>
          MC 素材库
        </Link>

        <nav ref={navRef} className="topbar__nav" aria-label="主导航">
          <span
            ref={pillRef}
            className="topbar__pill"
            data-instant={firstMeasure.current || undefined}
            aria-hidden="true"
          />
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} className="topbar__link">
              {item.label}
            </NavLink>
          ))}
        </nav>

        <span className="topbar__spacer" />
        {version && <GlobalSearchButton version={version} />}
        <ThemeToggle />
      </header>

      <main key={pathname}>
        <Outlet />
      </main>

      <footer className="footer">
        <span>
          素材版权归 Mojang Studios 与 Microsoft 所有 · 本站是非官方站点，为视频制作与学习提供参考
        </span>
        <span className="footer__build">构建 {__BUILD_TIME__.slice(0, 16).replace('T', ' ')}</span>
      </footer>
    </div>
  )
}
