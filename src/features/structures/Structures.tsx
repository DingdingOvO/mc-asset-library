/**
 * 建筑结构页：原版 1511 个 `.nbt` 结构的立体预览。
 *
 * @why 单独开一页而不是塞进「方块」：结构是「多个方块的组合」，价值在于整体形态
 *      （村庄的街道、要塞的走廊、沉船的舱室），逐个方块看没有意义。
 *      这一页同时是 `world/` 数据层 + `render/world` 网格层的端到端验证。
 *
 * @constraint 结构必须铺在一块地形上预览。原版结构文件只存建筑本身，
 *      悬空显示会让"一层薄墙"看起来像一堆散落的方块；铺上草地之后，
 *      高度关系、门窗位置立刻能读出来。
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AssetGrid, AssetTile, Dialog, EmptyState, ErrorState, LoadingState, Page, PageHeader, SearchField, Toolbar } from '@/ui'
import { hasWebGl, modelPipeline } from '@/render'
import { apply3, rotationXYZ } from '@/render/camera/projection'
import { buildVoxelBatches, type VoxelBatch } from '@/render/world/mesher'
import { paintVoxelsCpu } from '@/render/world/cpuPaint'
import { createVolume, getBlock, setBlock } from '@/lib/world/terrain'
import { INVISIBLE_BLOCKS, rasterize, type StructureTemplate } from '@/lib/world/structure'
import { loadStructure, loadStructureIndex } from '@/lib/world/structureStore'
import { loadGeometry, texturesOf } from '@/lib/world/geometry'
import { useAsync } from '@/lib/useAsync'
import { useLibrary } from '@/lib/useLibrary'
import { useVirtualGrid } from '@/lib/useVirtualGrid'
import type { BlockVolume } from '@/lib/world/terrain'
import { currentDpr, watchDpr } from '@/lib/dpr'
import {
  blockColor,
  cacheThumb,
  readThumb,
  renderProjections,
  structureBlockIds,
  type ProjectionResult,
} from '@/lib/world/views'
import { runTarget, suggestName, targetsFor } from '@/lib/export/registry'
import { saveBlob } from '@/lib/export/types'
import type { StructureSubject } from '@/lib/export/structure'
import './structures.css'

/** 地形铺法：从上到下。草地 1 层、泥土 2 层、石头打底 */
const GROUND_LAYERS: { state: string; height: number }[] = [
  { state: 'minecraft:grass_block[snowy=false]', height: 1 },
  { state: 'minecraft:dirt', height: 2 },
  { state: 'minecraft:stone', height: 1 },
]

/**
 * 结构四周留的空地（格）。
 *
 * @constraint 不能取固定值。取 3 时，7×7 的小营地体积被撑到 13×13，
 *      而取景是按实心包围盒算的（草地平台也是实心），于是帐篷只占
 *      画面一半，四周全是空草地。取景要跟着结构尺寸走才合理：
 *      小结构留 1 格够看出"地面"，大结构留 3 格才不会让边缘贴住画布。
 */
function paddingFor(width: number, depth: number): number {
  return Math.min(3, Math.max(1, Math.round(Math.max(width, depth) * 0.04)))
}
/** 地面顶面往上留的净空（格），够放高塔 */
const HEADROOM = 12
/** 地面总厚度（格） */
const GROUND_DEPTH = GROUND_LAYERS.reduce((sum, layer) => sum + layer.height, 0)

/**
 * 把结构放进一块带地形的体积里。
 *
 * @constraint 结构底面必须正好压在草地表面，不能浮空也不能陷进去。
 *      差一格的表现是"房子陷进地里一截"或"整栋楼悬在半空"，
 *      而且阴影是实时算的，看起来会像渲染出错。
 */
