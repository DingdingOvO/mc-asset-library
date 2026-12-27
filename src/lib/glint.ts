/**
 * 附魔光效（glint）——照原版 TextureTransform 的公式逐常量复刻。
 *
 * 反编译（client 26.3 net.minecraft.client.renderer.rendertype.TextureTransform）：
 *   private static Matrix4f setupGlintTexturing(float scale) {
 *       long millis = (long)(Util.getMillis() * glintSpeed * 8.0);   // glintSpeed 默认 0.5 → 时间 ×4
 *       float layerOffset0 = (millis % 110000L) / 110000.0f;         // 长周期：实际 27.5s
 *       float layerOffset1 = (millis % 30000L)  / 30000.0f;          // 短周期：实际 7.5s
 *       Matrix4f m = new Matrix4f().translation(-layerOffset0, layerOffset1, 0);
 *       m.rotateZ(0.17453292f).scale(scale);                         // 10° + scale
 *   }
 *   GLINT_TEXTURING          = setupGlintTexturing(8.0f);   // GUI 物品（本站详情页用它）
 *   ENTITY_GLINT_TEXTURING   = setupGlintTexturing(0.5f);
 *   ARMOR_...                = setupGlintTexturing(0.16f);
 *
 * 强度：Options.glintStrength 默认 0.75（GlintAlpha uniform，见 GlobalSettingsUniform）。
 * 混合：BlendFunction.GLINT = (GL_SRC_COLOR, GL_ONE) —— 加色，且深度 EQUAL 使
 *       glint 只出现在物品已有像素上；canvas 等价 = lighter + destination-in 模型遮罩。
 * 贴图：misc/enchanted_glint_item.png（128×128 RGB，mcmeta 声明 blur → 双线性采样）。
 */

import { loadTexel, peekTexel } from './texel'
import { textureSrc } from './mc'

/** glintSpeed 默认 0.5，时间倍率 = 0.5 × 8 */
const TIME_SCALE = 4
/** 双周期（毫秒，取自 TextureTransform 常量 110000 / 30000） */
const LONG_MS = 110000
const SHORT_MS = 30000
/** rotateZ(0.17453292f) = 10° */
const ROT = 10 * Math.PI / 180
/** GUI 物品用 GLINT_TEXTURING 的 scale（UV 乘 8 → 纹理按 1/8 密度平铺） */
const UV_SCALE = 8
/**
 * 叠加强度。Options.glintStrength 默认 0.75；这里取无障碍滑块的满档 1.0——
 * 预览画布比原版 GUI 大六倍，光带等比放大后观感变弱，按默认值叠出来
 * 用户反馈「看不出附魔」，升到满档（仍是原版可达值）。
 */
const GLINT_STRENGTH = 1.0

let glintCanvas: HTMLCanvasElement | null = null

/** 懒加载 glint 贴图到离屏画布；null = 贴图未就绪（本帧跳过，非错误） */
function glintSource(version: string): HTMLCanvasElement | null {
  if (glintCanvas) return glintCanvas
  const source = peekTexel(textureSrc(version, 'misc/enchanted_glint_item'))
  if (!source) {
    // glint 贴图不在模型纹理清单里，渲染循环的预载不会带它；首次异步拉一次
    void loadTexel(textureSrc(version, 'misc/enchanted_glint_item'))
    return null
  }
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = source.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const imageData = ctx.createImageData(source.width, source.height)
  imageData.data.set(source.data)
  ctx.putImageData(imageData, 0, 0)
  glintCanvas = canvas
  return canvas
}

/** 两个周期偏移（UV 单位）。t 秒 → 毫秒已乘 TIME_SCALE */
function offsets(t: number): [number, number] {
  const ms = t * 1000 * TIME_SCALE
  return [((ms % LONG_MS) / LONG_MS), ((ms % SHORT_MS) / SHORT_MS)]
}

/** 复用的离屏（glint 层 + 遮罩结果），尺寸跟随主画布 */
let layerG: HTMLCanvasElement | null = null
function gCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (!layerG) layerG = document.createElement('canvas')
  if (layerG.width !== w || layerG.height !== h) {
    layerG.width = w
    layerG.height = h
  }
  return layerG
}

/** 复用的遮罩离屏：调用方往里画「模型形状」（alpha 即遮罩） */
let maskCanvas: HTMLCanvasElement | null = null
export function glintMask(w: number, h: number): CanvasRenderingContext2D | null {
  if (!maskCanvas) maskCanvas = document.createElement('canvas')
  if (maskCanvas.width !== w || maskCanvas.height !== h) {
    maskCanvas.width = w
    maskCanvas.height = h
  }
  const ctx = maskCanvas.getContext('2d')
  if (ctx) ctx.clearRect(0, 0, w, h)
  return ctx
}

