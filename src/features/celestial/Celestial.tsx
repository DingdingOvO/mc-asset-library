import { useEffect, useMemo, useState } from 'react'
import { AssetGrid, AssetTile, Dialog, EmptyState, LoadingState, Page, PageHeader, SearchField, Toolbar } from '@/ui'
import { useQueryParam } from '@/hooks/useQueryParam'
import { MC_BASE, textureSrc } from '@/lib/mc'
import { fetchWithRetry } from '@/lib/net'
import { useLibrary } from '@/lib/useLibrary'
import './celestial.css'

/**
 * 天体页：太阳、月亮、八相月、末地闪屏。
 *
 * @why 做过场动画/转场时天空素材是常客：月亮从满月到新月有 8 张、
 *      太阳带光晕、末地传送闪屏做镜头闪白。之前它们只是贴图浏览里
 *      environment 组的 14 张图，没有按「天体」的语义聚合。
 *
 * @constraint 月相顺序按原版 CelestialSlider（满月→新月）排，
 *      名字来自 zh_cn 的 phase.full_moon 等键。
 */

interface CelestialEntry {
  id: string
  /** 显示名 */
  name: string
  /** 贴图路径（不含扩展名） */
  tex: string
  /** 分组 */
  group: 'sun' | 'moon' | 'misc'
}

const MOON_PHASES = [
  ['full_moon', '满月'],
  ['waning_gibbous', '亏凸月'],
  ['third_quarter', '下弦月'],
  ['waning_crescent', '残月'],
  ['new_moon', '新月'],
  ['waxing_crescent', '娥眉月'],
  ['first_quarter', '上弦月'],
  ['waxing_gibbous', '盈凸月'],
] as const

const ENTRIES: CelestialEntry[] = [
  { id: 'sun', name: '太阳', tex: 'environment/celestial/sun', group: 'sun' },
  ...MOON_PHASES.map(([id, zh]) => ({ id, name: zh, tex: `environment/celestial/moon/${id}`, group: 'moon' as const })),
  { id: 'end_flash', name: '末地传送闪屏', tex: 'environment/celestial/end_flash', group: 'misc' },
]

/** @constraint 只拉 texdirs.json（9KB）：这页只要 environment/ 下 14 个路径，不拉 1.9MB 的 index.json */
const indexCache = new Map<string, Promise<string[]>>()
function loadEnvironmentPaths(version: string): Promise<string[]> {
  const hit = indexCache.get(version)
  if (hit) return hit
  const task = (async () => {
    const response = await fetchWithRetry(`${MC_BASE}/${version}/texdirs.json`)
    if (!response.ok) throw new Error('目录数据加载失败')
    return ((await response.json()) as { celestial: string[] }).celestial
  })()
  indexCache.set(version, task)
  return task
}

export default function Celestial() {
  const { version, loading, error } = useLibrary()
  const { value: query, setValue: setQuery } = useQueryParam()
  const [available, setAvailable] = useState<Set<string> | null>(null)
  const [open, setOpen] = useState<CelestialEntry | null>(null)

  useEffect(() => {
    if (!version) return
    let alive = true
    loadEnvironmentPaths(version)
      .then((paths) => {
        if (!alive) return
        setAvailable(new Set(paths))
      })
      .catch(() => alive && setAvailable(new Set()))
    return () => {
      alive = false
    }
  }, [version])

  const list = useMemo(() => {
    if (!available) return []
    // 只列资源包里真实存在的条目（未来版本改了也不至于挂空图）
    const present = ENTRIES.filter((e) => available.has(e.tex))
    const needle = query.trim().toLowerCase()
    if (!needle) return present
    return present.filter((e) => e.id.includes(needle) || e.name.toLowerCase().includes(needle))
  }, [available, query])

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
        title="天体"
        lead={
          <>
            <span className="num">{list.length}</span> 张天空素材 · 月相按原版顺序
          </>
        }
      />
      <Toolbar meta={`${list.length} / ${list.length}`}>
        <SearchField primary value={query} onChange={setQuery} placeholder="搜名称，如 满月、太阳…" />
      </Toolbar>

      {!available && <LoadingState />}
      {available && list.length === 0 && <EmptyState title={`没找到「${query}」`} />}

      <AssetGrid label="天体列表" resetKey={query}>
        {list.map((e) => (
          <AssetTile
            key={e.id}
            name={e.name}
            meta={e.id}
            hint={`${e.name} · ${e.id}`}
            pressed={open?.id === e.id}
            onClick={() => setOpen(e)}
          >
            <img
              src={textureSrc(version, e.tex)}
              alt={e.name}
              loading="lazy"
              decoding="async"
              className="celestial__img"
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
              <div className="modal__subtitle">{open.id}</div>
            </div>
            <div className="modal__body">
              <div className="kv-list">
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
