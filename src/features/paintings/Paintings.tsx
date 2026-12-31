import { useEffect, useMemo, useState } from 'react'
import { AssetGrid, AssetTile, Dialog, EmptyState, LoadingState, Page, PageHeader, SearchField, Toolbar } from '@/ui'
import { useQueryParam } from '@/hooks/useQueryParam'
import { MC_BASE, textureSrc } from '@/lib/mc'
import { fetchWithRetry } from '@/lib/net'
import { useLibrary } from '@/lib/useLibrary'

/**
 * 装饰画页：原版全部可以挂在墙上的画。
 *
 * @why 做视频和装修示意图时「墙上挂哪幅画」是高频素材，但它在贴图浏览里只是
 *      painting/ 目录下一串文件名：没有名字、没有作者、看不出实际挂起来的尺寸。
 *      这页按游戏注册表还原：标题/作者来自 lang 的
 *      painting.minecraft.<id>.title/.author；尺寸直接量贴图像素 ÷16 =
 *      游戏里占的格数（1×1 到 4×4），和原版 PaintingVariant 的 width/height
 *      同一来源。点开看大图、按原尺寸下载 PNG。
 *
 * @constraint 尺寸运行时量而不是抄静态表：画不进烘焙管线（没有模型，
 *      只是贴图），静态表每升一个版本都要人肉对；浏览器解码 PNG 拿
 *      naturalWidth 是零成本的事。
 */
interface PaintingEntry {
  id: string
  title: string
  author: string
  /** 游戏内格数（像素 ÷16），解码后回填 */
  w: number
  h: number
}

/** lang 文件是平的键值对（zh_cn.json 顶层即翻译键），不带 entries 包裹 */
type LangFile = Record<string, string>

const langCache = new Map<string, Promise<LangFile>>()
function loadPaintingLang(version: string): Promise<LangFile> {
  const hit = langCache.get(version)
  if (hit) return hit
  const task = (async () => {
    const response = await fetchWithRetry(`${MC_BASE}/${version}/lang/zh_cn.json`)
    if (!response.ok) throw new Error(`语言文件加载失败：${response.status}`)
    return (await response.json()) as LangFile
  })()
  langCache.set(version, task)
  return task
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>()
function loadImage(url: string): Promise<HTMLImageElement | null> {
  const hit = imageCache.get(url)
  if (hit) return hit
  const task = new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = url
  })
  imageCache.set(url, task)
  return task
}

async function loadPaintings(version: string): Promise<PaintingEntry[]> {
  const [lang, indexResponse] = await Promise.all([
    loadPaintingLang(version),
    fetchWithRetry(`${MC_BASE}/${version}/index.json`),
  ])
  if (!indexResponse.ok) throw new Error('贴图索引加载失败')
  const index = (await indexResponse.json()) as { items: { path: string }[] }
  const base: PaintingEntry[] = []
  for (const item of index.items) {
    if (!item.path.startsWith('textures/painting/')) continue
    const id = item.path.slice('textures/painting/'.length).replace(/\.png$/, '')
    base.push({
      id,
      title: lang[`painting.minecraft.${id}.title`] ?? id,
      author: lang[`painting.minecraft.${id}.author`] ?? '',
      w: 0,
      h: 0,
    })
  }
  // 尺寸解码回填（52 张小图，一次并发全量解掉）
  await Promise.all(
    base.map(async (p) => {
      const image = await loadImage(textureSrc(version, `painting/${p.id}`))
      if (image) {
        p.w = Math.round(image.naturalWidth / 16)
        p.h = Math.round(image.naturalHeight / 16)
      }
    }),
  )
  return base.sort((a, b) => b.w * b.h - a.w * a.h || a.id.localeCompare(b.id))
}

export default function Paintings() {
  const { version, loading, error } = useLibrary()
  const { value: query, setValue: setQuery } = useQueryParam()
  const [selected, setSelected] = useState<PaintingEntry | null>(null)
  const [list, setList] = useState<PaintingEntry[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!version) return
    let alive = true
    loadPaintings(version)
      .then((result) => alive && setList(result))
      .catch((cause) => alive && setLoadError(cause instanceof Error ? cause.message : String(cause)))
    return () => {
      alive = false
    }
  }, [version])

  const filtered = useMemo(() => {
    if (!list) return []
    const needle = query.trim().toLowerCase()
    if (!needle) return list
    return list.filter(
      (p) => p.id.includes(needle) || p.title.toLowerCase().includes(needle) || p.author.toLowerCase().includes(needle),
    )
  }, [list, query])

  if (loading || !version) {
    return (
      <Page>
        <LoadingState label="正在读取版本清单…" />
      </Page>
    )
  }
  if (error) {
    return <Page><EmptyState title="版本清单加载失败" hint={error.message} /></Page>
  }

  return (
    <Page wide>
      <PageHeader
        back={{ to: '/', label: '首页' }}
        title="装饰画"
        lead={
          <>
            <span className="num">{filtered.length}</span> 幅可以挂上墙的画 · 标题与作者照语言文件来
          </>
        }
      />
      <Toolbar meta={`${filtered.length} / ${list?.length ?? 0}`}>
        <SearchField primary value={query} onChange={setQuery} placeholder="搜画名、标题或作者…" />
      </Toolbar>

      {loadError && <EmptyState title="画的数据加载失败" hint={loadError} />}
      {!list && !loadError && <LoadingState />}
      {list && filtered.length === 0 && <EmptyState title={`没找到「${query}」`} />}

      <AssetGrid label="装饰画列表" resetKey={query}>
        {filtered.map((p) => (
          <AssetTile
            key={p.id}
            name={p.title}
            meta={p.w ? `${p.w}×${p.h}` : undefined}
            pressed={selected?.id === p.id}
            onClick={() => setSelected(p)}
            hint={`${p.title}${p.author ? ` · ${p.author}` : ''}`}
          >
            <img
              src={textureSrc(version, `painting/${p.id}`)}
              alt={p.title}
              loading="lazy"
              decoding="async"
              style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', imageRendering: 'pixelated' }}
            />
          </AssetTile>
        ))}
      </AssetGrid>

      {selected && (
        <Dialog open onClose={() => setSelected(null)} label={selected.title} className="modal--narrow">
          <div className="modal__view">
            <div className="modal__stage modal__stage--checker">
              <img
                className="modal__flat"
                src={textureSrc(version, `painting/${selected.id}`)}
                alt={selected.title}
              />
            </div>
          </div>
          <div className="modal__side">
            <div className="modal__head">
              <div className="modal__title">{selected.title}</div>
              {selected.author && <div className="modal__subtitle">{selected.author}</div>}
            </div>
            <div className="modal__body">
              <div className="kv-list">
                <div className="kv">
                  <span className="kv__key">尺寸</span>
                  <span className="kv__val">{selected.w} × {selected.h}（游戏内格数）</span>
                </div>
                <div className="kv">
                  <span className="kv__key">注册 ID</span>
                  <span className="kv__val">{selected.id}</span>
                </div>
                <div className="kv">
                  <span className="kv__key">贴图</span>
                  <span className="kv__val">painting/{selected.id}.png</span>
                </div>
              </div>
              <div className="viewctl">
                <div className="dl__title">
                  下载
                  <span className="dl__note">贴图按原尺寸</span>
                </div>
                <div className="dl__opts">
                  <a
                    className="chip chip--ghost"
                    href={textureSrc(version, `painting/${selected.id}`)}
                    download={`${selected.id}.png`}
                  >
                    PNG
                  </a>
                </div>
              </div>
            </div>
          </div>
        </Dialog>
      )}
    </Page>
  )
}
