/**
 * 光照方向常量（等价 `com.mojang.blaze3d.platform.Lighting`）。
 *
 * @why 这四组方向不是随便定的，它们决定了模型每个面的明暗比例。
 *      之前的实现只有一组硬写的世界光方向，物品栏里的实体也吃同一套，
 *      于是"放在容器里的生物"和"世界里站着的生物"明暗完全不同——
 *      原版专门为 UI 内实体准备了 `INVENTORY` 一组，Z 分量朝 +1，
 *      相当于从观察者背后打光，看起来是正面受光。
 *
 * @constraint 归一化必须在导入时做一次，不能每个 draw call 都算。
 *      这几组方向被用来算逐顶点光照，每帧几十万次点积，
 *      多一次 sqrt 就多几毫秒。
 */
import { multiply, rotateX, rotateY, identity, fromScale } from '../core/matrix'
import type { Vec3 } from '../core/types'

type Mat4 = Float32Array

/** 与 JOML `Vector3f.normalize()` 一致 */
function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2])
  return len === 0 ? [0, 0, 0] : [v[0] / len, v[1] / len, v[2] / len]
}

/** JOML `Matrix4f.rotateZ` */
function rotateZ(radians: number): Mat4 {
  const m = identity()
  const c = Math.cos(radians)
  const s = Math.sin(radians)
  m[0] = c
  m[1] = s
  m[4] = -s
  m[5] = c
  return m
}

/** JOML `Matrix4f.rotateYXZ(y, x, z)` = rotateY(y) × rotateX(x) × rotateZ(z) */
function rotateYXZ(y: number, x: number, z: number): Mat4 {
  return multiply(rotateY(y), multiply(rotateX(x), rotateZ(z)))
}

/**
 * JOML `Matrix4f.transformDirection(v)`。
 *
 * @constraint 是 `Mᵀ·v` 而不是 `M·v`。JOML 的 m00/m10/m20 分别取
 *      `m[0]/m[4]/m[8]`（列主序的同一行），展开后正好等价于转置相乘。
 *      写成 `M·v` 会让物品栏里的模型光从右下来，和原版镜像相反。
 */
function transformDirection(m: Mat4, v: Vec3): Vec3 {
  return [
    m[0]! * v[0] + m[4]! * v[1] + m[8]! * v[2],
    m[1]! * v[0] + m[5]! * v[1] + m[9]! * v[2],
    m[2]! * v[0] + m[6]! * v[1] + m[10]! * v[2],
  ]
}

/** 世界（主世界）光照方向 */
const DIFFUSE_LIGHT_0 = normalize([0.2, 1.0, -0.7])
const DIFFUSE_LIGHT_1 = normalize([-0.2, 1.0, 0.7])

/** 下界：第二束光从下方来，避免地狱里的实体全黑 */
const NETHER_DIFFUSE_LIGHT_0 = normalize([0.2, 1.0, -0.7])
const NETHER_DIFFUSE_LIGHT_1 = normalize([-0.2, -1.0, 0.7])

/** UI 内实体：从观察者方向打光 */
const INVENTORY_DIFFUSE_LIGHT_0 = normalize([0.2, -1.0, 1.0])
const INVENTORY_DIFFUSE_LIGHT_1 = normalize([-0.2, -1.0, 0.0])

/** 平面物品（物品栏里的图标） */
const ITEMS_FLAT_LIGHTS = (() => {
  const pose = multiply(rotateY(-Math.PI / 8), rotateX((Math.PI * 3) / 4))
  return {
    light0: transformDirection(pose, DIFFUSE_LIGHT_0),
    light1: transformDirection(pose, DIFFUSE_LIGHT_1),
  }
})()

/** 立体物品（手持、掉落物） */
const ITEMS_3D_LIGHTS = (() => {
  const pose = multiply(
    fromScale(1, -1, 1),
    multiply(rotateYXZ(1.0821041, 3.2375858, 0), rotateYXZ(-Math.PI / 8, (Math.PI * 3) / 4, 0)),
  )
  return {
    light0: transformDirection(pose, DIFFUSE_LIGHT_0),
    light1: transformDirection(pose, DIFFUSE_LIGHT_1),
  }
})()

/** 光照方案，与 `Lighting.Entry` 一一对应 */
export interface LightPair {
  light0: Vec3
  light1: Vec3
}

export const LIGHTING: Record<'level' | 'nether' | 'inventory' | 'items_flat' | 'items_3d', LightPair> = {
  level: { light0: DIFFUSE_LIGHT_0, light1: DIFFUSE_LIGHT_1 },
  nether: { light0: NETHER_DIFFUSE_LIGHT_0, light1: NETHER_DIFFUSE_LIGHT_1 },
  inventory: { light0: INVENTORY_DIFFUSE_LIGHT_0, light1: INVENTORY_DIFFUSE_LIGHT_1 },
  items_flat: ITEMS_FLAT_LIGHTS,
  items_3d: ITEMS_3D_LIGHTS,
}

/**
 * 六面亮度表（等价 `CardinalLighting.DEFAULT`）。
 *
 * @constraint 数值是 1.0 / 0.8 / 0.6 / **0.5**，不是我之前那套
 *      1 / 0.88 / 0.76 / 0.66。后者是"整体提亮过一档"的产物，
 *      看起来更亮但对比度被抹平了，石砖台阶和地面的层次消失，
 *      整块建筑像一块灰色的塑料。这是"颜色对不上"最直接的来源。
 */
export const CARDINAL_LIGHTING = {
  down: 0.5,
  up: 1.0,
  north: 0.8,
  south: 0.8,
  west: 0.6,
  east: 0.6,
} as const

