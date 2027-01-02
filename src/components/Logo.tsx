import { useId } from 'react'

/**
 * 站点图标：等距立方体 + MCA 像素字。
 *
 * @why 参考 mcarc 的等距方块气质但完全自绘：三个面（顶/左/右）贴的是
 *      自设计的像素纹样（斑块、地层），不是任何原版方块贴图；
 *      顶面压「MCA」——mc-asset-library 的三个首字母，像素字形也是
 *      本文件手排的 5×5 点阵。
 * @constraint 颜色跟站点主色同族（靛蓝系）：图标单独出现在任意场景
 *      （顶栏、hero、favicon）时都能认出是「这个站」的。
 * @constraint 纹理画在 clip 里而不是真位图：矢量缩到 24px 顶栏图标、
 *      放大到 hero 都保持像素锐利的边。
 */

/** 顶面菱形 / 左右面的四角（viewBox 0 0 72 72，中心 36） */
const TOP = '36,10 62,23 36,36 10,23'
const LEFT = '10,23 36,36 36,62 10,49'
const RIGHT = '36,36 62,23 62,49 36,62'

/** 顶面纹样：斑块（暗/亮/高光），坐标避开中央字母区 */
const TOP_SPECKS: { x: number; y: number; w: number; h: number; c: string }[] = [
  { x: 14, y: 20, w: 6, h: 3, c: '#7f90e8' },
  { x: 44, y: 16, w: 7, h: 4, c: '#adb9f7' },
  { x: 20, y: 27, w: 5, h: 2, c: '#c9d2fb' },
  { x: 48, y: 26, w: 6, h: 3, c: '#7f90e8' },
  { x: 26, y: 14, w: 5, h: 2, c: '#7f90e8' },
  { x: 52, y: 22, w: 4, h: 2, c: '#adb9f7' },
  { x: 15, y: 24, w: 3, h: 2, c: '#adb9f7' },
  { x: 40, y: 19, w: 3, h: 2, c: '#c9d2fb' },
]

/** 左右面的地层带（从上往下渐深）+ 分隔线与噪点 */
const SIDE_BASE = { left: '#5e6bd0', right: '#4a55b8' }
const SIDE_STRATA = [
  { top: 23, h: 9, light: 8 },
  { top: 32, h: 9, light: 4 },
  { top: 41, h: 9, light: 0 },
  { top: 50, h: 12, light: 0 },
]

/** MCA 的 5×5 点阵（X = 画） */
const LETTER_M = ['X...X', 'XX.XX', 'X.X.X', 'X...X', 'X...X']
const LETTER_C = ['.XXX.', 'X...X', 'X...X', 'X...X', '.XXX.']
const LETTER_A = ['.XXX.', 'X...X', 'XXXXX', 'X...X', 'X...X']
const GLYPHS: string[][] = [LETTER_M, LETTER_C, LETTER_A]

/** 字母网格贴回顶面：x 沿右下边、y 沿左下边（标准等距文字映射） */
const CELL = 1.15
const LETTER_MATRIX = `matrix(${0.894 * CELL} ${0.447 * CELL} ${-0.894 * CELL} ${0.447 * CELL} 36 23)`

export function Logo({ size = 24, className }: { size?: number; className?: string }) {
  const uid = useId().replace(/[:]/g, '')
  const clip = (id: string, points: string) => (
    <clipPath id={`${uid}-${id}`}>
      <polygon points={points} />
    </clipPath>
  )

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 72 72"
      className={className}
      role="img"
      aria-label="MCA 素材库"
    >
      <defs>
        {clip('top', TOP)}
        {clip('left', LEFT)}
        {clip('right', RIGHT)}
      </defs>

      {/* 左面：地层 + 噪点 */}
      <g clipPath={`url(#${uid}-left)`}>
        <rect x="8" y="22" width="30" height="42" fill={SIDE_BASE.left} />
        {SIDE_STRATA.map((band) => (
          <rect
            key={band.top}
            x="8"
            y={band.top + 1}
            width="30"
            height={band.h - 1}
            fill="rgba(0 0 0 / 12%)"
            opacity={0.85}
          />
        ))}
        <rect x="8" y="31" width="30" height="0.8" fill="#3f4aa8" />
        <rect x="8" y="40" width="30" height="0.8" fill="#3f4aa8" />
        <rect x="8" y="49" width="30" height="0.8" fill="#3f4aa8" />
        <rect x="13" y="26" width="4" height="2" fill="#6a77d9" />
        <rect x="26" y="35" width="5" height="2" fill="#6a77d9" />
        <rect x="17" y="44" width="4" height="2" fill="#414dbe" />
        <rect x="29" y="52" width="5" height="2" fill="#414dbe" />
      </g>

      {/* 右面：同一套地层，整体深一档 */}
      <g clipPath={`url(#${uid}-right)`}>
        <rect x="36" y="22" width="30" height="42" fill={SIDE_BASE.right} />
        {SIDE_STRATA.map((band) => (
          <rect
            key={band.top}
            x="36"
            y={band.top + 1}
            width="30"
            height={band.h - 1}
            fill="rgba(0 0 0 / 14%)"
          />
        ))}
        <rect x="36" y="31" width="30" height="0.8" fill="#333da0" />
        <rect x="36" y="40" width="30" height="0.8" fill="#333da0" />
        <rect x="36" y="49" width="30" height="0.8" fill="#333da0" />
        <rect x="42" y="27" width="4" height="2" fill="#5763ca" />
        <rect x="52" y="37" width="5" height="2" fill="#3c46ad" />
        <rect x="44" y="46" width="4" height="2" fill="#3c46ad" />
        <rect x="55" y="53" width="4" height="2" fill="#2e3795" />
      </g>

      {/* 顶面：基底 + 原创斑块纹样 */}
      <g clipPath={`url(#${uid}-top)`}>
        <rect x="8" y="8" width="56" height="30" fill="#93a2f0" />
        {TOP_SPECKS.map((s) => (
          <rect key={`${s.x}-${s.y}`} x={s.x} y={s.y} width={s.w} height={s.h} fill={s.c} />
        ))}
      </g>

      {/* MCA 像素字（贴在顶面平面上） */}
      <g transform={LETTER_MATRIX}>
        {GLYPHS.map((rows, li) =>
          rows.map((row, y) =>
            row.split('').map((cell, x) =>
              cell === 'X' ? (
                <rect
                  key={`${li}-${x}-${y}`}
                  x={li * 6 + x - 8.5}
                  y={y - 2.5}
                  width={1}
                  height={1}
                  fill="#2a3480"
                />
              ) : null,
            ),
          ),
        )}
      </g>

      {/* 面缘：细描边让小尺寸下也有轮廓 */}
      <polygon points={TOP} fill="none" stroke="#2a3480" strokeWidth="1" strokeLinejoin="round" opacity="0.5" />
      <polygon points={LEFT} fill="none" stroke="#2a3480" strokeWidth="1" strokeLinejoin="round" opacity="0.5" />
      <polygon points={RIGHT} fill="none" stroke="#2a3480" strokeWidth="1" strokeLinejoin="round" opacity="0.5" />
    </svg>
  )
}
