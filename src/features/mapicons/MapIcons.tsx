import { useEffect, useMemo, useState } from 'react'
import { AssetGrid, AssetTile, EmptyState, LoadingState, Page, PageHeader, SearchField, Toolbar } from '@/ui'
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

interface IndexFile {
  items: { path: string }[]
}

interface LangFile {
  [key: string]: string
}

const cache = new Map<string, Promise<MapIcon[]>>()
function loadMapIcons(version: string): Promise<MapIcon[]> {
  const hit = cache.get(version)
  if (hit) return hit
  const task = (async () => {
    const [indexResponse, langResponse] = await Promise.all([
      fetchWithRetry(`${MC_BASE}/${version}/index.json`),
      fetchWithRetry(`${MC_BASE}/${version}/lang/zh_cn.json`),
    ])
    if (!indexResponse.ok) throw new Error('贴图索引加载失败')
    const index = (await indexResponse.json()) as IndexFile
    let lang: LangFile = {}
    if (langResponse.ok) lang = (await langResponse.json()) as LangFile
    const out: MapIcon[] = []
    for (const item of index.items) {
      if (!item.path.startsWith('textures/map/decorations/')) continue
      const id = item.path.slice('textures/map/decorations/'.length).replace(/\.png$/, '')
      out.push({
        id,
        name: lang[`map.decoration.minecraft.${id}`] ?? id,
        tex: `map/decorations/${id}`,
      })
    }
    return out.sort((a, b) => a.id.localeCompare(b.id))
  })()
  cache.set(version, task)
  return task
}

export default function MapIcons() {
  const { version, loading, error } = useLibrary()
  const { value: query, setValue: setQuery } = useQueryParam()
  const [list, setList] = useState<MapIcon[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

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
      <Toolbar meta={`${filtered.length} 项`}>
        <SearchField primary value={query} onChange={setQuery} placeholder="搜名称或 id，如 远古城市、target…" />
      </Toolbar>

      {loadError && <EmptyState title="数据加载失败" hint={loadError} />}
      {!list && !loadError && <LoadingState />}
      {list && filtered.length === 0 && <EmptyState title={`没找到「${query}」`} />}

      <AssetGrid label="地图图标列表" resetKey={query} minWidth={104}>
        {filtered.map((m) => (
          <AssetTile key={m.id} name={m.name} meta={m.id !== m.name ? m.id : undefined} hint={`${m.name} · ${m.id}`}>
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
    </Page>
  )
}
