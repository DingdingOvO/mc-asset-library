/**
 * 结构投影图：正 / 侧 / 顶 / 等距四视图的轻量渲染与缓存。
 *
 * @why 结构页的网格要流畅，靠逐卡片跑 3D 管线（贴图加载 + 面装配 + 转台）
 *      是不可能的——那是一整条重管线。投影图是纯体素算法：每个方块
 *      只需要一个代表色，四种视图都是"沿轴找第一个实心"或"体素点画"，
 *      毫秒级出图；再配上 IndexedDB 缓存，首访渲染过一次的结构永远直接拿图。
 */

import type { BlockModelFile } from '@/lib/blockmodels'
import { textureSrc } from '@/lib/mc'

/** rasterize() 的返回：结构体素（palette + 紧凑索引） */
export interface RasterizedStructure {
  size: [number, number, number]
  palette: { name: string }[]
  data: Uint16Array
}

/* ------------------------------------------------------------------ *
 * 方块代表色
 * ------------------------------------------------------------------ */

const colorCache = new Map<string, Promise<[number, number, number] | null>>()
const imageCache = new Map<string, Promise<HTMLImageElement | null>>()

function loadImage(url: string): Promise<HTMLImageElement | null> {
  const hit = imageCache.get(url)
  if (hit) return hit
  const task = new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = url
  })
  imageCache.set(url, task)
  return task
}

/** 方块 id → 代表色：取它的第一个烘焙面贴图，缩到 1×1 求平均（透明像素不计） */
export function blockColor(
  version: string,
  blockId: string,
  models: BlockModelFile,
): Promise<[number, number, number] | null> {
  const key = `${version}|${blockId}`
  const hit = colorCache.get(key)
  if (hit) return hit
  const task = (async () => {
    const bare = blockId.includes(':') ? blockId.slice(blockId.indexOf(':') + 1) : blockId
    const faces = models.blocks[blockId] ?? models.blocks[bare] ?? []
    const firstFace = faces.find((face) => face.length > 20)
    if (!firstFace) return null
    const tex = models.textures[firstFace[20] ?? -1]
    if (!tex) return null
    const image = await loadImage(textureSrc(version, tex))
    if (!image) return null
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(image, 0, 0, 1, 1)
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
    if (!a) return null
    return [r!, g!, b!] as [number, number, number]
  })()
  colorCache.set(key, task)
  return task
}

/* ------------------------------------------------------------------ *
 * 四视图渲染
 * ------------------------------------------------------------------ */

export type ViewKind = 'front' | 'side' | 'top' | 'iso'

export interface ProjectionResult {
  front: HTMLCanvasElement
  side: HTMLCanvasElement
  top: HTMLCanvasElement
  iso: HTMLCanvasElement
  bounds: { min: [number, number, number]; max: [number, number, number] }
}

interface Voxel {
  x: number
  y: number
  z: number
  color: [number, number, number]
}

function shade(c: [number, number, number], k: number): string {
  return `rgb(${Math.min(255, Math.round(c[0] * k))} ${Math.min(255, Math.round(c[1] * k))} ${Math.min(255, Math.round(c[2] * k))})`
}

/**
 * 体素列表（带代表色，不带面数据）。先算内容包围盒：结构文件里
 * 有大片空气层，直接按 size 画会把小房子缩成角落一点。
 */
function voxelsOf(raster: RasterizedStructure, colors: Map<string, [number, number, number] | null>) {
  const [sx, sy, sz] = raster.size
  const stride = sx * sz
  let minX = Infinity, minY = Infinity, minZ = Infinity
  let maxX = -1, maxY = -1, maxZ = -1
  const out: Voxel[] = []
  for (let y = 0; y < sy; y++) {
    for (let z = 0; z < sz; z++) {
      for (let x = 0; x < sx; x++) {
        const state = raster.data[y * stride + z * sx + x]
        if (!state) continue
        const name = raster.palette[state]?.name ?? ''
        if (!name || name === 'minecraft:air') continue
        const bare = name.includes(':') ? name.slice(name.indexOf(':') + 1) : name
        const color = colors.get(name) ?? colors.get(bare)
        if (!color) continue
        out.push({ x, y, z, color })
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (z < minZ) minZ = z
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
        if (z > maxZ) maxZ = z
      }
    }
  }
  if (minX === Infinity) {
    return { voxels: out, min: [0, 0, 0] as [number, number, number], max: [1, 1, 1] as [number, number, number] }
  }
  return {
    voxels: out,
    min: [minX, minY, minZ] as [number, number, number],
    max: [maxX + 1, maxY + 1, maxZ + 1] as [number, number, number],
  }
}

