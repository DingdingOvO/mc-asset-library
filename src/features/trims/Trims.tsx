import { useEffect, useMemo, useRef, useState } from 'react'
import { EmptyState, LoadingState, Page, PageHeader, SearchField, Toolbar } from '@/ui'
import { useQueryParam } from '@/hooks/useQueryParam'
import { MC_BASE, textureSrc } from '@/lib/mc'
import { fetchWithRetry } from '@/lib/net'
import { useLibrary } from '@/lib/useLibrary'
import './trims.css'

/**
 * 盔甲纹饰页：18 种纹饰 × 17 种材料，实时合成预览。
 *
 * @why 做装备展示（幻灯片、皮肤预览、视频）时「镶铆纹饰 + 紫水晶质」这类组合
 *      要看效果，游戏里得锻造台+模板+材料挨个试。这里直接乘出来：
 *      纹饰灰度图（trims/items/<armor>_trim.png）× 材料调色板
 *      （palettes/trim/<material>.png 的左上角像素），就是原版
 *      ItemStackRenderer 渲染纹饰的算法（getPalette 像素 × trim 图 alpha）。
 *
 * @constraint 颜色从调色板贴图取左上角像素而不是抄表：材料色随版本可能调，
 *      贴图是唯一权威源。纹饰图有 alpha 通道，灰度即「覆盖强度」，
 *      染色 = 结果 = 底色按 alpha 混合材料色（照原版只乘 RGB、保留 alpha）。
 */

interface TrimPattern {
  id: string
  n: string
  e: string | null
}

interface TrimMaterial {
  id: string
  n: string
  e: string | null
}

interface Registries {
  trim_patterns: TrimPattern[]
  trim_materials: TrimMaterial[]
}

interface Section {
  entries: { id: string; n: string; e: string | null }[]
}

const registryCache = new Map<string, Promise<Registries>>()
function loadTrimRegistries(version: string): Promise<Registries> {
  const hit = registryCache.get(version)
  if (hit) return hit
  const task = (async () => {
    const [patterns, materials] = await Promise.all([
      fetchWithRetry(`${MC_BASE}/${version}/registries/trim_patterns.json`),
      fetchWithRetry(`${MC_BASE}/${version}/registries/trim_materials.json`),
    ])
    if (!patterns.ok || !materials.ok) throw new Error('纹饰注册表加载失败')
    return {
      trim_patterns: ((await patterns.json()) as Section).entries,
      trim_materials: ((await materials.json()) as Section).entries,
    }
  })()
  registryCache.set(version, task)
  return task
}

const images = new Map<string, Promise<HTMLImageElement | null>>()
function loadImage(url: string): Promise<HTMLImageElement | null> {
  const hit = images.get(url)
  if (hit) return hit
  const task = new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = url
  })
  images.set(url, task)
  return task
}

