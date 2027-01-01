import { useEffect, useMemo, useRef, useState } from 'react'
import { EmptyState, LoadingState, Page, PageHeader, SearchField, Toolbar } from '@/ui'
import { useQueryParam } from '@/hooks/useQueryParam'
import { MC_BASE, textureSrc } from '@/lib/mc'
import { fetchWithRetry } from '@/lib/net'
import { useLibrary } from '@/lib/useLibrary'
import './banners.css'

/**
 * 旗帜图案页：图案 × 染料，实时合成预览。
 *
 * @why 做村庄/据点场景的封面时旗帜是常见素材：原版织布机里合成一面
 *      「品红底 + 黑色苦力怕头」的旗，得备材料、找织布机、一层层织。
 *      这里直接乘出来：底 = base 贴图染底色，图案 = 灰度贴图 × 图案色，
 *      就是原版 BannerRenderer 的 bannerPattern 管线在做的事
 *      （灰度 × 染料色，alpha 保留）。支持叠层——真实旗帜本来就
 *      是 6 层图案堆出来的。
 *
 * @constraint 图案名从 lang 的 block.minecraft.banner.<图案>.<染料> 里剥：
 *      完整值是「黑色方框边」这种带染料前缀的名字，剥掉前缀才是图案名。
 */

interface PatternEntry {
  id: string
  n: string
  e: string | null
}

interface Section {
  entries: PatternEntry[]
}

interface IndexFile {
  items: { path: string }[]
}

interface LangFile {
  [key: string]: string
}

interface Dye {
  k: string
  zh: string
  rgb: string
}

interface LayerFile {
  version: string
  dyes: Dye[]
}

interface BannerPattern {
  id: string
  name: string
}

interface Layer {
  pattern: string
  dye: string
}

