import logoUrl from '@/assets/logo.png'

/**
 * 站点图标：等距像素立方体 PNG（三面各一枚图标——媒体/代码/数据）。
 *
 * @why 站点装的就是这三样：代码（JSON 模型定义）、数据（注册表）、
 *      媒体（贴图音效视频）。图标是纯像素画（scripts/gen-logo.py
 *      生成，32×32 设计稿 ×8），顶面播放三角、左面尖括号、右面柱状图，
 *      全部画在各面的等距纹素网格上——放大后仍是原版方块的观感。
 * @constraint 用 PNG 而不是 SVG：像素画进矢量里会失去像素网格的
 *      咬合感，PNG 按 8 的倍数缩放（image-rendering: pixelated）才是
 *      像素艺术该有的样子。
 */
export function Logo({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <img
      src={logoUrl}
      width={size}
      height={size}
      alt="MCA 素材库"
      className={className}
      style={{ imageRendering: 'pixelated' }}
    />
  )
}