/**
 * 在「已画好模型」的主画布上叠 glint。
 *
 * @param box  glint 的作用范围（屏幕像素；GUI 物品=图标盒，立体模型=投影包围盒）
 * @param mask  模型形状的 alpha 遮罩：画布或 'self'（用主画布自身当遮罩，
 *              立体模型路径——drawScene 刚把模型画上去、其余区域透明）。
 *              对应原版 glint 的深度 EQUAL：光只落在已有像素上。
 *
 * 数学：屏幕 (x,y) ↔ 物品 UV (u,v)（v 轴翻转换算），纹理格坐标
 *      u' = (8u·cosθ − 8v·sinθ) − o0，v' = (8u·sinθ + 8v·cosθ) + o1。
 *      把该仿射写进 ctx.setTransform，再按整数格平铺贴图——
 *      每个 1×1 格在屏幕上 ≈ side/8 px，正是原版「scale 8」的密度。
 */
export function paintGlint(
  ctx: CanvasRenderingContext2D,
  box: { x0: number; y0: number; x1: number; y1: number } | null,
  version: string,
  t: number,
  mask?: HTMLCanvasElement | 'self' | null,
): void {
  if (!box || !Number.isFinite(box.x1)) return
  const source = glintSource(version)
  if (!source) return

  const width = Math.ceil(ctx.canvas.width)
  const height = Math.ceil(ctx.canvas.height)
  const g = gCanvas(width, height)
  const gctx = g?.getContext('2d')
  if (!g || !gctx) return

  const sideX = Math.max(4, box.x1 - box.x0)
  const sideY = Math.max(4, box.y1 - box.y0)
  const [o0, o1] = offsets(t)
  const cos = Math.cos(ROT)
  const sin = Math.sin(ROT)

  // CTM = T(x0,y0)·S(sideX,sideY)·Flip(v 轴)·S(1/8)·R(−θ)·T(o0,−o1)
  //   —— 把「纹理格坐标」映到屏幕，每格在屏幕上 ≈ side/8 px（原版 scale 8 的密度）。
  //   由原版 u' = T(−o0,+o1)·R(θ)·S(8)·u 反推（v 轴翻转换算到屏幕 y 向下）。
  //   展开成 setTransform 的六元组（推导经数值验证：格 (u',v') 映回 (x,y)±0.5px）：
  //     a = sideX·cosθ/8   b = sideY·sinθ/8
  //     c = sideX·sinθ/8   d = −sideY·cosθ/8
  //     e = x0 + sideX·(cosθ·o0 − sinθ·o1)/8
  //     f = y0 + sideY + sideY·(sinθ·o0 + cosθ·o1)/8
  const x0 = box.x0
  const y0 = box.y0
  gctx.clearRect(0, 0, width, height)
  gctx.save()
  gctx.setTransform(
    (sideX * cos) / UV_SCALE,
    (sideY * sin) / UV_SCALE,
    (sideX * sin) / UV_SCALE,
    (-sideY * cos) / UV_SCALE,
    x0 + (sideX * (cos * o0 - sin * o1)) / UV_SCALE,
    y0 + sideY + (sideY * (sin * o0 + cos * o1)) / UV_SCALE,
  )
  // 平铺范围：物品 UV 0..1 乘 8 → 纹理格 [-2, 10] 足够覆盖（含平移余量）
  gctx.imageSmoothingEnabled = true
  for (let j = -2; j <= 10; j += 1) {
    for (let i = -2; i <= 10; i += 1) {
      gctx.drawImage(source, i, j, 1, 1)
    }
  }
  gctx.restore()

  // 遮罩：只保留模型形状内的 glint（等价原版 depth EQUAL）
  if (mask === 'self') {
    gctx.globalCompositeOperation = 'destination-in'
    gctx.drawImage(ctx.canvas, 0, 0)
    gctx.globalCompositeOperation = 'source-over'
  } else if (mask) {
    gctx.globalCompositeOperation = 'destination-in'
    gctx.drawImage(mask, 0, 0)
    gctx.globalCompositeOperation = 'source-over'
  }

  // 加色合成（BlendFunction.GLINT ≈ lighter，强度 0.75）
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = GLINT_STRENGTH
  ctx.drawImage(g, 0, 0)
  ctx.restore()
}