const cache = new Map<string, Promise<{ patterns: BannerPattern[]; dyes: Dye[] }>>()
function loadBanners(version: string): Promise<{ patterns: BannerPattern[]; dyes: Dye[] }> {
  const hit = cache.get(version)
  if (hit) return hit
  const task = (async () => {
    const [regResponse, langResponse, dyesResponse, indexResponse] = await Promise.all([
      fetchWithRetry(`${MC_BASE}/${version}/registries/banner_patterns.json`),
      fetchWithRetry(`${MC_BASE}/${version}/lang/zh_cn.json`),
      fetchWithRetry(`${MC_BASE}/${version}/entitylayers.json`),
      fetchWithRetry(`${MC_BASE}/${version}/index.json`),
    ])
    if (!regResponse.ok || !langResponse.ok || !dyesResponse.ok || !indexResponse.ok) {
      throw new Error('旗帜数据加载失败')
    }
    const registry = ((await regResponse.json()) as Section).entries
    const lang = (await langResponse.json()) as LangFile
    const dyes = ((await dyesResponse.json()) as LayerFile).dyes
    const index = (await indexResponse.json()) as IndexFile

    // 素材里真实存在的图案贴图（future-proof：注册表先行、贴图后到的情况见过）
    const present = new Set(
      index.items
        .filter((item) => item.path.startsWith('textures/entity/banner/'))
        .map((item) => item.path.slice('textures/entity/banner/'.length).replace(/\.png$/, '')),
    )

    /**
     * 中文名：lang 里只有「图案 + 染料」的完整说法（如「中黑竖条」「黑色方框边」）。
     * 染料词在名字里的位置不固定——有的在前缀、有的嵌在中间——所以是
     * 「从完整名里剥掉染料词」而不是「切掉前 N 个字」。按染料名长度降序
     * 匹配，避免「灰」先于「淡灰色」命中。
     */
    const dyesByLength = [...dyes]
      .flatMap((dye) => [dye.zh, dye.zh.replace(/色$/, '')])
      .sort((a, b) => b.length - a.length)
    /**
     * @constraint 两种染料写法都要试：lang 有「黑色方框边」也有「黑十字」——
     *      带不带「色」不统一，短词（黑/白/灰）匹配前必须排在长词后面。
     */
    const stripDye = (full: string): string | null => {
      for (const word of dyesByLength) {
        if (word && full.includes(word)) return full.replace(word, '')
      }
      return null
    }
    const patterns: BannerPattern[] = []
    for (const entry of registry) {
      if (entry.id === 'base') continue
      if (!present.has(entry.id)) continue
      let name = entry.e ?? entry.id
      for (const dye of dyes) {
        const full = lang[`block.minecraft.banner.${entry.id}.${dye.k}`]
        if (!full) continue
        const stripped = stripDye(full)
        if (stripped) {
          name = stripped
          break
        }
      }
      patterns.push({ id: entry.id, name })
    }
    return { patterns, dyes }
  })()
  cache.set(version, task)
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

/** 灰度贴图 × 染料色（原版 bannerPattern 管线的做法：RGB 相乘，alpha 保留） */
function tintAndDraw(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  rgb: string,
  size: number,
): void {
  const off = document.createElement('canvas')
  off.width = size
  off.height = size
  const octx = off.getContext('2d', { willReadFrequently: true })
  if (!octx) return
  octx.imageSmoothingEnabled = false
  octx.drawImage(image, 0, 0, size, size)
  const data = octx.getImageData(0, 0, size, size)
  const r = parseInt(rgb.slice(1, 3), 16)
  const g = parseInt(rgb.slice(3, 5), 16)
  const b = parseInt(rgb.slice(5, 7), 16)
  for (let i = 0; i < data.data.length; i += 4) {
    const a = data.data[i + 3]!
    if (a === 0) continue
    data.data[i] = (data.data[i]! * r) / 255
    data.data[i + 1] = (data.data[i + 1]! * g) / 255
    data.data[i + 2] = (data.data[i + 2]! * b) / 255
  }
  octx.putImageData(data, 0, 0)
  ctx.drawImage(off, 0, 0)
}

export default function Banners() {
  const { version, loading, error } = useLibrary()
  const { value: query, setValue: setQuery } = useQueryParam()
  const [data, setData] = useState<{ patterns: BannerPattern[]; dyes: Dye[] } | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [baseDye, setBaseDye] = useState('white')
  /** 图案层栈：点图案入栈，点层上的染料换色，点 ✕ 删层。原版最多 6 层，照抄。 */
  const [layers, setLayers] = useState<Layer[]>([{ pattern: 'stripe_center', dye: 'black' }])

  useEffect(() => {
    if (!version) return
    let alive = true
    loadBanners(version)
      .then((result) => alive && setData(result))
      .catch((cause) => alive && setLoadError(cause instanceof Error ? cause.message : String(cause)))
    return () => {
      alive = false
    }
  }, [version])

  const filteredPatterns = useMemo(() => {
    if (!data) return []
    const needle = query.trim().toLowerCase()
    if (!needle) return data.patterns
    return data.patterns.filter((p) => p.id.includes(needle) || p.name.toLowerCase().includes(needle))
  }, [data, query])

  const dyes = data?.dyes ?? []

  const addLayer = (pattern: string) => {
    setLayers((prev) => (prev.length >= 6 ? prev : [...prev, { pattern, dye: 'black' }]))
  }

  const setLayerDye = (index: number, dye: string) => {
    setLayers((prev) => prev.map((layer, i) => (i === index ? { ...layer, dye } : layer)))
  }

  const removeLayer = (index: number) => {
    setLayers((prev) => prev.filter((_, i) => i !== index))
  }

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
        title="旗帜图案"
        lead={
          <>
            <span className="num">{data?.patterns.length ?? 0}</span> 种图案 ×{' '}
            <span className="num">{dyes.length}</span> 色染料 · 可叠 6 层
          </>
        }
      />
      <Toolbar meta={`${filteredPatterns.length} / ${data?.patterns.length ?? 0}`}>
        <SearchField primary value={query} onChange={setQuery} placeholder="搜图案，如 方框边、条纹…" />
      </Toolbar>

      {loadError && <EmptyState title="数据加载失败" hint={loadError} />}
      {!data && !loadError && <LoadingState />}

      {data && (
        <div className="banners">
          {/* 合成预览 */}
          <BannerPreview version={version} baseDye={baseDye} layers={layers} />

          <section className="banners__section">
            <h2 className="banners__title">
              底色
              <span className="banners__note">铺满整面旗的颜色</span>
            </h2>
            <div className="banners__chips">
              {dyes.map((dye) => (
                <button
                  key={dye.k}
                  type="button"
                  className="chip"
                  aria-pressed={baseDye === dye.k}
                  onClick={() => setBaseDye(dye.k)}
                  title={dye.zh}
                >
                  <i className="banners__dot" style={{ backgroundColor: dye.rgb }} />
                  {dye.zh.replace('色', '')}
                </button>
              ))}
            </div>
          </section>

          {layers.length > 0 && (
            <section className="banners__section">
              <h2 className="banners__title">
                图案层
                <span className="banners__note">点下面的图案入栈，最多 6 层（和织布机一致）</span>
              </h2>
              <ol className="banners__layers">
                {layers.map((layer, i) => {
                  const pattern = data.patterns.find((p) => p.id === layer.pattern)
                  const layerDye = dyes.find((d) => d.k === layer.dye)
                  return (
                    <li key={`${layer.pattern}-${i}`} className="banners__layer">
                      <span className="banners__layer-name">
                        {layerDye?.zh.replace('色', '')} · {pattern?.name ?? layer.pattern}
                      </span>
                      <span className="banners__layer-dyes">
                        {dyes.map((dye) => (
                          <button
                            key={dye.k}
                            type="button"
                            className="banners__dye"
                            aria-pressed={layer.dye === dye.k}
                            aria-label={`${pattern?.name ?? layer.pattern} 改成${dye.zh}`}
                            title={dye.zh}
                            style={{ backgroundColor: dye.rgb }}
                            onClick={() => setLayerDye(i, dye.k)}
                          />
                        ))}
                      </span>
                      <button
                        type="button"
                        className="chip chip--ghost"
                        onClick={() => removeLayer(i)}
                        aria-label={`删除第 ${i + 1} 层`}
                      >
                        删
                      </button>
                    </li>
                  )
                })}
              </ol>
            </section>
          )}

          <section className="banners__section">
            <h2 className="banners__title">图案</h2>
            <div className="banners__chips">
              {filteredPatterns.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="chip"
                  onClick={() => addLayer(p.id)}
                  title={`${p.name} · ${p.id}`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
    </Page>
  )
}

function BannerPreview({
  version,
  baseDye,
  layers,
}: {
  version: string
  baseDye: string
  layers: Layer[]
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let alive = true
    void (async () => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) return
      const size = canvas.width
      ctx.clearRect(0, 0, size, size)
      setReady(false)
      // 底：base 贴图染底色
      const dyesFile = await (await fetch(`${MC_BASE}/${version}/entitylayers.json`)).json()
      const baseRgb = dyesFile.dyes.find((d: Dye) => d.k === baseDye)?.rgb ?? '#f9fffe'
      const baseTex = await loadImage(textureSrc(version, 'entity/banner/base'))
      if (baseTex && alive) tintAndDraw(ctx, baseTex, baseRgb, size)
      // 每层图案：灰度 × 该层染料色
      for (const layer of layers) {
        if (!alive) return
        const tex = await loadImage(textureSrc(version, `entity/banner/${layer.pattern}`))
        if (!tex) continue
        const rgb = dyesFile.dyes.find((d: Dye) => d.k === layer.dye)?.rgb ?? '#000000'
        tintAndDraw(ctx, tex, rgb, size)
      }
      if (alive) setReady(true)
    })()
    return () => {
      alive = false
    }
  }, [version, baseDye, layers])

  const exportPng = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.toBlob((blob) => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `banner_${baseDye}_${layers.map((l) => `${l.pattern}-${l.dye}`).join('_')}.png`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
    })
  }

  return (
    <section className="banners__preview">
      <canvas ref={canvasRef} width={256} height={256} className="banners__canvas" />
      <div className="banners__preview-side">
        <span className="banners__hint">{ready ? '白色是透明区 · 按原版叠层顺序合成' : '合成中…'}</span>
        <button type="button" className="chip chip--ghost" onClick={exportPng}>
          导出 PNG
        </button>
      </div>
    </section>
  )
}
