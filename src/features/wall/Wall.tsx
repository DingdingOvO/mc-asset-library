/**
 * 背景墙：拿方块纹理拼一张壁纸，按比例和密度调，导出 PNG。
 *
 * @why 单独一页。它的产物是"图"，用途是当直播/视频/PPT 的背景，和查素材
 *      不是同一件事；挂在「界面」页签下会被当成 GUI 预览，找不到。
 *
 * @constraint 预览和导出必须走**同一个**渲染函数，只是尺寸不同。分开写两份
 *      的下场是预览好看、导出的格子数和预览对不上——这个仓库里已经有过一次
 *      同样的教训（tooltip 导出被裁掉一块）。
 */
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { LoadingState, Page, PageHeader, Switch } from '@/ui'
import {
  RATIOS,
  SIZES,
  WALL_PRESETS,
  WALL_EFFECTS,
  TEXTURE_NAMES,
  WALL_BLOCKS,
  parseRecipe,
  prepareWall,
  paintWallFrame,
  recipeFileName,
  recipeText,
  renderWall,
  sizeOf,
  type WallEffect,
  type WallOptions,
} from '@/lib/wall'
import { captureGif, captureMp4, captureWebp, saveBlob } from '@/lib/capture'
import { textureSrc } from '@/lib/mc'
import { useLibrary } from '@/lib/useLibrary'
import { BlockPicker } from './BlockPicker'
import './wall.css'

/** 预览宽度上限。再宽就只是白烧 CPU，导出的还是全尺寸 */
const PREVIEW_WIDTH = 1280

export default function Wall() {
  const { version, loading } = useLibrary()
  if (loading || !version) {
    return (
      <Page wide>
        <LoadingState label="正在准备方块纹理…" />
      </Page>
    )
  }
  return <WallBody version={version} />
}