/** 从调色板贴图取左上角像素作为材料色（原版 getPalette 的取法） */
async function paletteColor(version: string, material: string): Promise<[number, number, number] | null> {
  const image = await loadImage(textureSrc(version, `palettes/trim/${material}`))
  if (!image) return null
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(image, 0, 0, 1, 1, 0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return [r!, g!, b!]
}

/** 单件合成结果（画到调用方的 canvas 上） */
function paintTrim(
  ctx: CanvasRenderingContext2D,
  trim: HTMLImageElement,
  color: [number, number, number],
  size: number,
): void {
  const w = size
  const h = size
  // 1) 把 trim 图画到离屏，取像素
  const off = document.createElement('canvas')
  off.width = w
  off.height = h
  const octx = off.getContext('2d', { willReadFrequently: true })
  if (!octx) return
  octx.imageSmoothingEnabled = false
  octx.drawImage(trim, 0, 0, w, h)
  const data = octx.getImageData(0, 0, w, h)
  // 2) 染色：RGB = 材料色（原版 trim 图是灰度，直接整体替换为材料色，保留 alpha）
  const [r, g, b] = color
  for (let i = 0; i < data.data.length; i += 4) {
    if (data.data[i + 3]! === 0) continue
    data.data[i] = r
    data.data[i + 1] = g
    data.data[i + 2] = b
  }
  octx.putImageData(data, 0, 0)
  ctx.drawImage(off, 0, 0)
}

const ARMOR_PIECES = [
  { id: 'helmet', zh: '头盔' },
  { id: 'chestplate', zh: '胸甲' },
  { id: 'leggings', zh: '护腿' },
  { id: 'boots', zh: '靴子' },
] as const

export default function Trims() {
  const { version, loading, error } = useLibrary()
  const { value: query, setValue: setQuery } = useQueryParam()
  const [data, setData] = useState<Registries | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [patternId, setPatternId] = useState('bolt')
  const [materialId, setMaterialId] = useState('diamond')

  useEffect(() => {
    if (!version) return
    let alive = true
    loadTrimRegistries(version)
      .then((result) => alive && setData(result))
      .catch((cause) => alive && setLoadError(cause instanceof Error ? cause.message : String(cause)))
    return () => {
      alive = false
    }
  }, [version])

  const patterns = data?.trim_patterns ?? []
  const materials = data?.trim_materials ?? []

  const filteredPatterns = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return patterns
    return patterns.filter((p) => p.id.includes(needle) || p.n.toLowerCase().includes(needle) || (p.e?.toLowerCase().includes(needle) ?? false))
  }, [patterns, query])

  const activePattern = patterns.find((p) => p.id === patternId) ?? patterns[0]
  const activeMaterial = materials.find((m) => m.id === materialId) ?? materials[0]

  const filteredMaterials = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return materials
    return materials.filter((m) => m.id.includes(needle) || m.n.toLowerCase().includes(needle))
  }, [materials, query])

  if (loading || !version) {
    return <Page><LoadingState label="正在读取版本清单…" /></Page>
  }
  if (error) {
    return <Page><EmptyState title="版本清单加载失败" hint={error.message} /></Page>
  }

  return (
    <Page wide>
      <PageHeader
        back={{ to: '/', label: '首页' }}
        title="盔甲纹饰"
        lead={
          <>
            <span className="num">{patterns.length}</span> 种纹饰 ×{' '}
            <span className="num">{materials.length}</span> 种材料 · 实时合成
          </>
        }
      />
      <Toolbar meta={`${filteredPatterns.length} / ${patterns.length}`}>
        <SearchField primary value={query} onChange={setQuery} placeholder="搜纹饰或材料，如 镶铆、海岸…" />
      </Toolbar>

      {loadError && <EmptyState title="纹饰数据加载失败" hint={loadError} />}
      {!data && !loadError && <LoadingState />}

      {data && (
        <div className="trims">
          {/* 纹饰选择 */}
          <section className="trims__section">
            <h2 className="trims__title">纹饰</h2>
            <div className="trims__chips">
              {filteredPatterns.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="chip"
                  aria-pressed={patternId === p.id}
                  onClick={() => setPatternId(p.id)}
                  title={p.e ?? p.id}
                >
                  {p.n.replace('盔甲纹饰', '')}
                </button>
              ))}
            </div>
          </section>

          {/* 材料选择 */}
          <section className="trims__section">
            <h2 className="trims__title">材料</h2>
            <div className="trims__chips">
              {filteredMaterials.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="chip"
                  aria-pressed={materialId === m.id}
                  onClick={() => setMaterialId(m.id)}
                  title={m.e ?? m.id}
                >
                  {m.n.replace('质', '')}
                </button>
              ))}
            </div>
          </section>

          {/* 合成预览 */}
          {activePattern && activeMaterial && (
            <TrimPreview version={version} pattern={activePattern} material={activeMaterial} />
          )}
        </div>
      )}
    </Page>
  )
}

function TrimPreview({
  version,
  pattern,
  material,
}: {
  version: string
  pattern: TrimPattern
  material: TrimMaterial
}) {
  const canvasesRef = useRef<(HTMLCanvasElement | null)[]>([])
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let alive = true
    void (async () => {
      const color = await paletteColor(version, material.id)
      if (!color || !alive) return
      await Promise.all(
        ARMOR_PIECES.map(async (_, i) => {
          const trim = await loadImage(textureSrc(version, `trims/items/${ARMOR_PIECES[i]!.id}_trim`))
          const canvas = canvasesRef.current[i]
          if (!trim || !canvas || !alive) return
          const ctx = canvas.getContext('2d')
          if (!ctx) return
          ctx.clearRect(0, 0, canvas.width, canvas.height)
          paintTrim(ctx, trim, color, canvas.width)
        }),
      )
      if (alive) setReady(true)
    })()
    return () => {
      alive = false
    }
  }, [version, pattern, material])

  const exportPiece = async (i: number) => {
    const canvas = canvasesRef.current[i]
    if (!canvas) return
    canvas.toBlob((blob) => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${pattern.id}_${material.id}_${ARMOR_PIECES[i]!.id}.png`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
    })
  }

  return (
    <section className="trims__section">
      <h2 className="trims__title">
        {pattern.n} · {material.n}
        {ready ? '' : '（加载中…）'}
      </h2>
      <div className="trims__pieces">
        {ARMOR_PIECES.map((piece, i) => (
          <div key={piece.id} className="trims__piece">
            <canvas
              ref={(node) => {
                canvasesRef.current[i] = node
              }}
              width={128}
              height={128}
              className="trims__canvas"
            />
            <span className="trims__piece-name">{piece.zh}</span>
            <button type="button" className="chip chip--ghost" onClick={() => void exportPiece(i)}>
              PNG
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}
