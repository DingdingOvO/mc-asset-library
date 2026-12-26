import { textureSrc } from './mc'
import type { Face3D } from './scene'

/**
 * 平面物品（`builtin/generated`）的 2D 绘制。
 *
 * @why 原版 `ItemRenderer` 对这类模型根本不进 3D 管线：GUI 里直接
 *      `guiGraphics.blit` 把 `layer0` 铺到 16×16 槽位上。它们是 1/16 格厚的
 *      板子，走等轴测投影会得到三种明显的错误观感——
 *        1. 俯视 10° 被压成 16:15，正方形图标变成扁的；
 *        2. 边缘露出一条 1 像素厚的深色侧边，像给贴纸描了粗边；
 *        3. 深度测试与光照让正反两面互相咬边，颜色整体发灰。
 *      而列表缩略图、容器槽位一直是纯 2D 画的，于是同一个物品在列表里
 *      和在详情页里长得不一样。
 *
 * @constraint 预览与导出必须共用这一份实现。两边各写一遍，导出的 PNG
 *      迟早会和屏幕上看到的差一截（之前就是这么差出"侧过来的纸"的）。
 */

const images = new Map<string, HTMLImageElement>()
const pending = new Map<string, Promise<void>>()

/**
 * 图标占画布短边的比例。
 *
 * @constraint 0.75 而不是"贴满"。
 *      原版槽位只有 16px，图标贴满格子刚刚好；详情页的格子是 600px，
 *      同一张贴图放大近 40 倍后每个像素都成了大方块，既看不清形状，
 *      也不再像图标。留出四分之一呼吸，视觉尺寸才和列表缩略图同档。
 */
const ICON_FRACTION = 0.75

/** 平面物品的贴图地址；拿不到（没有面 / 没有 tex）时返回 null */
export function flatSource(faces: Face3D[], version: string): string | null {
  const tex = faces[0]?.tex
  if (!tex) return null
  return textureSrc(version, tex)
}

/**
 * 解码贴图。
 *
 * @constraint 必须先等解码再画：`drawImage` 拿到没解码完的图会在主线程
 *      同步解码，大贴图表现为掉一帧；导出更是直接拿到半张空白。
 */
export function prepareFlat(url: string): Promise<void> {
  if (images.has(url)) return Promise.resolve()
  const running = pending.get(url)
  if (running) return running
  const task = new Promise<void>((resolve) => {
    const image = new Image()
    image.decoding = 'async'
    const done = () => {
      if (image.naturalWidth > 0) images.set(url, image)
      pending.delete(url)
      resolve()
    }
    image.onload = done
    image.onerror = done
    image.src = url
  })
  pending.set(url, task)
  return task
}

/**
 * 把图标画到画布中央。
 *
 * @constraint 边长取 16 的整数倍：贴图是 16×16 的像素网格，任意尺寸下
 *      最近邻放大后某些列会宽一像素，物品栏里等距的像素会变得疏密不均。
 * @constraint 关闭插值：像素风贴图一旦线性插值，16×16 放大后就是一团糊，
 *      边角还会出现半透明的灰边。
 */
export function paintFlat(
  ctx: CanvasRenderingContext2D,
  url: string,
  width: number,
  height: number,
  zoom = 1,
  panX = 0,
  panY = 0,
): boolean {
  const image = images.get(url)
  if (!image) return false
  const unit = Math.max(1, Math.round((Math.min(width, height) * ICON_FRACTION * zoom) / 16))
  const side = unit * 16
  const x = Math.round((width - side) / 2 + panX * Math.min(width, height))
  const y = Math.round((height - side) / 2 + panY * Math.min(width, height))
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(image, x, y, side, side)
  ctx.imageSmoothingEnabled = true
  return true
}