function composeVolume(template: StructureTemplate): BlockVolume {
  const [tw, th, td] = template.size
  const padding = paddingFor(tw, td)
  const size: [number, number, number] = [tw + padding * 2, th + HEADROOM + GROUND_DEPTH, td + padding * 2]
  const ground = createVolume(size)

  /**
   * @constraint 地形必须只填**底部**几层，不能调用 `flatVolume`。
   *      那个函数是从体积顶端往下铺的，用来做"整个世界都是地形"的场景；
   *      这里要的是"地上一片空地"，直接用它会把整个体积填实，
   *      预览出来是一个盖住一切的黑色大立方体。
   */
  let level = GROUND_DEPTH - 1
  for (const layer of GROUND_LAYERS) {
    for (let i = 0; i < layer.height && level >= 0; i += 1, level -= 1) {
      for (let z = 0; z < size[2]; z += 1) {
        for (let x = 0; x < size[0]; x += 1) {
          setBlock(ground, x, level, z, layer.state)
        }
      }
    }
  }

  /**
   * @constraint 必须先把「玩家看不见的方块」滤掉再铺地形。拼图方块是结构生成
   *      器的连接器，一座试炼密室里有几十个，全部有贴图有模型；原版在生成
   *      结束时就消化掉它们，预览里却会变成一堆凭空出现的方块柱子。
   */
  const voxel = rasterize(template, (name) => INVISIBLE_BLOCKS.has(name))
  // 草地占最上面那一格，结构从这里往上放
  const baseY = GROUND_DEPTH

  for (let y = 0; y < voxel.size[1]; y += 1) {
    for (let z = 0; z < voxel.size[2]; z += 1) {
      for (let x = 0; x < voxel.size[0]; x += 1) {
        const source = voxel.data[(y * voxel.size[2] + z) * voxel.size[0] + x] ?? 0
        const targetY = baseY + y
        if (targetY < 0 || targetY >= size[1]) continue
        if (source === 0) {
          // @constraint 结构内部标成空气的格子要显式清掉，否则地形会从下面
          //      灌进地下室和门洞里，房子像被土埋了半截
          if (targetY >= baseY) {
            const existing = getBlock(ground, x + padding, targetY, z + padding)
            if (existing.name !== 'minecraft:air') {
              setBlock(ground, x + padding, targetY, z + padding, 'minecraft:air')
            }
          }
          continue
        }
        const state = voxel.palette[source]
        if (state) setBlock(ground, x + padding, targetY, z + padding, state)
      }
    }
  }

  return ground
}

/**
 * 体积里出现过的方块 id。
 *
 * @why 每个状态除了裸 id 还要带上 `id[half=…]` / `id[part=…]` 分档变体键：
 *      烘焙数据里双高植物、门、床的「另一半」存在这种键下（否则上下两半
 *      画成同一份模型）。分片加载与贴图预载都按这些键去取，漏了哪条，
 *      那一档的模型就静默消失。
 */
function blockIdsOf(volume: BlockVolume): string[] {
  const ids = new Set<string>()
  for (let i = 0; i < volume.data.length; i += 1) {
    const index = volume.data[i]!
    if (index === 0) continue
    const state = volume.palette[index]
    if (!state) continue
    ids.add(state.name)
    const half = state.props?.half
    if (half) ids.add(`${state.name}[half=${half}]`)
    const part = state.props?.part
    if (part) ids.add(`${state.name}[part=${part}]`)
  }
  return [...ids]
}

/**
 * 实心方块的包围盒（体积坐标，max 为开区间）。
 *
 * @why 取景必须按内容算，不能按体积算。体积为了容纳高塔预留了 12 格净空，
 *      按体积取中点会把枢轴抬到建筑上方——画面里建筑整体沉到下半区；
 *      按体积算跨度又会把净空算进去，小帐篷缩成画面三分之一。
 * @constraint 不跳过空气的话包围盒恒等于体积，等于没算。
 */
function contentBounds(volume: BlockVolume): { min: [number, number, number]; max: [number, number, number] } {
  const [sx, sy, sz] = volume.size
  let minX = Infinity
  let minY = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let maxZ = -Infinity

  for (let y = 0; y < sy; y += 1) {
    for (let z = 0; z < sz; z += 1) {
      for (let x = 0; x < sx; x += 1) {
        if ((volume.data[(y * sz + z) * sx + x] ?? 0) === 0) continue
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (z < minZ) minZ = z
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
        if (z > maxZ) maxZ = z
      }
    }
  }

  // 空体积（结构文件只有空气）退化成整块，至少不会出现 Infinity 传进矩阵
  if (minX === Infinity) return { min: [0, 0, 0], max: volume.size }
  return { min: [minX, minY, minZ], max: [maxX + 1, maxY + 1, maxZ + 1] }
}

