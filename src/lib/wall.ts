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
export const TEXTURE_GROUPS: { id: string; zh: string; items: { id: string; zh: string }[] }[] = [
  {
    id: 'stone',
    zh: '石',
    items: [
      { id: 'block/stone', zh: '石头' },
      { id: 'block/cobblestone', zh: '圆石' },
      { id: 'block/mossy_cobblestone', zh: '苔石' },
      { id: 'block/smooth_stone', zh: '平滑石头' },
      { id: 'block/calcite', zh: '方解石' },
      { id: 'block/tuff', zh: '凝灰岩' },
      { id: 'block/polished_tuff', zh: '磨制凝灰岩' },
      { id: 'block/chiseled_tuff', zh: '雕纹凝灰岩' },
      { id: 'block/tuff_bricks', zh: '凝灰岩砖' },
      { id: 'block/chiseled_tuff_bricks', zh: '雕纹凝灰岩砖' },
      { id: 'block/dripstone_block', zh: '滴水石块' },
      { id: 'block/andesite', zh: '安山岩' },
      { id: 'block/polished_andesite', zh: '磨制安山岩' },
      { id: 'block/granite', zh: '花岗岩' },
      { id: 'block/polished_granite', zh: '磨制花岗岩' },
      { id: 'block/diorite', zh: '闪长岩' },
      { id: 'block/polished_diorite', zh: '磨制闪长岩' },
      { id: 'block/deepslate', zh: '深板岩' },
      { id: 'block/cobbled_deepslate', zh: '深板岩圆石' },
      { id: 'block/polished_deepslate', zh: '磨制深板岩' },
      { id: 'block/deepslate_tiles', zh: '深板岩瓦' },
      { id: 'block/basalt_side', zh: '玄武岩' },
      { id: 'block/polished_basalt_side', zh: '磨制玄武岩' },
      { id: 'block/smooth_basalt', zh: '平滑玄武岩' },
      { id: 'block/polished_blackstone', zh: '磨制黑石' },
      { id: 'block/sulfur', zh: '硫磺' },
      { id: 'block/polished_sulfur', zh: '磨制硫磺' },
      { id: 'block/cinnabar', zh: '朱砂' },
      { id: 'block/polished_cinnabar', zh: '磨制朱砂' },
    ],
  },
  {
    id: 'brick',
    zh: '砖',
    items: [
      { id: 'block/stone_bricks', zh: '石砖' },
      { id: 'block/mossy_stone_bricks', zh: '苔石砖' },
      { id: 'block/cracked_stone_bricks', zh: '裂纹石砖' },
      { id: 'block/chiseled_stone_bricks', zh: '雕纹石砖' },
      { id: 'block/bricks', zh: '红砖块' },
      { id: 'block/mud_bricks', zh: '泥砖' },
      { id: 'block/resin_bricks', zh: '树脂砖' },
      { id: 'block/chiseled_resin_bricks', zh: '雕纹树脂砖' },
      { id: 'block/nether_bricks', zh: '下界砖块' },
      { id: 'block/red_nether_bricks', zh: '红色下界砖' },
      { id: 'block/cracked_nether_bricks', zh: '裂纹下界砖' },
      { id: 'block/chiseled_nether_bricks', zh: '雕纹下界砖' },
      { id: 'block/end_stone_bricks', zh: '末地石砖' },
      { id: 'block/quartz_block_side', zh: '石英块' },
      { id: 'block/chiseled_quartz_block', zh: '雕纹石英块' },
      { id: 'block/quartz_bricks', zh: '石英砖' },
      { id: 'block/sandstone', zh: '砂岩' },
      { id: 'block/cut_sandstone', zh: '切制砂岩' },
      { id: 'block/chiseled_sandstone', zh: '雕纹砂岩' },
      { id: 'block/red_sandstone', zh: '红砂岩' },
      { id: 'block/cut_red_sandstone', zh: '切制红砂岩' },
      { id: 'block/chiseled_red_sandstone', zh: '雕纹红砂岩' },
      { id: 'block/prismarine_bricks', zh: '海晶石砖' },
      { id: 'block/prismarine', zh: '海晶石' },
      { id: 'block/dark_prismarine', zh: '暗海晶石' },
      { id: 'block/purpur_block', zh: '紫珀块' },
      { id: 'block/polished_blackstone_bricks', zh: '磨制黑石砖' },
      { id: 'block/cracked_polished_blackstone_bricks', zh: '裂纹黑石砖' },
      { id: 'block/chiseled_polished_blackstone', zh: '雕纹黑石' },
      { id: 'block/blackstone', zh: '黑石' },
      { id: 'block/deepslate_bricks', zh: '深板岩砖' },
      { id: 'block/cracked_deepslate_bricks', zh: '裂纹深板岩砖' },
      { id: 'block/cracked_deepslate_tiles', zh: '裂纹深板岩瓦' },
      { id: 'block/cut_copper', zh: '切制铜块' },
      { id: 'block/chiseled_copper', zh: '雕纹铜块' },
    ],
  },
  {
    id: 'wood',
    zh: '木',
    items: [
      { id: 'block/oak_planks', zh: '橡木木板' },
      { id: 'block/spruce_planks', zh: '云杉木板' },
      { id: 'block/birch_planks', zh: '白桦木板' },
      { id: 'block/jungle_planks', zh: '丛林木板' },
      { id: 'block/acacia_planks', zh: '金合欢木板' },
      { id: 'block/dark_oak_planks', zh: '深色橡木' },
      { id: 'block/mangrove_planks', zh: '红树木板' },
      { id: 'block/cherry_planks', zh: '樱花木板' },
      { id: 'block/bamboo_planks', zh: '竹板' },
      { id: 'block/crimson_planks', zh: '绯红木板' },
      { id: 'block/warped_planks', zh: '诡异木板' },
      { id: 'block/oak_log', zh: '橡木原木' },
      { id: 'block/spruce_log', zh: '云杉原木' },
      { id: 'block/birch_log', zh: '白桦原木' },
      { id: 'block/jungle_log', zh: '丛林原木' },
      { id: 'block/acacia_log', zh: '金合欢原木' },
      { id: 'block/dark_oak_log', zh: '深色橡木原木' },
      { id: 'block/mangrove_log', zh: '红树原木' },
      { id: 'block/cherry_log', zh: '樱花原木' },
      { id: 'block/bamboo_block', zh: '竹块' },
      { id: 'block/crimson_stem', zh: '绯红菌柄' },
      { id: 'block/warped_stem', zh: '诡异菌柄' },
    ],
  },
  {
    id: 'metal',
    zh: '金属',
    items: [
      { id: 'block/gold_block', zh: '金块' },
      { id: 'block/iron_block', zh: '铁块' },
      { id: 'block/copper_block', zh: '铜块' },
      { id: 'block/exposed_copper', zh: '斑驳的铜' },
      { id: 'block/weathered_copper', zh: '锈蚀的铜' },
      { id: 'block/oxidized_copper', zh: '氧化的铜' },
      { id: 'block/copper_bulb', zh: '铜灯' },
      { id: 'block/diamond_block', zh: '钻石块' },
      { id: 'block/emerald_block', zh: '绿宝石块' },
      { id: 'block/lapis_block', zh: '青金石块' },
      { id: 'block/redstone_block', zh: '红石块' },
      { id: 'block/coal_block', zh: '煤炭块' },
      { id: 'block/raw_iron_block', zh: '粗铁块' },
      { id: 'block/raw_gold_block', zh: '粗金块' },
      { id: 'block/raw_copper_block', zh: '粗铜块' },
      { id: 'block/netherite_block', zh: '下界合金块' },
      { id: 'block/amethyst_block', zh: '紫水晶块' },
      { id: 'block/ancient_debris_side', zh: '远古残骸' },
      { id: 'block/lodestone_side', zh: '磁石' },
    ],
  },
  {
    id: 'paint',
    zh: '涂料',
    items: [
      { id: 'block/white_concrete', zh: '白混凝土' },
      { id: 'block/light_gray_concrete', zh: '淡灰混凝土' },
      { id: 'block/gray_concrete', zh: '灰混凝土' },
      { id: 'block/black_concrete', zh: '黑混凝土' },
      { id: 'block/red_concrete', zh: '红混凝土' },
      { id: 'block/orange_concrete', zh: '橙混凝土' },
      { id: 'block/yellow_concrete', zh: '黄混凝土' },
      { id: 'block/lime_concrete', zh: '黄绿混凝土' },
      { id: 'block/green_concrete', zh: '绿混凝土' },
      { id: 'block/cyan_concrete', zh: '青混凝土' },
      { id: 'block/light_blue_concrete', zh: '淡蓝混凝土' },
      { id: 'block/blue_concrete', zh: '蓝混凝土' },
      { id: 'block/purple_concrete', zh: '紫混凝土' },
      { id: 'block/magenta_concrete', zh: '品红混凝土' },
      { id: 'block/pink_concrete', zh: '粉红混凝土' },
      { id: 'block/brown_concrete', zh: '棕混凝土' },
      { id: 'block/terracotta', zh: '陶瓦' },
      { id: 'block/white_terracotta', zh: '白陶瓦' },
      { id: 'block/light_gray_terracotta', zh: '淡灰陶瓦' },
      { id: 'block/gray_terracotta', zh: '灰陶瓦' },
      { id: 'block/black_terracotta', zh: '黑陶瓦' },
      { id: 'block/red_terracotta', zh: '红陶瓦' },
      { id: 'block/orange_terracotta', zh: '橙陶瓦' },
      { id: 'block/yellow_terracotta', zh: '黄陶瓦' },
      { id: 'block/lime_terracotta', zh: '黄绿陶瓦' },
      { id: 'block/green_terracotta', zh: '绿陶瓦' },
      { id: 'block/cyan_terracotta', zh: '青陶瓦' },
      { id: 'block/light_blue_terracotta', zh: '淡蓝陶瓦' },
      { id: 'block/blue_terracotta', zh: '蓝陶瓦' },
      { id: 'block/purple_terracotta', zh: '紫陶瓦' },
      { id: 'block/magenta_terracotta', zh: '品红陶瓦' },
      { id: 'block/pink_terracotta', zh: '粉红陶瓦' },
      { id: 'block/brown_terracotta', zh: '棕陶瓦' },
    ],
  },
  {
    id: 'wool',
    zh: '羊毛',
    items: [
      { id: 'block/white_wool', zh: '白羊毛' },
      { id: 'block/light_gray_wool', zh: '淡灰羊毛' },
      { id: 'block/gray_wool', zh: '灰羊毛' },
      { id: 'block/black_wool', zh: '黑羊毛' },
      { id: 'block/red_wool', zh: '红羊毛' },
      { id: 'block/orange_wool', zh: '橙羊毛' },
      { id: 'block/yellow_wool', zh: '黄羊毛' },
      { id: 'block/lime_wool', zh: '黄绿羊毛' },
      { id: 'block/green_wool', zh: '绿羊毛' },
      { id: 'block/cyan_wool', zh: '青羊毛' },
      { id: 'block/light_blue_wool', zh: '淡蓝羊毛' },
      { id: 'block/blue_wool', zh: '蓝羊毛' },
      { id: 'block/purple_wool', zh: '紫羊毛' },
      { id: 'block/magenta_wool', zh: '品红羊毛' },
      { id: 'block/pink_wool', zh: '粉红羊毛' },
      { id: 'block/brown_wool', zh: '棕羊毛' },
    ],
  },
  {
    id: 'misc',
    zh: '杂项',
    items: [
      { id: 'block/netherrack', zh: '下界岩' },
      { id: 'block/nether_wart_block', zh: '下界疣块' },
      { id: 'block/warped_wart_block', zh: '诡异疣块' },
      { id: 'block/soul_sand', zh: '灵魂沙' },
      { id: 'block/soul_soil', zh: '灵魂土' },
      { id: 'block/gravel', zh: '沙砾' },
      { id: 'block/clay', zh: '黏土' },
      { id: 'block/mud', zh: '泥' },
      { id: 'block/packed_mud', zh: '压实泥' },
      { id: 'block/moss_block', zh: '苔藓块' },
      { id: 'block/sculk', zh: '幽匿块' },
      { id: 'block/hay_block_side', zh: '干草捆' },
      { id: 'block/bone_block_side', zh: '骨块' },
      { id: 'block/honeycomb_block', zh: '蜜脾块' },
      { id: 'block/snow', zh: '雪' },
      { id: 'block/packed_ice', zh: '浮冰' },
      { id: 'block/blue_ice', zh: '蓝冰' },
      { id: 'block/sea_lantern', zh: '海晶灯' },
      { id: 'block/glowstone', zh: '荧石' },
      { id: 'block/shroomlight', zh: '菌光体' },
      { id: 'block/magma', zh: '岩浆块' },
      { id: 'block/ochre_froglight_side', zh: '赭黄蛙明灯' },
      { id: 'block/verdant_froglight_side', zh: '青翠蛙明灯' },
      { id: 'block/pearlescent_froglight_side', zh: '珠光蛙明灯' },
      { id: 'block/bookshelf', zh: '书架' },
      { id: 'block/dried_kelp_side', zh: '干海带块' },
      { id: 'block/melon_side', zh: '西瓜' },
      { id: 'block/pumpkin_side', zh: '南瓜' },
    ],
  },
]

