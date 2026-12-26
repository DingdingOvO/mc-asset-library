import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { CloseIcon } from '@/components/icons'
import { useDialogFocus, useScrollLock } from '@/hooks/useDialog'

interface DialogProps {
  open: boolean
  onClose: () => void
  /** 无障碍名称，读屏会念出来 */
  label: string
  children: ReactNode
  /** 追加在 .modal 上的修饰类 */
  className?: string
  style?: CSSProperties
}

/**
 * 全站唯一的弹窗基座。
 *
 * @why 之前 ModelModal / TextureDetail / ParticleModal 各写一份：一份没有 Esc、
 *      一份没有 portal、三份都没有滚动锁和焦点管理，关闭动画也各写一遍。
 *      行为差异全部收在这里，业务组件只负责内容。
 */
export function Dialog({ open, onClose, label, children, className, style }: DialogProps) {
  const [mounted, setMounted] = useState(open)
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef<number | null>(null)

  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  /**
   * 统一的退场管线：播 170ms 动画 →（可选）通知父组件 → 卸载。
   *
   * @why requestClose 与 open=false 两条路都汇到这里，只留一个计时器：
   *      受控用法（<Dialog open={visible}>）在 requestClose 播完动画后调
   *      onClose，父组件翻转 open=false，effect 再走进来时计时器已在跑，
   *      不会把退场动画重播一遍、多锁 170ms 的「已隐身弹窗」。
   */
  const playExit = useCallback((after?: () => void) => {
    if (closeTimer.current !== null) return
    setClosing(true)
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null
      after?.()
      setMounted(false)
      setClosing(false)
    }, 170)
  }, [])

  useEffect(() => {
    if (open) {
      setMounted(true)
      setClosing(false)
      return
    }
    if (!mounted) return
    playExit()
  }, [open, mounted, playExit])

  useEffect(
    () => () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current)
    },
    [],
  )

  /**
   * 关闭请求：先播退场动画，动画结束后才把 onClose 交给父组件。
   *
   * @why Dialog 的调用方几乎都是「条件渲染 + open 恒为 true」——
   *      ModelModal 里 <Dialog open onClose={onClose}>、父组件
   *      `{subject && <ModelModal/>}`。requestClose 直接调 onClose 的话，
   *      父组件当帧就卸载整个弹窗，`open=false` 的分支永远走不到，
   *      170ms 的退场动画一次都播不出来：用户看到的是「开的时候有动画、
   *      关的时候硬切」。把 onClose 推迟到退场播完，弹窗类组件一处不改，
   *      全站统一拿到关闭动画。
   * @constraint 必须防重入：遮罩 mousedown、Esc、关闭按钮可能在同一帧
   *      各触发一次，不挡住会 setTimeout 两次、关闭被调两次。
   */
  const requestClose = useCallback(() => {
    if (closing || closeTimer.current !== null) return
    playExit(() => onCloseRef.current())
  }, [closing, playExit])

  useScrollLock(mounted)
  const ref = useDialogFocus(mounted, requestClose)

  if (!mounted) return null

  return createPortal(
    <div
      className={`modal-backdrop${closing ? ' is-closing' : ''}`}
      onMouseDown={(event) => {
        // @why 用 mousedown 而不是 click：在弹窗里拖选文字，鼠标松开时落在
        //      遮罩上会触发 click，整个弹窗被误关。按下位置在遮罩上才算点击外部。
        if (event.target === event.currentTarget) requestClose()
      }}
      role="presentation"
    >
      <div
        ref={ref}
        className={`modal${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        style={style}
      >
        <button type="button" className="modal__close" onClick={requestClose} aria-label="关闭">
          <CloseIcon />
        </button>
        {children}
      </div>
    </div>,
    document.body,
  )
}
