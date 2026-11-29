/**
 * 生成「背景墙能用的方块」清单。
 *
 * @why 背景墙是拿方块纹理铺满整面墙，所以能用的前提是「完整立方体 + 整张纹理不透明」。
 *      楼梯只有半格、台阶缺一半、玻璃和树叶透光，铺上去就是一片空洞。这份清单
 *      从客户端 jar 里的 blockstates + models 推出来，而不是手写——手写一份必然
 *      漏方块，而且每升级一个版本就得重新对一遍。
 *
 * 用法：
 *   node scripts/wall-blocks.mjs <解包目录> [输出路径]
 * 解包目录里要有：
 *   blockstates/*.json、models/block/*.json、textures/block/*.png、items.json
 * （都能用 unzip client.jar 直接解出来）
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import { inflateSync } from 'node:zlib'

const SRC = process.argv[2]
const OUT = process.argv[3] ?? 'src/data/wall-blocks.json'
if (!SRC) {
  console.error('用法：node scripts/wall-blocks.mjs <解包目录> [输出路径]')
  process.exit(1)
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const stripNs = (id) => id.replace(/^minecraft:/, '')

/* ------------------------------------------------------------ 模型解析 */

const modelCache = new Map()

/**
 * 把模型沿 parent 链展开，合并出最终的 elements 与 textures。
 * @why 1.13 之后几乎所有方块模型都是「子模型只写差异、父模型定义几何」，
 *      只看 blockstates 引用的那个文件，elements 是空的。
 */
