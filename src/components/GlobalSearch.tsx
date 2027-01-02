import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Dialog } from '@/ui'
import { MC_BASE } from '@/lib/mc'
import { fetchWithRetry } from '@/lib/net'

/**
 * 全局搜索面板：Ctrl/⌘+K 或 / 唤起，跨五个大类搜，回车跳到对应页面。
 *
 * @why 每个页面各搜各的，想找「钻石」得先猜它在哪个页。素材站的搜索
 *      应该是「先全局找到类别，再进页面看细节」——面板里出类别和
 *      前几条命中，回车带着关键词落到目标页（页面搜索已带上），
 *      剩下的精挑细选在页面里做。
 *
 * @constraint 索引（search.json，五类 [id, 名]）只在面板第一次打开时拉：
 *      550KB 不是小文件，不开面板就不该付这笔。拉过之后 Promise 缓存住，
 *      会话内重开零请求。
 */

interface Entry {
  id: string
  name: string
}

interface SearchIndex {
  version: string
  g: Record<'i' | 'b' | 'e' | 't' | 's', [string, string][]>
}

/** 类别：键 → 中文名 + 落地路由。q 会拼在路由上（页面搜索接管后续过滤） */
const CATEGORIES: { key: 'i' | 'b' | 'e' | 't' | 's'; label: string; route: string }[] = [
  { key: 'i', label: '物品', route: '/items' },
  { key: 'b', label: '方块', route: '/blocks' },
  { key: 'e', label: '生物', route: '/entities' },
  { key: 't', label: '贴图', route: '/browse/all' },
  { key: 's', label: '音效', route: '/sounds' },
]

let indexPromise: Promise<SearchIndex> | null = null
function loadIndex(version: string): Promise<SearchIndex> {
  if (!indexPromise) {
    indexPromise = (async () => {
      const response = await fetchWithRetry(`${MC_BASE}/${version}/search.json`)
      if (!response.ok) throw new Error('搜索索引加载失败')
      return (await response.json()) as SearchIndex
    })().catch((error: unknown) => {
      // 失败不缓存：下次打开重试
      indexPromise = null
      throw error
    })
  }
  return indexPromise
}

/**
 * 一类里的匹配。返回按「名字开头 > id 开头 > 名字包含 > id 包含」排序。
 * @constraint 大小写折叠到一起比：贴图名是英文、物品名是中文，用户输入
 *      不会切大小写——统一 toLowerCase 一遍（索引条目多，做一次小写
 *      预算表比每条 toLowerCase 快不了多少，量级 9 千条，直接比就行）。
 */
function matchGroup(entries: [string, string][], needle: string, limit: number): Entry[] {
  const starts: Entry[] = []
  const contains: Entry[] = []
  for (const [id, rawName] of entries) {
    const name = rawName || id
    let hit = 0
    if (name.toLowerCase().startsWith(needle)) hit = 3
    else if (id.toLowerCase().startsWith(needle)) hit = 2
    else if (name.toLowerCase().includes(needle)) hit = 1
    else if (id.toLowerCase().includes(needle)) hit = 0
    else continue
    const entry = { id, name, hit }
    if (hit >= 2) {
      starts.push(entry)
      if (starts.length >= limit) break
    } else {
      contains.push(entry)
      if (contains.length >= limit) break
    }
  }
  // 开头命中的排前面，同档按原顺序（注册表顺序本来就是创造栏顺序）
  return [...starts, ...contains].slice(0, limit)
}

interface FlatHit extends Entry {
  cat: (typeof CATEGORIES)[number]
}

