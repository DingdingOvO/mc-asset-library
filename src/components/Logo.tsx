import { useId } from 'react'

/**
 * 站点图标：原版风格的等距方块 + 三面各一枚「浮起」的像素字母。
 *
 * @why 参考等距方块图标 + MC 原版方块的材质气质：顶面草绿噪点、侧面
 *      草沿+土层，全部手排像素块（不是任何原版贴图的拷贝——块序、
 *      色阶、草沿锯齿都是本文件自定的）。M / C / A 各占一面
 *      （mc-asset-library 三个首字母），字母是「双层材质」：带厚度的
 *      贴片浮在方块表面上方——底下先落阴影、再垫一圈更暗的厚度侧面，
 *      最后才是字母本体，像世界里贴在方块上的一层雪片/羊毛。
 *
 * @constraint 纹理画在各面的等距平面变换里（matrix），块是平面内的
 *      正方形，变换后自动变成菱形/平行四边形——这就是原版等距方块
 *      的视觉，而不是把屏幕坐标的方块硬画上去。
 * @constraint 字母海拔：三层结构（阴影 → 厚度 → 本体），全部在同一
 *      面变换的 group 内再各自平移——平面内的字母朝「面外」浮起，
 *      简化为沿屏幕方向的一小段位移（顶面向上、两侧朝上外）。
 */

/** 等距基向量：顶面 x/y 与侧面 x（都是单位向量 × 块尺寸） */
const UX = 0.894
const UY = 0.447
/** 顶面边长（屏幕上 (26,13) 的模）→ 8×8 游戏像素 */
const FACE = 29
const CELL = FACE / 8

/* ---------------- 顶面：草绿（四阶） ---------------- */
const G = ['#5f9e33', '#7ab648', '#8fc65b', '#a3d96e']
const TOP_TEX = [
  [1, 1, 0, 1, 2, 1, 1, 0],
  [0, 2, 1, 1, 1, 1, 2, 1],
  [1, 1, 1, 0, 1, 2, 1, 1],
  [2, 1, 0, 1, 1, 0, 1, 2],
  [1, 0, 1, 1, 1, 1, 0, 1],
  [1, 1, 2, 1, 0, 1, 1, 1],
  [0, 1, 1, 1, 1, 2, 1, 0],
  [1, 2, 1, 0, 1, 1, 2, 1],
]

/* ---------------- 侧面：草沿 + 土（四阶） ---------------- */
const D = ['#7c5338', '#9b6d4f', '#a97a58', '#8a5f44']
const SIDE_TEX = [
  [0, 1, 1, 0, 1, 1, 0, 1],
  [1, 1, 2, 1, 0, 1, 1, 0],
  [0, 2, 1, 1, 1, 0, 1, 1],
  [1, 0, 1, 1, 1, 1, 2, 1],
  [1, 1, 0, 1, 2, 1, 1, 0],
  [0, 1, 1, 0, 1, 1, 0, 2],
]
/** 侧面顶部的草沿：沿顶边一条深绿，下缘锯齿（1-2 块深浅交替） */
const GRASS_EDGE = '#61803a'

/* ---------------- 字母点阵（5×5，X = 画） ---------------- */
const M5 = ['X...X', 'XX.XX', 'X.X.X', 'X...X', 'X...X']
const C5 = ['.XXX.', 'X...X', 'X...X', 'X...X', '.XXX.']
const A5 = ['.XXX.', 'X...X', 'XXXXX', 'X...X', 'X...X']

type Glyph = string[]

/** 点阵 → 一组 rect（局部 1×1 cell，中心在原点） */
function glyphRects(rows: Glyph, fill: string, keyPrefix: string) {
  const out: React.ReactElement[] = []
  const w = rows[0]!.length
  const h = rows.length
  rows.forEach((row, y) => {
    row.split('').forEach((cell, x) => {
      if (cell !== 'X') return
      out.push(
        <rect key={`${keyPrefix}-${x}-${y}`} x={x - w / 2} y={y - h / 2} width={1.02} height={1.02} fill={fill} />,
      )
    })
  })
  return out
}

/**
 * 浮起的字母：三层（阴影 → 厚度 → 本体）。
 * @param planeMatrix  面平面的 matrix（字母网格贴上去）
 * @param lift         海拔的屏幕位移（浮起方向）
 * @param faceFill     本体色
 * @param depthFill    厚度侧面色
 * @param scale        字母 cell 尺寸（局部单位 → 屏幕的比例）
 */
function raisedLetter(
  rows: Glyph,
  planeMatrix: string,
  lift: [number, number],
  faceFill: string,
  depthFill: string,
  key: string,
) {
  const shadow = `translate(${lift[0] * 2.1} ${lift[1] * 2.1})`
  const depth = `translate(${lift[0]} ${lift[1]})`
  return (
    <g transform={planeMatrix} key={key}>
      {/* 阴影：再垫一层黑色半透明，位移是海拔的两倍多——贴片越高影越远 */}
      <g transform={shadow} opacity={0.28}>
        {glyphRects(rows, '#000', `${key}-sh`)}
      </g>
      {/* 厚度侧面：字母的「侧面」露出的一圈 */}
      <g transform={depth}>{glyphRects(rows, depthFill, `${key}-d`)}</g>
      {/* 本体 */}
      {glyphRects(rows, faceFill, `${key}-f`)}
    </g>
  )
}

/**
 * 顶面平面：局部 (0,0) 对到菱形北角 (36,10)，x 沿 N→E 边、y 沿 N→W 边。
 * @constraint 原点必须在角上而不是中心：色块矩形从 (0,0) 铺到 (8,8)，
 *      原点放中心会让整张纹理偏到面的南半边、被裁掉一半。
 */
