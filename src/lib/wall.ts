/**
 * 背景墙：用方块纹理拼一张壁纸。
 *
 * @why 这是"造图"而不是"查素材"，所以不复用素材页的虚拟滚动那一套：整张图是
 *      一次性画进 canvas 的，块数最多几十万，直接 for 循环最快。
 * @constraint 纹理必须 `imageSmoothingEnabled = false` 放大。方块纹理是 16×16 的
 *      像素图，开了平滑就变成一团模糊的色块，一眼就看出不是游戏里的贴图。
 *
 * @why 参数刻意拆得很细（砖宽宽高比、错缝位移、内缩、颗粒、六种遮罩……）：
 *      这一页的定位是"造图工具"，不是"选个预设"。预设只是起点，任何一项都能
 *      接着拧。所以 options 里没有"风格"这种复合字段，全部是原始参数，
 *      序列化出去就是一份完整配方。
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
  { id: '3:2', label: '3 : 2', w: 3, h: 2 },
]

/** 长边像素。短边按比例算 */
export const SIZES = [720, 1080, 1440, 2160, 2880, 3840]

/**
 * 纹理库。
 *
 * @why 分组建档而不是一长条：铺墙时人是按"石头系/木头系"思考的，不是按
 *      "某个方块叫什么"。分组之后一眼能看出这面墙的材质家族。
 * @constraint 全部选"整格不透明"的方块。带镂空的（草、花、玻璃）铺满整面墙会
 *      露出底下的画布，出现一片片空洞，看起来像图没画完。要镂空就走全库搜索，
 *      那里会标出来。
 */
export interface WallTexture {
  id: string
  zh: string
}

