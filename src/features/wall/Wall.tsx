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
  TEXTURE_GROUPS,
  WALL_PRESETS,
  WALL_TEXTURES,
  parseRecipe,
  recipeFileName,
  recipeText,
  renderWall,
  sizeOf,
  type WallOptions,
} from '@/lib/wall'
import { textureSrc } from '@/lib/mc'
import { useLibrary } from '@/lib/useLibrary'
import './wall.css'

/** 某个方块属于哪一族。方块是全库唯一的，找不到就退回第一族 */
function familyOf(id: string): string {
  const hit = TEXTURE_GROUPS.find((group) => group.items.some((item) => item.id === id))
  return hit?.id ?? TEXTURE_GROUPS[0]!.id
}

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
  /** 铺墙的方块：只用一种。混铺会让每格颜色都不一样，整面墙变花 */
  const [texture, setTexture] = useState(preset.texture)
  /**
   * 当前看的材质族。182 种全铺出来要滚十几屏，一次只显示一族。
   * @why 初值取「当前方块所在的那一族」而不是第一族：默认预设是苔石砖，
   *      停在「石」族时下面一个选中的都没有，看着像没选中任何方块。
   */
  const [family, setFamily] = useState(() => familyOf(preset.texture))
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
      texture,
      rotate,
      mirror,
      jitter,
      tint,
      vignette,
      gap,
      seed,
    }),
    [width, height, cell, texture, rotate, mirror, jitter, tint, vignette, gap, seed],
  )

  /**
   * 预览重绘。
   * @constraint 必须 debounce：拖密度滑块时每一帧都会触发，1080p 一次要铺
   *      八千多块，不防抖会明显卡手。
   */
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const scale = Math.min(1, PREVIEW_WIDTH / width)
    const timer = window.setTimeout(() => {
      void renderWall(canvas, optionsOf(scale), (id) => textureSrc(version, id)).then((result) => {
        setStat({ cols: result.cols, rows: result.rows })
      })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [optionsOf, width, version])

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
   * 换方块。
   * @why 单选而不是多选：多选是把两三种材质混着铺，格子挨着就因为明暗不同而跳，
   *      一面墙看下来像补丁。想要层次靠暗角和缝，不靠堆材质。
   */
  const pickTexture = (id: string): void => {
    setTexture(id)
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
    setTexture(next.texture)
    setFamily(familyOf(next.texture))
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
    setNote('已导出配方，换台机器用「导入配方」读回去就是同一面墙。')
  }

  /**
   * 读回配方。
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
      setNote('这个文件不是背景墙配方：缺 format 或方块清单。')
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
    setTexture(next.texture)
    setFamily(familyOf(next.texture))
    setRotate(next.rotate)
    setMirror(next.mirror)
    setJitter(next.jitter)
    setTint(next.tint)
    setVignette(next.vignette)
    setGap(next.gap)
    setSeed(next.seed)
    setNote(`已读入${parsed.name ? `「${parsed.name}」` : '配方'}：${next.width} × ${next.height}，方块 ${next.texture.replace('block/', '')}。`)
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
            方块 <span className="studio-group__note">一次只用一种 · 共 {WALL_TEXTURES.length} 种</span>
          </h2>
          {/*
            @why 分族而不是一次铺完：一百八十多种方块平铺下来要滚十几屏，面板一进来
            就被材质淹没。分族之后每屏十几二十个，仍然比按 id 猜名字好挑。
            @constraint 族按钮上要带「这一族已经选了几个」——切到别的族时，
            已选的材质看不见了，不给数字会让人以为选择丢了。
          */}
          <div className="family-row">
            {TEXTURE_GROUPS.map((group) => (
              <button
                key={group.id}
                type="button"
                className="family"
                aria-pressed={group.id === family}
                onClick={() => setFamily(group.id)}
              >
                {group.zh}
                {/* 当前选中的方块在别的族里时，靠这个小点提醒，不然切过去像丢了选择 */}
                {group.items.some((item) => item.id === texture) && <i className="family__dot" />}
              </button>
            ))}
          </div>
          <div className="chips chips--tight">
            {(TEXTURE_GROUPS.find((group) => group.id === family)?.items ?? []).map((item) => (
              <button
                key={item.id}
                type="button"
                className="chip"
                aria-pressed={item.id === texture}
                onClick={() => pickTexture(item.id)}
              >
                {item.zh}
              </button>
            ))}
          </div>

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
            配方 <span className="studio-group__note">存成 .json，下次直接读回来</span>
          </h2>
          <div className="studio-actions">
            <button type="button" className="btn btn--ghost" onClick={exportRecipe}>
              导出配方
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => fileRef.current?.click()}>
              导入配方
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
            {note || '配方里是尺寸、种子、方块和明暗；同样的配方铺出来是同一面墙。'}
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
        </aside>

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