/** 正视图（沿 -Z 看）：每 (x,y) 取 z 最小的实心方块 */
function renderFront(voxels: Voxel[], min: [number, number, number], max: [number, number, number], scale: number) {
  const w = max[0] - min[0]
  const h = max[1] - min[1]
  const first = new Map<number, Voxel>()
  for (const v of voxels) {
    const key = (v.y - min[1]) * w + (v.x - min[0])
    const prev = first.get(key)
    if (!prev || v.z < prev.z) first.set(key, v)
  }
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, w * scale)
  canvas.height = Math.max(1, h * scale)
  const ctx = canvas.getContext('2d')!
  for (const [key, v] of first) {
    const x = (key % w) * scale
    const y = Math.floor(key / w) * scale
    // 底色 + 按 z 深度微调明暗（越远越暗一点，挤出层次）
    const depthK = 1 - 0.18 * (v.z - min[2]) / Math.max(1, max[2] - min[2])
    ctx.fillStyle = shade(v.color, depthK)
    ctx.fillRect(x, y, scale, scale)
  }
  return canvas
}

/** 侧视图（沿 -X 看）：每 (z,y) 取 x 最小的实心方块 */
function renderSide(voxels: Voxel[], min: [number, number, number], max: [number, number, number], scale: number) {
  const d = max[2] - min[2]
  const h = max[1] - min[1]
  const first = new Map<number, Voxel>()
  for (const v of voxels) {
    const key = (v.y - min[1]) * d + (v.z - min[2])
    const prev = first.get(key)
    if (!prev || v.x < prev.x) first.set(key, v)
  }
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, d * scale)
  canvas.height = Math.max(1, h * scale)
  const ctx = canvas.getContext('2d')!
  for (const [key, v] of first) {
    const z = (key % d) * scale
    const y = Math.floor(key / d) * scale
    const depthK = 1 - 0.18 * (v.x - min[0]) / Math.max(1, max[0] - min[0])
    ctx.fillStyle = shade(v.color, depthK)
    ctx.fillRect(z, y, scale, scale)
  }
  return canvas
}

/** 顶视图（从上往下）：每 (x,z) 取 y 最大的实心方块 */
function renderTop(voxels: Voxel[], min: [number, number, number], max: [number, number, number], scale: number) {
  const w = max[0] - min[0]
  const d = max[2] - min[2]
  const first = new Map<number, Voxel>()
  for (const v of voxels) {
    const key = (v.z - min[2]) * w + (v.x - min[0])
    const prev = first.get(key)
    if (!prev || v.y > prev.y) first.set(key, v)
  }
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, w * scale)
  canvas.height = Math.max(1, d * scale)
  const ctx = canvas.getContext('2d')!
  for (const [key, v] of first) {
    const x = (key % w) * scale
    const z = Math.floor(key / w) * scale
    const heightK = 1 + 0.25 * (v.y - min[1]) / Math.max(1, max[1] - min[1])
    ctx.fillStyle = shade(v.color, heightK)
    ctx.fillRect(x, z, scale, scale)
  }
  return canvas
}

/**
 * 等距图：体素画法。每个体素画一颗小立方（顶亮 / 左中 / 右暗），
 * 按 (x+z) 升序、y 降序绘制——后面的自然被前面的盖住，不需要真 3D。
 * @constraint 体素全画不做剔除也可以：体素数 ≤ 数万，fillRect 足够快；
 *      排序键 (x+z)*大数+y 让同一列的从高到低落笔。
 */
