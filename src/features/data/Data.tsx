import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorState, LoadingState, Page, PageHeader, SearchField, Section } from '@/ui'
import { loadRegistries, loadRegistrySection, type Registry, type RegistryEntry } from '@/lib/registries'
import { useAsync } from '@/lib/useAsync'
import { useLibrary } from '@/lib/useLibrary'
import { ChevronIcon } from '@/components/icons'
import './data.css'

/**
 * 游戏数据总览。
 *
 * @why 这里以前叫「注册表」，把 models / shaders / font 也塞进了同一张表。
 *      那些是资源包里的文件，不是注册表——混在一起会让人以为 Minecraft 有
 *      一个叫 models 的注册表。现在按「游戏内容」和「资源文件」两类分开放。
 *
 * 搜索是跨注册表的：列表页原来只能滚动找，18 张表挨个点进去搜，
 *      想找「效率」这个附魔要先猜它在哪一栏。这里直接给全局搜索，
 *      结果带着来源表，点过去就是那个条目。
 */
export default function Data() {
  const { version, loading, error } = useLibrary()

  if (error) {
    return (
      <Page>
        <ErrorState title="版本清单加载失败" detail={error.message} />
      </Page>
    )
  }
  if (loading || !version) return <Page><LoadingState label="正在读取游戏数据…" /></Page>

  return <DataBrowser version={version} />
}

function DataBrowser({ version }: { version: string }) {
  const { data, loading, error } = useAsync(`registries:${version}`, () => loadRegistries(version))
  const [query, setQuery] = useState('')
  /**
   * 全局搜索的条目缓存：查过的注册表段记在这里，再搜同一个词时不用重拉。
   * @constraint 不预拉 18 张表（其中 blocks/items 各 100+KB）：
   *      只有搜索词出现时才按需取，且取过的段永久缓存。
   */
  const [sections, setSections] = useState<Record<string, RegistryEntry[]>>({})

  const groups = useMemo(() => {
    const registries = data?.registries ?? []
    return {
      registry: registries.filter((entry) => entry.kind !== 'asset'),
      asset: registries.filter((entry) => entry.kind === 'asset'),
    }
  }, [data])

  /**
   * 跨表搜索：按需拉段、本地过滤。
   * @why 逐表 fetch 而不是一次拉合并文件：绝大多数搜索只会命中两三张表，
   *      拉全量 677KB 是纯浪费。段文件本身有缓存（loadRegistrySection），
   *      第二次搜同一个词零网络开销。
   */
  const searching = query.trim().length > 0
  const results = useMemo(() => {
    if (!searching) return []
    const needle = query.trim().toLowerCase()
    const out: { registry: Registry; entry: RegistryEntry }[] = []
    for (const registry of [...groups.registry, ...groups.asset]) {
      const entries = sections[registry.id]
      if (!entries) continue
      for (const entry of entries) {
        if (
          entry.id.toLowerCase().includes(needle) ||
          entry.n.toLowerCase().includes(needle) ||
          (entry.e?.toLowerCase().includes(needle) ?? false)
        ) {
          out.push({ registry, entry })
        }
      }
    }
    return out.slice(0, 200)
  }, [searching, query, sections, groups])

  /**
   * 缺哪些段就拉哪些。空词时一个都不拉。
   */
  const missing = useMemo(() => {
    if (!searching) return []
    return [...groups.registry, ...groups.asset]
      .filter((registry) => sections[registry.id] === undefined)
      .map((registry) => registry.id)
  }, [searching, groups, sections])

  useAsync(`data-sections:${version}:${missing.join(',')}`, async () => {
    if (missing.length === 0) return null
    const fetched = await Promise.all(
      missing.map(async (id) => [id, (await loadRegistrySection(version, id)).entries] as const),
    )
    setSections((prev) => {
      const next = { ...prev }
      for (const [id, entries] of fetched) next[id] = entries
      return next
    })
    return null
  })

  const total = (list: Registry[]) => list.reduce((sum, entry) => sum + entry.count, 0)
  const table = (title: string, note: string, list: Registry[], head: string) => (
    <Section title={title} note={note}>
      <div className="table">
        <div className="table__head" aria-hidden="true">
          <span>{head}</span>
          <span className="table__num">条目</span>
          <span>来源</span>
          <span />
        </div>
        {list.map((entry) => (
          <Link key={entry.id} to={entry.route} className="table__row">
            <span className="table__label">{entry.label}</span>
            <span className="table__num">{entry.count.toLocaleString('zh-CN')}</span>
            <span className="table__meta">{entry.source}</span>
            <span className="table__chevron">
              <ChevronIcon />
            </span>
          </Link>
        ))}
      </div>
    </Section>
  )

  return (
    <Page>
      <PageHeader
        back={{ to: '/', label: '首页' }}
        title="游戏数据"
        lead={
          <>
            <span className="num">{groups.registry.length}</span> 个注册表、{' '}
            <span className="num">{groups.asset.length}</span> 类资源文件 · 想扒原始 JSON 来这儿
          </>
        }
      />

      {error && <ErrorState title="读取失败" detail={error.message} />}
      {loading && <LoadingState />}

      <SearchField
        primary
        value={query}
        onChange={setQuery}
        placeholder="跨全部数据表搜条目，比如 保护 / swift / desert…"
      />

      {searching ? (
        <Section
          title={`「${query.trim()}」的搜索结果`}
          note={
            missing.length > 0
              ? `正在读表（还差 ${missing.length} 张）…`
              : `${results.length} 条${results.length >= 200 ? '（已截断到 200）' : ''} · 按来源表分组`
          }
        >
          {results.length === 0 && missing.length === 0 && (
            <p className="notice data-note">18 张表里都没有「{query.trim()}」。试试英文 id 的一部分。</p>
          )}
          {results.length > 0 && (
            <div className="data-hits">
              {results.map(({ registry, entry }) => (
                <Link
                  key={`${registry.id}:${entry.id}`}
                  to={`${registry.route}?q=${encodeURIComponent(entry.id)}`}
                  className="data-hit"
                >
                  <span className="data-hit__label">{entry.n}</span>
                  <span className="data-hit__id">{entry.id}</span>
                  <span className="data-hit__from">{registry.label}</span>
                </Link>
              ))}
            </div>
          )}
        </Section>
      ) : (
        <div className="data-sections">
          {table('注册表', `游戏启动时登记的 id 清单 · ${total(groups.registry).toLocaleString('zh-CN')} 条`, groups.registry, '名称')}
          {table('资源文件', '资源包里按目录存放的文件 · 不是注册表', groups.asset, '文件')}
        </div>
      )}

      <p className="notice data-note">
        注册表数据来自 client.jar：物品、方块、实体按模型与语言文件整理，附魔、画、伤害类型、生物群系等按
        data 侧 JSON 整理。代码里写死的分组（创造模式物品栏的标签页）无法从资源中还原，因此不在此列。
      </p>
    </Page>
  )
}
