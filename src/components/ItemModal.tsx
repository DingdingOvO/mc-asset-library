import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ModelView, subjectPivot, type Subject, type ViewState } from './ModelView'
import { Dialog } from '@/ui'
import { ExportPanel } from './ExportPanel'
import { SoundLinks } from './SoundLinks'
import { blockAnimOf, blockFaces } from '@/lib/faceBuild'
import { DEFAULT_ROTATION, type Face3D } from '@/lib/scene'

interface ItemModalProps {
  subject: Subject | null
  version: string
  title: string
  subtitle?: string | null
  rows: { key: string; value: string }[]
  sources?: { label: string; path: string }[]
  /** 关联音效：按「物品动作」查（拾取/使用），可放置的由调用方改成方块声 */
  soundKind?: 'block' | 'item'
  soundId?: string
  /**
   * 同名方块的 id（能放进世界里的物品才有）。
   * @why 橡木原木在这页是张图标，在方块页才是完整的立体模型——
   *      两个页面是两种东西，这里只放一个入口过去，不在这页复刻视角控制。
   */
  blockId?: string | null
  /** 特殊渲染物品（盾/箱子）没有静态模型时的占位说明 */
  hint?: string
  onClose: () => void
}

/**
 * 物品详情弹窗。
 *
 * @why 它和方块/实体的详情弹窗（ModelModal）是两种东西，不该共用一个底层：
 *      物品在游戏里就是物品栏那张正对的图标——没有俯仰、没有水平转角、
 *      没有转台、没有 3D 文件。之前靠 ModelModal 加开关来兼容，结果同一个
 *      组件里一半的分支永远走不到，视角区的显示条件也越叠越长。拆开后
 *      各管各的：这边只有缩放、平移、附魔光效和音效；机位与 3D 导出
 *      留给「它同时是个方块」的人在方块页看。
 */