export const TEXTURE_GROUPS: { id: string; zh: string; items: WallTexture[] }[] = [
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

/** 摊平的内置清单，给"名字查询"和默认值用 */
export const WALL_TEXTURES: WallTexture[] = TEXTURE_GROUPS.flatMap((group) => group.items)

const NAME_OF = new Map(WALL_TEXTURES.map((item) => [item.id, item.zh]))

/** 纹理显示名。库里没登记的（搜索结果、自上传）退回路径尾段 */
export function textureName(id: string): string {
  const hit = NAME_OF.get(id)
  if (hit) return hit
  if (id.startsWith('custom:')) return id.slice(7) || '自定义'
  return id.replace(/^block\//, '').replace(/^item\//, '')
}

export type WallPattern = 'uniform' | 'patchy' | 'gradient' | 'woven' | 'checker'
export type WallMask = 'none' | 'radial' | 'center' | 'band-h' | 'band-v' | 'top' | 'bottom'
export type TintMode = 'color' | 'overlay' | 'multiply'

export const PATTERNS: { id: WallPattern; zh: string; hint: string }[] = [
  { id: 'uniform', zh: '乱铺', hint: '按权重随机，最像自然墙面' },
  { id: 'patchy', zh: '块状', hint: '同材质结块，像风化/补过的墙' },
  { id: 'gradient', zh: '渐变', hint: '按纹理顺序从左上过渡到右下' },
  { id: 'woven', zh: '斜织', hint: '沿对角线循环，规则但不呆' },
  { id: 'checker', zh: '棋盘', hint: '两两交替，做几何感背景' },
]

export const MASKS: { id: WallMask; zh: string }[] = [
  { id: 'none', zh: '不压' },
  { id: 'radial', zh: '四周' },
  { id: 'center', zh: '中心' },
  { id: 'band-h', zh: '横带' },
  { id: 'band-v', zh: '竖带' },
  { id: 'top', zh: '顶部' },
  { id: 'bottom', zh: '底部' },
]

/** 一层纹理：id + 相对权重（0 表示这一层不参与） */
export interface WallLayer {
  id: string
  weight: number
}

export interface WallOptions {
  /** 输出宽高（像素） */
  width: number
  height: number
  /** 格高（像素）。越小格子越密 */
  cell: number
  /** 砖宽 / 格高。1 是正方形，1.6 是常见的砌砖比例 */
  aspect: number
  /** 参与的纹理及权重 */
  layers: WallLayer[]
  /** 纹理分布方式 */
  pattern: WallPattern
  /** 结块尺寸（格），pattern 为 patchy/checker/woven 时生效 */
  patch: number
  /** 随机 90° 旋转 */
  rotate: boolean
  /** 随机镜像 */
  mirror: boolean
  /** 亮度抖动 0..1 */
  jitter: number
  /** 每块的位置/角度/缩放抖动 0..1，做出手砌的不齐感 */
  wobble: number
  /** 缺砖概率 0..1，露出底色 */
  holes: number
  /** 砖缝宽度（像素），0 表示不画缝 */
  gap: number
  gapColor: string
  gapAlpha: number
  /** 每块内缩 0..0.45，露出底色当成缝 */
  inset: number
  /** 上下倒角高光 0..1 */
  bevel: number
  /** 错缝砌筑：奇数行整体右移 */
  bond: boolean
  /** 错缝位移 0..1 格 */
  bondShift: number
  /** 整墙平移（格） */
  offsetX: number
  offsetY: number
  /** 底色，null 为透明 */
  bg: string | null
  /** 单色叠加，null 表示保留原色 */
  tint: string | null
  tintStrength: number
  tintMode: TintMode
  saturate: number
  brightness: number
  contrast: number
  /** 颗粒噪点 0..1 */
  grain: number
  /** 放字用的暗区 */
  mask: WallMask
  maskAmount: number
  maskColor: string
  /** 暗角 0..0.95 */
  vignette: number
  /** 随机种子，同一个种子结果一样 */
  seed: number
}

export const DEFAULT_WALL: WallOptions = {
  width: 1440,
  height: 810,
  cell: 48,
  aspect: 1.4,
  layers: [
    { id: 'block/stone_bricks', weight: 46 },
    { id: 'block/stone', weight: 34 },
    { id: 'block/mossy_stone_bricks', weight: 20 },
  ],
  pattern: 'uniform',
  patch: 2,
  rotate: false,
  mirror: true,
  jitter: 0.3,
  wobble: 0,
  holes: 0,
  gap: 2,
  gapColor: '#000000',
  gapAlpha: 0.32,
  inset: 0,
  bevel: 0,
  bond: true,
  bondShift: 0.5,
  offsetX: 0,
  offsetY: 0,
  bg: '#14161a',
  tint: null,
  tintStrength: 0.55,
  tintMode: 'color',
  saturate: 1,
  brightness: 1,
  contrast: 1,
  grain: 0,
  mask: 'none',
  maskAmount: 0.35,
  maskColor: '#000000',
  vignette: 0.32,
  seed: 20260101,
}

/** 预设 = 一份完整的参数覆盖。挑中之后照样可以继续拧任何一项 */
export const WALL_PRESETS: {
  id: string
  zh: string
  hint: string
  patch: Partial<WallOptions>
}[] = [
  {
    id: 'ruins',
    zh: '废弃城堡',
    hint: '石砖 + 苔石，砖缝明显，做暗底很稳',
    patch: {
      layers: [
        { id: 'block/stone_bricks', weight: 46 },
        { id: 'block/mossy_stone_bricks', weight: 28 },
        { id: 'block/mossy_cobblestone', weight: 14 },
        { id: 'block/cracked_stone_bricks', weight: 12 },
      ],
      aspect: 1.45,
      bond: true,
      bondShift: 0.5,
      gap: 2,
      jitter: 0.4,
      wobble: 0.12,
      vignette: 0.42,
      tint: null,
      seed: 1101,
    },
  },
  {
    id: 'nether',
    zh: '下界要塞',
    hint: '暗红砖面 + 黑石，配红色标题很出效果',
    patch: {
      layers: [
        { id: 'block/nether_bricks', weight: 60 },
        { id: 'block/red_nether_bricks', weight: 22 },
        { id: 'block/polished_blackstone_bricks', weight: 18 },
      ],
      aspect: 1.6,
      gap: 2,
      jitter: 0.5,
      tint: '#ff6a4a',
      tintStrength: 0.42,
      vignette: 0.5,
      mask: 'bottom',
      maskAmount: 0.4,
      seed: 2202,
    },
  },
  {
    id: 'wood',
    zh: '木屋',
    hint: '横铺木板，细缝，暖色调',
    patch: {
      layers: [
        { id: 'block/oak_planks', weight: 40 },
        { id: 'block/spruce_planks', weight: 34 },
        { id: 'block/dark_oak_planks', weight: 26 },
      ],
      aspect: 3,
      bond: true,
      bondShift: 0.35,
      gap: 1,
      rotate: false,
      jitter: 0.3,
      tint: '#ffcf8f',
      tintStrength: 0.22,
      vignette: 0.3,
      seed: 3303,
    },
  },
  {
    id: 'toon',
    zh: '糖果色',
    hint: '高饱和混凝土，无缝，适合做活动图',
    patch: {
      layers: [
        { id: 'block/white_concrete', weight: 34 },
        { id: 'block/pink_concrete', weight: 24 },
        { id: 'block/light_blue_concrete', weight: 22 },
        { id: 'block/gold_block', weight: 20 },
      ],
      aspect: 1,
      gap: 0,
      inset: 0.06,
      jitter: 0.18,
      rotate: false,
      mirror: false,
      pattern: 'checker',
      patch: 2,
      vignette: 0.16,
      tint: null,
      seed: 4404,
    },
  },
  {
    id: 'deep',
    zh: '深井',
    hint: '几乎全黑，只在暗处有细节',
    patch: {
      layers: [
        { id: 'block/black_concrete', weight: 50 },
        { id: 'block/polished_deepslate', weight: 30 },
        { id: 'block/deepslate_tiles', weight: 20 },
      ],
      aspect: 1.6,
      gap: 1,
      jitter: 0.28,
      vignette: 0.7,
      tint: '#3a4a6a',
      tintStrength: 0.3,
      brightness: 0.92,
      seed: 5505,
    },
  },
  {
    id: 'concrete',
    zh: '清水模',
    hint: '大块磨制深板岩，内缩留缝，很"建筑"',
    patch: {
      layers: [
        { id: 'block/polished_deepslate', weight: 55 },
        { id: 'block/gray_concrete', weight: 30 },
        { id: 'block/stone', weight: 15 },
      ],
      aspect: 2.4,
      bond: true,
      bondShift: 0.5,
      gap: 0,
      inset: 0.1,
      bg: '#0e1013',
      jitter: 0.22,
      wobble: 0.05,
      vignette: 0.36,
      seed: 6606,
    },
  },
  {
    id: 'brickred',
    zh: '复古红砖',
    hint: '标准砌砖比例 + 倒角，最像"砖墙"',
    patch: {
      layers: [
        { id: 'block/bricks', weight: 66 },
        { id: 'block/mud_bricks', weight: 22 },
        { id: 'block/red_terracotta', weight: 12 },
      ],
      aspect: 1.9,
      bond: true,
      bondShift: 0.5,
      gap: 3,
      gapColor: '#2a1c14',
      gapAlpha: 0.45,
      bevel: 0.45,
      jitter: 0.34,
      wobble: 0.1,
      vignette: 0.4,
      seed: 7707,
    },
  },
  {
    id: 'snow',
    zh: '雪原',
    hint: '冷白墙，压一点蓝，适合冬季活动',
    patch: {
      layers: [
        { id: 'block/snow', weight: 42 },
        { id: 'block/calcite', weight: 26 },
        { id: 'block/packed_ice', weight: 18 },
        { id: 'block/white_concrete', weight: 14 },
      ],
      aspect: 1,
      gap: 1,
      gapColor: '#8fb6d8',
      gapAlpha: 0.25,
      jitter: 0.24,
      tint: '#8fc6ff',
      tintStrength: 0.3,
      vignette: 0.28,
      grain: 0.2,
      seed: 8808,
    },
  },
  {
    id: 'gold',
    zh: '黄金厅',
    hint: '金块 + 黑石，倒角拉满，亮得刺眼',
    patch: {
      layers: [
        { id: 'block/gold_block', weight: 48 },
        { id: 'block/polished_blackstone_bricks', weight: 34 },
        { id: 'block/raw_gold_block', weight: 18 },
      ],
      aspect: 1.5,
      bond: true,
      bondShift: 0.5,
      gap: 2,
      gapColor: '#1a1206',
      gapAlpha: 0.5,
      bevel: 0.7,
      jitter: 0.5,
      vignette: 0.44,
      seed: 9909,
    },
  },
  {
    id: 'cyber',
    zh: '赛博',
    hint: '青紫棋盘 + 颗粒，像 CRT 屏里的墙',
    patch: {
      layers: [
        { id: 'block/cyan_concrete', weight: 50 },
        { id: 'block/purple_concrete', weight: 30 },
        { id: 'block/black_concrete', weight: 20 },
      ],
      pattern: 'checker',
      patch: 1,
      aspect: 1,
      gap: 0,
      inset: 0.04,
      bg: '#05060a',
      rotate: false,
      mirror: false,
      jitter: 0.2,
      grain: 0.45,
      saturate: 1.15,
      contrast: 1.1,
      mask: 'center',
      maskAmount: 0.42,
      vignette: 0.55,
      seed: 1010,
    },
  },
]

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

/** 二维哈希：给"按格子坐标决定用哪张纹理"的分布方式用（不依赖调用顺序） */
function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function hexToRgb(hex: string): [number, number, number] {
  const text = hex.replace('#', '')
  const full = text.length === 3 ? text.split('').map((c) => c + c).join('') : text
  const value = Number.parseInt(full.slice(0, 6), 16)
  // @constraint 解析失败要退回黑色：分享链接里可能带进非 #rrggbb 的串，
  //      直接拿 NaN 去拼 rgba() 会让整条渐变变成不可见
  if (!Number.isFinite(value)) return [0, 0, 0]
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

/** 把 #rrggbb 换成带透明度的 rgba()；canvas 的 fillStyle 在 gradient 里要这个 */
function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`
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
  /**
   * @constraint 失败的结果不能留在缓存里。素材站是静态托管，偶发 502 很常见；
   *      一旦把"这张图加载不出来"钉死在 Map 里，这一整次会话都别想再看到它，
   *      用户只会觉得"点了没反应"。删掉之后下次渲染会重新尝试。
   */
  void task.then((image) => {
    if (!image) images.delete(url)
  })
  return task
}

/**
 * 亮度变体缓存：每张纹理预生成几档明暗，绘制时直接挑一张画。
 * @why 9 档而不是现场 filter：一格一次 `filter` 会走离屏合成，几十万格时慢一个量级；
 *      预生成只在第一次用到这张纹理时做 9 次 16×16 的绘制，几乎免费。
 */
const variants = new Map<string, HTMLCanvasElement[]>()

const LEVELS = [-0.28, -0.21, -0.14, -0.07, 0, 0.07, 0.14, 0.21, 0.28]
const MID = 4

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

/** 颗粒噪点贴图，全页共用一张 */
let grainTile: HTMLCanvasElement | null = null

function grainOf(): HTMLCanvasElement {
  if (grainTile) return grainTile
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const data = ctx.createImageData(size, size)
    const rand = random(0x5eed)
    for (let i = 0; i < data.data.length; i += 4) {
      const v = 96 + Math.floor(rand() * 64)
      data.data[i] = v
      data.data[i + 1] = v
      data.data[i + 2] = v
      data.data[i + 3] = 255
    }
    ctx.putImageData(data, 0, 0)
  }
  grainTile = canvas
  return canvas
}

/** 纹理解析：返回 null/undefined 表示这张纹理加载不到，跳过 */
export type TextureResolver = (id: string) => string | null | undefined

export interface WallResult {
  cols: number
  rows: number
  /** 实际参与铺贴的纹理数（加载失败的会被跳过） */
  used: number
  /** 加载失败被跳过的纹理 id */
  missing: string[]
}

/**
 * 把一面墙画进 canvas。
 *
 * @constraint 会重设 canvas 的 width/height，等于清空画布；调用方不要先画别的东西。
 */
export async function renderWall(
  canvas: HTMLCanvasElement,
  options: WallOptions,
  resolve: TextureResolver,
): Promise<WallResult> {
  const { width, height } = options
  canvas.width = Math.max(8, Math.round(width))
  canvas.height = Math.max(8, Math.round(height))
  const ctx = canvas.getContext('2d')
  if (!ctx) return { cols: 0, rows: 0, used: 0, missing: [] }

  const layers = options.layers.filter((layer) => layer.weight > 0)
  const wanted = layers.length > 0 ? layers : [{ id: 'block/stone', weight: 1 }]
  const missing: string[] = []
  const loaded = await Promise.all(
    wanted.map(async (layer) => {
      const url = resolve(layer.id)
      if (!url) {
        missing.push(layer.id)
        return null
      }
      const image = await loadImage(url)
      if (!image) {
        missing.push(layer.id)
        return null
      }
      return { id: layer.id, url, image, weight: layer.weight }
    }),
  )
  const pools = loaded.filter(
    (item): item is { id: string; url: string; image: HTMLImageElement; weight: number } => item !== null,
  )
  if (pools.length === 0) return { cols: 0, rows: 0, used: 0, missing }

  const stacks = pools.map((item) => variantsOf(item.url, item.image))
  const totalWeight = pools.reduce((sum, item) => sum + Math.max(0.001, item.weight), 0)
  /** 累积权重：抽一次随机数就能定层，比"循环减权重"少一层分支 */
  const cumulative: number[] = []
  let acc = 0
  for (const item of pools) {
    acc += Math.max(0.001, item.weight) / totalWeight
    cumulative.push(acc)
  }

  /**
   * @constraint 格子尺寸保持浮点，不四舍五入。预览是按比例缩小的，一旦取整，
   *      预览和导出的列数就会差一两列——用户看到"我调的是这个数，导出来不一样"。
   *      等比缩放下浮点尺寸能让两边格数严格相等。
   */
  const cw = Math.max(1, options.cell * options.aspect)
  const ch = Math.max(1, options.cell)
  const cols = Math.ceil(canvas.width / cw) + 1
  const rows = Math.ceil(canvas.height / ch) + 1
  const rand = random(options.seed || 1)

  const needFilter =
    options.saturate !== 1 || options.brightness !== 1 || options.contrast !== 1
  /** 需要滤镜时先画到离屏，最后一次性合成：逐格 filter 会慢一个量级 */
  const layer = needFilter ? document.createElement('canvas') : null
  if (layer) {
    layer.width = canvas.width
    layer.height = canvas.height
  }
  const target = layer ? layer.getContext('2d') : ctx
  if (!target) return { cols, rows, used: pools.length, missing }

  if (options.bg) {
    target.fillStyle = options.bg
    target.fillRect(0, 0, canvas.width, canvas.height)
  }

  const insetX = (cw * options.inset) / 2
  const insetY = (ch * options.inset) / 2
  const dw = cw - insetX * 2
  const dh = ch - insetY * 2
  const patternSize = Math.max(1, Math.round(options.patch))
  const useJitter = options.jitter > 0
  const useWobble = options.wobble > 0
  const bondPx = Math.round(options.bondShift * cw)
  const offX = options.offsetX * cw
  const offY = options.offsetY * ch
  const span = options.jitter / LEVELS[MID]!

  target.imageSmoothingEnabled = false

  /** 按权重挑一层 */
  const pickByWeight = (value: number): number => {
    for (let i = 0; i < cumulative.length; i += 1) {
      if (value <= cumulative[i]!) return i
    }
    return cumulative.length - 1
  }

  /**
   * 决定这一格用哪张纹理。
   * @why 五种分布共用一条出口：分布方式只影响"喂进去的随机数从哪来"，
   *      选层逻辑永远一样，加新分布不用碰下面的绘制代码。
   */
  const layerOf = (row: number, col: number): number => {
    switch (options.pattern) {
      case 'patchy': {
        const bx = Math.floor(col / patternSize)
        const by = Math.floor(row / patternSize)
        // 块内留 18% 的格子自己乱跳一下，边界才不会像贴的方格
        const cellRand = hash2(col, row, options.seed + 7)
        const value = cellRand < 0.18 ? cellRand / 0.18 : hash2(bx, by, options.seed)
        return pickByWeight(value)
      }
      case 'gradient': {
        const t = (row / rows) * 0.62 + (col / cols) * 0.38
        const wobble = (hash2(col, row, options.seed) - 0.5) * (options.patch / 10)
        return Math.max(0, Math.min(cumulative.length - 1, Math.floor((t + wobble) * cumulative.length)))
      }
      case 'woven': {
        // 沿对角线轮流用每一层，不受权重影响：这个分布要的就是"看得出的规律"
        const step = Math.floor((col + row) / patternSize)
        return ((step % cumulative.length) + cumulative.length) % cumulative.length
      }
      case 'checker': {
        // 棋盘：两种材质交替，各自的块内再按权重细分一层，不然只有两种颜色太硬
        const bx = Math.floor(col / patternSize)
        const by = Math.floor(row / patternSize)
        const base = (bx + by) % 2 === 0 ? 0 : 0.5
        return pickByWeight(base + hash2(bx, by, options.seed) * 0.5)
      }
      default:
        return pickByWeight(rand())
    }
  }

  for (let row = 0; row < rows; row += 1) {
    /**
     * @why 错缝：整面墙每行都对齐的话，竖缝会连成一条条贯穿线，看起来像网格
     *      而不是砌起来的墙。奇数行右移之后，竖缝被错开，砖墙的观感立刻出来。
     */
    const shift = options.bond && row % 2 === 1 ? bondPx : 0
    // @constraint 错缝行要从 -1 开始补一列：右移之后最左边会空出半格，
    //      不补就是一条贯穿上下的黑边
    for (let col = -1; col <= cols; col += 1) {
      const index = layerOf(row, col)
      const stack = stacks[index]
      if (!stack) continue
      if (options.holes > 0 && rand() < options.holes) continue

      // 抖动按"档"算：一档 0.07，最多上下各四档
      const levelIndex = useJitter
        ? Math.max(
            0,
            Math.min(LEVELS.length - 1, MID + Math.round((rand() - 0.5) * 2 * span)),
          )
        : MID
      const tex = stack[levelIndex] ?? stack[MID]!

      let x = col * cw + shift + offX
      let y = row * ch + offY
      let scale = 1
      let angle = 0
      if (useWobble) {
        // 位置/角度/尺寸各自抖一点：砌墙的人手不会那么准
        x += (rand() - 0.5) * options.wobble * cw * 0.36
        y += (rand() - 0.5) * options.wobble * ch * 0.36
        angle = (rand() - 0.5) * options.wobble * 0.14
        scale = 1 + (rand() - 0.5) * options.wobble * 0.12
      }

      const turn = options.rotate ? Math.floor(rand() * 4) : 0
      const flip = options.mirror && rand() < 0.5

      if (turn === 0 && !flip && angle === 0 && scale === 1) {
        target.drawImage(tex, x + insetX, y + insetY, dw, dh)
      } else {
        target.save()
        target.translate(x + cw / 2, y + ch / 2)
        if (turn !== 0) target.rotate((turn * Math.PI) / 2)
        if (flip) target.scale(-1, 1)
        if (angle !== 0) target.rotate(angle)
        if (scale !== 1) target.scale(scale, scale)
        // @constraint 旋转 90° 后宽高互换，所以总是按"转之前的格子尺寸"画，
        //      否则砖块会被压成一条
        target.drawImage(tex, -dw / 2, -dh / 2, dw, dh)
        target.restore()
      }

      if (options.bevel > 0) {
        // 倒角：上沿提亮、下沿压暗。比砖缝更"立体"，金属/石砖尤其明显
        const size = Math.max(1, Math.round(ch * 0.07))
        target.fillStyle = `rgba(255,255,255,${0.3 * options.bevel})`
        target.fillRect(x + insetX, y + insetY, dw, size)
        target.fillStyle = `rgba(0,0,0,${0.34 * options.bevel})`
        target.fillRect(x + insetX, y + ch - insetY - size, dw, size)
      }
    }
  }

  /**
   * 砖缝。
   * @why 不留缝时，相邻两格的纹理直接拼在一起，看起来是一张噪点图；
   *      压一圈暗边之后每一格才有"一块砖"的边界，整面墙立刻有砌筑感。
   * @constraint 用半透明而不是纯黑：纯黑在高光材质（金块、铁块）上会像网格线。
   */
  if (options.gap > 0 && options.gapAlpha > 0) {
    const stroke = withAlpha(options.gapColor, options.gapAlpha)
    target.strokeStyle = stroke
    target.lineWidth = options.gap
    const startY = Math.floor(offY / ch) * ch
    for (let y = startY; y <= canvas.height + ch; y += ch) {
      target.beginPath()
      target.moveTo(0, y)
      target.lineTo(canvas.width, y)
      target.stroke()
    }
    for (let row = 0; row < rows; row += 1) {
      const shift = options.bond && row % 2 === 1 ? bondPx : 0
      for (let col = -1; col <= cols; col += 1) {
        const x = col * cw + shift + offX
        target.beginPath()
        target.moveTo(x, row * ch + offY)
        target.lineTo(x, (row + 1) * ch + offY)
        target.stroke()
      }
    }
  }

  if (needFilter) {
    ctx.save()
    ctx.filter = `saturate(${options.saturate}) brightness(${options.brightness}) contrast(${options.contrast})`
    ctx.drawImage(layer!, 0, 0)
    ctx.restore()
  }

  if (options.tint && options.tintStrength > 0) {
    /**
     * @why `color` 混合只换色相、保留明度，纹理还在；直接盖一层半透明色会把
     *      整面墙压成同一个色阶，砖缝、木纹全糊掉。overlay / multiply 留给
     *      "要有那种滤镜感"的人。
     */
    ctx.save()
    ctx.globalCompositeOperation = options.tintMode
    ctx.globalAlpha = options.tintStrength
    ctx.fillStyle = options.tint
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.restore()
  }

  if (options.mask !== 'none' && options.maskAmount > 0) {
    paintMask(ctx, canvas.width, canvas.height, options)
  }

  if (options.grain > 0) {
    const pattern = ctx.createPattern(grainOf(), 'repeat')
    if (pattern) {
      ctx.save()
      ctx.globalCompositeOperation = 'overlay'
      ctx.globalAlpha = Math.min(1, options.grain) * 0.6
      ctx.fillStyle = pattern
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.restore()
    }
  }

  if (options.vignette > 0) {
    const gradient = ctx.createRadialGradient(
      canvas.width / 2, canvas.height * 0.46, Math.min(canvas.width, canvas.height) * 0.16,
      canvas.width / 2, canvas.height * 0.5, Math.max(canvas.width, canvas.height) * 0.72,
    )
    gradient.addColorStop(0, 'rgba(0,0,0,0)')
    gradient.addColorStop(1, `rgba(0,0,0,${Math.min(0.94, options.vignette)})`)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }

  return { cols, rows, used: pools.length, missing }
}

/**
 * 放字用的暗区。
 * @why 和暗角分开：暗角是"四周压暗，中间本来就亮"，这里要的是"把中间压下去，
 *      让白字浮出来"。方向也不一样（横带/竖带/上下渐变），做封面时按标题位置挑。
 */
function paintMask(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: WallOptions,
): void {
  const amount = Math.min(0.95, options.maskAmount)
  const color = options.maskColor
  const solid = (a: number): string => withAlpha(color, a * amount)
  const clear = withAlpha(color, 0)

  if (options.mask === 'radial') {
    const gradient = ctx.createRadialGradient(
      width / 2, height / 2, Math.min(width, height) * 0.22,
      width / 2, height / 2, Math.max(width, height) * 0.72,
    )
    gradient.addColorStop(0, clear)
    gradient.addColorStop(1, solid(1))
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, width, height)
    return
  }

  if (options.mask === 'center') {
    // @constraint 中心压暗要留一点过渡（0.52 → 0.9），硬边会看出一个椭圆
    const gradient = ctx.createRadialGradient(
      width / 2, height * 0.5, Math.min(width, height) * 0.06,
      width / 2, height * 0.5, Math.min(width, height) * 0.52,
    )
    gradient.addColorStop(0, solid(1))
    gradient.addColorStop(0.55, solid(0.82))
    gradient.addColorStop(1, clear)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, width, height)
    return
  }

  if (options.mask === 'band-h' || options.mask === 'band-v') {
    const horizontal = options.mask === 'band-h'
    const gradient = horizontal
      ? ctx.createLinearGradient(0, 0, 0, height)
      : ctx.createLinearGradient(0, 0, width, 0)
    gradient.addColorStop(0, clear)
    gradient.addColorStop(0.28, solid(0.9))
    gradient.addColorStop(0.72, solid(0.9))
    gradient.addColorStop(1, clear)
    // @constraint 只铺中间 46%，否则整张图都被压平，等于只是调暗
    const padding = horizontal ? height * 0.27 : width * 0.27
    ctx.fillStyle = gradient
    if (horizontal) ctx.fillRect(0, padding, width, height - padding * 2)
    else ctx.fillRect(padding, 0, width - padding * 2, height)
    return
  }

  const gradient = ctx.createLinearGradient(0, 0, 0, height)
  if (options.mask === 'top') {
    gradient.addColorStop(0, solid(1))
    gradient.addColorStop(0.52, clear)
    gradient.addColorStop(1, clear)
  } else {
    gradient.addColorStop(0, clear)
    gradient.addColorStop(0.48, clear)
    gradient.addColorStop(1, solid(1))
  }
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, width, height)
}

/** 按长边和比例算实际像素尺寸 */
export function sizeOf(longEdge: number, ratio: WallRatio): { width: number; height: number } {
  if (ratio.w >= ratio.h) {
    return { width: longEdge, height: Math.round((longEdge * ratio.h) / ratio.w) }
  }
  return { width: Math.round((longEdge * ratio.w) / ratio.h), height: longEdge }
}

/** 参数序列化成一份"配方"，可以贴进网址或聊天窗口 */
export function encodeWall(options: WallOptions): string {
  const compact = {
    ...options,
    layers: options.layers.map((item) => [item.id, Math.round(item.weight)] as [string, number]),
  }
  return JSON.stringify(compact)
}

/**
 * 反序列化。
 * @why 不直接 `JSON.parse` 后当 WallOptions 用：分享链接可能来自旧版本，
 *      缺字段、多字段、数值越界都会让渲染出一个奇怪的画面。逐项对齐默认值，
 *      出错就整份丢掉，宁可回到默认参数。
 */
export function decodeWall(text: string): WallOptions | null {
  try {
    return decodeOptions(JSON.parse(text))
  } catch {
    return null
  }
}

/** decodeWall 的对象版：配方文件里已经 parse 过一遍，不用再 stringify 回去 */
export function decodeOptions(input: unknown): WallOptions | null {
  try {
    const raw = input as Record<string, unknown>
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    const next: WallOptions = { ...DEFAULT_WALL }
    const num = (key: keyof WallOptions, min: number, max: number): void => {
      const value = raw[key as string]
      if (typeof value === 'number' && Number.isFinite(value)) {
        next[key] = Math.max(min, Math.min(max, value)) as never
      }
    }
    const bool = (key: keyof WallOptions): void => {
      const value = raw[key as string]
      if (typeof value === 'boolean') next[key] = value as never
    }
    const str = (key: keyof WallOptions): void => {
      const value = raw[key as string]
      if (typeof value === 'string') next[key] = value as never
    }
    const nullableStr = (key: keyof WallOptions): void => {
      const value = raw[key as string]
      if (value === null) next[key] = null as never
      else if (typeof value === 'string') next[key] = value as never
    }

    num('width', 64, 8192)
    num('height', 64, 8192)
    num('cell', 3, 256)
    num('aspect', 0.2, 6)
    num('patch', 1, 12)
    num('jitter', 0, 1)
    num('wobble', 0, 1)
    num('holes', 0, 0.95)
    num('gap', 0, 10)
    num('gapAlpha', 0, 1)
    num('inset', 0, 0.45)
    num('bevel', 0, 1)
    num('bondShift', 0, 1)
    num('offsetX', -1, 1)
    num('offsetY', -1, 1)
    num('tintStrength', 0, 1)
    num('saturate', 0, 3)
    num('brightness', 0.3, 2)
    num('contrast', 0.3, 2.5)
    num('grain', 0, 1)
    num('maskAmount', 0, 0.95)
    num('vignette', 0, 0.95)
    num('seed', 0, 4294967295)
    bool('rotate')
    bool('mirror')
    bool('bond')
    nullableStr('bg')
    nullableStr('tint')
    str('gapColor')
    str('maskColor')

    const pattern = raw.pattern
    if (PATTERNS.some((item) => item.id === pattern)) next.pattern = pattern as WallPattern
    const mask = raw.mask
    if (MASKS.some((item) => item.id === mask)) next.mask = mask as WallMask
    if (raw.tintMode === 'color' || raw.tintMode === 'overlay' || raw.tintMode === 'multiply') {
      next.tintMode = raw.tintMode
    }

    const layers = raw.layers
    if (Array.isArray(layers)) {
      const parsed: WallLayer[] = []
      for (const item of layers) {
        if (Array.isArray(item) && typeof item[0] === 'string') {
          parsed.push({ id: item[0], weight: typeof item[1] === 'number' ? Math.max(0, Math.min(100, item[1])) : 50 })
        } else if (item && typeof item === 'object') {
          const record = item as Record<string, unknown>
          if (typeof record.id === 'string') {
            parsed.push({
              id: record.id,
              weight: typeof record.weight === 'number' ? Math.max(0, Math.min(100, record.weight)) : 50,
            })
          }
        }
      }
      if (parsed.length > 0) next.layers = parsed.slice(0, 24)
    }
    return next
  } catch {
    return null
  }
}

/* ------------------------------------------------------------ 配方文件 */

/** 配方文件的格式标记。别的工具读到 `format: "mc-wall"` 就知道这是背景墙配方 */
export const RECIPE_FORMAT = 'mc-wall'
export const RECIPE_VERSION = 1

export interface WallRecipeFile {
  format: typeof RECIPE_FORMAT
  version: number
  generator: string
  name: string
  note: string
  createdAt: string
  size: { width: number; height: number }
  /** 用到的纹理 id，纯给人看/给脚本预判，渲染只认 options.layers */
  textures: string[]
  options: WallOptions
}

/**
 * 打包成一份带元信息的配方文件。
 *
 * @why 存成 `.json` 而不是继续复制那串压缩 JSON：压缩版为了塞进网址把
 *      `layers` 压成了 `[id, 权重]` 的二元数组，人打开看到一坨数组根本
 *      判断不出这面墙用了什么；而且没有名字、没有画幅摘要，存十个文件之后
 *      就分不清谁是谁。文件版只在本地落盘，不受网址长度约束，可以宽松可读。
 */
export function toRecipeFile(
  options: WallOptions,
  meta: { name?: string; note?: string } = {},
): WallRecipeFile {
  return {
    format: RECIPE_FORMAT,
    version: RECIPE_VERSION,
    generator: 'MC 素材库 · 背景墙',
    name: meta.name?.trim() ?? '',
    note: meta.note?.trim() ?? '',
    createdAt: new Date().toISOString(),
    size: { width: options.width, height: options.height },
    textures: options.layers.map((item) => item.id),
    options,
  }
}

/** 落盘用的文本：2 空格缩进 + 结尾换行，git diff 和编辑器里都能读 */
export function recipeText(options: WallOptions, meta: { name?: string; note?: string } = {}): string {
  return `${JSON.stringify(toRecipeFile(options, meta), null, 2)}\n`
}

/** 文件名：尺寸 + 种子，同名配方不会互相覆盖，一眼能看出画幅 */
export function recipeFileName(options: WallOptions, name?: string): string {
  const slug = (name ?? '')
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
  const tail = `${options.width}x${options.height}-${options.seed}`
  return `mc-wall-${slug ? `${slug}-` : ''}${tail}.json`
}

export interface ParsedRecipe {
  name: string
  note: string
  options: WallOptions
}

/**
 * 读一份配方：三种都认。
 *
 * 1. 专用配方文件（带 `format` / `options`）
 * 2. 旧版复制出来的压缩 JSON（`layers` 是二元数组）
 * 3. 只写了参数的对象
 *
 * @constraint `format` 存在但不是 `mc-wall` 时必须拒绝——面板上还有一个
 *      「导出的图」和别的工具的 JSON，硬把别人的文件当配方读会得到一面
 *      莫名其妙的墙，比报错更让人困惑。
 */
export function parseRecipe(text: string): ParsedRecipe | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  let raw: unknown
  try {
    raw = JSON.parse(trimmed)
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  if (typeof record.format === 'string' && record.format !== RECIPE_FORMAT) return null

  const source = record.options && typeof record.options === 'object' ? record.options : record
  const options = decodeOptions(source)
  if (!options) return null
  return {
    name: typeof record.name === 'string' ? record.name : '',
    note: typeof record.note === 'string' ? record.note : '',
    options,
  }
}

