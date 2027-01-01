import { useMemo, useState } from 'react'
import type { Face3D, DisplayTransform } from '@/lib/scene'
import type { GltfAnimation, GltfNode } from '@/lib/gltf'
import { BACKDROPS, type Backdrop } from '@/lib/capture'
import {
  MODEL_DURATIONS,
  MODEL_RATES,
  MODEL_SIZES,
  type ModelSubject,
} from '@/lib/export/model'
import { runTarget, suggestName, targetsFor, type ExportTarget } from '@/lib/export/registry'
import { saveBlob } from '@/lib/export/types'

export interface ExportPanelProps {
  id: string
  version: string
  /** 某一时刻的面数据；t 单位是秒 */
  facesAt: (t: number) => Face3D[]
  /** 3D 导出的节点树（t 秒时刻）。不传就按 facesAt(0) 拼一个单节点模型 */
  nodesAt?: ((t: number) => GltfNode[]) | null
  /** 有骨骼动作时才给：按导出时长采样成 glTF 动画 */
  sampleAnim?: ((duration: number, fps: number, stretch: number) => GltfAnimation) | null
  /** 用到的贴图（不含 .png） */
  textures: string[]
  /** 可直接下载的源文件（相对资源根） */
  sources: { label: string; path: string }[]
  rotX: number
  rotY: number
  zoom: number
  /** 画面平移（短边比例），与预览同一份构图 */
  panX?: number
  panY?: number
  /** 附魔光效：导出每一帧都带流动紫光（视频从头到尾连续） */
  glint?: boolean
  light: number
  /** 动态模糊 / 描边强度，与预览共用同一组滑杆 */
  motionBlur?: number
  outline?: number
  fit: 'block' | 'auto'
  display?: DisplayTransform | null
  /** 平面物品（物品栏图标），导出时走同一套正面光照 */
  flat?: boolean
  /**
   * 图标导出：挂在方块模型上的物品（原木/矿石）也按图标导——
   * 没有 3D 文件组，视频是静帧（可带附魔流光）。
   */
  iconOnly?: boolean
  /** 是否允许转台，平面物品传 false（见 ModelSubject.spin） */
  spin?: boolean
  /** 转台枢轴（模型单位）；跟预览必须一致，否则导出的构图和看到的不一样 */
  pivot?: [number, number, number]
  shadow: number
  /**
   * 内容本身是否在动。false 时才做转台。
   * entity：骨骼动作；texture：.mcmeta 动画贴图；spin：静态模型转台
   */
  animated: boolean
  animKind?: 'entity' | 'texture' | 'spin'
  /**
   * 内容自身的循环周期（秒）。
   * @why 动图/视频是要循环播放的，播放时长不是周期的整数倍时，最后一帧接回第一帧
   *      会跳一下相位（腿停在半空）。传进来之后这里会把时间轴整体微缩放，
   *      让整数个周期刚好铺满 duration。
   */
  cycle?: number | null
}

/**
 * 详情页的下载区。
 *
 * @why 把「3D 文件 / 贴图 / 源文件 / 视频」放在一起，而不是给单个下载按钮：
 *      素材站真正被用到的场景是"我要把这个方块放进我的项目"，
 *      光有 PNG 没有几何体和 JSON 定义是拼不回去的。
 *
 * @constraint 格式清单全部来自 src/lib/export/registry.ts，这个组件不再自带
 *      任何 SOLIDS / FORMATS 常量。以前两处各写一份，结果工作台只有 3 种格式、
 *      模型页有 11 种，同一站里能力对不齐。
 *
 * 层次：每组 = 标题 + 若干带标签的参数行 + 一个动作按钮，按使用频率排：
 *      图片 → 视频 → 3D 文件 → 工程数据。
 * @constraint chip 只负责「选」，按钮才负责「导出」。上一版把静帧 PNG 的 chip
 *      做成点了直接导出、又和视频格式混在同一行——用户分不清哪些能点、点了
 *      会发生什么。统一成「上面选参数、下面一个按钮」之后，每组行为一致。
 * @constraint 参数行必须有标签（尺寸/背景/格式/时长/帧率）。上一版是一排排
 *      裸 chip（640px、3s、24fps 各自成行），第一次用的人不知道每排管什么。
 */
