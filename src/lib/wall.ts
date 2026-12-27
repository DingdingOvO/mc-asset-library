import wallBlocks from '@/data/wall-blocks.json'

/**
 * 背景墙：用方块纹理拼一张壁纸。
 *
 * @why 这是"造图"而不是"查素材"，所以不复用素材页的虚拟滚动那一套：整张图是
 *      一次性画进 canvas 的，块数最多几千，直接 for 循环最快。
 * @constraint 纹理必须 `imageSmoothingEnabled = false` 放大。方块纹理是 16×16 的
 *      像素图，开了平滑就变成一团模糊的色块，一眼就看出不是游戏里的贴图。
 */

export interface WallRatio {
  id: string
  label: string
  w: number
  h: number
}

export const RATIOS: WallRatio[] = [
  { id: '16:9', label: '16 : 9', w: 16, h: 9 },
  { id: '9:16', label: '9 : 16', w: 9, h: 16 },
  { id: '1:1', label: '1 : 1', w: 1, h: 1 },
  { id: '4:3', label: '4 : 3', w: 4, h: 3 },
  { id: '3:4', label: '3 : 4', w: 3, h: 4 },
  { id: '21:9', label: '21 : 9', w: 21, h: 9 },
  { id: '2:3', label: '2 : 3', w: 2, h: 3 },
]

/** 长边像素。短边按比例算 */
export const SIZES = [1080, 1440, 2160, 2880]

/**
 * 可选纹理。
 *
 * @why 全部选"整格不透明"的方块。带镂空的（草、花、玻璃）铺满整面墙会露出
 *      底下的画布，出现一片片空洞，看起来像图没画完。
 */
/**
 * 可铺的方块清单。
 *
 * @constraint 由 `scripts/wall-blocks.mjs` 从客户端 jar 推出来，不要手改：
 *      条件是「完整立方体 + 纹理完全不透明」——楼梯只有半格、台阶缺一半、
 *      玻璃和树叶透光，铺上去是一面空洞。手写清单必然漏，而且每升一个版本
 *      都要重新对一遍。
 */
export interface WallBlock {
  /** 方块 id，只用来做中文名兜底和调试 */
  id: string
  zh: string
  /** 所属族 */
  g: string
  /** 真正拿去铺的纹理 id */
  tex: string
}

export const WALL_BLOCKS: WallBlock[] = wallBlocks.blocks

export interface TextureGroup {
  id: string
  zh: string
  items: { id: string; zh: string }[]
}

export const TEXTURE_GROUPS: TextureGroup[] = wallBlocks.groups.map((group) => ({
  id: group.id,
  zh: group.zh,
  items: WALL_BLOCKS.filter((block) => block.g === group.id).map((block) => ({
    id: block.tex,
    zh: block.zh,
  })),
}))

/**
 * 摊平的内置清单：预设按 id 取名字、默认值都从这里查。
 * @why 分组只影响界面怎么摆，运行时还是按 id 找纹理，所以保留这份平表。
 */
export const WALL_TEXTURES: { id: string; zh: string }[] = WALL_BLOCKS.map((block) => ({
  id: block.tex,
  zh: block.zh,
}))

/** 纹理 id → 中文名，界面上「已选」那几条要用 */
export const TEXTURE_NAMES = new Map(WALL_TEXTURES.map((item) => [item.id, item.zh]))

/**
 * 预设：一键换风格。
 *
 * @constraint 混铺只混「同一种材质的变体」——裂纹版、苔化版、磨制版、原木版。
 *      它们是同一套版式换了几块颜色，铺开是墙面的自然损耗；换成石头配木板这种
 *      跨材质组合，每格图案都不一样，整面墙立刻变成拼布。
 * @constraint 变体之间平均亮度差控制在 25 以内（括号里是 16×16 纹理的实测值）。
 * @constraint 预设要连暗角、砖缝一起带。只换方块不换暗角，浅色预设会被默认
 *      0.32 的暗角压成灰墙，「浅色」这个名字就成了假话。
 * @why 分「深色 / 浅色」两组：墙是当背景用的，先决定配亮字还是配深字，再挑材质。
 */
