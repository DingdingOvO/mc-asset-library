import { MC_BASE as BASE, textureSrc } from './mc'
import { fetchWithRetry } from './net'

/**
 * 一个容器的布局，来自 scripts/extract-containers.py 对反编译源码的提取。
 * @why 槽位坐标不是 UI 自己排的：游戏里 addSlot(new Slot(..., x, y)) 决定位置，
 *      面板尺寸与背景切片来自 AbstractContainerScreen 的 super(...) 与 extractBackground。
 *      自己按"看起来差不多"排版，箱子背包第一行就会差 1px，热键栏间距也不对。
 */
export interface ContainerDef {
  id: string
  name: string
  /** 对应的 AbstractContainerMenu 子类 */
  menu: string
  /** 对应的 AbstractContainerScreen 子类 */
  screen: string
  /** 面板逻辑尺寸（GUI 像素），绘制时整体缩放 */
  width: number
  height: number
  /** 背景纹理资源路径，例如 textures/gui/container/generic_54.png；快捷栏为 null */
  texture: string | null
  /** 背景切片。箱子是两段（上盖 + 玩家背包），其余是一整块 */
  draws: ContainerDraw[]
  /** 标题文本，取自 en_us.json 的 container.* 键 */
  titleText: string
  /** 玩家背包标签文本 */
  labelText: string
  /** 同上，取自 zh_cn.json；缺语言文件时为空串 */
  titleTextZh: string
  labelTextZh: string
  title: { x: number; y: number }
  inventoryLabel: { x: number; y: number }
  /**
   * 这个界面实际要画哪几行文字。
   * @why 不是所有屏幕都画标题和"物品栏"：玩家背包只画标题、信标一行都不画、
   *      村民的标题居中带等级。照基类硬画会出现两个"物品栏"，信标的标题还会
   *      压在效果按钮上。
   */
  labelSpec: LabelSpec[]
  tradesText: string
  tradesTextZh: string
  /** 槽位，下标即 addSlot 顺序 */
  slots: { x: number; y: number }[]
  /** 可变状态的可调项，界面据此自动生成控件 */
  controls: ContainerControl[]
  /** 随状态变化的绘制层（火焰、气泡、信标按钮…） */
  layers: ContainerLayer[]
}

/**
 * 动态层：原版 renderBg / extractLabels 里的即时绘制。
 *
 * @why 用结构化字段而不是表达式字符串。`Mth.ceil(v * 24)` 这类式子交给求值器
 *      在 0、负数、浮点边界上几乎必错，而且错了不报错——只是条子短一像素，
 *      肉眼看不出来。每种层只有一种解释，前端一个 switch 就够。
 */
export type ContainerLayer =
  | {
      kind: 'progress'
      sprite: string
      x: number
      y: number
      w: number
      h: number
      axis: 'x' | 'y'
      align?: 'start' | 'end'
      /** value=1 时的像素长度 */
      scale?: number
      /** 在 scale 结果上追加的常量（熔炉火焰的 +1） */
      offset?: number
      /** 长度上限，默认取 w / h */
      max?: number
      /** 离散长度表，按下标取（酿造台气泡） */
      table?: number[]
      value: string
      when?: string
    }
  | {
      kind: 'sprite'
      sprite: string
      /** value 为 false 时改用这张 */
      unset?: string
      x: number
      y: number
      w: number
      h: number
      value?: string
      when?: string
    }
  | {
      kind: 'effect-button'
      x: number
      y: number
      tier: number
      effect: string
      slot: 'primary' | 'secondary'
    }
  | { kind: 'enchant-row'; row: number; x: number; y: number; w: number; h: number }
  | {
      kind: 'text'
      /** 本地化键，提取时已展开成 textEn / textZh */
      text: string
      textEn?: string
      textZh?: string
      cx: number
      y: number
    }
  | {
      kind: 'cost'
      right: number
      y: number
      value: string
      /** 提取时展开的本地化文本，%1$s 是等级消耗的占位 */
      costEn?: string
      costZh?: string
      expensiveEn?: string
      expensiveZh?: string
    }
  | {
      kind: 'select'
      sprite: string
      x: number
      y: number
      w: number
      h: number
      step: number
      value: string
    }
  | {
      /**
       * HUD 的「十格图标行」：心 / 护甲 / 饥饿 / 氧气。
       *
       * @why 不展开成 40 个带数值 when 的 sprite 层：一行是一个语义单元
       *      （i·2+1 < v 画满格、== v 画半格），拆散了 JSON 又大又难读。
       *      坐标全部来自 26.3 Hud.java 的反编译（extractHearts /
       *      extractArmor / extractFood / extractAirBubbles）。
       */
      kind: 'hud-rows'
      /** 行类型：心画容器底，护甲/饥饿/氧气为 0 时整行不画（照源码） */
      row: 'hearts' | 'armor' | 'food' | 'air' | 'level'
      x: number
      y: number
      /** rtl：从右往左排（饥饿、氧气在原版里是右半镜像） */
      dir: 'ltr' | 'rtl'
      value: string
    }

