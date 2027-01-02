import { useCallback, useRef, useState } from 'react'
import { MoonIcon, SunIcon } from './icons'
import { resetOutlineColor } from '@/lib/scene'

type Theme = 'light' | 'dark'

const STORAGE_KEY = 'theme'

function readTheme(): Theme {
  // @why 内联脚本已在首帧写入 data-theme，这里直接读回，保证按钮图标与实际一致
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

/**
 * 主题切换：从按钮位置扩一个纯色圆，盖满全屏的瞬间换肤，再淡出。
 *
 * @why 不用 View Transition。它的流程是「截旧屏 → 改 DOM 重绘 → 截新屏 →
 *      双份全屏纹理上跑裁剪动画」，画布卡片多的页面上这两次截图就是
 *      一次实打实的卡顿——问题出在流程本身，不是曲线参数。
 *
 *      这套把贵的部分挪到看不见的地方：
 *      1. 扩圆是一个圆 div 的 transform: scale，只动合成层，零截图；
 *      2. data-theme 的全页重绘发生在圆盖满全屏**之后**——那一下
 *         再慢也是盖在纯色底下做的，用户看不见；
 *      3. 新主题那一帧提交后再 180ms 淡出圆面，圆色 = 新主题底色，
 *         淡出时新旧画面无缝衔接。
 *
 * @constraint 圆色取 --bg-flip（「另一个主题的页面底色」）：换肤后
 *      再读 var(--bg) 拿到的已经是新值，必须在换肤前取。
 * @constraint 连点防重入：上一次没播完就再点，先把上一次收尾
 *      （移除圆、按当时的主题落库），再从当前主题算下一次。
 */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(readTheme)
  /** 正在进行的擦除的收尾函数；null = 空闲 */
  const active = useRef<(() => void) | null>(null)

  const toggle = useCallback(() => {
    const root = document.documentElement
    const next: Theme = root.dataset.theme === 'dark' ? 'light' : 'dark'

    const apply = () => {
      root.dataset.theme = next
      // @why 描边色取自主题前景色并做了缓存，不失效的话切主题后仍是旧色
      resetOutlineColor()
      try {
        localStorage.setItem(STORAGE_KEY, next)
      } catch {
        // 隐私模式下写入失败可忽略，主题仍在当前会话生效
      }
    }

    // 上一次还没播完：先收尾（移除圆、按当时主题落库），再开新的
    const settle = active.current
    active.current = null
    if (settle) settle()
    else {
      // 空闲时也应清一下可能的残留（动画 reject 路径不保证清干净）
      document.querySelectorAll('.theme-wipe').forEach((node) => node.remove())
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply()
      setTheme(next)
      return
    }

    // 圆心 = 按钮中心；半径盖到最远的角（2% 余量收尾干脆）
    const rect = (document.querySelector('.btn--icon[title*="切换"]') as HTMLElement | null)
      ?.getBoundingClientRect()
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 40
    const y = rect ? rect.top + rect.height / 2 : 28
    const radius =
      Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) * 1.02

    const targetBg = getComputedStyle(root).getPropertyValue('--bg-flip').trim() || '#0c0d10'

    const wipe = document.createElement('div')
    wipe.className = 'theme-wipe'
    wipe.style.left = `${x - radius}px`
    wipe.style.top = `${y - radius}px`
    wipe.style.width = `${radius * 2}px`
    wipe.style.height = `${radius * 2}px`
    wipe.style.backgroundColor = targetBg
    document.body.appendChild(wipe)

    /** 旧浏览器没有 Web Animations：直接换肤，圆都省了 */
    if (typeof wipe.animate !== 'function') {
      wipe.remove()
      apply()
      setTheme(next)
      return
    }

    let finished = false
    const cleanup = () => {
      if (finished) return
      finished = true
      wipe.remove()
    }
    // 被下一次切换打断时：把圆拿掉，按当前主题补落库（apply 可能还没跑）
    active.current = () => {
      cleanup()
      try {
        localStorage.setItem(
          STORAGE_KEY,
          root.dataset.theme === 'dark' ? 'dark' : 'light',
        )
      } catch {
        // 同上
      }
    }

    wipe
      .animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], {
        duration: 240,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      })
      .finished.then(async () => {
        if (finished) return
        // 圆已盖满全屏：换肤（全页重绘在纯色底下进行）
        apply()
        setTheme(next)
        // 等新主题那一帧真的提交了再淡出——双 rAF 跨过本帧，尾巴再留一拍
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        await new Promise((resolve) => setTimeout(resolve, 60))
        if (finished) return
        const fade = wipe.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 180,
          easing: 'ease-out',
        })
        await fade.finished
        cleanup()
        if (active.current) active.current = null
      })
      .catch(() => {
        // 动画被取消（连点收尾）或其他异常：清理即可，主题由调用方落
        cleanup()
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