export function ExportPanel({
  id,
  version,
  facesAt,
  nodesAt = null,
  sampleAnim = null,
  textures,
  sources,
  rotX,
  rotY,
  zoom,
  panX = 0,
  panY = 0,
  glint = false,
  light,
  motionBlur = 0,
  outline = 0,
  fit,
  display,
  flat = false,
  iconOnly = false,
  spin = true,
  pivot,
  shadow,
  animated,
  animKind = 'spin',
  cycle = null,
}: ExportPanelProps) {
  const [busy, setBusy] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  /**
   * @why 导出失败要贴在面板里说，不能用 window.alert。
   *      原生弹窗会打断整个页面、在移动端还会截断长信息（真正的报错往往是
   *      一整段 WebCodecs / Canvas 的异常文本）。而且 alert 关掉之后错误就没了，
   *      用户想再看一遍只能重新点一次。
   */
  const [error, setError] = useState<string | null>(null)
  const [solidId, setSolidId] = useState('glb')
  const [videoId, setVideoId] = useState('mp4')
  const [withAnim, setWithAnim] = useState(true)
  /**
   * @constraint 默认透明，开视频时再自动切绿幕（见下面的 mp4 分支）。
   *      静帧是"素材"，用户拿去做图；默认铺一块绿幕等于每次都要先去改选项，
   *      忘了改就会得到一张绿底 PNG，抠图成本远高于"需要时自己选"。
   */
  const [backdrop, setBackdrop] = useState<Backdrop>('none')
  const [duration, setDuration] = useState(3)
  const [size, setSize] = useState(640)
  const [fps, setFps] = useState(24)

  const subject = useMemo<ModelSubject>(
    () => ({
      kind: 'model',
      id,
      version,
      facesAt,
      nodesAt,
      sampleAnim,
      textures,
      sources,
      rotX,
      rotY,
      zoom,
      panX,
      panY,
      glint,
      light,
      motionBlur,
      outline,
      fit,
      display: display ?? null,
      flat,
      pivot,
      shadow,
      animated,
      spin,
      animKind,
      cycle,
      size,
      fps,
      duration,
      backdrop,
      solid: 'glb',
      withAnim,
      onProgress: setProgress,
    }),
    [
      id, version, facesAt, nodesAt, sampleAnim, textures, sources,
      rotX, rotY, zoom, panX, panY, glint, light, motionBlur, outline, fit, display, flat, pivot,
      shadow, animated, spin, animKind, cycle, size, fps, duration, backdrop, withAnim,
    ],
  )

  const targets = useMemo(() => targetsFor(subject), [subject])
  /**
   * @constraint 平面物品（2D 图标）不提供 3D 文件组：GLB / OBJ 那些是
   *      把 16×16 贴图挤出 1 单位厚的「纸片」，拉进 DCC 里的观感一塌糊涂，
   *      用户要的就是图标本身（PNG / 动图 / 视频）。视频组保留——
   *      附魔光效、淡入淡出这类「动」的素材还是要能出视频。
   */
  const usable = flat || iconOnly ? targets.filter((item) => item.group !== '3d') : targets
  const solids = usable.filter((item) => item.group === '3d')
  const videos = usable.filter((item) => item.group === 'video')
  const stills = usable.filter((item) => item.group === 'raster')
  const data = usable.filter((item) => item.group === 'data')

  const solid = solids.find((item) => item.id === solidId) ?? solids[0] ?? null
  const video = videos.find((item) => item.id === videoId) ?? videos[0] ?? null
  const still = stills.find((item) => item.id === 'still') ?? stills[0] ?? null
  /** 只有 GLB / glTF 有动画通道；OBJ / STL 只能定格 */
  const canAnimate = Boolean(sampleAnim) && (solid?.id === 'glb' || solid?.id === 'gltf')
  /** H.264 没有 alpha，选透明导出就是一块黑底 */
  const videoAlpha = video?.id !== 'mp4'

  const run = async (target: ExportTarget) => {
    if (busy) return
    setBusy(target.id)
    setProgress(0)
    setError(null)
    try {
      const blob = await runTarget(subject, target)
      if (!blob) {
        setError('这台浏览器渲染不出这个格式，换一个试试')
        return
      }
      setError(null)
      saveBlob(blob, suggestName(subject, target))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(null)
      setProgress(0)
    }
  }

  /**
   * @why 切到不支持透明的格式时顺手把背景修好：停在"透明"上导出来就是
   *      一块黑底，用户会以为是渲染坏了。
   */
  const pickVideo = (target: ExportTarget) => {
    setVideoId(target.id)
    if (target.id === 'mp4' && backdrop === 'none') setBackdrop('green')
  }

  const disabled = Boolean(busy)
  const durationLabel = sampleAnim ? `${duration}s · ${fps}fps` : '静态模型没有骨骼动画'
  const busyLabel = `导出中 ${Math.round(progress * 100)}%`

  return (
    <div className="dl">
      {/*
        图片：最常用的动作放最前面。一个按钮 + 输出参数行（尺寸/背景），
        这两个参数同时管着视频组——改一处，两边一起生效。
      */}
      {still && (
        <div className="dl__group">
          <div className="dl__title">
            图片
            <span className="dl__note">照当前画面截一张 PNG</span>
          </div>
          <div className="dl__opts">
            <span className="dl__opt">尺寸</span>
            {MODEL_SIZES.map((item) => (
              <button
                key={item}
                type="button"
                className="chip"
                aria-pressed={size === item}
                disabled={disabled}
                onClick={() => setSize(item)}
              >
                {item}px
              </button>
            ))}
          </div>
          <div className="dl__opts">
            <span className="dl__opt">背景</span>
            {BACKDROPS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="chip chip--swatch"
                aria-pressed={backdrop === item.id}
                disabled={disabled}
                onClick={() => setBackdrop(item.id)}
              >
                <i style={{ background: item.color ?? 'transparent' }} />
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="dl__btn dl__btn--wide dl__btn--primary"
            disabled={disabled}
            onClick={() => still && void run(still)}
          >
            {busy === still.id ? busyLabel : `导出 ${still.label}`}
            <span>{size}×{size} · {backdrop === 'none' ? '透明' : '纯色'}</span>
          </button>
        </div>
      )}

      {/*
        视频：格式 / 时长 / 帧率三行参数 + 一个按钮。
        尺寸与背景沿用「图片」组的选择——同一份输出参数管两件事。
      */}
      {videos.length > 0 && (
        <div className="dl__group">
          <div className="dl__title">
            视频
            <span className="dl__note">
              {flat || iconOnly ? '静态图标 · 可带附魔光效' : animated ? (animKind === 'texture' ? '贴图动画 · 逐帧换图' : '骨骼动作 · 相机固定') : '转台 · 360° 旋转'}
            </span>
          </div>
          <div className="dl__opts">
            <span className="dl__opt">格式</span>
            {videos.map((item) => (
              <button
                key={item.id}
                type="button"
                className="chip"
                aria-pressed={video?.id === item.id}
                title={item.hint}
                disabled={disabled}
                onClick={() => pickVideo(item)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="dl__opts">
            <span className="dl__opt">时长</span>
            {MODEL_DURATIONS.map((item) => (
              <button
                key={item}
                type="button"
                className="chip"
                aria-pressed={duration === item}
                disabled={disabled}
                onClick={() => setDuration(item)}
              >
                {item}s
              </button>
            ))}
          </div>
          <div className="dl__opts">
            <span className="dl__opt">帧率</span>
            {MODEL_RATES.map((item) => (
              <button
                key={item}
                type="button"
                className="chip"
                aria-pressed={fps === item}
                disabled={disabled}
                onClick={() => setFps(item)}
              >
                {item}fps
              </button>
            ))}
          </div>
          <button
            type="button"
            className="dl__btn dl__btn--wide"
            disabled={disabled || !video}
            onClick={() => video && void run(video)}
          >
            {busy === video?.id ? busyLabel : `导出 ${video?.label ?? '视频'}`}
            <span>{size}×{size} · {duration}s · {fps}fps</span>
          </button>
          {busy === video?.id && (
            <div className="dl__bar">
              <i style={{ width: `${Math.max(4, progress * 100)}%` }} />
            </div>
          )}
          <p className="dl__hint">
            {video?.hint}
            {!videoAlpha && backdrop === 'none' ? ' · 先选一个底色' : ''}
            {` · 尺寸与背景沿用「图片」组的设置`}
          </p>
          {!videos.some((item) => item.id === 'mp4') && (
            <p className="dl__hint">当前浏览器不支持 WebCodecs，MP4 不可用，请改用 WebP / APNG。</p>
          )}
        </div>
      )}

      {/*
        3D 文件：格式 + 动作开关 + 按钮。
      */}
      {solids.length > 0 && (
        <div className="dl__group">
          <div className="dl__title">
            3D 文件
            <span className="dl__note">{solid?.hint ?? '这个对象没有可导出的几何'}</span>
          </div>
          <div className="dl__opts">
            <span className="dl__opt">格式</span>
            {solids.map((item) => (
              <button
                key={item.id}
                type="button"
                className="chip"
                aria-pressed={solid?.id === item.id}
                title={item.hint}
                disabled={disabled}
                onClick={() => setSolidId(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <label className={`dl__check${canAnimate ? '' : ' dl__check--off'}`}>
            <input
              type="checkbox"
              checked={withAnim && canAnimate}
              disabled={disabled || !canAnimate}
              onChange={(event) => setWithAnim(event.target.checked)}
            />
            包含动作
            <span>{canAnimate ? `${durationLabel} 骨骼关键帧` : solid?.id === 'obj' || solid?.id === 'stl' ? 'OBJ / STL 没有动画通道，只能定格' : durationLabel}</span>
          </label>
          <button
            type="button"
            className="dl__btn dl__btn--wide"
            disabled={disabled || !solid}
            onClick={() => solid && void run(solid)}
          >
            {busy === solid?.id ? busyLabel : `导出 ${solid?.label ?? '3D'}`}
            <span>{canAnimate ? '骨骼 + 贴图' : '几何 + 贴图'}</span>
          </button>
        </div>
      )}

      {/*
        工程数据：贴图 / 源文件 / 全部打包。按钮本身就是动作，不需要选中态。
      */}
      {data.length > 0 && (
        <div className="dl__group">
          <div className="dl__title">
            工程数据
            <span className="dl__note">贴图和 JSON 源文件</span>
          </div>
          <div className="dl__opts">
            {data.map((item) => (
              <button
                key={item.id}
                type="button"
                className="dl__btn"
                title={item.hint}
                disabled={disabled}
                onClick={() => void run(item)}
              >
                {item.label}
                <span>{item.hint.split('，')[0]}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <p className="notice notice--error" role="alert">
          导出失败：{error}
          <button type="button" className="notice__close" onClick={() => setError(null)} aria-label="关闭">
            ×
          </button>
        </p>
      )}
    </div>
  )
}