/**
 * 摊平的内置清单：预设按 id 取名字、默认值都从这里查。
 * @why 分组只影响界面怎么摆，运行时还是按 id 找纹理，所以保留这份平表。
 */
export const WALL_TEXTURES: { id: string; zh: string }[] = TEXTURE_GROUPS.flatMap((group) => group.items)

/** 预设：一键换风格 */
/**
 * 预设：一键换风格。
 *
 * @constraint 一个预设只用**一种**方块。
 *      混两三种的结果是每格颜色都不一样：石头配木板是花布，雪块配云杉是棋盘。
 *      一面墙好看靠的是同一种材质铺满、靠缝和明暗出结构，不是靠配色。
 * @constraint 预设必须把自己的暗角、抖动一起带上。只换方块不换暗角的话，浅色
 *      预设会被默认 0.32 的暗角压成灰墙，「浅色」这个名字就成了假话。
 * @why 分「深色 / 浅色」两组：墙是当背景用的，先决定配亮字还是配深字，再挑材质。
 */
export interface WallPreset {
  id: string
  zh: string
  hint: string
  /** 深色墙配亮字，浅色墙配深字 */
  tone: 'dark' | 'light'
  texture: string
  /** 预设自带的微调。没写的沿用界面当前值 */
  options?: Partial<Pick<WallOptions, 'vignette' | 'jitter' | 'gap' | 'tint'>>
}

