/**
 * 体素网格化：`BlockVolume` → GPU 顶点。
 *
 * @why 和 `pass/model.ts` 分开，因为输入根本不同：那边是一组已经摆好的面，
 *      这边是「几万格方块 + 邻接关系」。混在一起就得在同一个函数里
 *      既处理模型面又处理体素剔除，两边都写不干净。
 *
 * @constraint 剔除只在「邻居是满格不透明方块」时发生。相邻两个玻璃、
 *      两片树叶之间的面必须保留——玩家透过它们能看见对方。
 */
import { VertexWriter, BLOCK_LAYOUT } from '../core/buffer'
import { cardinalShade, CARDINAL_LIGHTING } from '../lighting/directions'
import type { BlockVolume } from '@/lib/world/terrain'
import { stateKey } from '@/lib/world/structure'
import { DIR_NORMAL, type BlockGeometry, type FaceDir } from '@/lib/blockGeometry'

export interface VoxelBatch {
  texture: string
  data: Uint8Array
  vertexCount: number
  /** 贴图带透明像素，需要 cutout 程序 */
  cutout: boolean
  /** 贴图有中间 alpha（水、冰、玻璃），必须混合且不写深度 */
  translucent: boolean
}

/** 满亮光照坐标：方块光 15、天空光 15 */
const FULL_LIGHT: [number, number] = [15 * 16, 15 * 16]

/**
 * 植物染色（草地、树叶、藤蔓）。
 *
 * @why 原版按群系取色，一个存档里有十几种绿。这个站点没有群系概念，
 *      取平原的默认值即可——它和游戏里出生点最常见的那种绿是同一个。
 */
const FOLIAGE_TINT: [number, number, number] = [0.549, 0.749, 0.353]

export interface VoxelOptions {
  /** 遍历范围，默认整块体积。调小可以在拖动时只重建脏区域 */
  min?: [number, number, number]
  max?: [number, number, number]
  /** 额外的整体染色，用于区分不同地形层 */
  tint?: [number, number, number]
}

/** 顶点顺序：四边形拆两个三角形，与模型路径保持一致 */
const QUAD_TRIANGLES = [0, 1, 2, 0, 2, 3] as const
/**
 * AO 各向异性时的另一种切分（对角 1-3）。
 *
 * @why 钠（Sodium）与原版都会按角亮度翻转三角形对角，见
 *      `ModelQuadOrientation.orientByBrightness`：br02 = k0+k2 与
 *      br13 = k1+k3 比较，对角亮度和小的一侧当对角线——否则 AO 插值
 *      沿错误的对角出现条带（角落亮暗在斜坡上拉出锯齿对角线）。
 *      没有这一步时，被邻居半遮的面上能看到明显的「之」字亮线。
 */
const QUAD_TRIANGLES_FLIP = [1, 2, 3, 1, 3, 0] as const

/** 法线主轴（0=x 1=y 2=z），由面朝向直接给出，避免每次重算叉积 */
const DIR_AXIS: Record<FaceDir, 0 | 1 | 2> = {
  negX: 0,
  posX: 0,
  negY: 1,
  posY: 1,
  negZ: 2,
  posZ: 2,
}

/**
 * 单格的基础遮蔽值。
 *
 * @constraint 0.2 是原版 `BlockBehaviour.getShadeBrightness` 的常量，
 *      字节码是 `isCollisionShapeFullBlock ? 0.2f : 1.0f`。不是可调的
 *      渐变系数——改动它等于换一套光照模型，和三面档位对不上。
 */
const AO_OCCLUDED = 0.2
const AO_OPEN = 1

/** 每个轴对应的面内两轴，顺序固定，供角点与权重共用 */
const AXIS_PAIR: Record<0 | 1 | 2, [0 | 1 | 2, 0 | 1 | 2]> = {
  0: [1, 2],
  1: [0, 2],
  2: [0, 1],
}

/**
 * 算出这一面四个角的遮蔽值，顺序为 (a1,a2) = (0,0) (1,0) (1,1) (0,1)。
 *
 * @why 先把「面」归一成 4 个角，再让顶点按自己在面内的位置加权——这是钠
 *      的做法（`AoFaceData.initLightData` 填 `ao[4]`，`getBlendedShade`
 *      用权重混合）。反过来按「顶点是否落在格角」二值判断，会让台阶顶面、
 *      耕地侧面、栅栏横杆这些非满格面永远拿不到遮蔽，看上去是平贴的纸片。
 *
 * @constraint 采样层在**沿法线外一格**。查本层会把方块自己算进遮挡，
 *      整面直接压暗。
 */