export interface WallPreset {
  id: string
  zh: string
  hint: string
  /** 深色墙配亮字，浅色墙配深字 */
  tone: 'dark' | 'light'
  textures: string[]
  /** 预设自带的微调。没写的沿用界面当前值 */
  options?: Partial<Pick<WallOptions, 'vignette' | 'jitter' | 'gap' | 'tint'>>
}

export const WALL_PRESETS: WallPreset[] = [
  /* ---------------------------------------------------------------- 深色 */
  {
    id: 'ruins',
    zh: '废弃城堡',
    hint: '圆石铺满，灰调粗石墙',
    tone: 'dark',
    // 单一材质：圆石本身颗粒就够碎，再混一层平纹石头，墙立刻变噪点
    textures: ['block/cobblestone'],
    options: { vignette: 0.28, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'brickworks',
    zh: '石砖工坊',
    hint: '石砖的裂纹与苔化版，纹路对得齐',
    tone: 'dark',
    // L 117~123：同一套石砖版式，只换了裂纹和苔
    textures: ['block/stone_bricks', 'block/mossy_stone_bricks', 'block/cracked_stone_bricks'],
    options: { vignette: 0.3, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'nether',
    zh: '下界要塞',
    hint: '下界砖 + 裂纹版，暗红一面墙',
    tone: 'dark',
    // L 27~29
    textures: ['block/nether_bricks', 'block/cracked_nether_bricks'],
    options: { vignette: 0.32, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'deep',
    zh: '深井',
    hint: '深板岩瓦 + 裂纹版，近黑',
    tone: 'dark',
    // L 53~55
    textures: ['block/deepslate_tiles', 'block/cracked_deepslate_tiles'],
    options: { vignette: 0.34, jitter: 0, gap: 2, tint: null },
  },

  /* ---------------------------------------------------------------- 浅色 */
  {
    id: 'wood',
    zh: '木屋',
    hint: '橡木木板铺满，最常用的暖木色',
    tone: 'light',
    // 单一材质。木板换个树种就是换一套配色：橡木偏黄、丛林偏橙，
    // 混起来在 16px 的格子里就是一块块补丁
    textures: ['block/oak_planks'],
    options: { vignette: 0.12, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'birch',
    zh: '白桦小屋',
    hint: '白桦木板铺满，米白偏暖',
    tone: 'light',
    textures: ['block/birch_planks'],
    options: { vignette: 0.14, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'sakura',
    zh: '樱花庭院',
    hint: '樱花木板铺满，淡粉',
    tone: 'light',
    // 单一材质：樱花木的粉一旦混进别的色就显脏，铺满反而最干净
    textures: ['block/cherry_planks'],
    options: { vignette: 0.14, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'coast',
    zh: '白沙海岸',
    hint: '砂岩的三种切法，暖白',
    tone: 'light',
    // L 202~205
    textures: ['block/sandstone', 'block/cut_sandstone', 'block/chiseled_sandstone'],
    options: { vignette: 0.12, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'cream',
    zh: '奶油石屋',
    hint: '方解石 + 石英，接近纯白',
    tone: 'light',
    // L 224~231
    textures: ['block/calcite', 'block/quartz_block_side'],
    options: { vignette: 0.1, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'snow',
    zh: '雪原',
    hint: '雪块铺满，最亮的一档',
    tone: 'light',
    // 单一材质：雪块几乎没有纹理起伏，混别的立刻显脏
    textures: ['block/snow'],
    options: { vignette: 0.08, jitter: 0, gap: 2, tint: null },
  },
]

export interface WallOptions {
  /** 输出宽高（像素） */
  width: number
  height: number
  /** 每格边长（像素）。越小格子越密 */
  cell: number
  /** 参与铺贴的方块纹理，可以多选；每格随机从中挑一个 */
  textures: string[]
  /**
   * 随机 90° 旋转。
   * @constraint 默认关。木板这类有方向的纹理转 90° 就变成竖纹，一格横一格竖，
   *      又回到"混着铺"的观感了。
   */
  rotate: boolean
  /** 随机镜像 */
  mirror: boolean
  /** 亮度抖动 0..0.3 */
  jitter: number
  /** 单色叠加，null 表示保留原色 */
  tint: string | null
  /** 暗角 0..0.9 */
  vignette: number
  /** 砖缝宽度（像素），0 表示不留缝 */
  gap: number
  /** 随机种子，同一个种子结果一样 */
  seed: number
}

/** mulberry32：小而够用的确定性随机 */
function random(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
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

/** 亮度变体缓存：每张纹理预生成几档明暗，绘制时直接挑一张画 */
const variants = new Map<string, HTMLCanvasElement[]>()

const LEVELS = [-0.22, -0.11, 0, 0.11, 0.22]

function variantsOf(url: string, image: HTMLImageElement): HTMLCanvasElement[] {
  const hit = variants.get(url)
  if (hit) return hit
  const made = LEVELS.map((delta) => {
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth || 16
    canvas.height = image.naturalHeight || 16
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(image, 0, 0)
      if (delta !== 0) {
        ctx.globalCompositeOperation = 'source-atop'
        ctx.fillStyle = delta > 0 ? `rgba(255,255,255,${delta})` : `rgba(0,0,0,${-delta})`
        ctx.fillRect(0, 0, canvas.width, canvas.height)
      }
    }
    return canvas
  })
  variants.set(url, made)
  return made
}

/**
 * 一张纹理的平均亮度（0~255）。
 *
 * @why 砖缝的深浅必须跟着底色走：同样是 rgba(0,0,0,0.32)，压在深板岩上几乎看不见，
 *      压在雪块上就是一张格子纸。按亮度算一档，浅色墙的缝才不会抢戏。
 */
const lumas = new Map<string, number>()

function meanLuma(url: string, image: HTMLImageElement): number {
  const hit = lumas.get(url)
  if (hit !== undefined) return hit
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth || 16
  canvas.height = image.naturalHeight || 16
  const ctx = canvas.getContext('2d')
  let value = 128
  if (ctx) {
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(image, 0, 0)
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    let sum = 0
    let count = 0
    for (let i = 0; i < data.length; i += 4) {
      if ((data[i + 3] ?? 0) < 200) continue
      sum += 0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0)
      count += 1
    }
    if (count > 0) value = sum / count
  }
  lumas.set(url, value)
  return value
}

export interface WallResult {
  cols: number
  rows: number
  /** 实际参与铺贴的纹理数（加载失败的会被跳过） */
  used: number
}

/** 一格在墙面上的位置与画法（不含动画状态） */
interface WallCell {
  x: number
  y: number
  /** 变体池里的第几摞（挑了哪种纹理） */
  stack: number
  /** 亮度档（抖动用） */
  level: number
  /** 90° 旋转档 */
  turn: number
  /** 水平镜像 */
  flip: boolean
  /** 交错动画的波次：左上先动、右下后动 */
  wave: number
}

/** 铺好的一面墙：格子表 + 变体池，画静态帧和画动画帧共用这一份 */
export interface PreparedWall {
  options: WallOptions
  cells: WallCell[]
  stacks: HTMLCanvasElement[][]
  cols: number
  rows: number
  /** 参与纹理的平均亮度，砖缝深度跟着走 */
  luma: number
  used: number
}

/**
 * 把「哪些格子画什么」先算成一张表。
 *
 * @why 静态导出、预览、动画导出都要走同一份布局：随机数的消耗顺序在这里
 *      定死（抖动 → 选池 → 旋转 → 镜像），同一个种子在任何出口都是同一面墙，
 *      「配置文件读回来是同一面墙」的承诺才成立。动画只在这张表上叠
 *      逐格的透明度/缩放/位移，不动布局本身。
 */
export async function prepareWall(
  options: WallOptions,
  textureSrc: (id: string) => string,
): Promise<PreparedWall | null> {
  const { width, height, cell } = options
  const ids = options.textures.length > 0 ? options.textures : ['block/stone']
  const loaded = await Promise.all(
    ids.map(async (id) => {
      const url = textureSrc(id)
      const image = await loadImage(url)
      return image ? { url, image } : null
    }),
  )
  const pools = loaded.filter((item): item is { url: string; image: HTMLImageElement } => item !== null)
  if (pools.length === 0) return null

  const stacks = pools.map((item) => variantsOf(item.url, item.image))
  const cols = Math.ceil(width / cell)
  const rows = Math.ceil(height / cell)
  const rand = random(options.seed || 1)

  const cells: WallCell[] = []
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      // 抖动按"档"算：0.11 是一档，最多上下各两档
      const spread = options.jitter / 0.11
      const level = options.jitter > 0
        ? Math.max(0, Math.min(LEVELS.length - 1, 2 + Math.round((rand() - 0.5) * 2 * spread)))
        : 2
      const stack = Math.floor(rand() * stacks.length)
      const turn = options.rotate ? Math.floor(rand() * 4) : 0
      const flip = options.mirror && rand() < 0.5
      cells.push({
        x: col * cell,
        y: row * cell,
        stack,
        level,
        turn,
        flip,
        /**
         * 入场波次取随机数而不是 (col+row) 对角序：对角序出来的画面
         * 「从左上角扫到右下角」，一眼就是程序扫出来的轨迹；随机波次
         * 是「整面墙此起彼伏」，原版就是这种自然感。随机数与选块共用
         * 同一序列，同一颗种子永远铺出同一面墙（配置文件语义不变）。
         */
        wave: rand(),
      })
    }
  }

  const luma = pools.reduce((sum, item) => sum + meanLuma(item.url, item.image), 0) / pools.length
  return { options, cells, stacks, cols, rows, luma, used: pools.length }
}

/** 画一格（含旋转/镜像），动画状态由调用方通过 alpha/scale/dy 传入 */
function paintCell(
  ctx: CanvasRenderingContext2D,
  cell: WallCell,
  stacks: HTMLCanvasElement[][],
  size: number,
  alpha: number,
  scale: number,
  dy: number,
): void {
  const level = stacks[cell.stack]?.[cell.level]
  if (!level) return
  const half = (size * scale) / 2
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(cell.x + size / 2, cell.y + size / 2 + dy)
  if (cell.turn !== 0) ctx.rotate((cell.turn * Math.PI) / 2)
  if (cell.flip) ctx.scale(-1, 1)
  ctx.drawImage(level, -half, -half, size * scale, size * scale)
  ctx.restore()
}

/** 砖缝 / 色调 / 暗角三道后处理，静态帧与动画帧共用 */
function paintOverlays(ctx: CanvasRenderingContext2D, prepared: PreparedWall): void {
  const { options, cols, rows, luma } = prepared
  const { width, height, cell } = options
  if (options.gap > 0) {
    /**
     * 砖缝。
     * @why 一种方块铺满时，相邻两格的纹理一模一样，不留缝就分不出"一块砖"，
     *      看起来像一张拉伸的贴图。压一圈暗边之后整面墙才有砌筑感。
     * @constraint 用半透明黑而不是纯黑：纯黑在高光材质（金块、铁块）上会像网格线。
     *      透明度跟着方块亮度走：亮底 0.1 的细线，暗底才压到 0.34。
     */
    const alpha = Math.min(0.34, Math.max(0.06, 0.06 + (0.3 * (255 - luma)) / 255))
    ctx.strokeStyle = `rgba(0, 0, 0, ${alpha.toFixed(3)})`
    ctx.lineWidth = options.gap
    for (let row = 0; row <= rows; row += 1) {
      const y = Math.min(row * cell, height)
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(width, y)
      ctx.stroke()
    }
    for (let col = 0; col <= cols; col += 1) {
      const x = Math.min(col * cell, width)
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, height)
      ctx.stroke()
    }
  }

  if (options.tint) {
    /**
     * @why 用 `color` 混合而不是直接盖一层半透明色：直接盖会把整面墙压成同一个
     *      色阶，砖缝、木纹全糊掉。`color` 只换色相、保留明度，纹理还在。
     */
    ctx.globalCompositeOperation = 'color'
    ctx.fillStyle = options.tint
    ctx.fillRect(0, 0, width, height)
    ctx.globalCompositeOperation = 'source-over'
  }

  if (options.vignette > 0) {
    const gradient = ctx.createRadialGradient(
      width / 2, height * 0.46, Math.min(width, height) * 0.16,
      width / 2, height * 0.5, Math.max(width, height) * 0.72,
    )
    gradient.addColorStop(0, 'rgba(0,0,0,0)')
    gradient.addColorStop(1, `rgba(0,0,0,${Math.min(0.92, options.vignette)})`)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, width, height)
  }
}

/**
 * 动画效果。`fade` 是整幅淡入淡出，`pop` 是逐格交错浮现（变小→到位），
 * `fall` 是逐格从画面上方掉进格位。出场一律是入场的反演，首尾两端
 * 都回到"什么都没有"，循环播放不跳帧。
 */
export type WallEffect = 'fade' | 'pop' | 'fall'

export const WALL_EFFECTS: { id: WallEffect; zh: string; hint: string }[] = [
  { id: 'fade', zh: '淡入淡出', hint: '整幅先淡入、停住、再淡出，最稳的一档' },
  { id: 'pop', zh: '交错浮现', hint: '方块按对角波次错开，缩小着淡入再缩小着退场' },
  { id: 'fall', zh: '方块掉落', hint: '方块从画面上方掉进各自格位，退场时向下掉出' },
]

/**
 * 把一面墙画进 canvas（静态）。
 *
 * @constraint 会重设 canvas 的 width/height，等于清空画布；调用方不要先画别的东西。
 */
export async function renderWall(
  canvas: HTMLCanvasElement,
  options: WallOptions,
  textureSrc: (id: string) => string,
): Promise<WallResult> {
  const { width, height, cell } = options
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return { cols: 0, rows: 0, used: 0 }

  const prepared = await prepareWall(options, textureSrc)
  if (!prepared) return { cols: 0, rows: 0, used: 0 }

  /**
   * @constraint 每一格都落在 (col*cell, row*cell) 上，不偏移。
   *      错缝砌筑看着像砖墙，但整面墙的缝就再也对不齐，人眼盯着会一直觉得歪；
   *      背景墙是给人当底图用的，整齐比"像砖墙"重要。
   */
  ctx.imageSmoothingEnabled = false
  for (const cellInfo of prepared.cells) {
    paintCell(ctx, cellInfo, prepared.stacks, cell, 1, 1, 0)
  }
  paintOverlays(ctx, prepared)

  return { cols: prepared.cols, rows: prepared.rows, used: prepared.used }
}

/**
 * 动画时间轴的构成：入场段 → 停留段 → 出场段。
 * 停留段给观感一个"站稳了"的节拍，也让循环点两端都有空帧。
 */
const IN_PORTION = 0.4
const OUT_PORTION = 0.3
/** 波次的最大错开量：最后一格开始动时，第一格还没走完 */
const WAVE_SPREAD = 0.55

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
/** easeOut：落格的那一下要"先快后缓"，直线的匀速落法看着像电梯 */
const easeOut = (t: number) => 1 - (1 - t) * (1 - t)

/**
 * 画动画的一帧（t 秒，duration 总秒数）。
 *
 * @constraint 出入口两端必须都是"空画面"：循环播放的接缝才不跳帧。
 *      出场是入场的反演（淡出的 alpha 曲线倒过来、掉落反向），不是另写一套。
 */
export function paintWallFrame(
  ctx: CanvasRenderingContext2D,
  prepared: PreparedWall,
  t: number,
  duration: number,
  effect: WallEffect,
): void {
  const { cell, width, height } = prepared.options
  ctx.clearRect(0, 0, width, height)
  ctx.imageSmoothingEnabled = false
  const p = duration > 0 ? clamp01(t / duration) : 1

  for (const item of prepared.cells) {
    let alpha = 1
    let scale = 1
    let dy = 0
    if (p < IN_PORTION) {
      // 入场：全局进度折算成本格的局部进度（按波次错开）
      const q = (p / IN_PORTION - item.wave * WAVE_SPREAD) / (1 - WAVE_SPREAD)
      const local = clamp01(q)
      if (effect === 'fade') {
        alpha = local
      } else if (effect === 'pop') {
        alpha = local
        scale = 0.55 + 0.45 * easeOut(local)
      } else {
        alpha = Math.min(1, local * 2.2)
        dy = -(1 - easeOut(local)) * cell * 2.5
      }
    } else if (p > 1 - OUT_PORTION) {
      // 出场：同一条局部进度曲线反着用
      const q = ((p - (1 - OUT_PORTION)) / OUT_PORTION - item.wave * WAVE_SPREAD) / (1 - WAVE_SPREAD)
      const local = clamp01(q)
      if (effect === 'fade') {
        alpha = 1 - local
      } else if (effect === 'pop') {
        alpha = 1 - local
        scale = 1 - 0.45 * local
      } else {
        alpha = Math.max(0, 1 - local * 2.2)
        dy = local * local * cell * 2.5
      }
    }
    if (alpha <= 0.01) continue
    paintCell(ctx, item, prepared.stacks, cell, alpha, scale, dy)
  }

  paintOverlays(ctx, prepared)
}

/** 按长边和比例算实际像素尺寸 */
export function sizeOf(longEdge: number, ratio: WallRatio): { width: number; height: number } {
  if (ratio.w >= ratio.h) {
    return { width: longEdge, height: Math.round((longEdge * ratio.h) / ratio.w) }
  }
  return { width: Math.round((longEdge * ratio.w) / ratio.h), height: longEdge }
}

/* ------------------------------------------------------------ 配方文件 */

/**
 * 配方：把这面墙的全部参数存成一个 .json。
 *
 * @why 尺寸、种子、纹理清单都在里面，换台机器读回来，铺出来的是一模一样
 *      的那一面墙。纯靠截图丢参数的话，想再调一版只能从头拧。
 */
export const RECIPE_FORMAT = 'mc-wall'
export const RECIPE_VERSION = 1

export interface WallRecipe {
  format: typeof RECIPE_FORMAT
  version: number
  generator: string
  createdAt: string
  name: string
  size: { width: number; height: number }
  /** 用到的方块，纯给人看；渲染只认 options.textures */
  textures: string[]
  options: WallOptions
}

export function toRecipe(options: WallOptions, name = ''): WallRecipe {
  return {
    format: RECIPE_FORMAT,
    version: RECIPE_VERSION,
    generator: 'MC 素材库 · 背景墙',
    createdAt: new Date().toISOString(),
    name: name.trim(),
    size: { width: options.width, height: options.height },
    textures: options.textures,
    options,
  }
}

/** 落盘文本：两空格缩进，编辑器里能读，git diff 也好看 */
export function recipeText(options: WallOptions, name = ''): string {
  return `${JSON.stringify(toRecipe(options, name), null, 2)}\n`
}

export function recipeFileName(options: WallOptions, name = ''): string {
  const slug = name
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
  return `mc-wall-${slug ? `${slug}-` : ''}${options.width}x${options.height}-${options.seed}.json`
}

export interface ParsedRecipe {
  name: string
  options: WallOptions
}

const pick = (raw: Record<string, unknown>, key: string, fallback: number, min: number, max: number): number => {
  const value = raw[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

/**
 * 读回一份配方。
 *
 * @constraint 字段一律 clamp 到界面允许的范围：手改过的文件、别的版本存的
 *      文件都可能越界，直接塞进渲染会让预览卡死（cell 为 0 时格子数是无穷大）。
 * @constraint `format` 写了但不是 `mc-wall` 的一律拒绝——本页还有导出的图，
 *      把别人的 JSON 硬当配方读，得到的是一面莫名其妙的墙，比报错更难排查。
 */
export function parseRecipe(text: string): ParsedRecipe | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  if (typeof record.format === 'string' && record.format !== RECIPE_FORMAT) return null

  const source = (record.options && typeof record.options === 'object' ? record.options : record) as Record<string, unknown>
  /**
   * @why 兼容两种写法：现在是 `textures` 数组，中间那版只存单个 `texture`。
   *      单值当成长度为 1 的数组读回来，老文件不至于打不开。
   */
  const list = Array.isArray(source.textures)
    ? source.textures.filter((item): item is string => typeof item === 'string')
    : []
  const single = typeof source.texture === 'string' ? source.texture : ''
  const textures = list.length > 0 ? list : single ? [single] : []
  if (textures.length === 0) return null

  return {
    name: typeof record.name === 'string' ? record.name : '',
    options: {
      width: Math.round(pick(source, 'width', 1440, 16, 8192)),
      height: Math.round(pick(source, 'height', 810, 16, 8192)),
      cell: Math.round(pick(source, 'cell', 48, 4, 48)),
      textures,
      rotate: source.rotate === true,
      mirror: source.mirror === true,
      jitter: pick(source, 'jitter', 0.12, 0, 0.3),
      tint: typeof source.tint === 'string' ? source.tint : null,
      vignette: pick(source, 'vignette', 0.24, 0, 0.9),
      gap: Math.round(pick(source, 'gap', 2, 0, 8)),
      seed: Math.round(pick(source, 'seed', 1, 1, 1e9)),
    },
  }
}
