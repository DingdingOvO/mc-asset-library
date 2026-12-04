import { useCallback, useState } from 'react'
import { flushSync } from 'react-dom'
import { MoonIcon, SunIcon } from './icons'
import { resetOutlineColor } from '@/lib/scene'

type Theme = 'light' | 'dark'

const STORAGE_KEY = 'theme'

function readTheme(): Theme {
  // @why 内联脚本已在首帧写入 data-theme，这里直接读回，保证按钮图标与实际一致
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(readTheme)

  const toggle = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    const next: Theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'

    const apply = () => {
      setTheme(next)
      document.documentElement.dataset.theme = next
      // @why 描边色取自主题前景色并做了缓存，不失效的话切主题后仍是旧色
      resetOutlineColor()
      try {
        localStorage.setItem(STORAGE_KEY, next)
      } catch {
        // 隐私模式下写入失败可忽略，主题仍在当前会话生效
      }
    }

    /**
     * 主题切换用 View Transition 从按钮位置扩散（keyframes 见 motion.css）。
     * @why 包在 startViewTransition 里时 React 的更新必须同步刷进去：
     *      默认的并发渲染会等浏览器截图之后才改 DOM，新主题根本没进截图。
     * @constraint 三种情况直接走老路：浏览器不支持、系统要求减少动效、
     *      页面正在被打印/截图（transition 类型不是页面切换）。
     */
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!doc.startViewTransition || reduce) {
      apply()
      return
    }

    const rect = event.currentTarget.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    // 半径要能盖到离圆心最远的那个角
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
    document.documentElement.style.setProperty('--vt-x', `${x}px`)
    document.documentElement.style.setProperty('--vt-y', `${y}px`)
    document.documentElement.style.setProperty('--vt-r', `${radius}px`)

    doc.startViewTransition(() => {
      flushSync(apply)
    })
  }, [])

  return (
    <button
      type="button"
      className="btn btn--ghost btn--icon"
      onClick={toggle}
      title={theme === 'dark' ? '切换到浅色' : '切换到深色'}
      aria-label={theme === 'dark' ? '切换到浅色' : '切换到深色'}
    >
      {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
    </button>
  )
}