export function GlobalSearch({
  version,
  open,
  initialQuery = '',
  onClose,
}: {
  version: string
  open: boolean
  initialQuery?: string
  onClose: () => void
}) {
  const navigate = useNavigate()
  const [query, setQuery] = useState(initialQuery)
  const [index, setIndex] = useState<SearchIndex | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cursor, setCursor] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // 打开瞬间：重置输入与光标。依赖里不能有 index——索引异步到位时
  // effect 重跑会把用户已经敲进去的字抹掉
  useEffect(() => {
    if (!open) return
    setQuery(initialQuery)
    setCursor(0)
  }, [open, initialQuery])

  // 索引按需拉（只在面板开着且还没拉过时）
  useEffect(() => {
    if (!open || !version || index || error) return
    let alive = true
    loadIndex(version)
      .then((result) => alive && setIndex(result))
      .catch((cause: unknown) => alive && setError(cause instanceof Error ? cause.message : String(cause)))
    return () => {
      alive = false
    }
  }, [open, version, index, error])

  const needle = query.trim().toLowerCase()

  const hits = useMemo<FlatHit[]>(() => {
    if (!index || needle.length < 1) return []
    const out: FlatHit[] = []
    for (const cat of CATEGORIES) {
      const entries = index.g[cat.key] ?? []
      for (const hit of matchGroup(entries, needle, 5)) {
        out.push({ ...hit, cat })
      }
    }
    return out
  }, [index, needle])

  // 关键词变了，光标回第一条
  useEffect(() => {
    setCursor(0)
  }, [needle])

  const go = useCallback(
    (hit: FlatHit) => {
      onClose()
      // 落地带上名字（而不是 id）：页面搜索对中文名更友好，列表里第一眼就是它
      navigate(`${hit.cat.route}?q=${encodeURIComponent(hit.name)}`)
    },
    [navigate, onClose],
  )

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setCursor((prev) => {
        if (!hits.length) return 0
        const delta = event.key === 'ArrowDown' ? 1 : -1
        return (prev + delta + hits.length) % hits.length
      })
    } else if (event.key === 'Enter') {
      const target = hits[cursor] ?? hits[0]
      if (target) {
        event.preventDefault()
        go(target)
      }
    }
  }

  // 光标移动时保证可视
  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${cursor}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [cursor, open])

  if (!version) return null

  return (
    <Dialog open={open} onClose={onClose} label="全局搜索" className="modal--palette">
      <div className="palette">
        <div className="palette__field">
          <input
            ref={inputRef}
            // Dialog 挂载后再聚焦，动画首帧抢焦点会被入场 transform 吃掉
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="搜物品、方块、生物、贴图、音效…"
            spellCheck={false}
            autoComplete="off"
          />
          <kbd className="palette__kbd">Esc 关闭</kbd>
        </div>

        <div className="palette__body" ref={listRef}>
          {error && <div className="palette__empty">索引加载失败：{error}</div>}
          {!error && !index && <div className="palette__empty">正在加载索引…</div>}
          {index && needle.length === 0 && (
            <div className="palette__empty palette__hint">
              输入关键词，回车跳到对应页面 · ↑↓ 选择 · 类别：{CATEGORIES.map((c) => c.label).join(' / ')}
            </div>
          )}
          {index && needle.length > 0 && hits.length === 0 && (
            <div className="palette__empty">没找到「{query.trim()}」</div>
          )}
          {hits.map((hit, idx) => (
            <button
              key={`${hit.cat.key}:${hit.id}`}
              type="button"
              className={`palette__item${idx === cursor ? ' is-cursor' : ''}`}
              data-idx={idx}
              onMouseEnter={() => setCursor(idx)}
              onClick={() => go(hit)}
            >
              <span className={`palette__cat palette__cat--${hit.cat.key}`}>{hit.cat.label}</span>
              <span className="palette__name">{hit.name}</span>
              <span className="palette__id">{hit.id}</span>
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  )
}

/**
 * 顶栏按钮 + 快捷键 + 面板，一体的入口组件。
 * @constraint `/` 只在没聚焦输入类元素时触发——在搜索框里按 / 是在打字。
 */
export function GlobalSearchButton({ version }: { version: string }) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable === true
      if ((event.key === 'k' || event.key === 'K') && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        setOpen(true)
      } else if (event.key === '/' && !typing) {
        event.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <button
        type="button"
        className="btn btn--ghost btn--icon palette__open"
        onClick={() => setOpen(true)}
        title="全局搜索（Ctrl+K 或 /）"
        aria-label="全局搜索"
      >
        <SearchIcon />
      </button>
      {open && <GlobalSearch version={version} open onClose={() => setOpen(false)} />}
    </>
  )
}

/** 独立导出：hero 的大触发条用同一个面板 */
function SearchIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true">
      <circle cx="6.5" cy="6.5" r="4.75" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10.5 10.5 13.5 13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}