export default function Structures() {
  const { version, loading, error } = useLibrary()
  const index = useAsync(`structures:${version ?? ''}`, () =>
    version ? loadStructureIndex(version) : Promise.reject(new Error('版本未就绪')),
  )
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  /**
   * 当前结构写进 URL：1511 个里找一个具体的靠滚动不现实，而且没有地址
   * 就没法分享给某人。选中即改 query，刷新、后退都回到同一栋建筑。
   */
  const selected = params.get('s')
  const setSelected = (path: string) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('s', path)
        return next
      },
      { replace: true },
    )
  }

  const files = index.data?.files ?? []
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return files
    return files.filter((file) => file.path.toLowerCase().includes(needle) || file.name.includes(needle))
  }, [files, query])

  const { ref: gridRef, visible, padTop, padBottom } = useVirtualGrid(filtered, {
    rowHeight: 170,
    minColumnWidth: 132,
    resetKey: query,
  })

  if (loading) {
    return (
      <Page>
        <LoadingState label="正在读取版本清单…" />
      </Page>
    )
  }
  if (error || !version) {
    return (
      <Page>
        <ErrorState title="版本清单加载失败" detail={error?.message} />
      </Page>
    )
  }

  return (
    <Page wide>
      <PageHeader
        back={{ to: '/', label: '首页' }}
        title="结构"
        lead={
          <>
            <span className="num">{index.data?.count ?? 0}</span> 个原版结构（.nbt）· 网格为等距投影
          </>
        }
      />
      <Toolbar meta={`${filtered.length} / ${files.length}`}>
        <SearchField
          primary
          value={query}
          onChange={setQuery}
          placeholder="搜索结构，比如 village / shipwreck / fortress"
        />
      </Toolbar>

      {!index.loading && filtered.length === 0 && <EmptyState title={`没找到「${query}」`} />}

      {/*
        @why 网格卡片是**预渲染的等距投影图**，不是实时 3D：1511 张卡片
              每张跑一遍贴图加载 + 面装配 + 转台是不可能的。投影是纯体素
              算法（每个方块一个代表色），毫秒级出图；渲过一次存
              IndexedDB，二次访问零渲染。点开详情再看正 / 侧 / 顶三视图
              与完整的 3D 预览。
      */}
      <AssetGrid gridRef={gridRef} padTop={padTop} padBottom={padBottom} minWidth={132} label="结构列表" resetKey={query}>
        {visible.map((file) => (
          <AssetTile
            key={file.path}
            name={file.name || file.path.split('/').pop() || file.path}
            meta={file.group}
            hint={`${file.path} · ${file.group}`}
            pressed={selected === file.path}
            onClick={() => setSelected(file.path)}
          >
            <StructureThumb version={version} path={file.path} />
          </AssetTile>
        ))}
      </AssetGrid>

      {selected && <StructureDetail version={version} path={selected} onClose={() => setParams({}, { replace: true })} />}
    </Page>
  )
}

/* ------------------------------------------------------------------ *
 * 渲染队列：一次最多跑两个投影（几十张卡片同时渲会把网络与主线程打爆）
 * ------------------------------------------------------------------ */
const queue: (() => Promise<void>)[] = []
let running = 0
function enqueue(task: () => Promise<void>) {
  return new Promise<void>((resolve) => {
    queue.push(async () => {
      try {
        await task()
      } finally {
        resolve()
      }
    })
    pump()
  })
}
function pump() {
  while (running < 2 && queue.length > 0) {
    const task = queue.shift()!
    running += 1
    void task().finally(() => {
      running -= 1
      pump()
    })
  }
}

interface StructureThumbProps {
  version: string
  path: string
}