export const WALL_PRESETS: WallPreset[] = [
  /* ---------------------------------------------------------------- 深色 */
  {
    id: 'ruins',
    zh: '废弃城堡',
    hint: '苔石砖，暗灰带绿，配亮字很稳',
    tone: 'dark',
    texture: 'block/mossy_stone_bricks',
    options: { vignette: 0.28, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'nether',
    zh: '下界要塞',
    hint: '下界砖，暗红一面墙',
    tone: 'dark',
    texture: 'block/nether_bricks',
    options: { vignette: 0.26, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'deep',
    zh: '深井',
    hint: '深板岩瓦，几乎全黑但看得出砖缝',
    tone: 'dark',
    texture: 'block/deepslate_tiles',
    options: { vignette: 0.34, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'darkwood',
    zh: '暗木屋',
    hint: '深色橡木，暖黑棕',
    tone: 'dark',
    texture: 'block/dark_oak_planks',
    options: { vignette: 0.26, jitter: 0, gap: 2, tint: null },
  },

  /* ---------------------------------------------------------------- 浅色 */
  {
    id: 'wood',
    zh: '木屋',
    hint: '橡木木板，最常用的暖木色',
    tone: 'light',
    texture: 'block/oak_planks',
    options: { vignette: 0.12, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'birch',
    zh: '白桦小屋',
    hint: '白桦木板，米白偏暖',
    tone: 'light',
    texture: 'block/birch_planks',
    options: { vignette: 0.14, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'sakura',
    zh: '樱花庭院',
    hint: '樱花木板，淡粉木色',
    tone: 'light',
    texture: 'block/cherry_planks',
    options: { vignette: 0.14, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'coast',
    zh: '白沙海岸',
    hint: '砂岩，暖白带横纹',
    tone: 'light',
    texture: 'block/cut_sandstone',
    options: { vignette: 0.12, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'cream',
    zh: '奶油石屋',
    hint: '方解石，接近纯白',
    tone: 'light',
    texture: 'block/calcite',
    options: { vignette: 0.1, jitter: 0, gap: 2, tint: null },
  },
  {
    id: 'snow',
    zh: '雪原',
    hint: '雪块，最亮的一档',
    tone: 'light',
    texture: 'block/snow',
    options: { vignette: 0.08, jitter: 0, gap: 2, tint: null },
  },
]

export interface WallOptions {
  /** 输出宽高（像素） */
  width: number
  height: number
  /** 每格边长（像素）。越小格子越密 */
  cell: number
  /** 铺墙用的方块，只用一种 */
  texture: string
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

/**
 * 把一面墙画进 canvas。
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

  const id = options.texture || 'block/stone'
  const url = textureSrc(id)
  const image = await loadImage(url)
  if (!image) return { cols: 0, rows: 0, used: 0 }

  const stack = variantsOf(url, image)
  const cols = Math.ceil(width / cell)
  const rows = Math.ceil(height / cell)
  const rand = random(options.seed || 1)

  /**
   * @constraint 每一格都落在 (col*cell, row*cell) 上，不偏移。
   *      错缝砌筑看着像砖墙，但整面墙的缝就再也对不齐，人眼盯着会一直觉得歪；
   *      背景墙是给人当底图用的，整齐比"像砖墙"重要。
   */
  ctx.imageSmoothingEnabled = false
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      // 抖动按"档"算：0.11 是一档，最多上下各两档
      const spread = options.jitter / 0.11
      const levelIndex = options.jitter > 0
        ? Math.max(0, Math.min(LEVELS.length - 1, 2 + Math.round((rand() - 0.5) * 2 * spread)))
        : 2
      const level = stack[levelIndex]!
      const x = col * cell
      const y = row * cell
      const turn = options.rotate ? Math.floor(rand() * 4) : 0
      const flip = options.mirror && rand() < 0.5

      if (turn === 0 && !flip) {
        ctx.drawImage(level, x, y, cell, cell)
        continue
      }
      ctx.save()
      ctx.translate(x + cell / 2, y + cell / 2)
      if (turn !== 0) ctx.rotate((turn * Math.PI) / 2)
      if (flip) ctx.scale(-1, 1)
      ctx.drawImage(level, -cell / 2, -cell / 2, cell, cell)
      ctx.restore()
    }
  }

  /**
   * 砖缝。
   * @why 一种方块铺满时，相邻两格的纹理一模一样，不留缝就分不出"一块砖"，
   *      看起来像一张拉伸的贴图。压一圈暗边之后整面墙才有砌筑感。
   * @constraint 用半透明黑而不是纯黑：纯黑在高光材质（金块、铁块）上会像网格线。
   */
  if (options.gap > 0) {
    /**
     * @constraint 透明度跟着方块亮度走：亮底用 0.1 左右的细线，暗底才压到 0.34。
     *      固定 0.32 的话，雪块和方解石会被切成稿纸。
     */
    const luma = meanLuma(url, image)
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

  return { cols, rows, used: 1 }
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
  /** 用到的方块，纯给人看；渲染只认 options.texture */
  texture: string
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
    texture: options.texture,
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
   * @why 兼容两种写法：新版只存一个 `texture`，旧配方是 `textures` 数组。
   *      旧配方取第一个——混铺那一版存下来的墙没法原样复现了，但至少读得回来。
   */
  const single = typeof source.texture === 'string' ? source.texture : ''
  const legacy = Array.isArray(source.textures)
    ? source.textures.filter((item): item is string => typeof item === 'string')
    : []
  const texture = single || legacy[0] || ''
  if (!texture) return null

  return {
    name: typeof record.name === 'string' ? record.name : '',
    options: {
      width: Math.round(pick(source, 'width', 1440, 16, 8192)),
      height: Math.round(pick(source, 'height', 810, 16, 8192)),
      cell: Math.round(pick(source, 'cell', 48, 4, 48)),
      texture,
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
