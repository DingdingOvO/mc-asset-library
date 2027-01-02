import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CubeIcon, ListIcon, SoundIcon, TextIcon, WallIcon } from '@/components/icons'
import { Logo } from '@/components/Logo'
import { GlobalSearch } from '@/components/GlobalSearch'
import { LoadingState, Page } from '@/ui'
import { useLibrary } from '@/lib/useLibrary'
import { textureSrc } from '@/lib/mc'
import './home.css'

interface EntryProps {
  to: string
  label: string
  count: number
  unit: string
  desc: string
  icon: React.ReactNode
}

function Entry({ to, label, count, unit, desc, icon }: EntryProps) {
  return (
    <Link to={to} className="entry">
      <span className="entry__icon" aria-hidden="true">
        {icon}
      </span>
      <span className="entry__body">
        <span className="entry__top">
          <span className="entry__label">{label}</span>
          {/* @why 立体字和背景墙没有"条目数量"，写个 0 会让人以为坏了 */}
          {count > 0 && (
            <span className="entry__count">
              {count.toLocaleString('zh-CN')} {unit}
            </span>
          )}
        </span>
        <span className="entry__desc">{desc}</span>
      </span>
    </Link>
  )
}

/**
 * 首屏右侧的方块拼贴。
 *
 * @why 固定挑九个对比度大的贴图：随机挑会抽到一堆灰石头，一整块糊在一起。
 *      每格用 CSS 的 image-rendering: pixelated，16×16 的贴图放大也不糊。
 */
const COLLAGE = [
  'block/oak_planks',
  'block/stone_bricks',
  'block/gold_block',
  'block/diamond_block',
  'block/bricks',
  'block/emerald_block',
  'block/prismarine_bricks',
  'block/nether_bricks',
  'block/quartz_block_side',
]

function HeroCollage({ version }: { version: string }) {
  return (
    <div className="hero__collage" aria-hidden="true">
      {COLLAGE.map((id) => (
        <img key={id} src={textureSrc(version, id)} alt="" loading="lazy" />
      ))}
    </div>
  )
}

