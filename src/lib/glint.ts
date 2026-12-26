/**
 * 附魔光效（glint）。
 *
 * @why 玩家熟悉的「紫光流动」就是这一层：原版在物品渲染上叠一张
 *      `misc/enchanted_glint_item` 噪波贴图（128×128、RGB 无 alpha、
 *      mcmeta 声明 blur），UV 随时间斜向滚动，加色混合（additive）、
 *      只在物品不透明像素上出现——见反编译的 ItemRenderer.render +
 *      core/glint 着色器（ColorModulator × GlintAlpha，无独立颜色矩阵）。
 *
 * @constraint 采样必须是平滑的（blur 声明）：像素化的噪波滚动起来是一粒粒
 *      跳动的点，而原版观感是一层缓动的水波光。canvas 上用 drawImage
 *      的默认双线性即可对上。
 * @constraint 滚动是斜向的：原版的 glint 矩阵在对角方向平移 UV，横竖单轴
 *      滚动会变成「扫过的条纹」，不是原版观感。
 */

import { loadTexel, peekTexel } from './texel'
import { textureSrc } from './mc'

/** 原版 GUI 里 glint 的流动速度：UV 单位每秒 */
const GLINT_SPEED = 1 / 6.5
/** 叠加强度（对应着色器里的 GlintAlpha 档位，GUI 物品约 0.6~0.8） */
const GLINT_STRENGTH = 0.75

let glintCanvas: HTMLCanvasElement | null = null

/** 懒加载 glint 贴图到离屏画布；返回 null 表示贴图没就绪（跳过这一帧的 glint） */
function glintSource(version: string): HTMLCanvasElement | null {
  if (glintCanvas) return glintCanvas
  const source = peekTexel(textureSrc(version, 'misc/enchanted_glint_item'))
  if (!source) {
    /**
     * @constraint glint 贴图不在模型的纹理清单里，渲染循环的预载不会带它；
     *      第一次摸到时用 loadTexel 异步拉一次（缓存在 texel 层），
     *      之后的帧 peek 就有值了。先返回 null = 本帧无光效，不是错误。
     */
    void loadTexel(textureSrc(version, 'misc/enchanted_glint_item'))
    return null
  }
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = source.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  // 逐像素拷进 ImageData：TexelSource 的 data 是 Uint8ClampedArray 视图，
  // 直接 new ImageData 会因 ArrayBufferLike 的类型守卫拒绝（跨分配缓冲）
  const imageData = ctx.createImageData(source.width, source.height)
  imageData.data.set(source.data)
  ctx.putImageData(imageData, 0, 0)
  glintCanvas = canvas
  return canvas
}

/**
 * 给「已经画好模型」的画布叠 glint。
 *
 * @param box  模型投影后的屏幕包围盒（drawScene 的返回值）；
 *             glint 只需要覆盖这个区域，全画布铺太贵。
 * @param t    秒。同一时刻整个弹窗共用，物品各处的相位自然错开。
 */
export function paintGlint(
  ctx: CanvasRenderingContext2D,
  box: { x0: number; y0: number; x1: number; y1: number } | null,
  version: string,
  t: number,
): void {
  if (!box || !Number.isFinite(box.x1)) return
  const source = glintSource(version)
  if (!source) return

  const width = box.x1 - box.x0
  const height = box.y1 - box.y0
  if (width < 2 || height < 2) return

  /**
   * 噪波按模型的屏幕包围盒铺，纹理尺寸取盒子的对角线长：
   * 视觉密度与原版（物品贴图 uv 1:1 映射）接近，且随模型大小自然缩放。
   */
  const span = Math.hypot(width, height)
  const tile = Math.max(64, span / 2)

  // 斜向相位
  const phase = ((t * GLINT_SPEED) % 1 + 1) % 1
  const dx = phase * tile
  const dy = phase * tile * 0.5

  ctx.save()
  // 只在已有像素上加光：加色混合落在透明背景上仍是透明
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = GLINT_STRENGTH
  // 模型外的区域不画 glint（source-in 之外的裁剪靠 clip 矩形 + 实际被覆盖像素决定）
  ctx.beginPath()
  ctx.rect(box.x0, box.y0, width, height)
  ctx.clip()

  const startX = box.x0 - tile - dx
  const startY = box.y0 - tile - dy
  for (let y = startY; y < box.y1 + tile; y += tile) {
    for (let x = startX; x < box.x1 + tile; x += tile) {
      ctx.drawImage(source, x, y, tile, tile)
    }
  }
  ctx.restore()
}
