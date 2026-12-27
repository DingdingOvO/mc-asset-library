/**
 * 模型（方块 / 生物 / 粒子）的导出目标。
 *
 * @why 这部分逻辑原本整个住在 ExportPanel 组件里：取景框规划、逐帧渲染、
 *      3D 打包、视频编码全塞在一个 591 行的组件中，所以「导出」能力和页面的
 *      UI 状态绑死，别的页面想复用只能复制。抽到这里之后，组件只做两件事：
 *      把用户选好的参数收成一个 ModelSubject，把注册表给的按钮画出来。
 *
 * @constraint 逐帧渲染而不是录屏：录屏受实际帧率影响，机器一卡视频就抖；
 *      逐帧渲染保证每一帧的动画时间戳精确等于 i / fps。
 */
import type { Box, DisplayTransform, Face3D, FrameBounds } from '../scene'
import { drawScene, emptyCameraBox, frameAroundPivot, measureFaces, pixelScale, prepareFaces } from '../scene'
import { flatSource, paintFlat, prepareFlat } from '../flatIcon'
import { glintMask, paintGlint } from '../glint'
import {
  asSeparateGltf,
  boundsOf,
  buildGltf,
  packGlb,
  worldGroups,
  type GeoGroup,
  type GltfAnimation,
  type GltfNode,
} from '../gltf'
import { buildObj, buildStl, textureFile } from '../obj'
import { makeZip, type ZipEntry } from '../zip'
import { MC_BASE, textureSrc } from '../mc'
import {
  captureApng,
  captureGif,
  captureMp4,
  capturePng,
  captureSequence,
  captureWebp,
  fetchBytes,
  formatMeta,
  supportsMp4,
  type Backdrop,
  type CaptureFormat,
  type CaptureOptions,
} from '../capture'

export type SolidFormat = 'glb' | 'gltf' | 'obj' | 'stl'

/** 导出分辨率：正方形、偶数边长，H.264 与 GIF 都能直接用 */
export const MODEL_SIZES = [480, 640, 800] as const
export const MODEL_RATES = [12, 24, 30] as const
export const MODEL_DURATIONS = [3, 5, 8] as const

const SUPERSAMPLE = 2
/** 采样多少个时刻来定取景框。太少会漏掉动作的最大张开度，腿会顶出画布 */
const PLAN_SAMPLES = 24

export interface ModelSubject {
  kind: 'model'
  id: string
  version: string
  /** 某一时刻的面数据；t 单位是秒 */
  facesAt: (t: number) => Face3D[]
  /** 3D 导出的节点树（t 秒时刻）。null 表示没有可导出的几何 */
  nodesAt: ((t: number) => GltfNode[]) | null
  /** 有骨骼动作时才给：按导出时长采样成 glTF 动画 */
  sampleAnim: ((duration: number, fps: number, stretch: number) => GltfAnimation) | null
  textures: string[]
  sources: { label: string; path: string }[]

  rotX: number
  rotY: number
  zoom: number
  /** 画面平移（短边比例），与预览共用同一份构图 */
  panX?: number
  panY?: number
  /**
   * 附魔光效：导出的每一帧（图片/视频/动图）都带流动紫光。
   * @why 时间轴参数与预览同源（paintGlint 内部用 t 驱动双周期偏移），
   *      视频从头到尾光带连续滚过，循环首尾相位对齐。
   */
  glint?: boolean
  light: number
  motionBlur: number
  outline: number
  fit: 'block' | 'auto'
  display: DisplayTransform | null
  /** 平面物品：走 ITEMS_FLAT 那组光，正面满亮（见 itemShade） */
  flat?: boolean
  pivot?: [number, number, number]
  shadow: number
  /** 内容本身是否在动。false 时才做转台 */
  animated: boolean
  /**
   * 是否允许转台。平面物品传 false。
   * @why 它们是"物品栏图标"，只有 1 像素厚：转到 45° 就窄成一条，转到 90°
   *      完全消失。预览里已经关掉了拖动旋转，导出却还在转一圈，用户导出的
   *      PNG 里就是一张侧过来的纸——和屏幕上看到的完全不是一回事。
   */
  spin?: boolean
  animKind: 'entity' | 'texture' | 'spin'
  /** 内容自身的循环周期（秒），用于让首尾帧对齐 */
  cycle: number | null

  /** 输出参数 */
  size: number
  fps: number
  duration: number
  backdrop: Backdrop
  solid: SolidFormat
  withAnim: boolean
  onProgress?: (ratio: number) => void
}