export function ItemModal({
  subject,
  version,
  title,
  subtitle,
  rows,
  sources = [],
  soundKind,
  soundId,
  blockId = null,
  hint,
  onClose,
}: ItemModalProps) {
  /** 附魔光效开关。开着 = 图标上叠 enchanted_glint 流动层（原版附魔观感） */
  const [glint, setGlint] = useState(false)

  const flat = subject?.kind === 'block' && Boolean(subject.flat)

  /**
   * 图标的角度：平面物品是 0/0（正对），挂方块模型的条目（原木/矿石）
   * 用模型 display.gui 里写的角度——游戏物品栏渲染方块用的就是它。
   * 这个值只随 subject 变，不开放任何控件改它。
   */
  const guiRot = useMemo<[number, number]>(() => {
    if (!subject || subject.kind !== 'block' || subject.flat) return [0, 0]
    const rot = subject.display?.rotation
    return [rot?.[0] ?? DEFAULT_ROTATION[0], rot?.[1] ?? DEFAULT_ROTATION[1]]
  }, [subject])

  /**
   * 预览画布的实际尺寸，铺满整块棋盘格（同 ModelModal 的理由：
   * 裁剪边必须落在棋盘格的边上，不能在中间切一刀）。
   */
  const viewBoxRef = useRef<HTMLDivElement>(null)
  const [viewSize, setViewSize] = useState({ w: 320, h: 320 })

  useEffect(() => {
    const node = viewBoxRef.current
    if (!node) return
    const measure = () => {
      // clientWidth/Height 而不是 getBoundingClientRect：弹窗入场是
      // scale 动画，带 transform 的尺寸每帧都变，画布会跟着抖
      const w = node.clientWidth
      const h = node.clientHeight
      if (w < 1 || h < 1) return
      const next = { w: Math.max(120, w), h: Math.max(120, h) }
      setViewSize((prev) => (prev.w === next.w && prev.h === next.h ? prev : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  /**
   * 图标只有缩放与平移可调（滚轮/拖动/双击复位都由 ModelView 内部处理，
   * 这里只是把上报的状态存起来喂给导出）。rotX/rotY 锁死在 guiRot。
   */
  const [live, setLive] = useState<ViewState>({
    rotX: guiRot[0],
    rotY: guiRot[1],
    zoom: 1,
    panX: 0,
    panY: 0,
    light: 1,
    blur: 0,
    outline: 0,
  })

  // 换一个物品就回到默认尺寸，上一个的放大不该带到下一个上
  useEffect(() => {
    setLive({
      rotX: guiRot[0],
      rotY: guiRot[1],
      zoom: 1,
      panX: 0,
      panY: 0,
      light: 1,
      blur: 0,
      outline: 0,
    })
  }, [subject, guiRot])

  /**
   * 少数物品的贴图自己会动（附魔金苹果之类的 .mcmeta 动画）。
   * @constraint 只看这个物品真正用到的贴图，不能对整个纹理池取最大值。
   */
  const blockAnim = useMemo(
    () => (subject?.kind === 'block' ? blockAnimOf(subject.faces, subject.anims) : null),
    [subject],
  )
  const blockAnimated = blockAnim !== null

  const firstFaces = useMemo(
    () => (subject?.kind === 'block' ? blockFaces(subject.faces, subject.textures, subject.anims, 0, subject.alpha) : null),
    [subject],
  )

  /** 导出的每一帧都要现算：动画贴图的 uv 要按时刻换帧 */
  const facesAt = useCallback(
    (t: number): Face3D[] => {
      if (!subject || subject.kind !== 'block') return []
      const frame = blockAnim
        ? Math.floor(Math.floor(t * 20) / blockAnim.frametime) % blockAnim.steps
        : 0
      return blockFaces(subject.faces, subject.textures, subject.anims, frame, subject.alpha)
    },
    [subject, blockAnim],
  )

  const textures = useMemo(
    () => [...new Set((firstFaces ?? []).map((face) => face.tex))],
    [firstFaces],
  )

  const pivot = useMemo(() => (subject ? subjectPivot(subject, firstFaces) : null), [subject, firstFaces])

  const empty = subject === null || (subject.kind === 'block' && subject.faces.length === 0)

  /** 动画贴图自身的循环周期，交给导出面板对齐视频时长 */
  const cycle = blockAnim ? (blockAnim.steps * blockAnim.frametime) / 20 : null

  return (
    <Dialog open onClose={onClose} label={title} className="modal--item">
      <div className="modal__view" ref={viewBoxRef}>
        {empty ? (
          <span className="entry-fallback">{hint ?? '该物品使用特殊渲染，没有静态模型'}</span>
        ) : (
          <ModelView
            subject={subject}
            version={version}
            size={viewSize.w}
            height={viewSize.h}
            fill
            interactive
            animated
            glint={glint}
            /*
              @constraint 图标不给拖动旋转。物品在游戏里就是正对的一张图，
              原木/矿石那类挂方块模型的条目也一样——转过去看到侧面轮廓
              并不是「更多信息」，只是不像物品栏了。缩放/平移/复位照常。
            */
            dragRotate={false}
            view={live}
            pivot={pivot ?? undefined}
            onViewChange={setLive}
          />
        )}

        {!empty && (
          <div className="modal__footer">
            <div className="modal__ctl">
              {blockAnimated ? (
                <span className="modal__kind">
                  贴图动画 · {blockAnim!.steps} 步 · {blockAnim!.frametime} tick/帧
                </span>
              ) : (
                <span className="modal__kind">物品图标</span>
              )}
            </div>
            <span className="modal__hint">滚轮缩放 · 拖动平移 · 双击复位</span>
          </div>
        )}
      </div>

      <div className="modal__side">
        <div className="modal__head">
          <div className="modal__title">{title}</div>
          {subtitle && <div className="modal__subtitle">{subtitle}</div>}
        </div>
        <div className="modal__body">
          <div className="kv-list">
            {rows.map((row) => (
              <div className="kv" key={row.key}>
                <span className="kv__key">{row.key}</span>
                <span className="kv__val">{row.value}</span>
              </div>
            ))}
          </div>

          {!empty && (
            <div className="viewctl">
              <div className="dl__title">
                尺寸
                <span className="dl__note">图标铺多大</span>
              </div>
              <label className="viewctl__row">
                <span>缩放</span>
                <input
                  type="range"
                  min={55}
                  max={220}
                  step={5}
                  value={Math.round(live.zoom * 100)}
                  onChange={(event) => setLive({ ...live, zoom: Number(event.target.value) / 100 })}
                />
                <b>{Math.round(live.zoom * 100)}%</b>
              </label>
            </div>
          )}

          {/*
            @constraint 物品页的附魔开关不需要条件渲染——物品都能附魔，
            只有方块/贴图那边才有「给不给」的差别。
          */}
          {!empty && (
            <div className="viewctl">
              <div className="dl__title">
                附魔光效
                <span className="dl__note">游戏里附魔物品的紫色流光</span>
              </div>
              <div className="dl__opts">
                <button
                  type="button"
                  className="chip"
                  aria-pressed={glint}
                  onClick={() => setGlint(!glint)}
                >
                  {glint ? '开' : '关'}
                </button>
                {glint && <span className="dl__note">导出的图片和视频也带光效</span>}
              </div>
            </div>
          )}

          {blockId && (
            <div className="dl">
              <div className="dl__title">
                方块形态
                <span className="dl__note">它能放进世界里</span>
              </div>
              {/*
                @why 跳过去而不是在这页复刻视角控制：同一个 id 在两个页面
                是两种东西——这边是图标，那边才是立体模型（机位/3D 导出）。
                q 一起带上，列表里就只剩它一个，落地即达。
              */}
              <Link className="chip chip--ghost" to={`/blocks?q=${blockId}&open=${blockId}`}>
                在方块页查看 →
              </Link>
            </div>
          )}

          {soundKind && soundId && (
            <div className="dl">
              <div className="dl__title">
                关联音效
                <span className="dl__note">游戏里它自己的声音</span>
              </div>
              <SoundLinks version={version} kind={soundKind} id={soundId} />
            </div>
          )}

          <details className="dl-fold">
            <summary className="dl__title">
              导出
              <span className="dl__note">图片 · 视频 · 贴图</span>
            </summary>
            <ExportPanel
              id={title}
              version={version}
              facesAt={facesAt}
              textures={textures}
              sources={sources}
              rotX={live.rotX}
              rotY={live.rotY}
              zoom={live.zoom}
              panX={live.panX}
              panY={live.panY}
              glint={glint}
              light={live.light}
              motionBlur={live.blur}
              outline={live.outline}
              pivot={pivot ?? undefined}
              fit="block"
              flat={flat}
              iconOnly
              spin={false}
              display={!flat && subject?.kind === 'block' ? (subject.display ?? null) : null}
              shadow={0}
              animated={blockAnimated}
              animKind={blockAnimated ? 'texture' : 'spin'}
              cycle={cycle}
            />
          </details>
        </div>
      </div>
    </Dialog>
  )
}