/** 网格卡片：等距投影缩略（IndexedDB 缓存 → 现渲 → 缓存） */
function StructureThumb({ version, path }: StructureThumbProps) {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void enqueue(async () => {
      const cached = await readThumb(version, path)
      if (cached) {
        if (alive) setSrc(cached)
        return
      }
      const template = await loadStructure(version, path)
      if (!template) throw new Error('结构文件读取失败')
      const raster = rasterize(template, (name) => INVISIBLE_BLOCKS.has(name))
      const ids = structureBlockIds(raster)
      const { models } = await loadGeometry(version, ids)
      const colors = new Map()
      await Promise.all(
        ids.map(async (id) => {
          colors.set(id, await blockColor(version, id, models))
        }),
      )
      const result = renderProjections(raster, colors, 132)
      const dataUrl = result.iso.toDataURL('image/png')
      await cacheThumb(version, path, result.iso)
      if (alive) setSrc(dataUrl)
    }).catch(() => {
      /* 单张卡片失败不影响整页 */
    })
    return () => {
      alive = false
    }
  }, [version, path])

  return src ? (
    <img src={src} alt="" className="struct__thumb" decoding="async" />
  ) : (
    <span className="tile__pending" aria-hidden="true" />
  )
}

interface StructureDetailProps {
  version: string
  path: string
  onClose: () => void
}

/**
 * 详情弹窗：四视图（等距 / 正 / 侧 / 顶）为主体 + 3D 预览折叠。
 *
 * @why 网格投影是"认出这栋建筑"，详情的正/侧/顶三视图是把它画进
 *      视频/文档时最常用的素材（玩家们叫"蓝图"），等距图是封面。
 *      每张可单独导出 PNG；3D 拖拽预览收进折叠区，需要时再展开。
 */