function renderIso(voxels: Voxel[], min: [number, number, number], max: [number, number, number], targetW: number) {
  const w = max[0] - min[0]
  const d = max[2] - min[2]
  const h = max[1] - min[1]
  // 等距单元：宽 2u 高 u（2:1）。u 取 1 时整图宽 (w+d)，再放大到 targetW
  const unit = Math.max(1, Math.floor(targetW / (w + d)))
  const cw = (w + d) * unit
  const ch = (w + d) * unit / 2 + h * unit
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, cw)
  canvas.height = Math.max(1, ch)
  const ctx = canvas.getContext('2d')!
  const sorted = [...voxels].sort((a, b) => (a.x - min[0] + a.z - min[2] - (b.x - min[0] - b.z - min[2])) || (b.y - a.y))
  const ox = d * unit // 左上角起：x+z 增加向右下
  for (const v of sorted) {
    const lx = v.x - min[0]
    const lz = v.z - min[2]
    const ly = max[1] - 1 - v.y
    const sx = (ox + (lx - lz) * unit) | 0
    const sy = ((lx + lz) * unit) / 2 + ly * unit
    const u = Math.max(1, unit - 1)
    const half = Math.max(1, Math.floor(unit / 2))
    // 顶面（菱形）
    ctx.fillStyle = shade(v.color, 1.18)
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(sx + u, sy + half)
    ctx.lineTo(sx, sy + unit)
    ctx.lineTo(sx - u, sy + half)
    ctx.closePath()
    ctx.fill()
    // 左面
    ctx.fillStyle = shade(v.color, 0.92)
    ctx.beginPath()
    ctx.moveTo(sx - u, sy + half)
    ctx.lineTo(sx, sy + unit)
    ctx.lineTo(sx, sy + unit + u)
    ctx.lineTo(sx - u, sy + half + u)
    ctx.closePath()
    ctx.fill()
    // 右面
    ctx.fillStyle = shade(v.color, 0.7)
    ctx.beginPath()
    ctx.moveTo(sx + u, sy + half)
    ctx.lineTo(sx, sy + unit)
    ctx.lineTo(sx, sy + unit + u)
    ctx.lineTo(sx + u, sy + half + u)
    ctx.closePath()
    ctx.fill()
  }
  return canvas
}

/** 一并算结构用到的方块 id（供颜色/几何预载） */
export function structureBlockIds(raster: RasterizedStructure): string[] {
  const ids = new Set<string>()
  for (let i = 0; i < raster.data.length; i++) {
    const state = raster.data[i]
    if (!state) continue
    const name = raster.palette[state]?.name
    if (name && name !== 'minecraft:air') ids.add(name)
  }
  return [...ids]
}

/**
 * 渲染一个结构的四视图（正 / 侧 / 顶 / 等距）。
 * @param isoWidth 等距图宽（网格缩略 ~96，详情可放大重渲）
 */
export function renderProjections(
  raster: RasterizedStructure,
  colors: Map<string, [number, number, number] | null>,
  isoWidth = 96,
): ProjectionResult {
  const { voxels, min, max } = voxelsOf(raster, colors)
  const spanX = max[0] - min[0]
  const spanY = max[1] - min[1]
  const spanZ = max[2] - min[2]
  // 正/侧/顶的像素格：长边 72px 封顶（网格缩略够用，详情可再放大重渲）
  const scale = Math.max(1, Math.min(4, Math.floor(72 / Math.max(spanX, spanY, spanZ))))
  return {
    front: renderFront(voxels, min, max, scale),
    side: renderSide(voxels, min, max, scale),
    top: renderTop(voxels, min, max, scale),
    iso: renderIso(voxels, min, max, isoWidth),
    bounds: { min, max },
  }
}

/* ------------------------------------------------------------------ *
 * IndexedDB 缓存（网格缩略用：等距图 blob）
 * ------------------------------------------------------------------ */

const DB_NAME = 'mc-views'
const STORE = 'thumbs'
let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

/** 存缩略（等距图转 dataURL——体积小，1511 条也就几 MB） */
export async function cacheThumb(version: string, path: string, canvas: HTMLCanvasElement): Promise<void> {
  const db = await openDb()
  if (!db) return
  try {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(canvas.toDataURL('image/png'), `${version}|${path}`)
  } catch {
    // 私隐模式等存储失败：直接跳过，每次现渲也不算贵
  }
}

export async function readThumb(version: string, path: string): Promise<string | null> {
  const db = await openDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE).objectStore(STORE).get(`${version}|${path}`)
      req.onsuccess = () => resolve((req.result as string) ?? null)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}
