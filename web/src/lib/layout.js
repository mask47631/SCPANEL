/**
 * 布局配置
 *
 * 面板主体 = 若干「行」，每行是一串组件 id。
 * 组件 id 形如 btn.power / ring.shield / tile.speed / block.weapons，
 * 全部登记在 ITEMS 里；配置里出现不认识的 id 一律忽略，
 * 这样以后增删组件不会让老配置打不开。
 *
 * 只存在本机浏览器的 localStorage，不上传、不同步。
 */

import {
  BUTTONS,
  DANGER_BUTTONS,
  GROUPS,
  ROW2_GROUPS,
  CONDITIONAL_GROUPS,
} from '../components/SystemButtons'
import { RINGS, TILES, BLOCKS } from './widgets'

export const SIZE_MIN = 4
export const SIZE_MAX = 10
export const SIZE_STEP = 0.25
export const SIZE_DEFAULT = 6

const KEY = 'scpanel.layout'
const VERSION = 1

const uid = () => 'r' + Math.random().toString(36).slice(2, 9)

/* ============================================================
   组件注册表
   ============================================================ */

/** 按钮所属分组名：沿用原来的分组表，选择器里按它分节 */
function buttonGroup(id) {
  for (const g of [...GROUPS, ...ROW2_GROUPS, ...CONDITIONAL_GROUPS]) {
    if (g.ids.includes(id)) return g.label
  }
  return '其他'
}

export const ITEMS = [
  ...BUTTONS.map((b) => ({
    id: 'btn.' + b.id,
    kind: 'button',
    label: b.label,
    group: buttonGroup(b.id),
    ref: b,
  })),
  ...DANGER_BUTTONS.map((b) => ({
    id: 'btn.' + b.id,
    kind: 'button',
    label: b.label,
    group: '危险操作',
    danger: true,
    ref: b,
  })),
  ...RINGS.map((r) => ({ id: 'ring.' + r.id, kind: 'ring', label: r.label, group: '量表', ref: r })),
  ...TILES.map((t) => ({
    id: 'tile.' + t.id,
    kind: 'tile',
    label: t.label,
    group: t.group,
    ref: t,
  })),
  ...BLOCKS.map((b) => ({
    id: 'block.' + b.id,
    kind: 'block',
    label: b.label,
    group: '区块',
    ref: b,
  })),
]

export const ITEM_BY_ID = new Map(ITEMS.map((i) => [i.id, i]))

/** 选择器的分类页签 */
export const CATS = [
  { id: 'button', label: '按钮' },
  { id: 'ring', label: '圆环' },
  { id: 'tile', label: '数值' },
  { id: 'block', label: '区块' },
]

/* ============================================================
   默认布局
   ============================================================ */

const btn = (...ids) => ids.map((i) => 'btn.' + i)
const ring = (...ids) => ids.map((i) => 'ring.' + i)
const tile = (...ids) => ids.map((i) => 'tile.' + i)

export function defaultLayout() {
  return {
    version: VERSION,
    globalSize: SIZE_DEFAULT,
    rows: [
      { id: 'r-alarm', name: '告警', size: null, items: ['block.annunciator'] },
      {
        id: 'r-main',
        name: '常用',
        // 9rem 时 13 个按钮在 1080p 刚好差一点点排不下，会折成两行；
        // 8rem 能一行排下，省下一整行的高度。
        size: 8,
        items: btn(
          'ready',
          'power',
          'shield',
          'thrust',
          'weapon',
          'gear',
          'lights',
          'doors',
          'master',
          'mode',
          'vtol',
          'transform',
          'ping'
        ),
      },
      {
        id: 'r-assist',
        name: '辅助与角色',
        size: null,
        items: btn(
          'coupled',
          'gsafe',
          'stability',
          'prox',
          'gimbal',
          'stagger',
          'atc',
          'mobiglas',
          'starmap',
          'visor',
          'emote',
          'quantum',
          'dock',
          'hail'
        ),
      },
      {
        id: 'r-read',
        name: '读数',
        size: null,
        // 圆环与数值方块同一套语言（蓝色、只能看），放一行更省高度。
        // 1080p 下这一行正好一行排下，不会被整体缩小太多。
        items: [
          ...ring(
            'shield',
            'hydrogen',
            'quantum',
            'boost',
            'hull',
            'health',
            'oxygen',
            'hunger',
            'thirst'
          ),
          ...tile(
            'speed',
            'radar_altitude',
            'heading',
            'g_load',
            'ext_temp',
            'heart_rate',
            'fps',
            'balance'
          ),
        ],
      },
      {
        id: 'r-ship',
        name: '武器与位置',
        size: null,
        items: ['block.weapons', 'block.location', 'block.contract'],
      },
    ],
  }
}

/* ============================================================
   校验与迁移
   ============================================================ */

/** null = 跟随全局；数值则夹到允许范围内 */
function clampSize(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null
  return Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(v * 100) / 100))
}

/**
 * 把任意输入整理成合法布局。
 * 丢弃：不认识的 id、重复出现的 id、非法行。
 * 保留：空行（用户可能正在往里放东西）。
 */
