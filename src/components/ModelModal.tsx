import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ModelView, subjectPivot, type Subject, type ViewState } from './ModelView'
import { Dialog } from '@/ui'
import { ExportPanel } from './ExportPanel'
import { SoundLinks } from './SoundLinks'
import type { AnimFile } from '@/lib/anim'
import type { Axis, DyeColor } from '@/lib/entityLayers'
import { motionOf, type Motion } from '@/lib/motion'
import { blockAnimOf, blockFaces } from '@/lib/faceBuild'
import { entityFaces } from '@/lib/entityRig'
import { nodesFromFaces, nodesFromRig, sampleAnimation } from '@/lib/gltf'
import { DEFAULT_ROTATION, ENTITY_ROTATION, FLAT_ROTATION, type Face3D } from '@/lib/scene'

interface ModelModalProps {
  subject: Subject | null
  version: string
  title: string
  subtitle?: string | null
  rows: { key: string; value: string }[]
  /** 关联音效：给注册 id 就能列出它在游戏里的声音 */
  soundKind?: 'block' | 'item' | 'entity'
  soundId?: string
  /** 动作分类要用的模型类名（实体才有） */
  modelClass?: string | null
  /** 动作数据，用来判断驱动量与测周期；实体才有 */
  animFile?: AnimFile | null
  /** 可变状态：品种、斑纹、染色…… 来自源码里的变体表 */
  axes?: Axis[]
  dyes?: DyeColor[]
  /** 是否提供附魔光效开关（物品/方块给，贴图实体不给） */
  enchantable?: boolean
  /**
   * 物品页模式：条目即使挂着方块模型（原木/矿石），也只是「物品图标」——
   * 无视角、无旋转、无 3D 导出，和游戏物品栏里的观感一致。
   */
  itemMode?: boolean
  choice?: Record<string, string>
  onChoice?: (key: string, value: string) => void
  /** 可下载的源文件，path 相对资源根（如 blockstates/stone.json） */
  sources?: { label: string; path: string }[]
  hint?: string
  onClose: () => void
}



/**
 * 详情弹窗：左边是可拖动旋转的立体模型，右边是属性、视角控制与下载。
 */
