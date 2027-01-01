import { useEffect, useMemo, useState } from 'react'
import { AssetGrid, AssetTile, Dialog, EmptyState, LoadingState, Page, PageHeader, SearchField, Toolbar } from '@/ui'
import { useQueryParam } from '@/hooks/useQueryParam'
import { MC_BASE, textureSrc } from '@/lib/mc'
import { fetchWithRetry } from '@/lib/net'
import { useLibrary } from '@/lib/useLibrary'
import './mapicons.css'

/**
 * 地图图标页：地图上的装饰标记（远古城市、宝藏、村庄、旗帜……）。
 *
 * @why 做探险类视频时「地图上钉一个标记」是高频素材——原版地图装饰
 *      （map/decorations）有 40+ 张，全部是 16×16 或 32×32 的小图，
 *      在贴图浏览里它们和其它贴图混在一起根本找不到。这里按
 *      CartographyDecorator 注册语义聚合，名字取自 lang 的
 *      map.decoration.minecraft.<id>（有图例名的才有，其余按 id 显示）。
 */

interface MapIcon {
  id: string
  name: string
  tex: string
}

/**
 * @constraint 只拉 texdirs.json（9KB）——这页要的 40 条路径和中文名
 *      打包期就解析好了；lang 全文件 573KB、index.json 1.9MB，都不该
 *      为了 40 个名字整页拉。
 */
const cache = new Map<string, Promise<MapIcon[]>>()
function loadMapIcons(version: string): Promise<MapIcon[]> {
  const hit = cache.get(version)
  if (hit) return hit
  const task = (async () => {
    const response = await fetchWithRetry(`${MC_BASE}/${version}/texdirs.json`)
    if (!response.ok) throw new Error('目录数据加载失败')
    const dirs = (await response.json()) as { mapDecorations: { p: string; n: string }[] }
    return dirs.mapDecorations.map((entry) => {
      const id = entry.p.slice('map/decorations/'.length)
      return { id, name: entry.n || id, tex: entry.p }
    })
  })()
  cache.set(version, task)
  return task
}

export default function MapIcons() {
  const { version, loading, error } = useLibrary()
  const { value: query, setValue: setQuery } = useQueryParam()
  const [list, setList] = useState<MapIcon[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [open, setOpen] = useState<MapIcon | null>(null)

  useEffect(() => {
    if (!version) return
    let alive = true
    loadMapIcons(version)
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
    return list.filter((m) => m.id.includes(needle) || m.name.toLowerCase().includes(needle))
  }, [list, query])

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
        title="地图图标"
        lead={
          <>
            <span className="num">{filtered.length}</span> 个地图标记 · 原尺寸
          </>
        }
      />
      <Toolbar meta={`${filtered.length} / ${list?.length ?? 0}`}>
        <SearchField primary value={query} onChange={setQuery} placeholder="搜名称或 id，如 远古城市、target…" />
      </Toolbar>

      {loadError && <EmptyState title="数据加载失败" hint={loadError} />}
      {!list && !loadError && <LoadingState />}
      {list && filtered.length === 0 && <EmptyState title={`没找到「${query}」`} />}

      <AssetGrid label="地图图标列表" resetKey={query} minWidth={104}>
        {filtered.map((m) => (
          <AssetTile
            key={m.id}
            name={m.name}
            meta={m.id !== m.name ? m.id : undefined}
            hint={`${m.name} · ${m.id}`}
            pressed={open?.id === m.id}
            onClick={() => setOpen(m)}
          >
            <img
              src={textureSrc(version, m.tex)}
              alt={m.name}
              loading="lazy"
              decoding="async"
              className="mapicon__img"
            />
          </AssetTile>
        ))}
      </AssetGrid>

      {open && (
        <Dialog open onClose={() => setOpen(null)} label={open.name} className="modal--narrow">
          <div className="modal__view">
            <div className="modal__stage modal__stage--checker">
              <img
                className="modal__flat"
                src={textureSrc(version, open.tex)}
                alt={open.name}
                style={{ imageRendering: 'pixelated' }}
              />
            </div>
          </div>
          <div className="modal__side">
            <div className="modal__head">
              <div className="modal__title">{open.name}</div>
            </div>
            <div className="modal__body">
              <div className="kv-list">
                <div className="kv">
                  <span className="kv__key">注册 ID</span>
                  <span className="kv__val">{open.id}</span>
                </div>
                <div className="kv">
                  <span className="kv__key">贴图</span>
                  <span className="kv__val">{open.tex}.png</span>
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
                    href={textureSrc(version, open.tex)}
                    download={`${open.id}.png`}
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
