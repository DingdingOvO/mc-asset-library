/**
 * 背景墙：拿方块纹理拼一张壁纸，按比例、砖型、材质、光影逐项调，导出 PNG/JPEG/WebP。
 *
 * @why 单独一页。它的产物是"图"，用途是当直播/视频/PPT 的背景，和查素材
 *      不是同一件事；挂在「界面」页签下会被当成 GUI 预览，找不到。
 * @why 参数面板分折叠组而不是分页签：这一页的自由度是"随时拧一下看看"，
 *      分页签会逼人在两页之间来回跳。折叠组能把 30 多个参数压在一屏里，
 *      常用的两组默认展开，剩下的点开才占地方。
 *
 * @constraint 预览和导出必须走**同一个**渲染函数，只是整体等比缩放。分开写两份
 *      的下场是预览好看、导出的格子数和预览对不上——这个仓库里已经有过一次
 *      同样的教训（tooltip 导出被裁掉一块）。缩放时格子尺寸保持浮点，格数才严格相等。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { LoadingState, Page, PageHeader, Switch } from '@/ui'
import {
  DEFAULT_WALL,
  MASKS,
  PATTERNS,
  RATIOS,
  SIZES,
  TEXTURE_GROUPS,
  WALL_PRESETS,
  decodeWall,
  encodeWall,
  renderWall,
  sizeOf,
  textureName,
  type TextureResolver,
  type WallMask,
  type WallOptions,
  type WallPattern,
  type TintMode,
} from '@/lib/wall'
import { loadTextures, textureSrc, type Texture } from '@/lib/mc'
import { useLibrary } from '@/lib/useLibrary'
import './wall.css'

/** 预览最大边长。超过这个就等比缩小，避免 4K + 高密度时每拖一下就卡住 */
const PREVIEW_MAX = 1400
/** 块数超过这个值给一句提醒，别让人以为页面卡死了 */
const BUSY_CELLS = 120000

type ExportFormat = 'png' | 'jpeg' | 'webp'

