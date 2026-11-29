/**
 * 背景墙：拿方块纹理拼一张壁纸，按比例、砖型、材质、光影逐项调，导出 PNG/JPEG/WebP/配方 JSON。
 *
 * @why 单独一页。它的产物是"图"，用途是当直播/视频/PPT 的背景，和查素材
 *      不是同一件事；挂在「界面」页签下会被当成 GUI 预览，找不到。
 *
 * @why 参数分页签而不是一路往下叠折叠组。折叠组解决的是"30 个参数挤一屏"，
 *      但它把纵向长度变成了"看运气"：常用的两组展开之后，想改「留白」还是得
 *      滚过整块材质列表；而且每个组头都要占一行，几十行组头本身就是噪音。
 *      页签把"找参数"从滚动变成点击，面板高度恒定，画布永远不会被挤走。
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
  parseRecipe,
  recipeFileName,
  recipeText,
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

type TabId = 'frame' | 'brick' | 'texture' | 'feel' | 'tone' | 'save'

/**
 * 面板页签。
 * @why 顺序按"从上到下改一面墙"的实际顺序排：先定画幅，再定砖有多大，
 *      再挑材质，然后加质感、调色、最后存盘。和多数人调參数的路径一致，
 *      不用来回跳。
 */
const TABS: { id: TabId; zh: string; hint: string }[] = [
  { id: 'frame', zh: '画幅', hint: '比例与像素' },
  { id: 'brick', zh: '砖型', hint: '格子大小、砌法与缝' },
  { id: 'texture', zh: '材质', hint: '挑方块纹理与占比' },
  { id: 'feel', zh: '质感', hint: '分布、抖动、种子' },
  { id: 'tone', zh: '色调', hint: '调色与留白' },
  { id: 'save', zh: '存档', hint: '导出与配方' },
]