interface Plan {
  frame: FrameBounds
  shadowBox: Box
}

/**
 * 时间轴拉伸系数。
 * @constraint 上限 1.5：为了凑整数周期把一个 3 秒片段拉到 4.5 秒，动作会慢成
 *      慢动作，反而更怪。宁可留一点相位不齐——1 帧的接缝比整体慢下来好忍。
 */
export function stretchOf(subject: ModelSubject): number {
  const { cycle, duration } = subject
  if (!cycle || cycle <= 0) return 1
  const cycles = Math.max(1, Math.round(duration / cycle))
  return Math.min(1.5, (cycles * cycle) / duration)
}

/** 转台：整个 duration 正好转一圈，首尾角度相同才能无缝循环 */
function spinAt(subject: ModelSubject, t: number): number {
  if (subject.animated || subject.spin === false) return subject.rotY
  return subject.rotY + (t / subject.duration) * 360
}

/**
 * 把整段动画的包围盒并集算成一个固定取景框。
 * @why 不锁的话相机跟着模型的动作走：抬腿时画布缩小、落脚时放大，
 *      60fps 下就是持续呼吸；转台时更是每个角度都在横向漂移。
 */
function planFrames(subject: ModelSubject): Plan | null {
  const stretch = stretchOf(subject)
  const cam = emptyCameraBox()
  for (let i = 0; i < PLAN_SAMPLES; i += 1) {
    const t = (subject.duration * i) / PLAN_SAMPLES
    measureFaces(
      subject.facesAt(t * stretch),
      { rotX: subject.rotX, rotY: spinAt(subject, t), display: subject.display, pivot: subject.pivot },
      cam,
    )
  }
  /**
   * @constraint 取景必须和屏幕预览同一套规则（枢轴居中 + display 位移补偿）。
   *      预览用 frameAroundPivot、导出用 frameFromBox 的话，非对称模型
   *      （楼梯、门、带位移的方块）在导出的视频里会偏几十像素——用户按
   *      "所见即所得"调好机位，出来却是另一个构图。
   */
  const shift = subject.display?.translation
  const frame = frameAroundPivot(cam, shift ? [shift[0]! / 16, shift[1]! / 16] : undefined)
  if (!frame) return null
  const k = pixelScale(subject.size, subject.fit, frame.span)
  const half = subject.size / 2
  return {
    frame,
    shadowBox: {
      x0: half + (cam.minX - frame.cx) * k,
      x1: half + (cam.maxX - frame.cx) * k,
      y0: half - (cam.maxY - frame.cy) * k,
      y1: half - (cam.minY - frame.cy) * k,
    },
  }
}

function draw(subject: ModelSubject, ctx: CanvasRenderingContext2D, t: number, plan: Plan | null): void {
  const stretch = stretchOf(subject)
  const faces = subject.facesAt(t * stretch)
  /**
   * @constraint 平面物品导出同一张 2D 图标，和详情页共用 `paintFlat`。
   *      走 3D 会导出一张"俯 10° 的薄板"：正方形被压成 16:15，边缘多出
   *      一条深色侧边——用户按"所见即所得"调好机位，导出的图和屏幕上
   *      不是一回事。清屏与背景由 capture 层统一负责，这里只管画图标。
   */
  if (subject.flat) {
    const url = flatSource(faces, subject.version)
    if (url && paintFlat(ctx, url, subject.size, subject.size, subject.zoom, subject.panX ?? 0, subject.panY ?? 0)) {
      /**
       * 平面物品的附魔光效：画完图标后叠 glint（遮罩 = 再画一遍图标）。
       * @constraint 用 drawScene 的返回盒不可行——flat 路径不走 drawScene，
       *       盒子按 paintFlat 的占位规则自算（与详情页同一套数）。
       */
      if (subject.glint) {
        const maskCtx = glintMask(subject.size, subject.size)
        if (maskCtx) paintFlat(maskCtx, url, subject.size, subject.size, subject.zoom, subject.panX ?? 0, subject.panY ?? 0)
        paintGlint(
          ctx,
          { x0: 0, y0: 0, x1: subject.size, y1: subject.size },
          subject.version,
          t,
          maskCtx?.canvas ?? null,
        )
      }
      return
    }
  }
  const box = drawScene(ctx, {
    faces,
    size: subject.size,
    rotX: subject.rotX,
    rotY: spinAt(subject, t),
    zoom: subject.zoom,
    panX: subject.panX ?? 0,
    panY: subject.panY ?? 0,
    light: subject.light,
    motionBlur: subject.motionBlur,
    outline: subject.outline,
    fit: subject.fit,
    display: subject.display,
    shading: subject.flat ? 'flat' : 'block',
    pivot: subject.pivot,
    version: subject.version,
    supersample: SUPERSAMPLE,
    shadow: subject.shadow,
    clear: false,
    // 首帧清掉拖尾历史，否则上次预览的残影会进入第一帧
    resetTrail: t === 0,
    frame: plan?.frame ?? null,
    /**
     * 阴影盒跟着平移走。plan 是按「居中」算的，平移不挪影子的话
     * 模型走了、影子留在原地，一眼假。
     */
    shadowBox: plan?.shadowBox
      ? {
          x0: plan.shadowBox.x0 + (subject.panX ?? 0) * subject.size,
          x1: plan.shadowBox.x1 + (subject.panX ?? 0) * subject.size,
          y0: plan.shadowBox.y0 + (subject.panY ?? 0) * subject.size,
          y1: plan.shadowBox.y1 + (subject.panY ?? 0) * subject.size,
        }
      : undefined,
  })
  // 立体模型的附魔光效：t 连续传入，整段视频光带从头滚到尾
  if (subject.glint) paintGlint(ctx, box, subject.version, t, 'self')
}