function WallBody({ version }: { version: string }) {
  const preset = WALL_PRESETS[0]!
  const [ratioId, setRatioId] = useState(RATIOS[0]!.id)
  const [longEdge, setLongEdge] = useState(SIZES[1]!)
  const [cell, setCell] = useState(48)
  /** 参与铺贴的方块，可多选；每格随机挑一个 */
  const [picked, setPicked] = useState<string[]>(preset.textures)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [rotate, setRotate] = useState(false)
  const [mirror, setMirror] = useState(false)
  const [jitter, setJitter] = useState(preset.options?.jitter ?? 0)
  const [vignette, setVignette] = useState(preset.options?.vignette ?? 0.32)
  const [gap, setGap] = useState(2)
  const [tint, setTint] = useState<string | null>(preset.options?.tint ?? null)
  /** 当前套用的预设。改了方块就清空——不然按钮一直亮着，说的却不是这面墙 */
  const [presetId, setPresetId] = useState<string | null>(preset.id)
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9))
  const [stat, setStat] = useState({ cols: 0, rows: 0 })
  const [busy, setBusy] = useState(false)

  /**
   * 动画导出：效果 / 时长 / 格式。
   * @why 墙铺好之后是张静图，当直播背景或视频垫底时缺的是「一段会动的循环」。
   *      效果全部走同一条时间轴：入场 → 停留 → 出场，两端都是空画面，
   *      循环播放不跳帧。
   */
  const [effect, setEffect] = useState<WallEffect>('pop')
  const [videoDuration, setVideoDuration] = useState(5)
  const [videoFormat, setVideoFormat] = useState<'mp4' | 'webp' | 'gif'>('mp4')
  const [videoBusy, setVideoBusy] = useState(false)
  const [videoProgress, setVideoProgress] = useState(0)
  /** 动画预览：在预览画布上把当前效果循环播一遍 */
  const [playing, setPlaying] = useState(false)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [note, setNote] = useState('')
  const ratio = RATIOS.find((item) => item.id === ratioId) ?? RATIOS[0]!
  const { width, height } = sizeOf(longEdge, ratio)

  const optionsOf = useCallback(
    (scale: number): WallOptions => ({
      width: Math.max(16, Math.round(width * scale)),
      height: Math.max(16, Math.round(height * scale)),
      cell: Math.max(2, Math.round(cell * scale)),
      textures: picked,
      rotate,
      mirror,
      jitter,
      tint,
      vignette,
      gap,
      seed,
    }),
    [width, height, cell, picked, rotate, mirror, jitter, tint, vignette, gap, seed],
  )

  /**
   * 预览重绘。
   * @constraint 必须 debounce：拖密度滑块时每一帧都会触发，1080p 一次要铺
   *      八千多块，不防抖会明显卡手。
   * @constraint 播动画时让位：静态重绘会跟 rAF 循环互相覆盖，画布闪烁。
   */
  useEffect(() => {
    if (playing) return
    const canvas = canvasRef.current
    if (!canvas) return
    const scale = Math.min(1, PREVIEW_WIDTH / width)
    const timer = window.setTimeout(() => {
      void renderWall(canvas, optionsOf(scale), (id) => textureSrc(version, id)).then((result) => {
        setStat({ cols: result.cols, rows: result.rows })
      })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [optionsOf, width, version, playing])

  /**
   * 动画预览循环：当前效果在预览尺寸上循环播放。
   * @constraint 布局（格子表）只 prepare 一次，rAF 里只做绘制：每帧重新算
   *      几千格的随机布局会把动画拖成幻灯片。参数变化会走本 effect 的
   *      重建，重新 prepare 一份新布局。
   */
  useEffect(() => {
    if (!playing) return
    const canvas = canvasRef.current
    if (!canvas) return
    let alive = true
    let raf = 0
    const scale = Math.min(1, PREVIEW_WIDTH / width)
    const start = performance.now()
    let prepared: Awaited<ReturnType<typeof prepareWall>> = null
    void prepareWall(optionsOf(scale), (id) => textureSrc(version, id)).then((result) => {
      if (!alive || !result) return
      prepared = result
      canvas.width = result.options.width
      canvas.height = result.options.height
      setStat({ cols: result.cols, rows: result.rows })
    })
    const loop = (now: number) => {
      if (!alive) return
      raf = requestAnimationFrame(loop)
      if (!prepared) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const t = ((now - start) / 1000) % videoDuration
      paintWallFrame(ctx, prepared, t, videoDuration, effect)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      alive = false
      cancelAnimationFrame(raf)
    }
  }, [playing, optionsOf, width, version, videoDuration, effect])

  const exportVideo = useCallback(async () => {
    if (videoBusy) return
    setVideoBusy(true)
    setVideoProgress(0)
    setNote('')
    try {
      const prepared = await prepareWall(optionsOf(1), (id) => textureSrc(version, id))
      if (!prepared) {
        setNote('一张纹理都没加载到，导不出视频。')
        return
      }
      const draw = (ctx: CanvasRenderingContext2D, t: number) => {
        paintWallFrame(ctx, prepared, t, videoDuration, effect)
      }
      const common = { width, height, duration: videoDuration, fps: 24, backdrop: 'none' as const, draw, onProgress: setVideoProgress }
      const blob =
        videoFormat === 'mp4'
          ? await captureMp4(common)
          : videoFormat === 'webp'
            ? await captureWebp(common)
            : await captureGif(common)
      const ext = videoFormat
      saveBlob(blob, `wall-${width}x${height}-${effect}.${ext}`)
      setNote(`已导出 ${videoDuration}s 的${WALL_EFFECTS.find((item) => item.id === effect)?.zh ?? ''}动画（${ext.toUpperCase()}）。`)
    } catch (failure) {
      setNote(`导出失败：${failure instanceof Error ? failure.message : String(failure)}`)
    } finally {
      setVideoBusy(false)
      setVideoProgress(0)
    }
  }, [videoBusy, optionsOf, version, videoFormat, width, height, videoDuration, effect])

  const exportPng = useCallback(async () => {
    setBusy(true)
    try {
      const canvas = document.createElement('canvas')
      await renderWall(canvas, optionsOf(1), (id) => textureSrc(version, id))
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `wall-${width}x${height}.png`
      link.click()
      URL.revokeObjectURL(url)
    } finally {
      setBusy(false)
    }
  }, [optionsOf, version, width, height])

  /**
   * 加 / 减一种方块。
   * @constraint 至少留一种：全清等于一面空白墙，画布直接变棋盘底。
   */
  const toggleBlock = (id: string): void => {
    setPicked((list) => {
      if (list.includes(id)) return list.length === 1 ? list : list.filter((item) => item !== id)
      return [...list, id]
    })
    setPresetId(null)
  }

  /** 清空到只剩第一种，保证墙上还有东西 */
  const clearBlocks = (): void => {
    setPicked((list) => list.slice(0, 1))
    setPresetId(null)
  }

  /**
   * 套用预设。
   * @why 连暗角一起换：浅色预设配 0.32 的暗角，边上一圈灰，看着就不像浅色墙了。
   *      每档预设把自家暗角写死，人点哪一档，出来的图就是那一档该有的明暗。
   */
  const applyPreset = (id: string): void => {
    const next = WALL_PRESETS.find((item) => item.id === id)
    if (!next) return
    setPicked(next.textures)
    setTint(next.options?.tint ?? null)
    if (next.options?.vignette !== undefined) setVignette(next.options.vignette)
    if (next.options?.jitter !== undefined) setJitter(next.options.jitter)
    if (next.options?.gap !== undefined) setGap(next.options.gap)

    setPresetId(next.id)
  }

  const toggleTint = (checked: boolean): void => setTint(checked ? '#5b7cff' : null)

  const exportRecipe = (): void => {
    const options = optionsOf(1)
    const blob = new Blob([recipeText(options)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = recipeFileName(options)
    link.click()
    URL.revokeObjectURL(url)
    setNote('已导出配置，换台机器用「导入配置」读回来就是同一面墙。')
  }

  /**
   * 读回配置。
   * @constraint 只有像素宽高，没有「比例 + 长边」这两个界面上的概念，得反推：
   *      比例取最接近的那一档，长边取最接近的预设档位。反推会损失一点精度
   *      （比如 1000×563 会被归到 16:9 / 1440），所以读完会把实际尺寸写在提示里。
   */
  const importRecipe = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0]
    // 清空，否则连着读同一个文件不会再触发 change
    event.target.value = ''
    if (!file) return
    const parsed = parseRecipe(await file.text())
    if (!parsed) {
      setNote('这个文件不是背景墙配置：缺 format 或方块清单。')
      return
    }
    const next = parsed.options
    const target = next.width / next.height
    const ratioHit = RATIOS.reduce(
      (best, item) =>
        Math.abs(item.w / item.h - target) < Math.abs(best.w / best.h - target) ? item : best,
      RATIOS[0]!,
    )
    const longEdgeHit = SIZES.reduce((best, item) =>
      Math.abs(item - Math.max(next.width, next.height)) < Math.abs(best - Math.max(next.width, next.height))
        ? item
        : best,
    )
    setRatioId(ratioHit.id)
    setLongEdge(longEdgeHit)
    setCell(next.cell)
    setPicked(next.textures)
    setRotate(next.rotate)
    setMirror(next.mirror)
    setJitter(next.jitter)
    setTint(next.tint)
    setVignette(next.vignette)
    setGap(next.gap)
    setSeed(next.seed)
    setNote(`已读入${parsed.name ? `「${parsed.name}」` : '配置'}：${next.width} × ${next.height}，${next.textures.length} 种方块。`)
  }

  return (
    <Page wide>
      <PageHeader
        back={{ to: '/', label: '首页' }}
        title="背景墙"
        lead="用方块纹理铺一面墙，调好比例和密度直接导图。做直播间背景、视频封面或者 PPT 底图都行。"
        actions={
          <button type="button" className="btn btn--primary" onClick={() => void exportPng()} disabled={busy}>
            {busy ? '导出中…' : '导出 PNG'}
          </button>
        }
      />

      <div className="wall">
        <aside className="wall__panel">
          <h2 className="studio-group">
            画幅 <span className="studio-group__note">按长边算，短边自动跟随</span>
          </h2>
          <div className="ratio-grid">
            {RATIOS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="ratio"
                aria-pressed={item.id === ratioId}
                onClick={() => setRatioId(item.id)}
              >
                <span
                  className="ratio__box"
                  style={{ aspectRatio: `${item.w} / ${item.h}` }}
                  aria-hidden="true"
                />
                {item.label}
              </button>
            ))}
          </div>

          <label className="studio-field">
            <span className="studio-field__head">
              <span>长边</span>
              <b>{width} × {height}</b>
            </span>
            <select className="select" value={longEdge} onChange={(event) => setLongEdge(Number(event.target.value))}>
              {SIZES.map((item) => (
                <option key={item} value={item}>
                  {item} px
                </option>
              ))}
            </select>
          </label>

          <label className="studio-field">
            <span className="studio-field__head">
              <span>密度</span>
              <b>
                {cell} px / 格 · 约 {stat.cols} × {stat.rows} 块
              </b>
            </span>
            <input
              className="slider"
              type="range"
              min={4}
              max={48}
              step={2}
              value={cell}
              onChange={(event) => setCell(Number(event.target.value))}
            />
          </label>

          <h2 className="studio-group">
            风格 <span className="studio-group__note">先挑个预设，再改细节</span>
          </h2>
          {/*
            @why 按明暗分组，而不是一列排开：墙的用途决定的是「配亮字还是配深字」，
            跟材质好不好看无关。深色五个、浅色六个，分组之后一眼就知道往哪边找。
          */}
          {(['dark', 'light'] as const).map((tone) => (
            <div key={tone} className="preset-group">
              <span className="preset-group__label">
                {tone === 'dark' ? '深色' : '浅色'}
                <i>{tone === 'dark' ? '配亮字' : '配深字'}</i>
              </span>
              <div className="preset-list">
                {WALL_PRESETS.filter((item) => item.tone === tone).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="preset"
                    aria-pressed={item.id === presetId}
                    onClick={() => applyPreset(item.id)}
                    title={item.hint}
                  >
                    {item.zh}
                  </button>
                ))}
              </div>
            </div>
          ))}

          <h2 className="studio-group">
            方块 <span className="studio-group__note">可多选 · 共 {WALL_BLOCKS.length} 种完整方块</span>
          </h2>
          {/*
            @why 方块清单收进弹窗（二级菜单），面板上只留已选的几个：353 个方块
            平铺在侧栏里要把面板顶到几屏长，画布就再也看不见了。
            @constraint 已选的方块必须显示缩略图 + 名字 + 能点掉：混铺时最常做的
            动作就是「去掉那一个」，如果只能回弹窗里找，一次调整要点七八下。
          */}
          <div className="picked">
            {picked.map((id) => (
              <button
                key={id}
                type="button"
                className="picked__item"
                onClick={() => toggleBlock(id)}
                title={`去掉「${TEXTURE_NAMES.get(id) ?? id}」`}
              >
                <img src={textureSrc(version, id)} alt="" />
                <span>{TEXTURE_NAMES.get(id) ?? id}</span>
              </button>
            ))}
          </div>
          <button type="button" className="btn btn--ghost picked__more" onClick={() => setPickerOpen(true)}>
            选择方块…（已选 {picked.length}）
          </button>

          <h2 className="studio-group">质感</h2>
          <div className="wall__switches">
            <Switch checked={rotate} onChange={(event) => setRotate(event.target.checked)}>
              随机旋转
            </Switch>
            <Switch checked={mirror} onChange={(event) => setMirror(event.target.checked)}>
              随机镜像
            </Switch>
            <Switch checked={tint !== null} onChange={(event) => toggleTint(event.target.checked)}>
              统一色调
            </Switch>
          </div>

          <label className="studio-field">
            <span className="studio-field__head">
              <span>砖缝</span>
              <b>{gap === 0 ? '无缝' : `${gap} px`}</b>
            </span>
            <input
              className="slider"
              type="range"
              min={0}
              max={4}
              step={1}
              value={gap}
              onChange={(event) => setGap(Number(event.target.value))}
            />
          </label>

          {tint !== null && (
            <label className="studio-field">
              <span className="studio-field__head">
                <span>色调</span>
                <b>{tint}</b>
              </span>
              <input
                className="wall__color"
                type="color"
                value={tint}
                onChange={(event) => setTint(event.target.value)}
              />
            </label>
          )}

          <label className="studio-field">
            <span className="studio-field__head">
              <span>明暗抖动</span>
              <b>{Math.round((jitter / 0.22) * 100)}%</b>
            </span>
            <input
              className="slider"
              type="range"
              min={0}
              max={0.22}
              step={0.01}
              value={jitter}
              onChange={(event) => setJitter(Number(event.target.value))}
            />
          </label>

          <label className="studio-field">
            <span className="studio-field__head">
              <span>暗角</span>
              <b>{Math.round(vignette * 100)}%</b>
            </span>
            <input
              className="slider"
              type="range"
              min={0}
              max={0.9}
              step={0.02}
              value={vignette}
              onChange={(event) => setVignette(Number(event.target.value))}
            />
          </label>

          <h2 className="studio-group">
            配置 <span className="studio-group__note">存成 .json，下次直接读回来</span>
          </h2>
          <div className="studio-actions">
            <button type="button" className="btn btn--ghost" onClick={exportRecipe}>
              导出配置
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => fileRef.current?.click()}>
              导入配置
            </button>
            {/*
              @constraint input 必须 hidden 且放在按钮旁边：让浏览器自己弹文件框，
              比手搓一个拖拽区稳（移动端也能用）。
            */}
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(event) => void importRecipe(event)}
            />
          </div>
          <p className="studio-hint">
            {note || '配置里是尺寸、种子、方块和明暗；同样的配置铺出来是同一面墙。'}
          </p>

          <div className="studio-actions">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => setSeed(Math.floor(Math.random() * 1e9))}
            >
              换一片墙 ↻
            </button>
          </div>
          <p className="studio-hint">
            同一套参数下「换一片墙」只是换随机种子，尺寸和密度不变，方便对比。
          </p>

          <h2 className="studio-group">
            动画 <span className="studio-group__note">铺墙过程导成循环视频</span>
          </h2>
          <div className="wall-fx">
            {WALL_EFFECTS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="wall-fx__item"
                aria-pressed={effect === item.id}
                title={item.hint}
                onClick={() => setEffect(item.id)}
              >
                {item.zh}
              </button>
            ))}
          </div>
          <div className="wall-fx wall-fx--opts">
            <button
              type="button"
              className="wall-fx__item"
              aria-pressed={videoDuration === 3}
              onClick={() => setVideoDuration(3)}
            >
              3s
            </button>
            <button
              type="button"
              className="wall-fx__item"
              aria-pressed={videoDuration === 5}
              onClick={() => setVideoDuration(5)}
            >
              5s
            </button>
            <button
              type="button"
              className="wall-fx__item"
              aria-pressed={videoDuration === 8}
              onClick={() => setVideoDuration(8)}
            >
              8s
            </button>
            <span className="wall-fx__sep" aria-hidden="true" />
            <button
              type="button"
              className="wall-fx__item"
              aria-pressed={videoFormat === 'mp4'}
              title="H.264，PR / 剪映 / 微信都能直接读"
              onClick={() => setVideoFormat('mp4')}
            >
              MP4
            </button>
            <button
              type="button"
              className="wall-fx__item"
              aria-pressed={videoFormat === 'webp'}
              title="动画 WebP，带透明通道"
              onClick={() => setVideoFormat('webp')}
            >
              WebP
            </button>
            <button
              type="button"
              className="wall-fx__item"
              aria-pressed={videoFormat === 'gif'}
              title="GIF，兼容性最好；循环动图没有透明渐变，边缘是硬的"
              onClick={() => setVideoFormat('gif')}
            >
              GIF
            </button>
          </div>
          <div className="studio-actions">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => setPlaying((value) => !value)}
            >
              {playing ? '停止预览 ■' : '预览动画 ▶'}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={videoBusy}
              onClick={() => void exportVideo()}
            >
              {videoBusy ? `导出中 ${Math.round(videoProgress * 100)}%` : '导出视频'}
            </button>
          </div>
          {videoBusy && (
            <div className="wall-progress" role="progressbar" aria-valuenow={Math.round(videoProgress * 100)}>
              <i style={{ width: `${Math.max(4, videoProgress * 100)}%` }} />
            </div>
          )}
          <p className="studio-hint">
            {WALL_EFFECTS.find((item) => item.id === effect)?.hint}
            。首尾都是空画面，循环播放不跳帧；时长与格式随时可换。
          </p>
        </aside>

        <BlockPicker
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          version={version}
          picked={picked}
          onToggle={toggleBlock}
          onClear={clearBlocks}
        />

        <div className="wall__stage">
          <canvas ref={canvasRef} className="wall__canvas" />
          <p className="wall__meta">
            {width} × {height} · {cell} px / 格 · {stat.cols} × {stat.rows} = {stat.cols * stat.rows} 块
          </p>
        </div>
      </div>
    </Page>
  )
}