export default function Home() {
  const { version, current, loading, error } = useLibrary()

  const itemCount = current?.itemCount ?? 0
  const blockCount = current?.blockCount ?? 0
  const summary = current?.registrySummary ?? []
  const pick = (id: string) => summary.find((entry) => entry.id === id)?.count ?? 0

  const entityCount = pick('entities')
  const soundCount = pick('sounds')
  /**
   * @constraint 线上部署版（CI 带 --no-sounds）没有 .ogg，写「可试听」就是骗人。
   *      标志由 pack 阶段按实际分发内容写进 registrySummary，别在前端猜。
   */
  const soundPlayable = summary.find((entry) => entry.id === 'sounds')?.audio === 1
  const guiCount = current?.groups.find((group) => group.id === 'gui')?.count ?? 0
  const textureCount = current?.counts.texture ?? 0
  /** @why 素材片段卡片上的计数取目录组：画 52、地图 42 都是 textures 下的子目录 */
  const groupCount = (id: string) => current?.groups.find((group) => group.id === id)?.count ?? 0

  const stats = [
    { value: blockCount, label: '方块' },
    { value: itemCount, label: '物品' },
    { value: entityCount, label: '生物' },
    { value: guiCount, label: '界面底图' },
    { value: textureCount, label: '贴图' },
    { value: soundCount, label: '音效' },
  ]

  return (
    <Page>
      <section className="hero">
        <div className="hero__text">
          {/*
            @why 参考同类站点的 hero 气质：大图标压在渐变光晕上，交代
                  「这是什么东西」比一句话文案更快。图标是自绘的等距方块
                  （见 Logo.tsx），光晕用径向渐变、双层（内亮外散）。
          */}
          <div className="hero__brand" aria-hidden="true">
            <Logo size={64} />
          </div>
          <div className="hero__eyebrow">
            {version ? `Java ${version}` : 'Minecraft Java'}
            <span className="hero__dot" aria-hidden="true" />
            素材在浏览器里直接渲染
          </div>
          <h1 className="hero__title">
            Minecraft <span className="hero__title-accent">素材库</span>
          </h1>
          <p className="hero__lead">
            方块、物品、生物、界面，全部在浏览器里直接看，支持旋转、播放和导出。
          </p>

          {/*
            @why 全局搜索入口做成一根大触发条而不是输入框：真输入在面板里，
                  首页这根只负责「点开」。旧版直接跳 /blocks?q=——把全局搜索
                  假装成方块页搜索，输「苦力怕」落到方块页什么都搜不到。
          */}
          {version && <HeroSearchTrigger version={version} />}

          <dl className="stats">
            {stats.filter((stat) => stat.value > 0).map((stat) => (
              <div key={stat.label} className="stats__item">
                <dt>{stat.label}</dt>
                <dd>{stat.value.toLocaleString('zh-CN')}</dd>
              </div>
            ))}
          </dl>
        </div>
        {version && <HeroCollage version={version} />}
      </section>

      {error && <p className="notice notice--error">素材索引加载失败：{error.message}</p>}
      {loading && <LoadingState label="正在加载素材索引…" />}

      {current && (
        <>
          <section className="entries" aria-label="素材类型">
            <Entry
              to="/blocks"
              label="方块"
              count={blockCount}
              unit="个"
              desc="含动画贴图：水、岩浆、火按原版帧序播放"
              icon={<CubeIcon />}
            />
            <Entry
              to="/items"
              label="物品"
              count={itemCount}
              unit="项"
              desc="按创造模式物品栏的原顺序排列"
              icon={<CubeIcon />}
            />
            <Entry
              to="/entities"
              label="生物"
              count={entityCount}
              unit="个"
              desc="带动作和骨骼，支持换品种、染色"
              icon={<CubeIcon />}
            />
            <Entry
              to="/ui"
              label="界面工作台"
              count={guiCount}
              unit="张底图"
              desc="拖容器、放物品，导出 PNG / PSD"
              icon={<ListIcon />}
            />
            <Entry
              to="/text3d"
              label="立体字"
              count={0}
              unit=""
              desc="输入文字，导出带厚度的透明底 PNG"
              icon={<TextIcon />}
            />
            <Entry
              to="/wall"
              label="背景墙"
              count={0}
              unit=""
              desc="用方块纹理铺满画面，导出 PNG 或循环视频"
              icon={<WallIcon />}
            />
          </section>

          <section className="clips">
            <h2 className="clips__title">素材片段</h2>
            <div className="clips__grid">
              <Link to="/particles" className="clip">
                <span className="clip__icon" aria-hidden="true">
                  <CubeIcon />
                </span>
                <span className="clip__body">
                  <span className="clip__name">粒子效果</span>
                  <span className="clip__meta">尺寸取自源码 · {pick('particles')} 种</span>
                </span>
              </Link>
              <Link to="/sounds" className="clip">
                <span className="clip__icon" aria-hidden="true">
                  <SoundIcon />
                </span>
                <span className="clip__body">
                  <span className="clip__name">音效</span>
                  <span className="clip__meta">
                    {soundCount.toLocaleString('zh-CN')} 个 · {soundPlayable ? '可试听' : '仅清单'}
                  </span>
                </span>
              </Link>
              <Link to="/browse" className="clip">
                <span className="clip__icon" aria-hidden="true">
                  <ListIcon />
                </span>
                <span className="clip__body">
                  <span className="clip__name">贴图文件</span>
                  <span className="clip__meta">{textureCount.toLocaleString('zh-CN')} 张 · 按目录浏览</span>
                </span>
              </Link>
              <Link to="/structures" className="clip">
                <span className="clip__icon" aria-hidden="true">
                  <CubeIcon />
                </span>
                <span className="clip__body">
                  <span className="clip__name">结构</span>
                  <span className="clip__meta">原版 .nbt · 拖动旋转</span>
                </span>
              </Link>
              <Link to="/paintings" className="clip">
                <span className="clip__icon" aria-hidden="true">
                  <ListIcon />
                </span>
                <span className="clip__body">
                  <span className="clip__name">装饰画</span>
                  <span className="clip__meta">{groupCount('painting')} 幅 · 标题与作者照语言文件来</span>
                </span>
              </Link>
              <Link to="/trims" className="clip">
                <span className="clip__icon" aria-hidden="true">
                  <CubeIcon />
                </span>
                <span className="clip__body">
                  <span className="clip__name">盔甲纹饰</span>
                  <span className="clip__meta">纹饰 × 材料 · 实时合成</span>
                </span>
              </Link>
              <Link to="/celestial" className="clip">
                <span className="clip__icon" aria-hidden="true">
                  <ListIcon />
                </span>
                <span className="clip__body">
                  <span className="clip__name">天体</span>
                  <span className="clip__meta">太阳 · 八相月 · 末地闪屏</span>
                </span>
              </Link>
              <Link to="/mapicons" className="clip">
                <span className="clip__icon" aria-hidden="true">
                  <ListIcon />
                </span>
                <span className="clip__body">
                  <span className="clip__name">地图图标</span>
                  <span className="clip__meta">{groupCount('map')} 个标记 · 原尺寸</span>
                </span>
              </Link>
              <Link to="/effects" className="clip">
                <span className="clip__icon" aria-hidden="true">
                  <CubeIcon />
                </span>
                <span className="clip__body">
                  <span className="clip__name">状态效果</span>
                  <span className="clip__meta">{groupCount('mob_effect')} 个图标 · 颜色取自源码</span>
                </span>
              </Link>
              <Link to="/banners" className="clip">
                <span className="clip__icon" aria-hidden="true">
                  <CubeIcon />
                </span>
                <span className="clip__body">
                  <span className="clip__name">旗帜与盾牌</span>
                  <span className="clip__meta">图案 × 染料 · 织布机叠层</span>
                </span>
              </Link>
            </div>
          </section>

          {/* @why 注册表和历史沿革相关的东西不该占首屏：做视频的人关心的是画面，
              不是 1288 条 block id 的注册表结构。收进折叠区，需要查的时候点开。 */}
          <details className="more">
            <summary className="more__summary">
              <span className="more__title">注册表与资源文件</span>
              <span className="more__note">数据总览、按目录的文件清单</span>
            </summary>
            <div className="more__body">
              {summary.map((entry) => (
                <Link key={entry.id} to={entry.route} className="more__item">
                  <span className="more__label">{entry.label}</span>
                  <span className="more__count">
                    {entry.count.toLocaleString('zh-CN')}
                    {entry.kind === 'asset' ? ' 个文件' : ' 条'}
                  </span>
                </Link>
              ))}
            </div>
          </details>
        </>
      )}
    </Page>
  )
}

/**
 * hero 的大触发条：长得像搜索框，点开全局搜索面板。
 * @why 不直接放 <input>：面板自带输入框，这里再放一个就是两处输入状态
 *      要同步；一根「假输入框 + 快捷键提示」传达「点我搜索」就够了。
 */
function HeroSearchTrigger({ version }: { version: string }) {
  const [open, setOpen] = useState(false)
  if (!version) return null
  return (
    <>
      <button type="button" className="hero__trigger" onClick={() => setOpen(true)}>
        <SearchGlyph />
        <span className="hero__trigger-label">搜物品、方块、生物、贴图、音效…</span>
        <kbd className="hero__trigger-kbd">Ctrl K</kbd>
      </button>
      {open && <GlobalSearch version={version} open onClose={() => setOpen(false)} />}
    </>
  )
}

function SearchGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M11 11 14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}