function captureOptions(subject: ModelSubject, plan: Plan | null): CaptureOptions {
  return {
    width: subject.size,
    height: subject.size,
    duration: subject.duration,
    fps: subject.fps,
    backdrop: subject.backdrop,
    draw: (ctx, t) => draw(subject, ctx, t, plan),
    onProgress: subject.onProgress,
  }
}

/** 贴图按需加载一次，3D 与打包共用 */
async function collectPngs(version: string, texes: Iterable<string>): Promise<Map<string, Uint8Array>> {
  const pngs = new Map<string, Uint8Array>()
  for (const tex of new Set(texes)) {
    const bytes = await fetchBytes(textureSrc(version, tex))
    if (bytes) pngs.set(tex, bytes)
  }
  return pngs
}

/**
 * 节点树 + 根节点平移。
 * @why 导出的模型要站在原点、脚底贴 y=0：MC 的实体原点在脚底中心，方块原点
 *      在西北下角，直接导出的话方块有一半在地下、实体偏一边。
 */
function solidScene(subject: ModelSubject) {
  const nodes = subject.nodesAt ? subject.nodesAt(0) : []
  if (nodes.length === 0) return null
  const box = boundsOf(nodes)
  if (!Number.isFinite(box.min[0])) return null
  const rootTranslation: [number, number, number] = [
    -(box.min[0] + box.max[0]) / 2,
    -box.min[1],
    -(box.min[2] + box.max[2]) / 2,
  ]
  return { nodes, rootTranslation }
}

/** 摊平之后再把根节点的平移补回去 */
function shift(groups: GeoGroup[], offset: [number, number, number]): GeoGroup[] {
  return groups.map((group) => {
    const positions = group.positions.slice()
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] = positions[i]! + offset[0]
      positions[i + 1] = positions[i + 1]! + offset[1]
      positions[i + 2] = positions[i + 2]! + offset[2]
    }
    return { ...group, positions }
  })
}

const enc = new TextEncoder()

export async function exportSolid(subject: ModelSubject): Promise<Blob | null> {
  const scene = solidScene(subject)
  if (!scene) throw new Error('这个模型没有可导出的几何')

  const texes = new Set<string>()
  for (const node of scene.nodes) for (const group of node.groups) texes.add(group.tex)
  const pngs = await collectPngs(subject.version, texes)

  const canAnimate = Boolean(subject.sampleAnim) && (subject.solid === 'glb' || subject.solid === 'gltf')
  const animation =
    subject.sampleAnim && subject.withAnim && canAnimate
      ? subject.sampleAnim(subject.duration, subject.fps, stretchOf(subject))
      : null

  if (subject.solid === 'glb' || subject.solid === 'gltf') {
    const built = buildGltf(scene.nodes, pngs, { animation, rootTranslation: scene.rootTranslation })
    if (subject.solid === 'glb') {
      return new Blob([packGlb(built) as unknown as BlobPart], { type: 'model/gltf-binary' })
    }
    const separate = asSeparateGltf(built)
    return makeZip([
      { name: 'model.gltf', data: enc.encode(JSON.stringify(separate.json, null, 2)) },
      { name: 'model.bin', data: separate.bin },
    ])
  }

  // OBJ / STL 是摊平的世界几何，先把根节点平移补偿上
  const groups = shift(worldGroups(scene.nodes), scene.rootTranslation)
  if (groups.length === 0) throw new Error('这个模型没有可导出的几何')

  if (subject.solid === 'obj') {
    const obj = buildObj(groups, subject.id)
    const entries: ZipEntry[] = [
      { name: 'model.obj', data: enc.encode(obj.obj) },
      { name: 'model.mtl', data: enc.encode(obj.mtl) },
    ]
    for (const item of obj.textures) {
      const bytes = pngs.get(item.tex)
      if (bytes) entries.push({ name: item.name, data: bytes })
    }
    return makeZip(entries)
  }

  return new Blob([buildStl(groups, subject.id) as unknown as BlobPart], { type: 'model/stl' })
}