function faceCornerAo(
  x: number,
  y: number,
  z: number,
  dir: FaceDir,
  solid: (x: number, y: number, z: number) => boolean,
): [number, number, number, number] {
  const n = DIR_NORMAL[dir]
  const [a1, a2] = AXIS_PAIR[DIR_AXIS[dir]]
  const base: [number, number, number] = [x + n[0], y + n[1], z + n[2]]

  const at = (o1: number, o2: number): number => {
    const p: [number, number, number] = [base[0], base[1], base[2]]
    p[a1] += o1
    p[a2] += o2
    return solid(p[0], p[1], p[2]) ? AO_OCCLUDED : AO_OPEN
  }

  const center = at(0, 0)
  const n1 = at(-1, 0)
  const p1 = at(1, 0)
  const n2 = at(0, -1)
  const p2 = at(0, 1)

  // 原版是 (side1 + side2 + corner + center) / 4，四点等权。
  // 两侧都被挡住时 corner 必然也被挡住，结果落到 0.4——这正是"三面遮挡"
  // 那一档，不需要单独写特例。
  return [
    (n1 + n2 + at(-1, -1) + center) * 0.25,
    (p1 + n2 + at(1, -1) + center) * 0.25,
    (p1 + p2 + at(1, 1) + center) * 0.25,
    (n1 + p2 + at(-1, 1) + center) * 0.25,
  ]
}

/**
 * 顶点在面内的位置 → 四角遮蔽的双线性混合。
 *
 * @constraint 顶点坐标是 0..16 的模型单位，必须先夹到 [0,1] 再算权重。
 *      栅栏横杆会伸出到 -2 / 18，不夹会把权重算成负数，出现负亮度。
 *      钠在这里用 `Mth.clamp`，同一个原因。
 */
function blendCornerAo(
  corners: [number, number, number, number],
  dir: FaceDir,
  px: number,
  py: number,
  pz: number,
): number {
  const [a1, a2] = AXIS_PAIR[DIR_AXIS[dir]]
  const p = [px, py, pz]
  const u = Math.min(1, Math.max(0, p[a1]! / 16))
  const v = Math.min(1, Math.max(0, p[a2]! / 16))
  return (
    corners[0] * (1 - u) * (1 - v) + corners[1] * u * (1 - v) + corners[2] * u * v + corners[3] * (1 - u) * v
  )
}

/**
 * 把整块体素变成按纹理分组的三角形批。
 *
 * @constraint 顶点坐标单位是「格」。世界的尺度直接用格，不像模型那样按
 *      16 单位一格归一化——建筑动辄 100 格宽，除以 16 之后相机参数
 *      要跟着换算，多一层换算就多一处能写错的地方。
 */