export type ContainerControl =
  | { key: string; type: 'bool'; label: string; default: boolean }
  | { key: string; type: 'range'; label: string; default: number }
  | { key: string; type: 'int'; label: string; default: number; min: number; max: number }
  | { key: string; type: 'effect'; label: string; default: string }

/** 节点的参数值。数字与布尔混用，effect 是效果 id 字符串 */
export type ParamValue = number | boolean | string

export interface LabelSpec {
  src: 'title' | 'label' | 'trades'
  /** left 用 x 作起点，center 用 cx 作中心 */
  align: 'left' | 'center'
  x?: number
  y?: number
  cx?: number
}

export interface ContainerDraw {
  dx: number
  dy: number
  u: number
  v: number
  w: number
  h: number
  texW: number
  texH: number
}

/** 信标效果按钮的显示名，中英各一份 */
export interface EffectName {
  id: string
  en: string
  zh: string
}

export interface ContainerFile {
  source: string
  containers: ContainerDef[]
  effects: EffectName[]
}

const cache = new Map<string, Promise<ContainerFile>>()

export function loadContainers(version: string): Promise<ContainerFile> {
  const hit = cache.get(version)
  if (hit) return hit
  const task = (async () => {
    // @constraint 必须带 ?v=：URL 里没有版本，改完数据用户会一直拿到浏览器缓存的
    //      旧布局（实测分享站点上 hotbar 根本没出现，因为 27KB 的旧 JSON 被钉住了）。
    const response = await fetchWithRetry(`${BASE}/${version}/containers.json?v=${__BUILD_ID__}`)
    if (!response.ok) throw new Error(`容器布局加载失败：${response.status}`)
    const data = (await response.json()) as ContainerFile
    /**
     * 内置的「玩家状态 HUD」不是容器（无菜单无槽位），但做视频时它和箱子、
     * 熔炉一样是「往画布上摆的一件 GUI」。合并进清单，工作台零改动接入。
     */
    return { ...data, containers: [...data.containers, HUD_PLAYER_DEF] }
  })()
  cache.set(version, task)
  return task
}

/**
 * 容器背景纹理的 URL。
 * @constraint 派生数据里存的是 assets 相对路径（textures/gui/...），站点按
 *      mc-assets/<version>/ 平铺，所以要去掉开头的 textures/ 再走统一的
 *      textureSrc —— 否则会拼成 .../textures/textures/gui/...。
 */
