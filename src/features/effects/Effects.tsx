import { useEffect, useMemo, useState } from 'react'
import { Dialog } from '@/ui'
import { AssetGrid, AssetTile, EmptyState, LoadingState, Page, PageHeader, SearchField, Toolbar } from '@/ui'
import { useQueryParam } from '@/hooks/useQueryParam'
import { MC_BASE, textureSrc } from '@/lib/mc'
import { fetchWithRetry } from '@/lib/net'
import { useLibrary } from '@/lib/useLibrary'
import './effects.css'

/**
 * 状态效果页：药水效果的图标与颜色。
 *
 * @why 做药水/战斗类画面时需要「失明的暗角用什么色」「中毒粒子是什么绿」——
 *      图标在贴图浏览里混在 mob_effect 组翻不到，颜色更是压根不在资源里：
 *      原版把效果颜色写在代码常量里（MobEffects.java 的构造参数），
 *      药水粒子、HUD 图标描边、药水染色用的都是它。这里把反编译出来的
 *      颜色和分类一起列出来，图标名取自注册表（lang 已译好）。
 */

interface EffectEntry {
  id: string
  n: string
  e: string | null
  i: string
}

interface Section {
  entries: EffectEntry[]
}

/**
 * 效果颜色与分类：反编译 client.jar 的 MobEffects.java 摘出。
 * @why 不放 assets 里也放不进去——它们是构造函数参数（new MobEffect(分类, 颜色)），
 *      版本更新时颜色的权威源只有这段代码。
 * @constraint 值按位写死：0xFF9900 这种十六进制照抄源码，十进制的也换算成同一种写法。
 */
const EFFECT_INFO: Record<string, { color: string; cat: 'beneficial' | 'harmful' | 'neutral' }> = {
  speed: { color: '#34C1C7', cat: 'beneficial' },
  slowness: { color: '#8BA6C0', cat: 'harmful' },
  haste: { color: '#D9C043', cat: 'beneficial' },
  mining_fatigue: { color: '#4A4217', cat: 'harmful' },
  strength: { color: '#FFC048', cat: 'beneficial' },
  instant_health: { color: '#F87B5F', cat: 'beneficial' },
  instant_damage: { color: '#A95049', cat: 'harmful' },
  jump_boost: { color: '#F7FF8C', cat: 'beneficial' },
  nausea: { color: '#551D3F', cat: 'harmful' },
  regeneration: { color: '#CDEB6E', cat: 'beneficial' },
  resistance: { color: '#99513D', cat: 'beneficial' },
  fire_resistance: { color: '#FF9900', cat: 'beneficial' },
  water_breathing: { color: '#98DCC0', cat: 'beneficial' },
  invisibility: { color: '#F6F6F6', cat: 'beneficial' },
  blindness: { color: '#1F1F28', cat: 'harmful' },
  night_vision: { color: '#C2FF66', cat: 'beneficial' },
  hunger: { color: '#587536', cat: 'harmful' },
  weakness: { color: '#484D48', cat: 'harmful' },
  poison: { color: '#87A363', cat: 'harmful' },
  wither: { color: '#352A27', cat: 'harmful' },
  health_boost: { color: '#F892AB', cat: 'beneficial' },
  absorption: { color: '#2552A5', cat: 'beneficial' },
  saturation: { color: '#F87B5F', cat: 'beneficial' },
  glowing: { color: '#94A2A1', cat: 'neutral' },
  levitation: { color: '#CEFFFF', cat: 'harmful' },
  luck: { color: '#59AC57', cat: 'beneficial' },
  unluck: { color: '#C09C6D', cat: 'harmful' },
  slow_falling: { color: '#F3D9AE', cat: 'beneficial' },
  conduit_power: { color: '#1DC9A1', cat: 'beneficial' },
  dolphins_grace: { color: '#88A3C6', cat: 'beneficial' },
  bad_omen: { color: '#0B6339', cat: 'neutral' },
  hero_of_the_village: { color: '#44FF44', cat: 'beneficial' },
  darkness: { color: '#292721', cat: 'harmful' },
  trial_omen: { color: '#16A6A6', cat: 'neutral' },
  raid_omen: { color: '#DDDF68', cat: 'neutral' },
  wind_charged: { color: '#BDBDF0', cat: 'harmful' },
  weaving: { color: '#787678', cat: 'harmful' },
  oozing: { color: '#99E54B', cat: 'harmful' },
  infested: { color: '#8C947D', cat: 'harmful' },
  breath_of_the_nautilus: { color: '#00FFFE', cat: 'beneficial' },
}