export function buildVoxelBatches(volume: BlockVolume, geometry: BlockGeometry, options: VoxelOptions = {}): VoxelBatch[] {
  const [sx, sy, sz] = volume.size
  const min = options.min ?? [0, 0, 0]
  const max = options.max ?? [sx, sy, sz]
  const groups = new Map<string, VertexWriter>()

  /**
   * 调色板 → 状态键，一次算好。
   *
   * @why at() 每格要被查 6 次以上，每次现拼 `name[k=v,…]` 字符串会白白
   *      多做几万次字符串分配；调色板就几百条，预成一张表最划算。
   * @why 键里要带属性而不是只带 name：高草的 half=upper/lower、床的
   *      part=head/foot 在烘焙数据里是**两份不同**的模型，只按 name 查
   *      两个格子会画成同一份——「两株一样的草叠在一起」就是这么来的。
   */
  const paletteKeys = volume.palette.map((state) => stateKey(state))

  const at = (x: number, y: number, z: number): string | null => {
    if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) return null
    const index = (y * sz + z) * sx + x
    const paletteIndex = volume.data[index] ?? 0
    if (paletteIndex === 0) return null
    return paletteKeys[paletteIndex] ?? null
  }


  /**
   * 越界一律按"开阔"处理。
   *
   * @why 结构导出的是被切出来的一块，边缘外面是虚空。把边界当实心会让整个
   *      模型的四周镶一圈假阴影，看起来像装进了盒子。
   */
  const solidAt = (x: number, y: number, z: number): boolean => {
    const name = at(x, y, z)
    return name !== null && geometry.isOpaque(name)
  }

  for (let y = min[1]; y < Math.min(max[1], sy); y += 1) {
    for (let z = min[2]; z < Math.min(max[2], sz); z += 1) {
      for (let x = min[0]; x < Math.min(max[0], sx); x += 1) {
        const id = at(x, y, z)
        if (!id) continue
        const refs = geometry.facesOf(id)
        if (refs.length === 0) continue

        for (const ref of refs) {
          // 贴边界的面才做邻接剔除；台阶侧面、栅栏横杆这类内部面一律保留
          if (ref.dir) {
            const [dx, dy, dz] = DIR_NORMAL[ref.dir]
            const neighbor = at(x + dx, y + dy, z + dz)
            if (neighbor && geometry.isOpaque(neighbor)) continue
          }

          const texture = geometry.textureOf(ref.face[20] ?? -1)
          if (!texture) continue

          let writer = groups.get(texture)
          if (!writer) {
            writer = new VertexWriter(BLOCK_LAYOUT, 4096)
            groups.set(texture, writer)
          }

          const shaded = ref.face[22] !== 0
          const shade = shaded ? cardinalShade(ref.dir ? DIR_NORMAL[ref.dir] : [0, 1, 0], CARDINAL_LIGHTING) : 1
          const tinted = (ref.face[21] ?? -1) >= 0
          const tint = options.tint ?? (tinted ? FOLIAGE_TINT : null)
          const r = Math.min(255, Math.round(255 * shade * (tint ? tint[0] : 1)))
          const g = Math.min(255, Math.round(255 * shade * (tint ? tint[1] : 1)))
          const b = Math.min(255, Math.round(255 * shade * (tint ? tint[2] : 1)))

          /**
           * 逐顶点遮蔽：面级算一次四角，顶点只做加权。
           *
           * @performance 四角各要 4 次 `solid` 查询，若放在顶点循环里就是
           *      4 倍重复。结构动辄几万格，这里省下的是百万级的邻接查询。
           */
          let aoCorners: [number, number, number, number] | null = null
          if (shaded && ref.dir) {
            aoCorners = faceCornerAo(x, y, z, ref.dir, solidAt)
          }

          /**
           * 逐角 AO 先算满四个，再按钠的 orientByBrightness 选切分方向：
           * br02（0+2 对角）与 br13（1+3 对角）比较，亮度和大的一侧作对角线。
           * 无 AO 的面（内部面）保持 NORMAL——没有可比较的亮度，翻不翻一样。
           */
          const ks: number[] = []
          for (let corner = 0; corner < 4; corner += 1) {
            const px = ref.face[corner * 3] ?? 0
            const py = ref.face[corner * 3 + 1] ?? 0
            const pz = ref.face[corner * 3 + 2] ?? 0
            ks.push(aoCorners && ref.dir ? blendCornerAo(aoCorners, ref.dir, px, py, pz) : 1)
          }
          const flip =
            aoCorners && ref.dir ? ks[0]! + ks[2]! < ks[1]! + ks[3]! : false
          for (const corner of flip ? QUAD_TRIANGLES_FLIP : QUAD_TRIANGLES) {
            const px = ref.face[corner * 3] ?? 0
            const py = ref.face[corner * 3 + 1] ?? 0
            const pz = ref.face[corner * 3 + 2] ?? 0
            // 两个三角形共用 4 个角，同一个角两处必须用同一个系数，否则接缝处会出现亮线
            const k = ks[corner] ?? 1
            writer.block(
              x + px / 16,
              y + py / 16,
              z + pz / 16,
              Math.round(r * k),
              Math.round(g * k),
              Math.round(b * k),
              255,
              ref.face[12 + corner * 2] ?? 0,
              ref.face[13 + corner * 2] ?? 0,
              FULL_LIGHT[0],
              FULL_LIGHT[1],
            )
          }
        }
      }
    }
  }

  const out: VoxelBatch[] = []
  for (const [texture, writer] of groups) {
    out.push({
      texture,
      data: writer.data(),
      vertexCount: writer.count,
      cutout: geometry.isCutout(texture),
      translucent: geometry.isTranslucent(texture),
    })
  }
  return out
}

/** 体积里非空气方块的数量，用于估算网格规模 */
export function countBlocks(volume: BlockVolume): number {
  let count = 0
  for (let i = 0; i < volume.data.length; i += 1) {
    if (volume.data[i] !== 0) count += 1
  }
  return count
}

/** 六面方向的可读名字，调试用 */
export const FACE_NAMES: FaceDir[] = ['negX', 'posX', 'negY', 'posY', 'negZ', 'posZ']
