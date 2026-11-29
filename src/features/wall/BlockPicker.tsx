/**
 * 方块选择器：一个二级菜单，把全部可铺的完整方块摊开。
 *
 * @why 主面板只放「已选」那几个和入口，方块清单收进弹窗：353 个方块铺在侧栏里
 *      会把面板顶到几屏长，画布再也看不见；而挑方块是低频、需要专注的动作，
 *      弹窗盖住画面反而是合适的。
 * @constraint 带缩略图。方块名「磨制深板岩」和「深板岩瓦」差两个音节，光看名字
 *      挑不出来，最后还是要靠眼睛。
 */
import { useEffect, useMemo, useState } from 'react'
import { Dialog } from '@/ui'
import { TEXTURE_GROUPS, WALL_BLOCKS } from '@/lib/wall'
import { textureSrc } from '@/lib/mc'

interface BlockPickerProps {
  open: boolean
  onClose: () => void
  version: string
  picked: string[]
  onToggle: (id: string) => void
  onClear: () => void
}

export function BlockPicker({ open, onClose, version, picked, onToggle, onClear }: BlockPickerProps) {
  const [family, setFamily] = useState(TEXTURE_GROUPS[0]!.id)
  const [term, setTerm] = useState('')

  // 每次打开都回到「全部 / 无搜索」，否则上次的筛选会一直卡着
  useEffect(() => {
    if (!open) return
    setTerm('')
  }, [open])

  const matched = useMemo(() => {
    const keyword = term.trim().toLowerCase()
    const pool = keyword
      ? WALL_BLOCKS
      : WALL_BLOCKS.filter((block) => block.g === family)
    if (!keyword) return pool
    return pool.filter(
      (block) => block.zh.includes(keyword) || block.id.includes(keyword) || block.tex.includes(keyword),
    )
  }, [term, family])

  return (
    <Dialog open={open} onClose={onClose} label="选择方块" className="modal--picker">
      <div className="picker">
        <header className="picker__head">
          <h2 className="picker__title">
            选择方块
            <span>共 {WALL_BLOCKS.length} 种完整方块 · 可多选</span>
          </h2>
          <input
            className="input"
            type="search"
            placeholder="搜索：木板、羊毛、deepslate…"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
          />
        </header>

        <div className="picker__tabs">
          {TEXTURE_GROUPS.map((group) => (
            <button
              key={group.id}
              type="button"
              className="picker__tab"
              aria-pressed={!term.trim() && group.id === family}
              onClick={() => {
                setTerm('')
                setFamily(group.id)
              }}
            >
              {group.zh}
              <i>{group.items.length}</i>
            </button>
          ))}
        </div>

        <div className="picker__grid">
          {matched.map((block) => {
            const on = picked.includes(block.tex)
            return (
              <button
                key={block.tex}
                type="button"
                className={`block${on ? ' is-on' : ''}`}
                aria-pressed={on}
                onClick={() => onToggle(block.tex)}
                title={block.id}
              >
                <img src={textureSrc(version, block.tex)} alt="" loading="lazy" decoding="async" />
                <span>{block.zh}</span>
              </button>
            )
          })}
          {matched.length === 0 && <p className="picker__empty">没找到这个方块，换个词试试。</p>}
        </div>

        <footer className="picker__foot">
          <span>
            已选 <b>{picked.length}</b> 种
            {/* @constraint 至少留一种，全清等于一面空白墙 */}
            {picked.length === 1 && <i> · 至少留一种</i>}
          </span>
          <button type="button" className="btn btn--ghost" onClick={onClear} disabled={picked.length <= 1}>
            清空
          </button>
          <button type="button" className="btn btn--primary" onClick={onClose}>
            完成
          </button>
        </footer>
      </div>
    </Dialog>
  )
}