/**
 * 玩家状态 HUD（心 / 护甲 / 饥饿 / 氧气 / 经验条 / 等级 / 准星）。
 *
 * 坐标逐条来自 26.3 net.minecraft.client.gui.Hud 的反编译（CFR）：
 *   xLeft = W/2−91, xRight = W/2+91, yLineBase = H−39（extractHearts）
 *   armor: yLineBase−10（单排, extractArmor）
 *   food:  xRight−i·8−9（extractFood，右半镜像）
 *   air:   yLineBase−10（extractAirBubbles，右侧）
 *   经验条: (W−182)/2, H−29（ExperienceBar.left/top）
 *   等级:  居中, y = H−24−lineHeight−2（extractExperienceLevel）
 *   准星:  (W−15)/2, (H−15)/2（extractCrosshair）
 * 画布取 480×270（1920×1080 的 GUI×4）。材质在 gui/sprites/hud/ 下。
 */
const HUD_W = 480
const HUD_H = 270
export const HUD_PLAYER_DEF: ContainerDef = {
  id: 'hud_player',
  name: '玩家状态 HUD',
  menu: '—',
  screen: 'Hud',
  width: HUD_W,
  height: HUD_H,
  texture: null,
  draws: [],
  titleText: '',
  labelText: '',
  titleTextZh: '',
  labelTextZh: '',
  title: { x: 0, y: 0 },
  inventoryLabel: { x: 0, y: 0 },
  labelSpec: [],
  tradesText: '',
  tradesTextZh: '',
  slots: [],
  controls: [
    { key: 'health', type: 'int', label: '生命（半心数）', default: 20, min: 0, max: 20 },
    { key: 'armor', type: 'int', label: '护甲', default: 0, min: 0, max: 20 },
    { key: 'food', type: 'int', label: '饥饿', default: 20, min: 0, max: 20 },
    { key: 'air', type: 'int', label: '氧气泡（0=不显示）', default: 0, min: 0, max: 20 },
    { key: 'level', type: 'int', label: '经验等级（0=不显示）', default: 0, min: 0, max: 99 },
    { key: 'exp', type: 'int', label: '经验条 %', default: 0, min: 0, max: 100 },
    { key: 'crosshair', type: 'bool', label: '准星', default: true },
  ],
  layers: [
    // 准星（居中 15×15）
    { kind: 'sprite', sprite: 'hud/crosshair', x: (HUD_W - 15) / 2, y: (HUD_H - 15) / 2, w: 15, h: 15, value: 'crosshair' },
    // 心（左半，yLineBase = H−39）
    { kind: 'hud-rows', row: 'hearts', x: HUD_W / 2 - 91, y: HUD_H - 39, dir: 'ltr', value: 'health' },
    // 护甲（心上方一行；armor=0 整行不画）
    { kind: 'hud-rows', row: 'armor', x: HUD_W / 2 - 91, y: HUD_H - 39 - 10, dir: 'ltr', value: 'armor' },
    // 饥饿（右半镜像）
    { kind: 'hud-rows', row: 'food', x: HUD_W / 2 + 91, y: HUD_H - 39, dir: 'rtl', value: 'food' },
    // 氧气（饥饿上方；air=0 整行不画）
    { kind: 'hud-rows', row: 'air', x: HUD_W / 2 + 91, y: HUD_H - 39 - 10, dir: 'rtl', value: 'air' },
    // 经验条（背景 + 进度；y = H−29）
    { kind: 'sprite', sprite: 'hud/experience_bar_background', x: (HUD_W - 182) / 2, y: HUD_H - 29, w: 182, h: 5 },
    { kind: 'progress', sprite: 'hud/experience_bar_progress', x: (HUD_W - 182) / 2, y: HUD_H - 29, w: 182, h: 5, axis: 'x', scale: 183, value: 'exp' },
    // 等级数字（绿色 0x80FF20，y = H−24−9−2；0 = 不画）
    { kind: 'hud-rows', row: 'level', x: HUD_W / 2, y: HUD_H - 24 - 9 - 2, dir: 'ltr', value: 'level' },
  ],
}

export function containerTextureSrc(version: string, texture: string): string {
  return textureSrc(version, texture.replace(/^textures\//, '').replace(/\.png$/, ''))
}