function resolveModel(name) {
  if (modelCache.has(name)) return modelCache.get(name)
  const clean = stripNs(name).replace(/^block\//, '')
  modelCache.set(name, null) // 防环
  const path = join(SRC, 'models/block', `${clean}.json`)
  if (!existsSync(path)) {
    modelCache.set(name, null)
    return null
  }
  const raw = readJson(path)
  let elements = raw.elements ?? null
  let textures = { ...(raw.textures ?? {}) }
  if (raw.parent) {
    const parent = resolveModel(String(raw.parent).replace(/^minecraft:block\//, '').replace(/^block\//, ''))
    if (parent) {
      if (!elements) elements = parent.elements
      textures = { ...parent.textures, ...textures }
      var parentGeometry = parent.geometry
    }
  }
  const result = {
    elements,
    textures,
    // 几何属性：父链上有 rotation 就说明这个模型不是正着摆的
    geometry: Boolean(raw.elements) || parentGeometry === true,
  }
  modelCache.set(name, result)
  return result
}

/** 6 个面齐全、且正好占满 0~16 的一格 */
function isFullCube(elements) {
  if (!Array.isArray(elements) || elements.length !== 1) return false
  const el = elements[0]
  if (!el || el.rotation) return false
  const from = el.from
  const to = el.to
  if (!Array.isArray(from) || !Array.isArray(to)) return false
  if (from.some((v) => v !== 0)) return false
  if (to.some((v) => v !== 16)) return false
  const faces = el.faces ?? {}
  return ['north', 'south', 'east', 'west', 'up', 'down'].every((side) => Boolean(faces[side]))
}

/** 把 `#side` 这类变量一路解到真正的纹理名 */
function resolveTexture(textures, value) {
  let current = value
  for (let i = 0; i < 8 && typeof current === 'string' && current.startsWith('#'); i += 1) {
    current = textures[current.slice(1)]
  }
  if (typeof current !== 'string' || current.startsWith('#')) return null
  return stripNs(current)
}

/* --------------------------------------------------------- PNG 透明度 */

const alphaCache = new Map()

/**
 * 纹理是否完全不透明。
 * @why 「完整方块」只看几何不够：玻璃、树叶、铁栏杆的纹理本身带透明像素，
 *      铺满一面墙会露出底下的画布。这里直接读 PNG 的 alpha 通道判断。
 */
function isOpaque(texture) {
  if (alphaCache.has(texture)) return alphaCache.get(texture)
  const path = join(SRC, 'textures', `${texture}.png`)
  if (!existsSync(path)) {
    alphaCache.set(texture, false)
    return false
  }
  let opaque = false
  try {
    opaque = pngIsOpaque(readFileSync(path))
  } catch {
    opaque = false
  }
  alphaCache.set(texture, opaque)
  return opaque
}

/** 只支持 PNG 的最小解析：读 IHDR + IDAT，解出 alpha 通道 */
function pngIsOpaque(buf) {
  let pos = 8
  let width = 0
  let height = 0
  let bitDepth = 8
  let colorType = 6
  let interlace = 0
  let trns = false
  const idat = []
  while (pos < buf.length) {
    const length = buf.readUInt32BE(pos)
    const type = buf.toString('ascii', pos + 4, pos + 8)
    const data = buf.subarray(pos + 8, pos + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
      interlace = data[12]
    } else if (type === 'tRNS') {
      trns = true
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') break
    pos += 12 + length
  }
  /**
   * @constraint 带 tRNS 的一律判为「有透明」。
   *      树叶、草方块顶面这些在 26.x 里是调色板 PNG（colorType 3）+ tRNS 指定
   *      透明索引，只按 colorType 放行会把树叶当成整块铺上墙。
   */
  if (trns) return false
  if (bitDepth !== 8 || interlace !== 0) return true
  if (colorType === 2) return true
  if (colorType === 0 || colorType === 3) return true
  if (colorType !== 6 && colorType !== 4) return true

  const channels = colorType === 6 ? 4 : 2
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * channels
  let prev = new Uint8Array(stride)
  let offset = 0
  for (let y = 0; y < height; y += 1) {
    const filter = raw[offset]
    offset += 1
    const line = Uint8Array.from(raw.subarray(offset, offset + stride))
    offset += stride
    unfilter(line, prev, filter, channels)
    for (let x = 0; x < width; x += 1) {
      if (line[x * channels + channels - 1] !== 255) return false
    }
    prev = line
  }
  return true
}

function unfilter(line, prev, filter, bpp) {
  for (let i = 0; i < line.length; i += 1) {
    const a = i >= bpp ? line[i - bpp] : 0
    const b = prev[i]
    const c = i >= bpp ? prev[i - bpp] : 0
    if (filter === 1) line[i] = (line[i] + a) & 0xff
    else if (filter === 2) line[i] = (line[i] + b) & 0xff
    else if (filter === 3) line[i] = (line[i] + ((a + b) >> 1)) & 0xff
    else if (filter === 4) {
      const p = a + b - c
      const pa = Math.abs(p - a)
      const pb = Math.abs(p - b)
      const pc = Math.abs(p - c)
      line[i] = (line[i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff
    }
  }
}

/* ------------------------------------------------------------ 分组 */

/**
 * 分组规则：从最具体往最泛排。
 * @why 只按 id 前缀分会出现「white_concrete 进白色、white_wool 也进白色」这种
 *      按颜色切的结果，用户找「羊毛」时得翻十六个颜色。这里先按材质切，
 *      颜色留到搜索里解决。
 */
const GROUPS = [
  ['wool', '羊毛', /(_wool|^wool)/],
  ['concrete', '混凝土', /_concrete$/],
  ['terracotta', '陶瓦', /(_terracotta|^terracotta)/],
  ['wood', '木', /(_planks|_log|_wood|_stem|_hyphae|_mosaic|^bamboo_block|_bamboo_block)/],
  ['brick', '砖石', /(brick|_tiles$|sandstone|quartz|prismarine|purpur|_mud|_tuff)/],
  ['metal', '金属', /(_block$|raw_|ancient_debris|lodestone|amethyst)/],
  ['nether', '下界末地', /^(nether|end_|crimson|warped|soul_|magma|glowstone|shroomlight|blackstone|basalt)/],
  ['stone', '石', /(stone|deepslate|andesite|diorite|granite|calcite|dripstone|sulfur|cinnabar|obsidian|bedrock|gravel|dirt|sand|clay|snow|ice|moss|sculk)/],
]

function groupOf(id) {
  for (const [key, , pattern] of GROUPS) {
    if (pattern.test(id)) return key
  }
  return 'misc'
}

const LABELS = Object.fromEntries([...GROUPS.map(([key, label]) => [key, label]), ['misc', '杂项']])
/** 界面上的族顺序：常用的在前 */
const ORDER = ['stone', 'brick', 'wood', 'metal', 'concrete', 'terracotta', 'wool', 'nether', 'misc']

/* ------------------------------------------------------------ 主流程 */

const items = readJson(join(SRC, 'items.json'))
const nameById = new Map()
for (const item of items.items ?? []) {
  if (item?.id && item?.n) nameById.set(stripNs(item.id), item.n)
}

/** 纯技术方块：不是给玩家摆的，列表里出现只会干扰 */
const SKIP =
  /^(air|void_air|cave_air|water|flowing_water|lava|flowing_lava|fire|soul_fire|moving_piston|piston_head|bubble_column|light|barrier|structure_void|nether_portal|end_portal|end_gateway|frosted_ice|reinforced_deepslate|infested_.*)$/

const DEBUG = new Set((process.env.DEBUG_BLOCKS ?? '').split(',').filter(Boolean))
const reason = (id, why) => {
  if (DEBUG.has(id)) console.log(`  ${id}: ${why}`)
}

const statesDir = join(SRC, 'blockstates')
const blocks = []
const seen = new Set()

for (const file of readdirSync(statesDir)) {
  if (!file.endsWith('.json')) continue
  const id = basename(file, '.json')
  if (SKIP.test(id)) continue
  const state = readJson(join(statesDir, file))

  const models = []
  if (state.variants) {
    for (const value of Object.values(state.variants)) {
      const list = Array.isArray(value) ? value : [value]
      for (const entry of list) if (entry?.model) models.push(entry.model)
    }
  }
  if (state.multipart) {
    for (const part of state.multipart) {
      const apply = Array.isArray(part.apply) ? part.apply : [part.apply]
      for (const entry of apply) if (entry?.model) models.push(entry.model)
    }
  }
  if (models.length === 0) {
    reason(id, '没有方块状态模型')
    continue
  }

  let sideTexture = null
  let ok = true
  for (const modelName of models) {
    const model = resolveModel(modelName)
    if (!model) {
      reason(id, `模型缺失 ${modelName}`)
      ok = false
      break
    }
    if (!isFullCube(model.elements)) {
      reason(id, `不是整格 ${modelName}`)
      ok = false
      break
    }
    // 侧面朝北的那张就是铺墙看到的样子
    const face = model.elements[0].faces.north
    const tex = resolveTexture(model.textures, face?.texture)
    if (!tex || !tex.startsWith('block/')) {
      reason(id, `纹理解析失败 ${face?.texture}`)
      ok = false
      break
    }
    if (!sideTexture) sideTexture = tex
  }
  if (!ok || !sideTexture) continue
  if (seen.has(sideTexture)) {
    reason(id, `纹理与前面的方块重复 ${sideTexture}`)
    continue
  }
  if (!isOpaque(sideTexture)) {
    reason(id, `纹理有透明像素 ${sideTexture}`)
    continue
  }

  const zh = nameById.get(id)
  if (!zh) {
    reason(id, 'items.json 里没有中文名')
    continue
  }

  seen.add(sideTexture)
  blocks.push({ id, zh, g: groupOf(id), tex: sideTexture })
}

blocks.sort((a, b) => {
  const ga = ORDER.indexOf(a.g)
  const gb = ORDER.indexOf(b.g)
  return ga === gb ? a.zh.localeCompare(b.zh, 'zh') : ga - gb
})

const groups = ORDER.filter((key) => blocks.some((block) => block.g === key)).map((key) => ({
  id: key,
  zh: LABELS[key],
  count: blocks.filter((block) => block.g === key).length,
}))

writeFileSync(OUT, `${JSON.stringify({ groups, blocks }, null, 0)}\n`)
console.log(`完整方块 ${blocks.length} 个，${groups.length} 族`)
for (const group of groups) console.log(`  ${group.zh}: ${group.count}`)