function StructureDetail({ version, path, onClose }: StructureDetailProps) {
  const [views, setViews] = useState<ProjectionResult | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const name = path.split('/').pop() ?? path

  useEffect(() => {
    let alive = true
    setViews(null)
    setLoadError(null)
    void (async () => {
      try {
        const template = await loadStructure(version, path)
        if (!template) throw new Error('结构文件读取失败')
        const raster = rasterize(template, (n) => INVISIBLE_BLOCKS.has(n))
        const ids = structureBlockIds(raster)
        const { models } = await loadGeometry(version, ids)
        const colors = new Map()
        await Promise.all(ids.map(async (id) => colors.set(id, await blockColor(version, id, models))))
        const result = renderProjections(raster, colors, 420)
        if (alive) setViews(result)
      } catch (cause) {
        if (alive) setLoadError(cause instanceof Error ? cause.message : String(cause))
      }
    })()
    return () => {
      alive = false
    }
  }, [version, path])

  const save = (canvas: HTMLCanvasElement, kind: string) => {
    canvas.toBlob((blob) => {
      if (!blob) return
      saveBlob(blob, `${name}.${kind}.png`)
    })
  }

  const span = views
    ? `${views.bounds.max[0] - views.bounds.min[0]} × ${views.bounds.max[1] - views.bounds.min[1]} × ${views.bounds.max[2] - views.bounds.min[2]}`
    : null

  return (
    <Dialog open onClose={onClose} label={name} className="modal--struct">
      <div className="modal__view">
        <div className="structview">
          {loadError && <div className="structview__empty">加载失败：{loadError}</div>}
          {!views && !loadError && <div className="structview__empty">正在渲染投影…</div>}
          {views && (
            <>
              <figure className="structview__hero">
                <img src={views.iso.toDataURL('image/png')} alt={`${name} 等距投影`} className="structview__iso" />
                <figcaption>等距投影</figcaption>
              </figure>
              <div className="structview__trio">
                {(
                  [
                    ['front', '正面'],
                    ['side', '侧面'],
                    ['top', '顶面'],
                  ] as const
                ).map(([kind, label]) => (
                  <figure key={kind} className="structview__cell">
                    <img src={views[kind].toDataURL('image/png')} alt={`${name} ${label}投影`} className="structview__plan" />
                    <figcaption>{label}</figcaption>
                  </figure>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="modal__side">
        <div className="modal__head">
          <div className="modal__title">{name}</div>
          <div className="modal__subtitle">{path}</div>
        </div>
        <div className="modal__body">
          <div className="kv-list">
            {span && (
              <div className="kv">
                <span className="kv__key">尺寸</span>
                <span className="kv__val">{span}（格）</span>
              </div>
            )}
          </div>

          {views && (
            <div className="viewctl">
              <div className="dl__title">
                下载投影图
                <span className="dl__note">PNG · 透明底</span>
              </div>
              <div className="dl__opts">
                <button type="button" className="chip chip--ghost" onClick={() => save(views.iso, 'iso')}>
                  等距
                </button>
                <button type="button" className="chip chip--ghost" onClick={() => save(views.front, 'front')}>
                  正面
                </button>
                <button type="button" className="chip chip--ghost" onClick={() => save(views.side, 'side')}>
                  侧面
                </button>
                <button type="button" className="chip chip--ghost" onClick={() => save(views.top, 'top')}>
                  顶面
                </button>
              </div>
            </div>
          )}

          {/*
            3D 预览：完整管线（贴图 + 面装配 + 转台 + 3D 文件导出）很重，
            收进折叠区。要拖转、要导出 GLB 的人点开就有。
          */}
          <details className="viewctl">
            <summary className="dl__title">
              3D 预览
              <span className="dl__note">拖动旋转 · 转台 · 导出 3D 文件</span>
            </summary>
            <StructurePreview path={path} version={version} />
          </details>
        </div>
      </div>
    </Dialog>
  )
}

interface PreviewProps {
  path: string | null
  version: string
}

interface Prepared {
  batches: VoxelBatch[]
  /**
   * 内容包围盒（体积坐标）。
   * @why 取景必须按**当前**俯仰/水平角算，不能在这一步就折成一个 span：
   *      装配发生在打开结构时，那时还不知道用户会转到哪个角度。
   *      存包围盒、渲染前现算，才有"每个角度都铺满"。
   */
  bounds: { min: [number, number, number]; max: [number, number, number] }
  /** 转台枢轴（体积坐标），取内容包围盒中心 */
  pivot: [number, number, number]
  /** 没有 WebGL2 时走 2D 画家算法，见 `render/world/cpuPaint` */
  cpu: boolean
  /**
   * 出现在这个结构里、但没有静态几何的方块。
   * @why 箱子、告示牌、床这类方块实体由渲染器在运行时拼模型，资源包里**没有**
   *      elements，方块模型只有一句 particle 贴图。静默跳过会让房间"少一件家具"
   *      却看不出为什么，所以要把它们报出来。
   */
  hollow: string[]
}

/**
 * 按当前机位算「刚好装下」的取景参数。
 *
 * @why 渲染内核只按短边定比例（`pixelScale` / `renderWorld` 都是
 *      `min(w,h)·fraction·zoom/span`），这对正方形画布没问题，对宽扁的
 *      结构面板就是灾难：短边是高度，一座 30 格宽、10 格高的营地按高度取景后
 *      只占横向面板的三分之一，右边全是空底。
 *      这里把包围盒的 8 个角点按当前旋转投到相机空间，分别算出两轴真正要占的
 *      范围，再折成一个 zoom 交给渲染器——不改内核的取景规则，两条后端同口径。
 *
 * @constraint 必须用**当前**角度而不是打开页面时那个角度。装配期折成单一 span
 *      的做法等于把 40° 的构图钉死在所有角度上，转一圈就出框或者缩成一小块。
 */
function fitProjection(
  bounds: { min: [number, number, number]; max: [number, number, number] },
  pivot: [number, number, number],
  rotX: number,
  rotY: number,
  w: number,
  h: number,
  fraction = 0.84,
): { span: number; zoom: number } {
  const rot = rotationXYZ((rotX * Math.PI) / 180, (rotY * Math.PI) / 180, 0)
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (let corner = 0; corner < 8; corner += 1) {
    const p = apply3(rot, [
      (corner & 1 ? bounds.max[0] : bounds.min[0]) - pivot[0],
      (corner & 2 ? bounds.max[1] : bounds.min[1]) - pivot[1],
      (corner & 4 ? bounds.max[2] : bounds.min[2]) - pivot[2],
    ])
    if (p[0] < minX) minX = p[0]
    if (p[0] > maxX) maxX = p[0]
    if (p[1] < minY) minY = p[1]
    if (p[1] > maxY) maxY = p[1]
  }
  const spanX = Math.max(0.001, maxX - minX)
  const spanY = Math.max(0.001, maxY - minY)
  const span = Math.max(spanX, spanY)
  const short = Math.max(1, Math.min(w, h))
  /** 两轴各自铺到 fraction，取更紧的那一轴，保证任何一边都不裁切 */
  const pxPerUnit = Math.min((w * fraction) / spanX, (h * fraction) / spanY)
  return { span, zoom: (pxPerUnit * span) / (short * fraction) }
}

function StructurePreview({ path, version }: PreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [status, setStatus] = useState('准备中…')
  const [pose, setPose] = useState({ rotX: 22, rotY: 40, zoom: 1 })
  const [prepared, setPrepared] = useState<Prepared | null>(null)
  /**
   * 导出参数。
   * @why 静帧尺寸单独给：预览画布是按窗口分配的，720p 窗口里截出来只有 700 多
   *      像素，拿去做视频封面不够；3D 文件不受尺寸影响。
   */
  const [stillSize, setStillSize] = useState(1024)
  const [backdrop, setBackdrop] = useState<'transparent' | '#ffffff' | '#11141a'>('transparent')
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  /**
   * 绘制缓冲（物理像素）。按容器实测尺寸 × DPR 算，写死会在高分屏上糊。
   *
   * @constraint 必须跟着容器的宽高比走，不能取 `min(w,h)` 造一个正方形缓冲。
   *      预览面板是 800×450 的横向区域，正方形缓冲配 `object-fit: contain`
   *      只会缩成中间一块 450×450 的方图：左右各留 175px 空底，
   *      结构本身再按短边取景，最终只占面板宽度的三分之一——
   *      用户看到的"模型小得离谱"是这两层缩一起造成的。
   */
  const [box, setBox] = useState({ w: 768, h: 448 })

  const template = useAsync(`${version}|${path ?? ''}`, () =>
    path ? loadStructure(version, path) : Promise.resolve(null),
  )

  const scene = useMemo(() => (template.data ? composeVolume(template.data) : null), [template.data])
  const ids = useMemo(() => (scene ? blockIdsOf(scene) : []), [scene])

  /**
   * 绘制缓冲跟随容器与屏幕。
   * @constraint 不能只在挂载时量一次：侧栏是 grid 里的一列，窗口缩放、
   *      字体加载完成都会改它的宽度，量一次之后 canvas 会一直停在旧尺寸上。
   * @constraint 浏览器缩放改的是 DPR 而不是元素尺寸，ResizeObserver 收不到。
   *      之前 DPR 上限写死 2，放大到 150% 以上时整幅结构图被位图拉伸，
   *      方块的直边变成锯齿块——所以这里同时盯 DPR。
   */
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const apply = () => {
      const rect = canvas.getBoundingClientRect()
      const nextW = Math.max(240, Math.round(rect.width * currentDpr()))
      const nextH = Math.max(160, Math.round((rect.height || rect.width) * currentDpr()))
      if (nextW !== canvas.width) canvas.width = nextW
      if (nextH !== canvas.height) canvas.height = nextH
      setBox((prev) => (prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }))
    }
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(canvas)
    const stop = watchDpr(apply)
    return () => {
      observer.disconnect()
      stop()
    }
  }, [])

  // 一：装配网格（只在场景变化时跑一次）
  useEffect(() => {
    if (!scene) {
      setPrepared(null)
      return
    }
    let alive = true
    setStatus('装配方块…')
    setPrepared(null)
    void (async () => {
      const { geometry, models } = await loadGeometry(version, ids)
      const batches = buildVoxelBatches(scene, geometry)
      const cpu = !hasWebGl()      /**
       * @constraint 贴图只给 GPU 路径预热。CPU 兜底自己按批取纹素，
       *      走 `prepareTextures` 会尝试建 GL 纹理，在没有上下文的
       *      环境里直接抛异常，把整页拖下水。
       */
      if (!cpu) await modelPipeline().prepareTextures(texturesOf(ids, models), version)
      if (!alive) return
      const { min, max } = contentBounds(scene)
      setPrepared({
        batches,
        bounds: {
          min: [min[0], min[1], min[2]],
          max: [max[0], max[1], max[2]],
        },
        pivot: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
        cpu,
        hollow: ids.filter((id) => !INVISIBLE_BLOCKS.has(id) && geometry.facesOf(id).length === 0),
      })
      const triangles = batches.reduce((n, batch) => n + batch.vertexCount / 3, 0)
      setStatus(`${batches.length} 张贴图 · ${Math.round(triangles).toLocaleString()} 个三角形`)
    })().catch((failure: unknown) => {
      if (alive) setStatus(`装配失败：${failure instanceof Error ? failure.message : String(failure)}`)
    })
    return () => {
      alive = false
    }
  }, [scene, ids, version, box.w, box.h])

  // 二：渲染（姿态、网格或画布尺寸变化都重画）
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !prepared) return
    const fit = fitProjection(prepared.bounds, prepared.pivot, pose.rotX, pose.rotY, box.w, box.h)

    if (prepared.cpu) {
      /**
       * @constraint CPU 路径一次要排几千个三角形（几十到两百毫秒），
       *      拖拽时每帧都跑会把主线程占满、手感变成幻灯片。这里压到
       *      一次拖拽动作结束前不再重入：定时器被下一次 effect 清掉，
       *      只有停手 40ms 之后才真正重画。
       */
      let cancelled = false
      const timer = window.setTimeout(() => {
        if (cancelled) return
        void paintVoxelsCpu(
          canvas,
          prepared.batches,
          {
            size: box.w,
            height: box.h,
            rotX: pose.rotX,
            rotY: pose.rotY,
            zoom: pose.zoom * fit.zoom,
            span: fit.span,
            pivot: prepared.pivot,
            fraction: 0.84,
          },
          version,
        ).then((result) => {
          if (!cancelled) setStatus(`${result.triangles.toLocaleString()} 个三角形 · CPU 预览`)
        })
      }, 40)
      return () => {
        cancelled = true
        window.clearTimeout(timer)
      }
    }

    modelPipeline().renderWorld(
      canvas,
      /**
       * @constraint 键里不能带画布尺寸。改了尺寸只是换个 viewport，网格本身
       *      一格没动；带上尺寸会让每次窗口缩放都重新上传一遍全部顶点。
       */
      `${path}|${prepared.batches.reduce((n, batch) => n + batch.vertexCount, 0)}`,
      prepared.batches,
      {
        size: box.w,
        height: box.h,
        rotX: pose.rotX,
        rotY: pose.rotY,
        pivot: prepared.pivot,
        fit: 'auto',
        span: fit.span,
        zoom: pose.zoom * fit.zoom,
        // @constraint 体素坐标单位是格，不是模型的 16 单位。忘了传会让
        //      32 格宽的城堡渲染成 2 格高的小方块。
        unitsPerBlock: 1,
      },
      version,
    )
  }, [prepared, pose, path, version, box.w, box.h])

  // 拖拽旋转
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let dragging = false
    let last = { x: 0, y: 0 }

    const down = (event: PointerEvent) => {
      dragging = true
      last = { x: event.clientX, y: event.clientY }
      canvas.setPointerCapture(event.pointerId)
    }
    const move = (event: PointerEvent) => {
      if (!dragging) return
      const dx = event.clientX - last.x
      const dy = event.clientY - last.y
      last = { x: event.clientX, y: event.clientY }
      setPose((current) => ({
        ...current,
        rotY: current.rotY + dx * 0.4,
        rotX: Math.max(-85, Math.min(85, current.rotX + dy * 0.3)),
      }))
    }
    const up = (event: PointerEvent) => {
      dragging = false
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    }
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      setPose((current) => ({
        ...current,
        zoom: Math.max(0.4, Math.min(3, current.zoom * Math.exp(-event.deltaY * 0.0012))),
      }))
    }

    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('wheel', wheel, { passive: false })
    return () => {
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('wheel', wheel)
    }
  }, [])

  /**
   * 导出对象。
   * @why 复用预览的机位与枢轴：用户在页面上转到哪个角度，导出的静帧就是那个
   *      角度。分开算的话「看着好导出歪」会反复出现。
   */
  const subject = useMemo<StructureSubject | null>(() => {
    if (!prepared || !path) return null
    /**
     * @constraint 导出画布是正方形，两轴等长，所以这里算出的 zoom 恒为 1，
     *      span 就是包围盒投影后的长边——正好等于"按包围盒铺满 84%"。
     *      复用同一个函数是为了让"屏幕上看到的构图"和"导出的构图"出自同一份
     *      数学：两边各写一份，迟早会在某个角度差出一截。
     */
    const fit = fitProjection(prepared.bounds, prepared.pivot, pose.rotX, pose.rotY, stillSize, stillSize)
    return {
      kind: 'structure',
      id: path,
      version,
      batches: prepared.batches,
      rotX: pose.rotX,
      rotY: pose.rotY,
      zoom: pose.zoom * fit.zoom,
      span: fit.span,
      pivot: prepared.pivot,
      size: stillSize,
      backdrop: backdrop === 'transparent' ? null : backdrop,
    }
  }, [prepared, path, version, pose, stillSize, backdrop])

  const targets = useMemo(() => (subject ? targetsFor(subject) : []), [subject])

  const runExport = async (id: string) => {
    const target = targets.find((item) => item.id === id)
    if (!target || !subject) return
    setBusy(id)
    setNote(null)
    try {
      const blob = await runTarget(subject, target)
      if (!blob) {
        setNote('导出失败：这个结构没有可导出的几何')
        return
      }
      saveBlob(blob, suggestName(subject, target))
      setNote(`已导出 ${target.label}`)
    } catch (failure) {
      setNote(`导出失败：${failure instanceof Error ? failure.message : String(failure)}`)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="struct__stage">
      <canvas ref={canvasRef} className="struct__canvas" width={box.w} height={box.h} />
      <p className="struct__status">
        {template.loading ? '读取结构文件…' : status}
        {prepared && prepared.hollow.length > 0 && (
          <span className="struct__hollow" title={prepared.hollow.join('\n')}>
            {' '}
            · {prepared.hollow.length} 类方块实体（
            {prepared.hollow
              .slice(0, 3)
              .map((id) => id.replace(/^minecraft:/, ''))
              .join('、')}
            {prepared.hollow.length > 3 ? ' 等' : ''}
            ）的模型在渲染器里，资源包没有静态几何，未参与预览
          </span>
        )}
      </p>

      <div className="struct__export">
        <span className="struct__export-label">导出</span>
        {targets.map((target) => (
          <button
            key={target.id}
            type="button"
            className="chip chip--ghost"
            disabled={busy !== null}
            title={target.hint}
            onClick={() => void runExport(target.id)}
          >
            {busy === target.id ? '导出中…' : target.label}
          </button>
        ))}
        <label className="struct__export-field">
          静帧
          <select value={stillSize} onChange={(event) => setStillSize(Number(event.target.value))}>
            {[512, 768, 1024, 2048].map((value) => (
              <option key={value} value={value}>
                {value}px
              </option>
            ))}
          </select>
        </label>
        <label className="struct__export-field">
          底色
          <select
            value={backdrop}
            onChange={(event) => setBackdrop(event.target.value as 'transparent' | '#ffffff' | '#11141a')}
          >
            <option value="transparent">透明</option>
            <option value="#ffffff">白</option>
            <option value="#11141a">深</option>
          </select>
        </label>
        {note && <span className="struct__export-note">{note}</span>}
      </div>
    </div>
  )
}