const FORMATS: { id: ExportFormat; zh: string; ext: string }[] = [
  { id: 'png', zh: 'PNG', ext: 'png' },
  { id: 'jpeg', zh: 'JPEG', ext: 'jpg' },
  { id: 'webp', zh: 'WebP', ext: 'webp' },
]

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
  const [options, setOptions] = useState<WallOptions>(() => readHash() ?? DEFAULT_WALL)
  const [customs, setCustoms] = useState<{ id: string; url: string }[]>([])
  const [stat, setStat] = useState({ cols: 0, rows: 0, used: 0, missing: [] as string[] })
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [format, setFormat] = useState<ExportFormat>('png')
  const [quality, setQuality] = useState(0.92)
  const [note, setNote] = useState<string | null>(null)
  const [lib, setLib] = useState<Texture[] | null>(null)
  const [query, setQuery] = useState('')
  const [texGroup, setTexGroup] = useState(TEXTURE_GROUPS[0]!.id)
  const [recipeName, setRecipeName] = useState('')
  const [saved, setSaved] = useState<SavedRecipe[]>(loadSaved)
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')

  const canvasRef = useRef<HTMLCanvasElement>(null)
  /** 自动补渲染的次数，避免网络断掉时无限重画 */
  const autoRetry = useRef(0)
  /** 渲染序号，用来丢弃迟到的旧结果 */
  const renderToken = useRef(0)

  const patch = useCallback((next: Partial<WallOptions>): void => {
    setOptions((prev) => ({ ...prev, ...next }))
  }, [])

  const resolve = useCallback<TextureResolver>(
    (id) => {
      const custom = customs.find((item) => item.id === id)
      if (custom) return custom.url
      // @constraint 自定义纹理被删掉之后，配方里还留着这个 id，不能退回成
      //      `.../textures/custom:xx.png` 这种必然 404 的地址
      if (id.startsWith('custom:')) return null
      return textureSrc(version, id)
    },
    [customs, version],
  )

  /**
   * 预览重绘。
   * @constraint 必须 debounce：拖密度滑块时每一帧都会触发，1080p 一次要铺
   *      上千块，不防抖会明显卡手。
   *
   * @why 画在离屏 canvas 上，全部完成后再一次性贴到可见画布：`renderWall`
   *      第一件事就是重设 width/height，也就是清空。直接画在可见画布上的话，
   *      每次换材质都会先闪一下透明底（要等新纹理下载），看着像挂掉了。
   *      离屏画完再贴，旧图会一直留着直到新图就绪。
   */
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const scale = Math.min(1, PREVIEW_MAX / Math.max(options.width, options.height))
    const timer = window.setTimeout(() => {
      const token = ++renderToken.current
      const off = document.createElement('canvas')
      void renderWall(off, scaled(options, scale), resolve).then((result) => {
        // @constraint 慢的那次渲染不许覆盖快的那次：连点预设时前一张的 promise
        //      可能后到，贴上去就成了"点了 A 显示 B"
        if (token !== renderToken.current) return
        if (canvas.width !== off.width) canvas.width = off.width
        if (canvas.height !== off.height) canvas.height = off.height
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.imageSmoothingEnabled = false
          ctx.clearRect(0, 0, canvas.width, canvas.height)
          ctx.drawImage(off, 0, 0)
        }
        setStat({ cols: result.cols, rows: result.rows, used: result.used, missing: result.missing })
        /**
         * @why 素材站偶发 502，第一次进页面很可能撞上一张拉不下来，画布上就少一块
         *      或者干脆空着。自动补两次，人不用去点"重试"；次数写死是为了避免
         *      网络真断的时候无限重画。
         */
        if (result.missing.length > 0 && autoRetry.current < 2) {
          autoRetry.current += 1
          window.setTimeout(() => setRetry((n) => n + 1), 600)
        }
      })
    }, 140)
    return () => window.clearTimeout(timer)
  }, [options, resolve, retry])

  const cells = stat.cols * stat.rows

  const exportImage = useCallback(async () => {
    setBusy(true)
    setNote(null)
    try {
      const canvas = document.createElement('canvas')
      await renderWall(canvas, options, resolve)
      let source = canvas
      if (format !== 'png') {
        /**
         * @why JPEG 没有透明通道，直接把透明底转 JPEG 会得到一片黑。
         *      垫一层白再转，是唯一不会让人以为"导坏了"的做法。
         */
        const flat = document.createElement('canvas')
        flat.width = canvas.width
        flat.height = canvas.height
        const ctx = flat.getContext('2d')
        if (ctx) {
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, flat.width, flat.height)
          ctx.drawImage(canvas, 0, 0)
          source = flat
        }
      }
      const mime = format === 'png' ? 'image/png' : format === 'jpeg' ? 'image/jpeg' : 'image/webp'
      const blob = await new Promise<Blob | null>((done) => source.toBlob(done, mime, quality))
      if (!blob) {
        setNote('浏览器没能生成图片，换个格式试试')
        return
      }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `wall-${options.width}x${options.height}.${format === 'jpeg' ? 'jpg' : format}`
      link.click()
      URL.revokeObjectURL(url)
      setNote(`已导出 ${options.width} × ${options.height}`)
    } finally {
      setBusy(false)
    }
  }, [options, resolve, format, quality])

  const loadLib = useCallback(() => {
    if (lib) return
    void loadTextures(version).then((file) => {
      setLib(file.items.filter((item) => item.g === 'block'))
    })
  }, [lib, version])

  const results = useMemo(() => {
    if (!lib || query.trim() === '') return []
    const key = query.trim().toLowerCase()
    return lib
      .filter(
        (item) =>
          item.p.toLowerCase().includes(key) ||
          item.n.includes(key) ||
          (item.e ?? '').toLowerCase().includes(key),
      )
      .slice(0, 30)
  }, [lib, query])

  const toggleTexture = (id: string): void => {
    setOptions((prev) => {
      const hit = prev.layers.find((item) => item.id === id)
      if (hit) {
        // @constraint 至少留一种，全不选等于一面空白墙
        if (prev.layers.length === 1) return prev
        return { ...prev, layers: prev.layers.filter((item) => item.id !== id) }
      }
      return { ...prev, layers: [...prev.layers, { id, weight: 50 }] }
    })
  }

  const setWeight = (id: string, weight: number): void => {
    setOptions((prev) => ({
      ...prev,
      layers: prev.layers.map((item) => (item.id === id ? { ...item, weight } : item)),
    }))
  }

  const applyPreset = (id: string): void => {
    const preset = WALL_PRESETS.find((item) => item.id === id)
    if (!preset) return
    // 预设只覆盖它写了的项，画幅尺寸这类跟风格无关的参数保持不变
    setOptions((prev) => ({ ...prev, ...preset.patch }))
    setNote(`套用了「${preset.zh}」`)
  }

  const upload = (files: FileList | null): void => {
    if (!files || files.length === 0) return
    const added: { id: string; url: string }[] = []
    Array.from(files).forEach((file, index) => {
      if (!file.type.startsWith('image/')) return
      const id = `custom:${file.name.replace(/\.[^.]+$/, '') || `自上传${index + 1}`}`
      const reader = new FileReader()
      reader.onload = () => {
        const url = String(reader.result)
        setCustoms((prev) => [...prev.filter((item) => item.id !== id), { id, url }])
        setOptions((prev) => {
          if (prev.layers.some((item) => item.id === id)) {
            return { ...prev, layers: prev.layers.map((item) => (item.id === id ? { ...item, weight: 50 } : item)) }
          }
          return { ...prev, layers: [...prev.layers, { id, weight: 50 }] }
        })
      }
      reader.readAsDataURL(file)
      added.push({ id, url: '' })
    })
    if (added.length > 0) setNote('自定义纹理已加进列表，会一直铺到同一个种子换掉为止')
  }

  const copyRecipe = async (): Promise<void> => {
    const text = encodeWall(options)
    try {
      await navigator.clipboard.writeText(text)
      setNote('配方已复制，粘到聊天窗口或者存起来都行')
    } catch {
      /**
       * @constraint 剪贴板写入在非安全上下文/无权限时会抛错。这里不能只弹一句
       *      "失败了"——配方是这一页唯一的可携带产物，必须让用户拿到文本，
       *      所以把内容塞进导入框让他手动复制。
       */
      setImportText(text)
      setImportOpen(true)
      setNote('浏览器不让写剪贴板，配方放在下面的框里了，手动复制一下')
    }
  }

  /**
   * @why 用文本框导入而不是只做 `clipboard.readText()`：读剪贴板要权限，
   *      Firefox 干脆不支持，点了没反应的按钮比多点一步更糟。
   */
  const applyImport = (): void => {
    const parsed = decodeWall(importText)
    if (!parsed) {
      setNote('这段不像配方，没敢动现在的设置')
      return
    }
    setOptions(parsed)
    setNote('配方已套用')
  }

  const saveRecipe = (): void => {
    const name = recipeName.trim() || `配方 ${saved.length + 1}`
    // 同名直接覆盖：反复调同一面墙时不该越存越多
    const next = [{ name, options }, ...saved.filter((item) => item.name !== name)].slice(0, 12)
    setSaved(next)
    persistSaved(next)
    setRecipeName('')
    setNote(`已存下「${name}」，下次打开还在`)
  }

  const removeRecipe = (name: string): void => {
    const next = saved.filter((item) => item.name !== name)
    setSaved(next)
    persistSaved(next)
  }

  const ratio = RATIOS.find(
    (item) => Math.abs(item.w / item.h - options.width / options.height) < 0.0001,
  )
  const longEdge = Math.max(options.width, options.height)

  /** 拖动画布平移墙面：比找滑块快得多 */
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number; cw: number; ch: number; scale: number } | null>(
    null,
  )

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>): void => {
    const canvas = canvasRef.current
    if (!canvas) return
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      ox: options.offsetX,
      oy: options.offsetY,
      cw: Math.max(1, options.cell * options.aspect),
      ch: Math.max(1, options.cell),
      // canvas 是按真实像素渲染再靠 CSS 缩到页面上的，拖动要按这个比例换算
      scale: canvas.width > 0 ? (canvas.clientWidth || canvas.width) / canvas.width : 1,
    }
    canvas.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>): void => {
    const drag = dragRef.current
    if (!drag) return
    const perW = Math.max(1, drag.cw * drag.scale)
    const perH = Math.max(1, drag.ch * drag.scale)
    patch({
      offsetX: wrap(drag.ox + (event.clientX - drag.x) / perW),
      offsetY: wrap(drag.oy + (event.clientY - drag.y) / perH),
    })
  }

  const onPointerUp = (): void => {
    dragRef.current = null
  }

  return (
    <div className="wall-page">
      <PageHeader
        back={{ to: '/', label: '首页' }}
        title="背景墙"
        lead="方块纹理铺一面墙。砖型、密度、错缝、倒角、颗粒、遮罩全都能拧，画布还能直接拖着挪。"
        actions={
          <button type="button" className="btn btn--primary" onClick={() => void exportImage()} disabled={busy}>
            {busy ? '导出中…' : `导出 ${format.toUpperCase()}`}
          </button>
        }
      />

      <div className="wall">
        <aside className="studio-panel wall__panel">
          <Fold title="画幅" note={ratio ? ratio.label : '自定义'} initialOpen>
            <div className="ratio-grid">
              {RATIOS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="ratio"
                  aria-pressed={item.id === (ratio?.id ?? '')}
                  onClick={() => {
                    const size = sizeOf(longEdge, item)
                    patch({ width: size.width, height: size.height })
                  }}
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

            <div className="studio-row">
              <label className="studio-field">
                <span className="studio-field__head">
                  <span>宽</span>
                </span>
                <input
                  className="input"
                  type="number"
                  min={64}
                  max={8192}
                  step={1}
                  value={options.width}
                  onChange={(event) => patch({ width: clamp(Number(event.target.value), 64, 8192) })}
                />
              </label>
              <label className="studio-field">
                <span className="studio-field__head">
                  <span>高</span>
                </span>
                <input
                  className="input"
                  type="number"
                  min={64}
                  max={8192}
                  step={1}
                  value={options.height}
                  onChange={(event) => patch({ height: clamp(Number(event.target.value), 64, 8192) })}
                />
              </label>
            </div>

            <label className="studio-field">
              <span className="studio-field__head">
                <span>按长边缩放到</span>
                <b>{ratio ? ratio.label : '自定义比例'}</b>
              </span>
              <select
                className="select"
                value={SIZES.includes(longEdge) ? longEdge : 0}
                onChange={(event) => {
                  const value = Number(event.target.value)
                  if (value <= 0) return
                  const w = options.width >= options.height ? value : Math.round((value * options.width) / options.height)
                  const h = options.width >= options.height ? Math.round((value * options.height) / options.width) : value
                  patch({ width: w, height: h })
                }}
              >
                {!SIZES.includes(longEdge) && <option value={0}>当前 {longEdge} px</option>}
                {SIZES.map((item) => (
                  <option key={item} value={item}>
                    {item} px
                  </option>
                ))}
              </select>
            </label>
          </Fold>

          <Fold title="材质" note={`${options.layers.length} 种`} initialOpen>
            <div className="preset-list">
              {WALL_PRESETS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="preset"
                  onClick={() => applyPreset(item.id)}
                  title={item.hint}
                >
                  {item.zh}
                </button>
              ))}
            </div>

            {/*
              @why 按家族切成页签而不是一屏铺完：六类一百多张全摊开要占三四屏，
              面板一进来就被材质淹了，反而找不到"砖型"「留白」。一次只显示一族，
              高度稳定，挑材质还是两步（先选族，再点方块）。
            */}
            <div className="segmented segmented--wrap segmented--family">
              {TEXTURE_GROUPS.map((group) => (
                <button
                  key={group.id}
                  type="button"
                  className="segmented__item"
                  aria-pressed={texGroup === group.id}
                  onClick={() => setTexGroup(group.id)}
                >
                  {group.zh}
                </button>
              ))}
            </div>
            <div className="chips chips--tight">
              {(TEXTURE_GROUPS.find((group) => group.id === texGroup)?.items ?? []).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="chip"
                  aria-pressed={options.layers.some((layer) => layer.id === item.id)}
                  onClick={() => toggleTexture(item.id)}
                >
                  {item.zh}
                </button>
              ))}
            </div>

            <label className="studio-field">
              <span className="studio-field__head">
                <span>全库搜索</span>
                <b>{lib ? `${lib.length} 张方块纹理` : '点一下加载'}</b>
              </span>
              <input
                className="input"
                type="search"
                placeholder="搜纹理，比如「苔石」"
                value={query}
                onFocus={loadLib}
                onChange={(event) => {
                  loadLib()
                  setQuery(event.target.value)
                }}
              />
            </label>
            {results.length > 0 && (
              <div className="chips chips--tight">
                {results.map((item) => (
                  <button
                    key={item.p}
                    type="button"
                    className="chip chip--tex"
                    aria-pressed={options.layers.some((layer) => layer.id === item.p)}
                    onClick={() => toggleTexture(item.p)}
                    title={item.p}
                  >
                    <img src={textureSrc(version, item.p)} alt="" loading="lazy" />
                    {item.n}
                  </button>
                ))}
              </div>
            )}

            <label className="upload">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={(event) => {
                  upload(event.target.files)
                  event.target.value = ''
                }}
              />
              <span>＋ 传自己的图当砖</span>
            </label>

            <div className="wlist">
              {options.layers.map((layer) => {
                const src = resolve(layer.id)
                return (
                  <div key={layer.id} className="wrow">
                    {src ? <img className="wrow__thumb" src={src} alt="" /> : <span className="wrow__thumb wrow__thumb--none" />}
                    <span className="wrow__name" title={layer.id}>
                      {textureName(layer.id)}
                    </span>
                    <input
                      className="slider wrow__slider"
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={layer.weight}
                      onChange={(event) => setWeight(layer.id, Number(event.target.value))}
                      aria-label={`${textureName(layer.id)} 权重`}
                    />
                    <b className="wrow__val">{layer.weight}</b>
                    <button
                      type="button"
                      className="wrow__del"
                      onClick={() => toggleTexture(layer.id)}
                      aria-label={`去掉 ${textureName(layer.id)}`}
                    >
                      ×
                    </button>
                  </div>
                )
              })}
            </div>
            <p className="studio-hint">
              权重是这个材质出现的比例，不是透明度。全调到 0 会退回成只用第一种。
            </p>
          </Fold>

          <Fold title="砖型" note={`${Math.round(options.cell)}×${Math.round(options.cell * options.aspect)} px`} initialOpen>
            <NumberField label="格高" value={options.cell} min={3} max={256} step={1} unit="px" onChange={(value) => patch({ cell: value })} />
            <Slider label="砖宽比" value={options.aspect} min={0.25} max={6} step={0.05} format={(value) => `${value.toFixed(2)} × 格高`} onChange={(value) => patch({ aspect: value })} />
            <div className="wall__switches">
              <Switch checked={options.bond} onChange={(event) => patch({ bond: event.target.checked })}>
                错缝砌筑
              </Switch>
            </div>
            {options.bond && (
              <Slider label="错缝位移" value={options.bondShift} min={0} max={1} step={0.02} format={(value) => `${Math.round(value * 100)}% 格`} onChange={(value) => patch({ bondShift: value })} />
            )}
            <div className="studio-row">
              <Slider label="水平平移" value={options.offsetX} min={-1} max={1} step={0.01} format={(value) => `${Math.round(value * 100)}%`} onChange={(value) => patch({ offsetX: value })} />
              <Slider label="垂直平移" value={options.offsetY} min={-1} max={1} step={0.01} format={(value) => `${Math.round(value * 100)}%`} onChange={(value) => patch({ offsetY: value })} />
            </div>
            <Slider label="砖缝" value={options.gap} min={0} max={10} step={0.5} format={(value) => (value === 0 ? '不画缝' : `${value} px`)} onChange={(value) => patch({ gap: value })} />
            {options.gap > 0 && (
              <>
                <ColorField label="缝的颜色" value={options.gapColor} onChange={(value) => patch({ gapColor: value })} />
                <Slider label="缝的浓度" value={options.gapAlpha} min={0} max={1} step={0.02} format={(value) => `${Math.round(value * 100)}%`} onChange={(value) => patch({ gapAlpha: value })} />
              </>
            )}
            <Slider label="内缩" value={options.inset} min={0} max={0.45} step={0.01} format={(value) => (value === 0 ? '贴满' : `${Math.round(value * 100)}%`)} onChange={(value) => patch({ inset: value })} />
            <Slider label="倒角高光" value={options.bevel} min={0} max={1} step={0.02} format={(value) => (value === 0 ? '关' : `${Math.round(value * 100)}%`)} onChange={(value) => patch({ bevel: value })} />
            <div className="wall__switches">
              <Switch checked={options.bg !== null} onChange={(event) => patch({ bg: event.target.checked ? '#14161a' : null })}>
                填底色
              </Switch>
            </div>
            {options.bg !== null && <ColorField label="底色" value={options.bg} onChange={(value) => patch({ bg: value })} />}
          </Fold>

          <Fold title="分布" note={PATTERNS.find((item) => item.id === options.pattern)?.zh}>
            <div className="segmented">
              {PATTERNS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="segmented__item"
                  aria-pressed={options.pattern === item.id}
                  onClick={() => patch({ pattern: item.id as WallPattern })}
                  title={item.hint}
                >
                  {item.zh}
                </button>
              ))}
            </div>
            <NumberField label="结块尺寸" value={options.patch} min={1} max={12} step={1} unit="格" onChange={(value) => patch({ patch: value })} />
            <p className="studio-hint">
              结块尺寸只在「块状 / 斜织 / 棋盘」下有用；「渐变」按材质列表的顺序过渡，把想要的色排在前面就行。
            </p>
          </Fold>

          <Fold title="质感" note={options.wobble > 0 ? '手砌感' : undefined}>
            <div className="wall__switches">
              <Switch checked={options.rotate} onChange={(event) => patch({ rotate: event.target.checked })}>
                随机旋转
              </Switch>
              <Switch checked={options.mirror} onChange={(event) => patch({ mirror: event.target.checked })}>
                随机镜像
              </Switch>
            </div>
            <Slider label="明暗抖动" value={options.jitter} min={0} max={1} step={0.01} format={(value) => `${Math.round(value * 100)}%`} onChange={(value) => patch({ jitter: value })} />
            <Slider label="手砌抖动" value={options.wobble} min={0} max={1} step={0.01} format={(value) => (value === 0 ? '横平竖直' : `${Math.round(value * 100)}%`)} onChange={(value) => patch({ wobble: value })} />
            <Slider label="缺砖" value={options.holes} min={0} max={0.9} step={0.01} format={(value) => (value === 0 ? '无' : `${Math.round(value * 100)}%`)} onChange={(value) => patch({ holes: value })} />
            <Slider label="颗粒" value={options.grain} min={0} max={1} step={0.01} format={(value) => (value === 0 ? '无' : `${Math.round(value * 100)}%`)} onChange={(value) => patch({ grain: value })} />
          </Fold>

          <Fold title="色彩">
            <div className="wall__switches">
              <Switch checked={options.tint !== null} onChange={(event) => patch({ tint: event.target.checked ? '#5b7cff' : null })}>
                统一色调
              </Switch>
            </div>
            {options.tint !== null && (
              <>
                <ColorField label="色调" value={options.tint} onChange={(value) => patch({ tint: value })} />
                <Slider label="色调强度" value={options.tintStrength} min={0} max={1} step={0.01} format={(value) => `${Math.round(value * 100)}%`} onChange={(value) => patch({ tintStrength: value })} />
                <div className="segmented">
                  {(['color', 'overlay', 'multiply'] as TintMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className="segmented__item"
                      aria-pressed={options.tintMode === mode}
                      onClick={() => patch({ tintMode: mode })}
                      title={mode === 'color' ? '只换色相，保留原明暗' : mode === 'overlay' ? '加对比的叠色' : '正片叠底，压暗'}
                    >
                      {mode === 'color' ? '换色相' : mode === 'overlay' ? '叠色' : '压暗'}
                    </button>
                  ))}
                </div>
              </>
            )}
            <Slider label="饱和度" value={options.saturate} min={0} max={3} step={0.02} format={(value) => `${value.toFixed(2)} ×`} onChange={(value) => patch({ saturate: value })} />
            <Slider label="亮度" value={options.brightness} min={0.3} max={2} step={0.02} format={(value) => `${value.toFixed(2)} ×`} onChange={(value) => patch({ brightness: value })} />
            <Slider label="对比度" value={options.contrast} min={0.3} max={2.5} step={0.02} format={(value) => `${value.toFixed(2)} ×`} onChange={(value) => patch({ contrast: value })} />
          </Fold>

          <Fold title="留白" note={options.mask === 'none' ? undefined : MASKS.find((item) => item.id === options.mask)?.zh}>
            <div className="segmented segmented--wrap">
              {MASKS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="segmented__item"
                  aria-pressed={options.mask === item.id}
                  onClick={() => patch({ mask: item.id as WallMask })}
                >
                  {item.zh}
                </button>
              ))}
            </div>
            {options.mask !== 'none' && (
              <>
                <Slider label="压暗强度" value={options.maskAmount} min={0} max={0.95} step={0.01} format={(value) => `${Math.round(value * 100)}%`} onChange={(value) => patch({ maskAmount: value })} />
                <ColorField label="压暗颜色" value={options.maskColor} onChange={(value) => patch({ maskColor: value })} />
              </>
            )}
            <Slider label="暗角" value={options.vignette} min={0} max={0.95} step={0.01} format={(value) => (value === 0 ? '无' : `${Math.round(value * 100)}%`)} onChange={(value) => patch({ vignette: value })} />
            <p className="studio-hint">
              「中心 / 横带 / 底部」这几档是给标题留位置的：先压暗一块，再往上排字，比单独加一层半透明黑干净。
            </p>
          </Fold>

          <Fold title="配方" note="复制 / 导入 / 存下来">
            <div className="studio-row">
              <button type="button" className="btn btn--ghost" onClick={() => patch({ seed: Math.floor(Math.random() * 4294967295) })}>
                换一片墙 ↻
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setOptions(DEFAULT_WALL)}>
                回到默认
              </button>
            </div>
            <NumberField label="种子" value={options.seed} min={0} max={4294967295} step={1} onChange={(value) => patch({ seed: value })} />
            <div className="studio-row">
              <button type="button" className="btn btn--ghost" onClick={() => void copyRecipe()}>
                复制配方
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setImportOpen((open) => !open)}>
                {importOpen ? '收起导入' : '导入配方'}
              </button>
            </div>
            {importOpen && (
              <>
                <textarea
                  className="textarea wall__import"
                  rows={4}
                  spellCheck={false}
                  placeholder="把复制出来的配方粘在这里"
                  value={importText}
                  onChange={(event) => setImportText(event.target.value)}
                />
                <button type="button" className="btn btn--ghost" onClick={applyImport} disabled={importText.trim() === ''}>
                  套用这段配方
                </button>
              </>
            )}
            <p className="studio-hint">
              配方就是一串 JSON：同样的配方 + 同样的种子，换台机器铺出来的墙一模一样。
            </p>

            {/* @why 存在本机而不是账号里：这一页没有登录态，localStorage 是唯一
                能在刷新后活下来的地方。上限 12 条，超了从最早的开始丢。 */}
            <div className="studio-row">
              <input
                className="input"
                value={recipeName}
                placeholder="给这套参数起个名，存下来"
                onChange={(event) => setRecipeName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') saveRecipe()
                }}
              />
              <button type="button" className="btn btn--ghost" onClick={saveRecipe}>
                存下
              </button>
            </div>
            {saved.length > 0 && (
              <div className="saved">
                {saved.map((item) => (
                  <div key={item.name} className="saved__row">
                    <button
                      type="button"
                      className="saved__name"
                      onClick={() => {
                        setOptions(item.options)
                        setNote(`套用了自己存的「${item.name}」`)
                      }}
                      title="套用这套参数"
                    >
                      {item.name}
                    </button>
                    <button
                      type="button"
                      className="saved__del"
                      onClick={() => removeRecipe(item.name)}
                      aria-label={`删掉 ${item.name}`}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Fold>

          <Fold title="导出">
            <div className="segmented">
              {FORMATS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="segmented__item"
                  aria-pressed={format === item.id}
                  onClick={() => setFormat(item.id)}
                >
                  {item.zh}
                </button>
              ))}
            </div>
            {format !== 'png' && (
              <Slider label="质量" value={quality} min={0.5} max={1} step={0.01} format={(value) => `${Math.round(value * 100)}%`} onChange={setQuality} />
            )}
            {format !== 'png' && options.bg === null && (
              <p className="studio-hint studio-hint--warn">这张图有透明区域，{format.toUpperCase()} 会把透明处填成白色。</p>
            )}
            <button type="button" className="btn btn--primary wall__export" onClick={() => void exportImage()} disabled={busy}>
              {busy ? '导出中…' : `导出 ${options.width} × ${options.height}`}
            </button>
            <p className="studio-hint">
              PNG 保留透明底；JPEG / WebP 体积小，透明处会变成白色。画幅由上面的宽高决定，不额外放大。
            </p>
          </Fold>
        </aside>

        <div className="studio-stage wall__stage">
          <div className="wall__frame">
            <canvas
              ref={canvasRef}
              className="studio-canvas wall__canvas"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onDoubleClick={() => patch({ offsetX: 0, offsetY: 0 })}
              title="拖动可以平移墙面，双击回正"
            />
          </div>
          <p className="wall__meta">
            {options.width} × {options.height} · 格 {Math.round(options.cell)} × {Math.round(options.cell * options.aspect)} px ·{' '}
            {stat.cols} × {stat.rows} = {cells} 块
            {cells > BUSY_CELLS && <span className="wall__warn"> · 块数很多，导出要等一会</span>}
          </p>
          {stat.missing.length > 0 && (
            <p className="wall__meta wall__warn">
              有 {stat.missing.length} 张纹理没加载出来（{stat.missing.slice(0, 3).map(textureName).join('、')}），已跳过
              <button type="button" className="wall__retry" onClick={() => setRetry((n) => n + 1)}>
                重试
              </button>
            </p>
          )}
          {stat.used === 0 && (
            <p className="wall__meta wall__warn">
              一张纹理都没拿到，画布是空的
              <button type="button" className="wall__retry" onClick={() => setRetry((n) => n + 1)}>
                重试
              </button>
            </p>
          )}
          {note && <p className="wall__toast">{note}</p>}
        </div>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- 控件 */

/**
 * 折叠组。
 * @why 用受控 details 而不是 useState 控制渲染：`<details>` 自带的展开动画和
 *      键盘行为都是免费的，但 `open` 属性一旦和 state 不同步，点一下就会被
 *      下一帧按回原样。这里在 onToggle 里把 DOM 的真值抄回 state。
 */
function Fold({
  title,
  note,
  initialOpen = false,
  children,
}: {
  title: string
  note?: string
  initialOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(initialOpen)
  return (
    <details
      className="fold"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="fold__head">
        <span className="fold__title">{title}</span>
        {note && <span className="fold__note">{note}</span>}
        <span className="fold__caret" aria-hidden="true" />
      </summary>
      <div className="fold__body">{children}</div>
    </details>
  )
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  format?: (value: number) => string
  onChange: (value: number) => void
}) {
  return (
    <label className="studio-field">
      <span className="studio-field__head">
        <span>{label}</span>
        <b>{format ? format(value) : value}</b>
      </span>
      <input
        className="slider"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  )
}

/** 数字框 + 滑块：滑块好拧，数字框好精确定位，两个都要 */
function NumberField({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  onChange: (value: number) => void
}) {
  return (
    <label className="studio-field">
      <span className="studio-field__head">
        <span>{label}</span>
        <b>
          {value}
          {unit ? ` ${unit}` : ''}
        </b>
      </span>
      <div className="studio-row">
        <input
          className="slider"
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(clamp(Number(event.target.value), min, max))}
        />
        <input
          className="input wall__num"
          type="number"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(clamp(Number(event.target.value), min, max))}
        />
      </div>
    </label>
  )
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="studio-field">
      <span className="studio-field__head">
        <span>{label}</span>
        <b>{value}</b>
      </span>
      <input
        className="wall__color"
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

/* ---------------------------------------------------------------- 工具 */

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.max(min, Math.min(max, value))
}

/** 平移量按格算，绕回 [-1, 1]：拖过头不该变成"墙飞走了" */
function wrap(value: number): number {
  let next = value % 1
  if (next > 1) next -= 1
  if (next < -1) next += 1
  return Number(next.toFixed(3))
}

/**
 * 预览用的等比缩放。
 * @constraint cell / gap 一起按比例缩，格数和导出的严格相等（见 renderWall 里的浮点说明）。
 */
function scaled(options: WallOptions, scale: number): WallOptions {
  if (scale >= 1) return options
  return {
    ...options,
    width: Math.max(16, Math.round(options.width * scale)),
    height: Math.max(16, Math.round(options.height * scale)),
    cell: options.cell * scale,
    gap: options.gap * scale,
  }
}

/** 网址上带的配方：换个设备/发给别人都能还原同一面墙 */
function readHash(): WallOptions | null {
  const hash = window.location.hash.replace(/^#/, '')
  if (!hash) return null
  return decodeWall(decodeURIComponent(hash))
}

/* ---------------------------------------------------------------- 本地存档 */

interface SavedRecipe {
  name: string
  options: WallOptions
}

const SAVED_KEY = 'wall-recipes'

const loadSaved = (): SavedRecipe[] => {
  try {
    const raw = localStorage.getItem(SAVED_KEY)
    if (!raw) return []
    const list = JSON.parse(raw) as { name: string; json: string }[]
    return list
      .map((item) => ({ name: String(item.name), options: decodeWall(item.json) }))
      .filter((item): item is SavedRecipe => item.options !== null)
  } catch {
    // 存档坏了就当没有：宁可丢一份本地记录，也不要整页白屏
    return []
  }
}

const persistSaved = (list: SavedRecipe[]): void => {
  try {
    localStorage.setItem(
      SAVED_KEY,
      JSON.stringify(list.map((item) => ({ name: item.name, json: encodeWall(item.options) }))),
    )
  } catch {
    // 隐私模式/满盘时写入失败，当前的改动仍在页面里生效
  }
}