/** 每个比例适合用在哪儿。画幅页左边一排方框只有数字，这行字回答"我该选哪个" */
const RATIO_HINT: Record<string, string> = {
  '16:9': '直播、录屏、视频背景',
  '9:16': '竖屏短视频、手机壁纸',
  '1:1': '头像、专辑封面、方图',
  '4:3': '老投影、课件',
  '3:4': '电子书、竖版海报',
  '21:9': '带鱼屏、电影感横幅',
  '2:3': '海报、小说封面',
  '3:2': '相机照片、幻灯片',
}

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
  const [importText, setImportText] = useState('')
  const [tab, setTab] = useState<TabId>('texture')
  const [dropping, setDropping] = useState(false)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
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

  /** 切页签把内容滚回顶部：材质页滚到一半再切回来，看到的是别的组的中间 */
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }, [tab])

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

  /**
   * 导出专用配方文件。
   * @why 走 Blob 下载而不是 clipboard：配方文件是**归档**用途，要能进文件夹、
   *      能拖回来、能进 git。剪贴板那串压缩 JSON 只适合临时贴给聊天窗口，
   *      两个都给，名字上分开写清楚。
   */
  const exportRecipe = (): void => {
    const text = recipeText(options, { name: recipeName })
    const blob = new Blob([text], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = recipeFileName(options, recipeName)
    link.click()
    URL.revokeObjectURL(url)
    setNote(`配方已存成 ${recipeFileName(options, recipeName)}`)
  }

  const applyRecipe = (text: string, source: string): boolean => {
    const parsed = parseRecipe(text)
    if (!parsed) {
      setNote(`${source}不像背景墙配方，没敢动现在的设置`)
      return false
    }
    setOptions(parsed.options)
    if (parsed.name) setRecipeName(parsed.name)
    setImportText('')
    setNote(parsed.name ? `读入了「${parsed.name}」` : '配方已套用')
    return true
  }

  /** 读 .json 文件；顺带把内容填回输入框，方便看清这份配方里写了什么 */
  const importFile = (file: File | null): void => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result ?? '')
      setImportText(text.slice(0, 20000))
      applyRecipe(text, `${file.name} `)
    }
    reader.readAsText(file)
  }

  const copyRecipe = async (): Promise<void> => {
    const text = encodeWall(options)
    try {
      await navigator.clipboard.writeText(text)
      setNote('已复制成一行文本，贴到聊天窗口就能带走')
    } catch {
      /**
       * @constraint 剪贴板写入在非安全上下文/无权限时会抛错。这里不能只弹一句
       *      "失败了"——配方是这一页唯一的可携带产物，必须让用户拿到文本，
       *      所以把内容塞进导入框让他手动复制。
       */
      setImportText(text)
      setTab('save')
      setNote('浏览器不让写剪贴板，配方放在下面的框里了，手动复制一下')
    }
  }

  const saveRecipe = (): void => {
    const name = recipeName.trim() || `配方 ${saved.length + 1}`
    // 同名直接覆盖：反复调同一面墙时不该越存越多
    const next = [{ name, options }, ...saved.filter((item) => item.name !== name)].slice(0, 12)
    setSaved(next)
    persistSaved(next)
    setRecipeName(name)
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

  const shuffle = (): void => {
    patch({ seed: Math.floor(Math.random() * 4294967295) })
    setNote('换了一个种子，同一套参数铺出另一面墙')
  }

  const activeTab = TABS.find((item) => item.id === tab) ?? TABS[0]!

  return (
    <div className="wall-page">
      <PageHeader
        back={{ to: '/', label: '首页' }}
        title="背景墙"
        lead="方块纹理铺一面墙。画幅、砖型、材质、质感、色调各占一页，画布可以直接拖着挪。"
      />

      <div className="wall">
        <section
          className={dropping ? 'wall__stage wall__stage--drop' : 'wall__stage'}
          onDragOver={(event) => {
            // @constraint 只在拖的是文件时 preventDefault：拖一段选中的文字进来
            //      不该触发"松手读入配方"的假提示
            if (!event.dataTransfer.types.includes('Files')) return
            event.preventDefault()
            setDropping(true)
          }}
          onDragLeave={(event) => {
            // 子元素之间移动也会触发 dragleave，靠 relatedTarget 判断真的离开了
            if (event.currentTarget.contains(event.relatedTarget as Node)) return
            setDropping(false)
          }}
          onDrop={(event) => {
            event.preventDefault()
            setDropping(false)
            importFile(event.dataTransfer.files[0] ?? null)
          }}
        >
          <div className="wall__frame">
            <canvas
              ref={canvasRef}
              className="wall__canvas"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onDoubleClick={() => patch({ offsetX: 0, offsetY: 0 })}
              title="拖动可以平移墙面，双击回正"
            />
          </div>

          <div className="wall__status">
            <span className="wall__status-main">
              {options.width} × {options.height}
              <i>·</i>格 {Math.round(options.cell)} × {Math.round(options.cell * options.aspect)} px
              <i>·</i>
              {stat.cols} × {stat.rows} = {cells} 块
            </span>
            <span className="wall__status-side">
              {activeTab.zh} · {activeTab.hint}
            </span>
          </div>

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
          {cells > BUSY_CELLS && <p className="wall__meta wall__warn">块数很多，导出要等一会</p>}
          {note && (
            <p className="wall__toast" onAnimationEnd={() => setNote(null)}>
              {note}
            </p>
          )}
          {dropping && <p className="wall__drop">松手就读入这份配方</p>}
        </section>

        <aside className="studio-panel wall__panel">
          <div className="wall__tabs" role="tablist" aria-label="参数分类">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                className="wall__tab"
                aria-selected={tab === item.id}
                title={item.hint}
                onClick={() => setTab(item.id)}
              >
                {item.zh}
              </button>
            ))}
          </div>

          <div className="wall__body" ref={bodyRef}>
            {tab === 'frame' && (
              <>
                <Group title="比例" note={ratio ? ratio.label : '自定义'}>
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
                </Group>

                <Group title="像素">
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
                  <div className="size-list">
                    {SIZES.map((item) => (
                      <button
                        key={item}
                        type="button"
                        className="size"
                        aria-pressed={longEdge === item}
                        onClick={() => {
                          const w =
                            options.width >= options.height
                              ? item
                              : Math.round((item * options.width) / options.height)
                          const h =
                            options.width >= options.height
                              ? Math.round((item * options.height) / options.width)
                              : item
                          patch({ width: w, height: h })
                        }}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                  <p className="studio-hint">按长边缩放到上面这档，比例不变。宽高也能直接改，64 – 8192。</p>
                </Group>

                <Group title="挑哪档" note="拿不准就看这张">
                  <dl className="wall__cheat">
                    {RATIOS.map((item) => (
                      <div key={item.id} className={item.id === ratio?.id ? 'is-on' : undefined}>
                        <dt>{item.label}</dt>
                        <dd>{RATIO_HINT[item.id]}</dd>
                      </div>
                    ))}
                  </dl>
                </Group>
              </>
            )}

            {tab === 'brick' && (
              <>
                <Group title="格子">
                  <NumberField
                    label="格高"
                    value={options.cell}
                    min={3}
                    max={256}
                    step={1}
                    unit="px"
                    onChange={(value) => patch({ cell: value })}
                  />
                  <Slider
                    label="砖宽比"
                    value={options.aspect}
                    min={0.25}
                    max={6}
                    step={0.05}
                    format={(value) => `${value.toFixed(2)} × 格高`}
                    onChange={(value) => patch({ aspect: value })}
                  />
                  <p className="studio-hint">
                    现在是 {Math.round(options.cell)} × {Math.round(options.cell * options.aspect)} px：
                    小于 1 是竖砖，1 是正方形，1.6 上下是常见的砌砖，再往上就是长条木板。
                  </p>
                </Group>

                <Group title="砌法">
                  <div className="wall__switches">
                    <Switch checked={options.bond} onChange={(event) => patch({ bond: event.target.checked })}>
                      错缝砌筑
                    </Switch>
                  </div>
                  {options.bond && (
                    <Slider
                      label="错缝位移"
                      value={options.bondShift}
                      min={0}
                      max={1}
                      step={0.02}
                      format={(value) => `${Math.round(value * 100)}% 格`}
                      onChange={(value) => patch({ bondShift: value })}
                    />
                  )}
                  <div className="studio-row">
                    <Slider
                      label="水平平移"
                      value={options.offsetX}
                      min={-1}
                      max={1}
                      step={0.01}
                      format={(value) => `${Math.round(value * 100)}%`}
                      onChange={(value) => patch({ offsetX: value })}
                    />
                    <Slider
                      label="垂直平移"
                      value={options.offsetY}
                      min={-1}
                      max={1}
                      step={0.01}
                      format={(value) => `${Math.round(value * 100)}%`}
                      onChange={(value) => patch({ offsetY: value })}
                    />
                  </div>
                  <Slider
                    label="砖缝"
                    value={options.gap}
                    min={0}
                    max={10}
                    step={0.5}
                    format={(value) => (value === 0 ? '不画缝' : `${value} px`)}
                    onChange={(value) => patch({ gap: value })}
                  />
                  {options.gap > 0 && (
                    <>
                      <ColorField label="缝的颜色" value={options.gapColor} onChange={(value) => patch({ gapColor: value })} />
                      <Slider
                        label="缝的浓度"
                        value={options.gapAlpha}
                        min={0}
                        max={1}
                        step={0.02}
                        format={(value) => `${Math.round(value * 100)}%`}
                        onChange={(value) => patch({ gapAlpha: value })}
                      />
                    </>
                  )}
                  <Slider
                    label="内缩"
                    value={options.inset}
                    min={0}
                    max={0.45}
                    step={0.01}
                    format={(value) => (value === 0 ? '贴满' : `${Math.round(value * 100)}%`)}
                    onChange={(value) => patch({ inset: value })}
                  />
                  <Slider
                    label="倒角高光"
                    value={options.bevel}
                    min={0}
                    max={1}
                    step={0.02}
                    format={(value) => (value === 0 ? '关' : `${Math.round(value * 100)}%`)}
                    onChange={(value) => patch({ bevel: value })}
                  />
                </Group>

                <Group title="底色">
                  <div className="wall__switches">
                    <Switch
                      checked={options.bg !== null}
                      onChange={(event) => patch({ bg: event.target.checked ? '#14161a' : null })}
                    >
                      填底色
                    </Switch>
                  </div>
                  {options.bg !== null && <ColorField label="底色" value={options.bg} onChange={(value) => patch({ bg: value })} />}
                  <p className="studio-hint">
                    关掉是透明底，PNG 能用；砖缝、内缩、缺砖露出来的都是这块底色。
                  </p>
                </Group>
              </>
            )}

            {tab === 'texture' && (
              <>
                <Group title="预设" note="整套参数，套完还能接着改">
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
                </Group>

                <Group title="纹理" note={`${options.layers.length} 种在铺`}>
                  {/*
                    @why 按家族切成页签而不是一屏铺完：六类一百多张全摊开要占三四屏，
                    面板一进来就被材质淹了，反而找不到"砖型"「留白」。一次只显示一族，
                    高度稳定，挑材质还是两步（先选族，再点方块）。
                  */}
                  <div className="segmented segmented--grid3">
                    {TEXTURE_GROUPS.map((group) => (
                      <button
                        key={group.id}
                        type="button"
                        className="segmented__item"
                        aria-pressed={texGroup === group.id}
                        onClick={() => setTexGroup(group.id)}
                      >
                        {group.zh}
                        <i className="segmented__count">{group.items.length}</i>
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
                </Group>

                <Group title="占比" note="同一个种子里各材质出现的比例">
                  <div className="wlist">
                    {options.layers.map((layer) => {
                      const src = resolve(layer.id)
                      return (
                        <div key={layer.id} className="wrow">
                          {src ? (
                            <img className="wrow__thumb" src={src} alt="" />
                          ) : (
                            <span className="wrow__thumb wrow__thumb--none" />
                          )}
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
                  <p className="studio-hint">权重是出现比例，不是透明度。全调到 0 会退回成只用第一种。</p>
                </Group>
              </>
            )}

            {tab === 'feel' && (
              <>
                <Group title="分布" note={PATTERNS.find((item) => item.id === options.pattern)?.zh}>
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
                  <NumberField
                    label="结块尺寸"
                    value={options.patch}
                    min={1}
                    max={12}
                    step={1}
                    unit="格"
                    onChange={(value) => patch({ patch: value })}
                  />
                  <p className="studio-hint">
                    结块尺寸只在「块状 / 斜织 / 棋盘」下有用；「渐变」按材质列表的顺序过渡，把想要的色排在前面。
                  </p>
                </Group>

                <Group title="随机感">
                  <div className="wall__switches">
                    <Switch checked={options.rotate} onChange={(event) => patch({ rotate: event.target.checked })}>
                      随机旋转
                    </Switch>
                    <Switch checked={options.mirror} onChange={(event) => patch({ mirror: event.target.checked })}>
                      随机镜像
                    </Switch>
                  </div>
                  <Slider
                    label="明暗抖动"
                    value={options.jitter}
                    min={0}
                    max={1}
                    step={0.01}
                    format={(value) => `${Math.round(value * 100)}%`}
                    onChange={(value) => patch({ jitter: value })}
                  />
                  <Slider
                    label="手砌抖动"
                    value={options.wobble}
                    min={0}
                    max={1}
                    step={0.01}
                    format={(value) => (value === 0 ? '横平竖直' : `${Math.round(value * 100)}%`)}
                    onChange={(value) => patch({ wobble: value })}
                  />
                  <Slider
                    label="缺砖"
                    value={options.holes}
                    min={0}
                    max={0.9}
                    step={0.01}
                    format={(value) => (value === 0 ? '无' : `${Math.round(value * 100)}%`)}
                    onChange={(value) => patch({ holes: value })}
                  />
                  <Slider
                    label="颗粒"
                    value={options.grain}
                    min={0}
                    max={1}
                    step={0.01}
                    format={(value) => (value === 0 ? '无' : `${Math.round(value * 100)}%`)}
                    onChange={(value) => patch({ grain: value })}
                  />
                </Group>

                <Group title="种子" note="同一套参数下决定铺法">
                  <NumberField
                    label="种子"
                    value={options.seed}
                    min={0}
                    max={4294967295}
                    step={1}
                    onChange={(value) => patch({ seed: value })}
                  />
                  <p className="studio-hint">
                    同一套参数 + 同一个种子 = 同一面墙。想复现就记下这个数，底栏的「换一片」只换它。
                  </p>
                </Group>
              </>
            )}

            {tab === 'tone' && (
              <>
                <Group title="统一色调" note={options.tint ? options.tintMode : '原色'}>
                  <div className="wall__switches">
                    <Switch
                      checked={options.tint !== null}
                      onChange={(event) => patch({ tint: event.target.checked ? '#5b7cff' : null })}
                    >
                      染一层色
                    </Switch>
                  </div>
                  {options.tint !== null && (
                    <>
                      <ColorField label="色调" value={options.tint} onChange={(value) => patch({ tint: value })} />
                      <Slider
                        label="色调强度"
                        value={options.tintStrength}
                        min={0}
                        max={1}
                        step={0.01}
                        format={(value) => `${Math.round(value * 100)}%`}
                        onChange={(value) => patch({ tintStrength: value })}
                      />
                      <div className="segmented">
                        {(['color', 'overlay', 'multiply'] as TintMode[]).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            className="segmented__item"
                            aria-pressed={options.tintMode === mode}
                            onClick={() => patch({ tintMode: mode })}
                            title={
                              mode === 'color'
                                ? '只换色相，保留原明暗'
                                : mode === 'overlay'
                                  ? '加对比的叠色'
                                  : '正片叠底，压暗'
                            }
                          >
                            {mode === 'color' ? '换色相' : mode === 'overlay' ? '叠色' : '压暗'}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </Group>

                <Group title="明暗">
                  <Slider
                    label="饱和度"
                    value={options.saturate}
                    min={0}
                    max={3}
                    step={0.02}
                    format={(value) => `${value.toFixed(2)} ×`}
                    onChange={(value) => patch({ saturate: value })}
                  />
                  <Slider
                    label="亮度"
                    value={options.brightness}
                    min={0.3}
                    max={2}
                    step={0.02}
                    format={(value) => `${value.toFixed(2)} ×`}
                    onChange={(value) => patch({ brightness: value })}
                  />
                  <Slider
                    label="对比度"
                    value={options.contrast}
                    min={0.3}
                    max={2.5}
                    step={0.02}
                    format={(value) => `${value.toFixed(2)} ×`}
                    onChange={(value) => patch({ contrast: value })}
                  />
                </Group>

                <Group title="留白" note={options.mask === 'none' ? '不压' : MASKS.find((item) => item.id === options.mask)?.zh}>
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
                      <Slider
                        label="压暗强度"
                        value={options.maskAmount}
                        min={0}
                        max={0.95}
                        step={0.01}
                        format={(value) => `${Math.round(value * 100)}%`}
                        onChange={(value) => patch({ maskAmount: value })}
                      />
                      <ColorField label="压暗颜色" value={options.maskColor} onChange={(value) => patch({ maskColor: value })} />
                    </>
                  )}
                  <Slider
                    label="暗角"
                    value={options.vignette}
                    min={0}
                    max={0.95}
                    step={0.01}
                    format={(value) => (value === 0 ? '无' : `${Math.round(value * 100)}%`)}
                    onChange={(value) => patch({ vignette: value })}
                  />
                  <p className="studio-hint">
                    「中心 / 横带 / 底部」是给标题留位置的：先压暗一块再往上排字，比单独盖一层半透明黑干净。
                  </p>
                </Group>
              </>
            )}

            {tab === 'save' && (
              <>
                <Group title="导出图片" note={FORMATS.find((item) => item.id === format)!.zh}>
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
                    <Slider
                      label="质量"
                      value={quality}
                      min={0.5}
                      max={1}
                      step={0.01}
                      format={(value) => `${Math.round(value * 100)}%`}
                      onChange={setQuality}
                    />
                  )}
                  {format !== 'png' && options.bg === null && (
                    <p className="studio-hint studio-hint--warn">
                      这张图有透明区域，{format.toUpperCase()} 会把透明处填成白色。
                    </p>
                  )}
                  <button
                    type="button"
                    className="btn btn--primary wall__wide"
                    onClick={() => void exportImage()}
                    disabled={busy}
                  >
                    {busy ? '导出中…' : `导出 ${options.width} × ${options.height}`}
                  </button>
                  <p className="studio-hint">
                    PNG 保留透明底；JPEG / WebP 体积小，透明处会变白。画幅由「画幅」页决定，不额外放大。
                  </p>
                </Group>

                <Group title="配方 .json" note="专用文件">
                  <label className="studio-field">
                    <span className="studio-field__head">
                      <span>名字</span>
                    </span>
                    <input
                      className="input"
                      value={recipeName}
                      placeholder="比如「直播右下角砖墙」"
                      onChange={(event) => setRecipeName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') saveRecipe()
                      }}
                    />
                  </label>
                  <div className="studio-row">
                    <button type="button" className="btn btn--primary" onClick={exportRecipe}>
                      导出 .json
                    </button>
                    <label className="btn wall__file">
                      读入 .json
                      <input
                        type="file"
                        accept="application/json,.json"
                        onChange={(event) => {
                          importFile(event.target.files?.[0] ?? null)
                          event.target.value = ''
                        }}
                      />
                    </label>
                  </div>
                  <p className="studio-hint">
                    文件里带格式标记、画幅摘要和全部 {Object.keys(DEFAULT_WALL).length} 项参数，换台机器读回来一模一样。
                    也可以把 .json 直接拖到左边的画布上。
                  </p>
                  <details className="wall__paste">
                    <summary>或者粘贴一段文本</summary>
                    <textarea
                      className="textarea wall__import"
                      rows={4}
                      spellCheck={false}
                      placeholder="把 JSON 或者复制出来的那行文本粘在这里"
                      value={importText}
                      onChange={(event) => setImportText(event.target.value)}
                    />
                    <div className="studio-row">
                      <button
                        type="button"
                        className="btn"
                        onClick={() => applyRecipe(importText, '这段文本')}
                        disabled={importText.trim() === ''}
                      >
                        套用
                      </button>
                      <button type="button" className="btn" onClick={() => void copyRecipe()}>
                        复制成一行
                      </button>
                    </div>
                  </details>
                </Group>

                <Group title="本机存档" note={`${saved.length} / 12`}>
                  <div className="studio-row">
                    <button type="button" className="btn" onClick={saveRecipe}>
                      存下当前这套
                    </button>
                    <button type="button" className="btn" onClick={() => setOptions(DEFAULT_WALL)}>
                      回到默认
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
                              setRecipeName(item.name)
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
                  <p className="studio-hint">存在这台机器上，刷新不会丢；换设备就带 .json 走。</p>
                </Group>
              </>
            )}
          </div>

          {/* @why 固定在面板底部：导出和换种子是这一页最高频的两个动作，
              让它们永远不用滚、不用切页签 */}
          <div className="wall__dock">
            <button type="button" className="btn" onClick={shuffle}>
              换一片 ↻
            </button>
            <button type="button" className="btn btn--primary" onClick={() => void exportImage()} disabled={busy}>
              {busy ? '导出中…' : `导出 ${FORMATS.find((item) => item.id === format)!.zh}`}
            </button>
          </div>
        </aside>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- 控件 */

/** 页签里的二级分区：一条细标题 + 内容 */
function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="wgroup">
      <h3 className="wgroup__head">
        <span>{title}</span>
        {note && <b>{note}</b>}
      </h3>
      <div className="wgroup__body">{children}</div>
    </section>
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

/**
 * 数字框 + 滑块：滑块好拧，数字框好精确定位，两个都要。
 *
 * @constraint 标签行右侧**不重复显示数值**。之前标签右边写 "48 px"、下面数字框
 *      里又是 48，同一个数出现两次，一行里两个视觉焦点反而看不出哪个能改。
 *      现在标签行只留单位，值只活在数字框里。
 */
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
        {unit && <i className="wall__unit">{unit}</i>}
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
          aria-label={unit ? `${label}（${unit}）` : label}
          onChange={(event) => onChange(clamp(Number(event.target.value), min, max))}
        />
      </div>
    </label>
  )
}

/**
 * 取色。
 * @why 色块缩到 34px 宽、颜色值用等宽小字另起一列：原来那个 100% 宽、30px 高的
 *      色条在白底上就是一大块纯黑，比旁边的滑块重得多，一页里出现四五次之后
 *      整块面板看起来像被切了几刀。
 */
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
      </span>
      <span className="wall__colorrow">
        <input className="wall__color" type="color" value={value} onChange={(event) => onChange(event.target.value)} />
        <b>{value.toUpperCase()}</b>
      </span>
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