export function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.rows)) return defaultLayout()

  const seen = new Set()
  const rows = []
  for (const r of raw.rows) {
    if (!r || typeof r !== 'object') continue
    const items = []
    for (const id of Array.isArray(r.items) ? r.items : []) {
      if (typeof id !== 'string' || !ITEM_BY_ID.has(id) || seen.has(id)) continue
      seen.add(id)
      items.push(id)
    }
    rows.push({
      id: typeof r.id === 'string' && r.id ? r.id : uid(),
      name: typeof r.name === 'string' ? r.name.slice(0, 24) : '',
      size: clampSize(r.size),
      items,
    })
  }

  if (rows.length === 0) return defaultLayout()

  const g = clampSize(raw.globalSize)
  return { version: VERSION, globalSize: g === null ? SIZE_DEFAULT : g, rows }
}

/* ============================================================
   读写
   ============================================================ */

export function loadLayout() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultLayout()
    return sanitize(JSON.parse(raw))
  } catch {
    return defaultLayout()
  }
}

export function saveLayout(layout) {
  try {
    localStorage.setItem(KEY, JSON.stringify(layout))
  } catch {
    /* 隐私模式等场景写不进去：布局照常工作，只是不落盘 */
  }
}

export function exportLayout(layout) {
  const blob = new Blob([JSON.stringify(layout, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'scpanel-layout.json'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function importLayout(file) {
  return new Promise((resolve, reject) => {
    const rd = new FileReader()
    rd.onerror = () => reject(new Error('读取文件失败'))
    rd.onload = () => {
      try {
        const raw = JSON.parse(String(rd.result))
        if (!raw || !Array.isArray(raw.rows)) throw new Error('这不是布局文件')
        resolve(sanitize(raw))
      } catch (e) {
        reject(e instanceof Error ? e : new Error('解析失败'))
      }
    }
    rd.readAsText(file)
  })
}

/* ============================================================
   查询
   ============================================================ */

/** 这一行实际用的尺寸：自己设了就用自己的，否则跟随全局 */
export function rowSize(layout, row) {
  return row.size === null ? layout.globalSize : row.size
}

/** 组件在哪一行；没放置返回 -1 */
export function placedRowIndex(layout, id) {
  return layout.rows.findIndex((r) => r.items.includes(id))
}

/** 还没放进任何一行的危险按钮：它们留在底部固定区 */
export function unplacedDanger(layout) {
  const placed = new Set(layout.rows.flatMap((r) => r.items))
  return DANGER_BUTTONS.filter((b) => !placed.has('btn.' + b.id))
}

/* ============================================================
   修改（全部是纯函数，返回新对象）
   ============================================================ */

const mapRow = (layout, rowId, fn) => ({
  ...layout,
  rows: layout.rows.map((r) => (r.id === rowId ? fn(r) : r)),
})

export function setGlobalSize(layout, size) {
  const g = clampSize(size)
  return { ...layout, globalSize: g === null ? layout.globalSize : g }
}

/** patch: { name } 或 { size }（size 传 null 表示改回跟随全局） */
export function patchRow(layout, rowId, patch) {
  return mapRow(layout, rowId, (r) => ({
    ...r,
    ...(patch.name !== undefined ? { name: String(patch.name).slice(0, 24) } : {}),
    ...(patch.size !== undefined ? { size: clampSize(patch.size) } : {}),
  }))
}

export function addRow(layout) {
  const row = { id: uid(), name: `行 ${layout.rows.length + 1}`, size: null, items: [] }
  return { ...layout, rows: [...layout.rows, row] }
}

export function removeRow(layout, rowId) {
  return { ...layout, rows: layout.rows.filter((r) => r.id !== rowId) }
}

/** dir: -1 上移 / +1 下移 */
export function moveRow(layout, rowId, dir) {
  const i = layout.rows.findIndex((r) => r.id === rowId)
  const j = i + dir
  if (i < 0 || j < 0 || j >= layout.rows.length) return layout
  const rows = [...layout.rows]
  const [it] = rows.splice(i, 1)
  rows.splice(j, 0, it)
  return { ...layout, rows }
}

/** 把组件从当前位置移除（未放置的组件直接消失，需要重新添加） */
export function removeItem(layout, id) {
  return { ...layout, rows: layout.rows.map((r) => ({ ...r, items: r.items.filter((x) => x !== id) })) }
}

/** 把组件移到目标行末尾；它原来所在的行会被移除该组件 */
export function moveItemToRow(layout, id, rowId) {
  const target = layout.rows.find((r) => r.id === rowId)
  if (!target || target.items.includes(id)) return layout
  const cleaned = removeItem(layout, id)
  return mapRow(cleaned, rowId, (r) => ({ ...r, items: [...r.items, id] }))
}

/** 批量加入某一行（组件选择器）：已在别处的会被移过来 */
export function addItemsToRow(layout, rowId, ids) {
  let next = layout
  for (const id of ids) next = moveItemToRow(next, id, rowId)
  return next
}

/** 行内前移 / 后移一位 */
export function moveItemInRow(layout, id, dir) {
  const ri = placedRowIndex(layout, id)
  if (ri < 0) return layout
  const row = layout.rows[ri]
  const i = row.items.indexOf(id)
  const j = i + dir
  if (j < 0 || j >= row.items.length) return layout
  const items = [...row.items]
  const [it] = items.splice(i, 1)
  items.splice(j, 0, it)
  return mapRow(layout, row.id, (r) => ({ ...r, items }))
}