/** 平面物品的贴图必须在第一帧之前解码完，否则整段视频/静帧都是空白 */
async function warmFlat(subject: ModelSubject): Promise<void> {
  if (!subject.flat) return
  const url = flatSource(subject.facesAt(0), subject.version)
  if (url) await prepareFlat(url)
}

export async function exportAnimation(subject: ModelSubject, format: CaptureFormat): Promise<Blob | null> {
  // @constraint 导出可能发生在预览之前（直接点导出），纹理没解码就会整段视频是灰模
  await prepareFaces(subject.version, subject.facesAt(0))
  await warmFlat(subject)
  const options = captureOptions(subject, planFrames(subject))
  if (format === 'mp4') return captureMp4(options)
  if (format === 'webp') return captureWebp(options)
  if (format === 'apng') return captureApng(options)
  if (format === 'gif') return captureGif(options)
  return captureSequence(options)
}

export async function exportStill(subject: ModelSubject): Promise<Blob | null> {
  await prepareFaces(subject.version, subject.facesAt(0))
  await warmFlat(subject)
  return capturePng(captureOptions(subject, planFrames(subject)), 0.6)
}

export async function exportTextures(subject: ModelSubject): Promise<Blob | null> {
  if (subject.textures.length <= 1) {
    const bytes = await fetchBytes(textureSrc(subject.version, subject.textures[0] ?? ''))
    if (!bytes) throw new Error('贴图获取失败')
    return new Blob([bytes as unknown as BlobPart], { type: 'image/png' })
  }
  const entries: ZipEntry[] = []
  for (const tex of subject.textures) {
    const bytes = await fetchBytes(textureSrc(subject.version, tex))
    if (bytes) entries.push({ name: `${tex.replace(/\//g, '_')}.png`, data: bytes })
  }
  if (entries.length === 0) throw new Error('贴图获取失败')
  return makeZip(entries)
}

export async function exportSources(subject: ModelSubject): Promise<Blob | null> {
  const entries: ZipEntry[] = []
  for (const source of subject.sources) {
    const bytes = await fetchBytes(`${MC_BASE}/${subject.version}/${source.path}`)
    if (bytes) entries.push({ name: source.path.replace(/\//g, '_'), data: bytes })
  }
  if (entries.length === 0) throw new Error('源文件获取失败')
  return makeZip(entries)
}

export async function exportBundle(subject: ModelSubject): Promise<Blob | null> {
  const scene = solidScene(subject)
  if (!scene) throw new Error('这个模型没有可导出的几何')

  const entries: ZipEntry[] = []
  const texes = new Set<string>()
  for (const node of scene.nodes) for (const group of node.groups) texes.add(group.tex)
  const pngs = await collectPngs(subject.version, texes)
  for (const [tex, bytes] of pngs) entries.push({ name: textureFile(tex), data: bytes })

  const built = buildGltf(scene.nodes, pngs, { rootTranslation: scene.rootTranslation })
  entries.push({ name: 'model.glb', data: packGlb(built) })

  for (const source of subject.sources) {
    const bytes = await fetchBytes(`${MC_BASE}/${subject.version}/${source.path}`)
    if (bytes) entries.push({ name: `source/${source.path}`, data: bytes })
  }
  return makeZip(entries)
}

/** 视频格式的元信息，界面上的提示与可用性判断都从这张表推出来 */
export function videoMeta(format: CaptureFormat) {
  return formatMeta(format)
}

export function mp4Supported(): boolean {
  return supportsMp4()
}