const TOP_MATRIX = `matrix(${UX * CELL} ${UY * CELL} ${-UX * CELL} ${UY * CELL} 36 10)`
/** 左面平面：x 沿 (26,13)，y 垂直向下 */
const LEFT_MATRIX = `matrix(${UX * CELL} ${UY * CELL} 0 ${CELL} 10 23)`
/** 右面平面：x 沿 (26,-13)（镜像），y 垂直向下 */
const RIGHT_MATRIX = `matrix(${UX * CELL} ${-UY * CELL} 0 ${CELL} 36 36)`

/** 字母 cell：顶面 1.5（面大），侧面 1.35 */
const TOP_LETTER = 1.5
const SIDE_LETTER = 1.35
const TOP_LETTER_MATRIX = `matrix(${UX * TOP_LETTER} ${UY * TOP_LETTER} ${-UX * TOP_LETTER} ${UY * TOP_LETTER} 36 23)`
const C_LETTER_MATRIX = `matrix(${UX * SIDE_LETTER} ${UY * SIDE_LETTER} 0 ${SIDE_LETTER} 23 40)`
const A_LETTER_MATRIX = `matrix(${UX * SIDE_LETTER} ${-UY * SIDE_LETTER} 0 ${SIDE_LETTER} 49 40)`

export function Logo({ size = 24, className }: { size?: number; className?: string }) {
  const uid = useId().replace(/:/g, '')
  const polys = {
    top: '36,10 62,23 36,36 10,23',
    left: '10,23 36,36 36,62 10,49',
    right: '36,36 62,23 62,49 36,62',
  }

  /** 一面的像素纹理（rows × cols 的色阶索引） */
  const faceTex = (rows: number[][], palette: string[], key: string) =>
    rows.map((row, y) =>
      row.map((idx, x) => (
        <rect key={`${key}-${x}-${y}`} x={x} y={y} width={1.02} height={1.02} fill={palette[idx]} />
      )),
    )

  return (
    <svg width={size} height={size} viewBox="0 0 72 72" className={className} role="img" aria-label="MCA 素材库">
      <defs>
        <clipPath id={`${uid}-t`}><polygon points={polys.top} /></clipPath>
        <clipPath id={`${uid}-l`}><polygon points={polys.left} /></clipPath>
        <clipPath id={`${uid}-r`}><polygon points={polys.right} /></clipPath>
      </defs>

      {/*
        @constraint clip 与 transform 必须分两层：同层时 clip 多边形会被
        矩阵一起变换（裁剪发生在变换前的用户坐标系），菱形跟着飞走，
        整面只剩一角。外层只管裁，内层只管变换。
      */}
      <g clipPath={`url(#${uid}-t)`}>
        <g transform={TOP_MATRIX}>{faceTex(TOP_TEX, G, 't')}</g>
      </g>

      {/* 左面：草沿 + 土 */}
      <g clipPath={`url(#${uid}-l)`}>
        <g transform={LEFT_MATRIX}>
        <rect x="0" y="-0.1" width="8" height="1.1" fill={GRASS_EDGE} />
        {/* 草沿下缘的锯齿：深色块向下探出半格到一格 */}
        <rect x="0.6" y="1" width="0.5" height="0.6" fill={GRASS_EDGE} />
        <rect x="2.2" y="1" width="0.8" height="0.4" fill={GRASS_EDGE} />
        <rect x="4.5" y="1" width="0.6" height="0.7" fill={GRASS_EDGE} />
        <rect x="6.3" y="1" width="0.8" height="0.5" fill={GRASS_EDGE} />
        <rect x="7.2" y="1" width="0.5" height="0.4" fill={GRASS_EDGE} />
        {faceTex(SIDE_TEX, D, 'l')}
        </g>
      </g>

      {/* 右面：同套侧面但整体暗一档 */}
      <g clipPath={`url(#${uid}-r)`}>
        <g transform={RIGHT_MATRIX} opacity={0.85}>
        <rect x="0" y="-0.1" width="8" height="1.1" fill={GRASS_EDGE} />
        <rect x="0.9" y="1" width="0.7" height="0.5" fill={GRASS_EDGE} />
        <rect x="2.8" y="1" width="0.5" height="0.6" fill={GRASS_EDGE} />
        <rect x="5.1" y="1" width="0.8" height="0.4" fill={GRASS_EDGE} />
        <rect x="6.8" y="1" width="0.6" height="0.6" fill={GRASS_EDGE} />
        {faceTex(SIDE_TEX, D, 'r')}
        </g>
      </g>

      {/* 三枚浮起的字母：M 顶 / C 左 / A 右 */}
      {raisedLetter(M5, TOP_LETTER_MATRIX, [0, -2.4], '#2e4a17', '#1d300e', 'm')}
      {raisedLetter(C5, C_LETTER_MATRIX, [-1.8, -1.4], '#f2e7d4', '#c9b792', 'c')}
      {raisedLetter(A5, A_LETTER_MATRIX, [1.8, -1.4], '#f2e7d4', '#c9b792', 'a')}

      {/* 面缘细描边：小尺寸下兜住轮廓 */}
      <polygon points={polys.top} fill="none" stroke="#3d2417" strokeWidth="0.8" strokeLinejoin="round" opacity="0.55" />
      <polygon points={polys.left} fill="none" stroke="#3d2417" strokeWidth="0.8" strokeLinejoin="round" opacity="0.55" />
      <polygon points={polys.right} fill="none" stroke="#3d2417" strokeWidth="0.8" strokeLinejoin="round" opacity="0.55" />
    </svg>
  )
}