const CAT_LABEL: Record<'beneficial' | 'harmful' | 'neutral', string> = {
  beneficial: '增益',
  harmful: '减益',
  neutral: '中立',
}

const cache = new Map<string, Promise<EffectEntry[]>>()
function loadEffects(version: string): Promise<EffectEntry[]> {
  const hit = cache.get(version)
  if (hit) return hit
  const task = (async () => {
    const response = await fetchWithRetry(`${MC_BASE}/${version}/registries/effects.json`)
    if (!response.ok) throw new Error('效果注册表加载失败')
    return ((await response.json()) as Section).entries
  })()
  cache.set(version, task)
  return task
}

export default function Effects() {
  const { version, loading, error } = useLibrary()
  const { value: query, setValue: setQuery } = useQueryParam()
  const [list, setList] = useState<EffectEntry[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  /**
   * 图标加载失败的 id（freezing 没有 mob_effect 贴图——游戏里它是粉雪的
   * 屏幕特效，不走物品栏图标）。记下来给占位块用，别挂破图。
   */
  const [iconless, setIconless] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => {
    if (!version) return
    let alive = true
    loadEffects(version)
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
    return list.filter((e) => e.id.includes(needle) || e.n.toLowerCase().includes(needle) || (e.e?.toLowerCase().includes(needle) ?? false))
  }, [list, query])

  const open = openId ? list?.find((e) => e.id === openId) : undefined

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
        title="状态效果"
        lead={
          <>
            <span className="num">{filtered.length}</span> 个效果 · 颜色取自源码
          </>
        }
      />
      <Toolbar meta={`${filtered.length} / ${list?.length ?? 0}`}>
        <SearchField primary value={query} onChange={setQuery} placeholder="搜名称或 id，如 中毒、night_vision…" />
      </Toolbar>

      {loadError && <EmptyState title="数据加载失败" hint={loadError} />}
      {!list && !loadError && <LoadingState />}
      {list && filtered.length === 0 && <EmptyState title={`没找到「${query}」`} />}

      <AssetGrid label="状态效果列表" resetKey={query} minWidth={104}>
        {filtered.map((e) => {
          const info = EFFECT_INFO[e.id]
          return (
            <AssetTile
              key={e.id}
              name={e.n}
              meta={info ? CAT_LABEL[info.cat] : undefined}
              hint={`${e.n} · ${e.id}`}
              onClick={() => setOpenId(e.id)}
            >
              <span className="fx">
                {iconless.has(e.id) ? (
                  <span className="fx__none" aria-hidden="true">无图标</span>
                ) : (
                  <img
                    src={textureSrc(version, e.i)}
                    alt={e.n}
                    loading="lazy"
                    decoding="async"
                    className="fx__img"
                    onError={() => setIconless((prev) => new Set(prev).add(e.id))}
                  />
                )}
                {info && <i className="fx__swatch" style={{ backgroundColor: info.color }} title={`效果色 ${info.color}`} />}
              </span>
            </AssetTile>
          )
        })}
      </AssetGrid>

      {open && (
        <Dialog open onClose={() => setOpenId(null)} label={open.n} className="modal--fx">
          <div className="fxdetail">
            {iconless.has(open.id) ? (
              <span className="fx__none fxdetail__img fx__none--lg" aria-hidden="true">无图标<br />屏幕特效</span>
            ) : (
              <img src={textureSrc(version, open.i)} alt={open.n} className="fxdetail__img" />
            )}
            <div className="fxdetail__body">
              <div className="fxdetail__title">{open.n}</div>
              <div className="fxdetail__sub">{open.e ?? open.id}</div>
              {EFFECT_INFO[open.id] && (
                <dl className="fxdetail__list">
                  <div>
                    <dt>效果色</dt>
                    <dd>
                      <i className="fx__swatch" style={{ backgroundColor: EFFECT_INFO[open.id]!.color }} />
                      {EFFECT_INFO[open.id]!.color.toUpperCase()}
                    </dd>
                  </div>
                  <div>
                    <dt>分类</dt>
                    <dd>{CAT_LABEL[EFFECT_INFO[open.id]!.cat]}</dd>
                  </div>
                </dl>
              )}
              <p className="fxdetail__note">
                效果色是游戏里药水粒子、药水染色的颜色，写在源码常量里。
              </p>
            </div>
          </div>
        </Dialog>
      )}
    </Page>
  )
}