/** 下界：底面抬到 0.9，因为地狱没有天空光，底面按 0.5 会是一团黑 */
export const CARDINAL_LIGHTING_NETHER = {
  down: 0.9,
  up: 0.9,
  north: 0.8,
  south: 0.8,
  west: 0.6,
  east: 0.6,
} as const

/**
 * `minecraft_mix_light` 的 JS 侧复刻（`shaders/include/light.glsl`）。
 *
 * @why 物品栏里的方块**不是**按 `CardinalLighting` 打光的。原版只有世界地形
 *      （`Lighting.Entry.LEVEL`）用那张六面档位表，因为地形的顶点色在区块
 *      网格里烘焙，必须与邻居一致；而 GUI 物品走 `item` 管线，
 *      顶点着色器调 `minecraft_mix_light(Light0, Light1, Normal, Color)`：
 *      `min(1, (max(0,N·L0) + max(0,N·L1)) * 0.6 + 0.4)`。
 *      用档位表渲染 GUI 物品，六个面的亮度关系与原版不同——顶面同样 1.0，
 *      但侧面从原版的 0.4/1.0 变成 0.6/0.6，两块相邻的面糊成同一色，
 *      方块看起来像"纸盒"而不是原版那种一强一弱的立体感。
 *
 * @constraint 0.6 与 0.4 是 shader 里的 `MINECRAFT_LIGHT_POWER` /
 *      `MINECRAFT_AMBIENT_LIGHT`，不是可调参数。改动这两个值等于换掉整条管线。
 */
function mixLightShade(n: Vec3, pair: LightPair): number {
  const dot0 = Math.max(0, n[0] * pair.light0[0] + n[1] * pair.light0[1] + n[2] * pair.light0[2])
  const dot1 = Math.max(0, n[0] * pair.light1[0] + n[1] * pair.light1[1] + n[2] * pair.light1[2])
  return Math.min(1, (dot0 + dot1) * 0.6 + 0.4)
}

/**
 * GUI 物品用的光：`Lighting.Entry.ITEMS_3D` 的方向，翻到本站的 y 向上坐标系。
 *
 * @constraint 必须同时翻光方向的 y。`Lighting` 构造里对 ITEMS_3D 做的第一件事
 *      就是 `scaling(1, -1, 1)`，那是把世界光转进 MC 的 y 向下模型空间；
 *      本站模型在这一步之前已经把 y 翻正（`scripts/fetch-assets.mjs` 的
 *      `FACE_DIRS`），所以只翻光、不翻模型，点积才不变号。
 */
const ITEM_LIGHT_PAIR: LightPair = {
  light0: [LIGHTING.items_3d.light0[0], -LIGHTING.items_3d.light0[1], LIGHTING.items_3d.light0[2]],
  light1: [LIGHTING.items_3d.light1[0], -LIGHTING.items_3d.light1[1], LIGHTING.items_3d.light1[2]],
}

/**
 * 平面物品（`builtin/generated`）用的光：`Lighting.Entry.ITEMS_FLAT`。
 *
 * @constraint 平面物品绝不能套 ITEMS_3D。立体物品那组光是从斜上方打下来的，
 *      而平面物品的法线几乎只有 ±z：点积落在 0.1~0.3，`mix_light` 的
 *      0.4 环境项补不回来，整张图标被压成 40% 灰——白纸变深灰、白羊毛变煤块。
 *      原版为这种"贴在屏幕上的面片"专门准备了 ITEMS_FLAT：一束几乎正对
 *      观察者的光，正面直接拿到 1.0 满亮，物品栏里的纸才是白的。
 * @constraint 同样要翻 y：这组方向定义在原版 y 向下的模型空间里。
 */
const ITEM_FLAT_LIGHT_PAIR: LightPair = {
  light0: [LIGHTING.items_flat.light0[0], -LIGHTING.items_flat.light0[1], LIGHTING.items_flat.light0[2]],
  light1: [LIGHTING.items_flat.light1[0], -LIGHTING.items_flat.light1[1], LIGHTING.items_flat.light1[2]],
}

/**
 * GUI 物品/方块模型的面亮度。
 *
 * @why 独立成一个函数，是为了让 CPU 光栅（图标、容器、导出）与 GPU 管线
 *      的顶点色走同一条公式。之前 CPU 用 `1 / 0.88 / 0.76 / 0.66`、
 *      GPU 用 `CardinalLighting`，同一个方块在列表里和在槽位里亮度不同，
 *      导出的图和屏幕上看到的对不上。
 *
 * @param flat 平面物品传 true，改用 ITEMS_FLAT 那组光（见上）。
 */
export function itemShade(n: Vec3, flat = false): number {
  return mixLightShade(n, flat ? ITEM_FLAT_LIGHT_PAIR : ITEM_LIGHT_PAIR)
}

/**
 * 按法线取六面亮度。
 *
 * @constraint 用主分量判定而不是点积。点积让斜面亮度连续渐变，
 *      整块建筑发灰发"软"；原版每个朝向是固定档位，转 45° 会跳变，
 *      那种硬朗的层次才是方块的观感。
 */
export function cardinalShade(n: Vec3, table = CARDINAL_LIGHTING): number {
  const ax = Math.abs(n[0])
  const ay = Math.abs(n[1])
  const az = Math.abs(n[2])
  if (ay >= ax && ay >= az) return n[1] > 0 ? table.up : table.down
  if (ax >= az) return n[0] > 0 ? table.east : table.west
  return n[2] > 0 ? table.south : table.north
}

export type LightingKey = keyof typeof LIGHTING