export function ModelModal({
  subject,
  version,
  title,
  subtitle,
  rows,
  sources = [],
  soundKind,
  soundId,
  modelClass,
  animFile,
  axes = [],
  dyes = [],
  enchantable = false,
  itemMode = false,
  choice = {},
  onChoice,
  hint,
  onClose,
}: ModelModalProps) {
  const [speed, setSpeed] = useState(1)
  /** 附魔光效开关。开着 = 画完模型后叠 enchanted_glint 流动层（原版附魔观感） */
  const [glint, setGlint] = useState(false)

  /**
   * 关闭动画：先播 170ms 的退场，再让父组件卸载。
   * @why 直接调用 onClose 会让整块弹窗在同一帧消失，前面的入场动画就白做了——
   *      用户感知到的是"开的时候有动画、关的时候硬切"。
   * @constraint 延迟必须小于动画时长的一半才不会显得拖沓；170ms 是入场
   *      （0.26s）的三分之二，退场比入场快一档，符合"确认过要关"的心理预期。
   * @constraint 必须防重入：蒙层点击与关闭按钮可能在同一帧各触发一次，
   *      不挡住就会 setTimeout 两次、onClose 两次。
   */

  /**
   * 动作分类：这只生物到底在走、在飞、在游，还是在划桨。
   * @why 档位不能一律给「站立 / 走动 / 行走 / 奔跑」——船没有腿，鱿鱼也不跑。
   */
  const motion = useMemo<Motion>(
    () =>
      motionOf(
        modelClass ?? null,
        animFile ?? null,
        subject?.kind === 'entity',
        subject?.kind === 'entity' ? subject.poser : null,
      ),
    [modelClass, animFile, subject],
  )

  // 换对象时档位回到该动作的默认值（走=1，飞=0.6，划=0.6…）
  useEffect(() => {
    setSpeed(motion.initial)
  }, [motion.initial, subject])

  /**
   * @why 关闭动画、Esc、遮罩点击、滚动锁、焦点圈定全部交给 Dialog：
   *      这一版之前自己实现，和 TextureDetail 那份行为对不上——一个能按 Esc 关，
   *      一个不能；一个锁背景滚动，一个不锁。
   */

  const flat = subject?.kind === 'block' && Boolean(subject.flat)
  const isEntity = subject?.kind === 'entity'
  const baseRot = flat ? FLAT_ROTATION : isEntity ? ENTITY_ROTATION : DEFAULT_ROTATION

  /**
   * 预览画布的实际尺寸，铺满整块棋盘格。
   *
   * @why 以前是「取容器短边减 24，画一个正方形」：棋盘格是矩形，画布是正方，
   *      中间那块方形区域的边界就是硬裁剪边——放大看细节时模型在方框里被切断，
   *      框外还露着一圈棋盘格，看起来像被裁进一张纸里。
   * @constraint 取容器的宽高而不是短边：裁剪边必须落在棋盘格的边上。
   *      取景按短边算（渲染内核统一口径），所以模型不会被拉变形。
   */
  const viewBoxRef = useRef<HTMLDivElement>(null)
  const [viewSize, setViewSize] = useState({ w: 320, h: 320 })

  useEffect(() => {
    const node = viewBoxRef.current
    if (!node) return
    const measure = () => {
      /**
       * @constraint 必须用 clientWidth/clientHeight，不能用 getBoundingClientRect：
       *      后者把 CSS transform 一起量进去。弹窗入场/退场是 scale 动画，
       *      每帧量到的尺寸都不一样，画布会跟着每帧重建一次——又费又抖。
       */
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
  const [view, setView] = useState<ViewState>({
    rotX: baseRot[0],
    rotY: baseRot[1],
    zoom: 1,
    panX: 0,
    panY: 0,
    light: 1,
    blur: 0,
    outline: 0,
  })

  // 换一个模型就回到默认机位，否则上一个方块的俯角会带到下一只生物上
  useEffect(() => {
    setView({ rotX: baseRot[0], rotY: baseRot[1], zoom: 1, panX: 0, panY: 0, light: 1, blur: 0, outline: 0 })
  }, [subject, baseRot])

  /**
   * 方块自己会动的只有 .mcmeta 动画贴图（水、岩浆、火、海带…）。
   * @constraint 不能对整个纹理池取最大值：池子里只要有水，所有方块都会
   *      被标成「32 帧动画」。必须只看这个方块真正用到的那些贴图。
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

  /**
   * @constraint 导出的每一帧都要现算：实体姿势随 t 变化，缓存一帧会让视频卡住不动；
   *              方块的 uv 也要按 t 换帧，否则导出来是张静止图。
   */
  const facesAt = useCallback(
    (t: number): Face3D[] => {
      if (!subject) return []
      if (subject.kind === 'entity') {
        const poses = subject.poser.pose({ t, speed, pitch: 3, yaw: 0 })
        return entityFaces(subject.rig, poses, subject.texture, subject.layers)
      }
      /**
       * @constraint 帧号要按 frametime 折算：水是每 2 tick 一帧，直接按 20fps 取帧
       *      导出的水会比游戏里快一倍，而且和屏幕上的预览对不上。
       */
      const frame = blockAnim
        ? Math.floor(Math.floor(t * 20) / blockAnim.frametime) % blockAnim.steps
        : 0
      return blockFaces(subject.faces, subject.textures, subject.anims, frame, subject.alpha)
    },
    [subject, speed, blockAnim],
  )

  /**
   * 3D 导出的节点树。
   * @why 实体走骨架节点，方块只有一个节点——方块没有可以摆姿势的部件，
   *      它的"动画"是贴图 uv 在动，导出时按时刻取对应帧即可。
   */
  const nodesAt = useCallback(
    (t: number) => {
      if (!subject) return []
      if (subject.kind === 'entity') {
        const poses = subject.poser.pose({ t, speed, pitch: 3, yaw: 0 })
        return nodesFromRig(subject.rig, subject.texture, poses)
      }
      return nodesFromFaces(facesAt(t))
    },
    [subject, speed, facesAt],
  )

  /** 只有骨骼能变成 glTF 动画通道；方块和贴图动画没有节点可动 */
  const sampleAnim = useMemo(() => {
    if (!subject || subject.kind !== 'entity') return null
    return (duration: number, fps: number, stretch: number) =>
      sampleAnimation(
        subject.rig,
        (t) => subject.poser.pose({ t, speed, pitch: 3, yaw: 0 }),
        { duration, fps, stretch, name: `${title} action` },
      )
  }, [subject, speed, title])

  const textures = useMemo(() => {
    if (!subject) return []
    if (subject.kind === 'entity') {
      return [subject.texture, ...(subject.layers ?? []).map((layer) => layer.texture)]
    }
    return [...new Set((firstFaces ?? []).map((face) => face.tex))]
  }, [subject, firstFaces])

  const pivot = useMemo(() => (subject ? subjectPivot(subject, firstFaces) : null), [subject, firstFaces])

  const animated = subject?.kind === 'entity'
  const empty = subject === null || (subject.kind === 'block' && subject.faces.length === 0)

  /**
   * 内容自身多久循环一次，交给导出面板去对齐时长。
   * @why 实体是行走步态（左右腿各迈一次），贴图动画是整条帧序列跑完一遍。
   *      两者都不是"想多长就多长"，不告诉导出器，末帧就会停在半个动作上。
   */
  const cycle = animated
    ? motion.cycle != null
      ? motion.cycle * (speed / motion.initial || 1)
      : null
    : blockAnim
      ? (blockAnim.steps * blockAnim.frametime) / 20
      : null

  /**
   * @constraint 必须挂到 body 上：顶栏是 sticky + backdrop-filter，会把弹窗
   *      顶部几十像素压住（标题正好在那一段）。fixed + z-index 在 main 内部
   *      压不过它，只有脱离这棵子树才行。
   */
  return (
    <Dialog open onClose={onClose} label={title} className="modal--block">
        <div className="modal__view" ref={viewBoxRef}>
          {empty ? (
            <span className="entry-fallback">{hint ?? '没有可用的立体模型'}</span>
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
                @constraint 平面物品不给拖动旋转：它只有 1 像素厚，转到侧面是一条
                被拉伸的边缘列，看起来像渲染坏了。游戏里物品也从来不在转台上，
                它就是物品栏里那张正对的图标。缩放与复位照常可用。
              */
              dragRotate={!flat && !itemMode}
              speed={speed}
              view={view}
              pivot={pivot ?? undefined}
              onViewChange={setView}
            />
          )}

          {/*
            @constraint 控件与提示必须留在正常流里，不能绝对定位压在画布上。
            画布铺满整块区域后，浮层会随模型大小变化飘位置：手机上它们叠成
            两行盖住模型底部，桌面端压在深色方块上读不出来。放进底栏后
            高度由内容决定，画布自动让出这一条。
          */}
          {!empty && (
            <div className="modal__footer">
              <div className="modal__ctl">
                {animated ? (
                  <>
                    <span className="modal__kind">{motion.label}</span>
                    {motion.stops.length > 1 &&
                      motion.stops.map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          className="chip chip--ghost"
                          aria-pressed={speed === item.value}
                          onClick={() => setSpeed(item.value)}
                        >
                          {item.label}
                        </button>
                      ))}
                  </>
                ) : blockAnimated ? (
                  <span className="modal__kind">
                    贴图动画 · {blockAnim!.steps} 步 · {blockAnim!.frametime} tick/帧
                  </span>
                ) : flat || itemMode ? (
                  <span className="modal__kind">物品图标</span>
                ) : (
                  <span className="modal__kind">静态模型 · 转台预览</span>
                )}
              </div>
              <span className="modal__hint">
                {flat || itemMode ? '滚轮缩放 · 双击复位' : '拖动旋转 · 右键平移 · 滚轮缩放 · 双击复位'}
              </span>
            </div>
          )}
        </div>

        <div className="modal__side">
          <div className="modal__head">
            <div className="modal__title">{title}</div>
            {subtitle && <div className="modal__subtitle">{subtitle}</div>}
          </div>
          {/*
            @constraint 物品页不渲染视角区——不管是平面物品还是挂了方块
                  模型的条目（原木/矿石），它们都只是「物品栏里的那张图标」，
                  没有「俯仰/水平」这个概念，更不能转。滚轮缩放 + 双击复位
                  就是全部可调项。立体方块模型（方块页）才需要精确机位。
          */}
          {!empty && !flat && !itemMode && (
            <details className="viewctl-fold">
              {/*
                @why 整块视角控件默认收起。信息栏里它排在最前、体积又最大
                      （俯仰/水平/缩放三个滑杆 + 质感折叠 + 重置按钮），
                      属性表、状态、音效、导出全被它挤到滚动线以下——
                      而绝大多数时候视角靠拖动/滚轮/双指就够了，滑杆只在
                      「想精确对某个角度」的时候才需要。
                      收起时 summary 显示当前机位一行字，导出仍然按这个来。
              */}
              <summary className="dl__title">
                <span>视角</span>
                <span className="dl__note">
                  {Math.round(view.rotX)}° / {Math.round(((view.rotY + 180) % 360 + 360) % 360 - 180)}° · {Math.round(view.zoom * 100)}%
                  {view.panX || view.panY ? ` · 已平移` : ''}
                </span>
              </summary>
              <div className="viewctl">
                <label className="viewctl__row">
                  <span>俯仰</span>
                  <input
                    type="range"
                    min={-86}
                    max={86}
                    step={1}
                    value={Math.round(view.rotX)}
                    onChange={(event) => setView({ ...view, rotX: Number(event.target.value) })}
                  />
                  <b>{Math.round(view.rotX)}°</b>
                </label>
                <label className="viewctl__row">
                  <span>水平</span>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={Math.round(((view.rotY + 180) % 360 + 360) % 360 - 180)}
                    onChange={(event) => setView({ ...view, rotY: Number(event.target.value) })}
                  />
                  <b>{Math.round(((view.rotY + 180) % 360 + 360) % 360 - 180)}°</b>
                </label>
                <label className="viewctl__row">
                  <span>缩放</span>
                  <input
                    type="range"
                    min={55}
                    max={220}
                    step={5}
                    value={Math.round(view.zoom * 100)}
                    onChange={(event) => setView({ ...view, zoom: Number(event.target.value) / 100 })}
                  />
                  <b>{Math.round(view.zoom * 100)}%</b>
                </label>
                <details className="viewctl__more">
                  <summary>
                    <span>质感</span>
                    <span className="dl__note">光照 · 模糊 · 描边</span>
                  </summary>
                  <label className="viewctl__row">
                    <span>光照</span>
                    <input
                      type="range"
                      min={60}
                      max={145}
                      step={5}
                      value={Math.round(view.light * 100)}
                      onChange={(event) => setView({ ...view, light: Number(event.target.value) / 100 })}
                    />
                    <b>{Math.round(view.light * 100)}%</b>
                  </label>
                  <label className="viewctl__row">
                    <span>动态模糊</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(view.blur * 100)}
                      onChange={(event) => setView({ ...view, blur: Number(event.target.value) / 100 })}
                    />
                    <b>{Math.round(view.blur * 100)}%</b>
                  </label>
                  <label className="viewctl__row">
                    <span>描边</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(view.outline * 100)}
                      onChange={(event) => setView({ ...view, outline: Number(event.target.value) / 100 })}
                    />
                    <b>{Math.round(view.outline * 100)}%</b>
                  </label>
                </details>
                <button
                  type="button"
                  className="chip chip--ghost"
                  onClick={() => setView({ rotX: baseRot[0], rotY: baseRot[1], zoom: 1, panX: 0, panY: 0, light: 1, blur: 0, outline: 0 })}
                >
                  重置视角
                </button>
              </div>
            </details>
          )}
          <div className="modal__body">
            <div className="kv-list">
              {rows.map((row) => (
                <div className="kv" key={row.key}>
                  <span className="kv__key">{row.key}</span>
                  <span className="kv__val">{row.value}</span>
                </div>
              ))}
            </div>

            {axes.length > 0 && onChoice && (
              <div className="viewctl">
                <div className="dl__title">
                  状态
                  <span className="dl__note">源码里的可变参数，换一个就换一张皮</span>
                </div>
                {axes.map((axis) => (
                  <label className="viewctl__row viewctl__row--select" key={axis.k}>
                    <span>{axis.zh}</span>
                    <select
                      value={choice[axis.k] ?? (axis.dye ? (axis.default ?? 'none') : 'none')}
                      onChange={(event) => onChoice(axis.k, event.target.value)}
                    >
                      {axis.dye
                        ? [
                            <option value="none" key="none">
                              无
                            </option>,
                            ...dyes.map((dye) => (
                              <option value={dye.k} key={dye.k}>
                                {dye.zh}
                              </option>
                            )),
                          ]
                        : (axis.opts ?? []).map((opt) => (
                            <option value={opt.k} key={opt.k}>
                              {opt.zh}
                            </option>
                          ))}
                    </select>
                  </label>
                ))}
              </div>
            )}

            {flat && (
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
                    value={Math.round(view.zoom * 100)}
                    onChange={(event) => setView({ ...view, zoom: Number(event.target.value) / 100 })}
                  />
                  <b>{Math.round(view.zoom * 100)}%</b>
                </label>
              </div>
            )}

            {enchantable && (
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
                  {glint && (
                    <span className="dl__note">导出的图片和视频也带光效</span>
                  )}
                </div>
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

            {/**
              * @why 导出面板默认收起。
              *      它是信息栏里最高的一块（实测 570px，比属性 + 音效加起来
              *      还高），而它的三组选项——3D 文件、图片、视频——一次只
              *      用得上其中一组。常驻展开等于让用户每次打开详情页都要先
              *      滚过一堆暂时不用的按钮才能看到音效。
              *      收起不是删功能：summary 上写清里面有什么，点一下原样展开。
              */}
            <details className="dl-fold">
              <summary className="dl__title">
                导出
                {/* @constraint 平面物品没有 3D 组（见 ExportPanel 的 usable 过滤），
                      summary 写上「3D 文件」是在预告一个不存在的分组 */}
                <span className="dl__note">{flat || itemMode ? '图片 · 视频 · 贴图' : '3D 文件 · 图片 · 视频'}</span>
              </summary>
              <ExportPanel
                id={title}
                version={version}
                facesAt={facesAt}
                nodesAt={nodesAt}
                sampleAnim={sampleAnim}
                textures={textures}
                sources={sources}
                rotX={view.rotX}
                rotY={view.rotY}
                zoom={view.zoom}
                panX={view.panX}
                panY={view.panY}
                glint={glint}
                light={view.light}
                motionBlur={view.blur}
                outline={view.outline}
                pivot={pivot ?? undefined}
                fit={subject?.kind === 'entity' ? 'auto' : 'block'}
                flat={flat}
                itemMode={itemMode}
                spin={!flat && !itemMode}
                display={subject?.kind === 'block' && !flat ? (subject.display ?? null) : null}
                shadow={subject?.kind === 'entity' ? 1 : 0}
                animated={Boolean(animated) || blockAnimated}
                animKind={animated ? 'entity' : blockAnimated ? 'texture' : 'spin'}
                cycle={cycle}
              />
            </details>
          </div>
        </div>
    </Dialog>
  )
}
