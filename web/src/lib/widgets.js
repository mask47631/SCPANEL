/**
 * 可放置组件的数据定义
 *
 * 布局里的每个组件都对应这里的一条定义：id + 中文名 + 取数函数。
 * 组件本身不关心自己被放在哪一行——渲染由 Item.jsx 统一分发。
 *
 * 取数函数统一返回「已格式化好的字符串」或 undefined：
 * undefined 表示没有这项数据，渲染成 '-'，与真实的 0 区分开。
 */

import {
  opt,
  ratio,
  gaugeRatio,
  fmtNum,
  fmtInt,
  fmtAuec,
  fmtBytes,
  fmtSpeed,
  fmtAlt,
  enumName,
} from './telemetry'

const inst = (f) => opt(f, 'vehicle', 'state', 'flight', 'instruments')
const env = (f) => opt(f, 'actor', 'environment')
const vitals = (f) => opt(f, 'actor', 'vitals')
const state = (f) => opt(f, 'actor', 'state')
const dbg = (f) => opt(f, 'game', 'debug')

/** 数值 → 固定小数位的字符串；不是数值则返回 undefined */
const fixed = (v, digits, unit = '') =>
  typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) + unit : undefined

/* ============================================================
   圆环量表
   segments 有值 → 分段圆环（可调量）；没有 → 连续圆环（不可调量）
   ============================================================ */

export const RINGS = [
  {
    id: 'shield',
    label: '护盾',
    segments: 40,
    get: (f) => ratio(opt(f, 'vehicle', 'state', 'shields', 'level')),
  },
  {
    id: 'hydrogen',
    label: '氢燃料',
    segments: 24,
    get: (f) => ratio(opt(inst(f), 'hydrogen_fuel')),
  },
  {
    id: 'quantum',
    label: '量子燃料',
    segments: 12,
    get: (f) => ratio(opt(inst(f), 'quantum_fuel')),
  },
  {
    id: 'boost',
    label: '推进储备',
    segments: 10,
    get: (f) => ratio(opt(inst(f), 'boost', 'reserves')),
  },
  { id: 'hull', label: '船体', get: (f) => ratio(opt(f, 'vehicle', 'state', 'health')) },
  { id: 'health', label: '生命', get: (f) => gaugeRatio(opt(vitals(f), 'health')) },
  { id: 'oxygen', label: '氧气', get: (f) => gaugeRatio(opt(vitals(f), 'oxygen')) },
  { id: 'hunger', label: '饱食', get: (f) => gaugeRatio(opt(vitals(f), 'hunger')) },
  { id: 'thirst', label: '口渴', get: (f) => gaugeRatio(opt(vitals(f), 'thirst')) },
]

/* ============================================================
   数值方块
   ============================================================ */

/** 干扰弹数量：同类型多个发射器时求和；一个都没有则返回 undefined */
function countermeasure(f, type) {
  const list = opt(f, 'weapons', 'countermeasures')
  if (!Array.isArray(list)) return undefined
  const hit = list.filter((c) => c && c.type === type)
  if (hit.length === 0) return undefined
  const sum = hit.reduce((a, c) => a + (typeof c.amount === 'number' ? c.amount : 0), 0)
  return fmtInt(sum)
}

export const TILES = [
  // ---- 飞行 ----
  { id: 'speed', label: '速度', group: '飞行', get: (f) => fmtSpeed(opt(inst(f), 'speed')) },
  {
    id: 'radar_altitude',
    label: '雷达高度',
    group: '飞行',
    get: (f) => fmtAlt(opt(inst(f), 'radar_altitude')),
  },
  { id: 'altitude', label: '海拔', group: '飞行', get: (f) => fmtAlt(opt(inst(f), 'altitude')) },
  {
    id: 'vertical_speed',
    label: '垂直速度',
    group: '飞行',
    get: (f) => fmtSpeed(opt(inst(f), 'vertical_speed_indicator')),
  },
  {
    id: 'air_density',
    label: '大气密度',
    group: '飞行',
    get: (f) => fixed(opt(inst(f), 'atmospheric_density'), 2, ' kg/m³'),
  },
  {
    id: 'heading',
    label: '航向',
    group: '飞行',
    get: (f) => fixed(opt(inst(f), 'heading'), 0, '°'),
  },
  {
    id: 'g_load',
    label: '过载',
    group: '飞行',
    get: (f) => fixed(opt(inst(f), 'g_meter', 'current'), 2, ' G'),
  },
  {
    id: 'g_load_max',
    label: '峰值过载',
    group: '飞行',
    get: (f) => fixed(opt(inst(f), 'g_meter', 'max'), 2, ' G'),
  },

  // ---- 环境 ----
  {
    id: 'ext_temp',
    label: '外部温度',
    group: '环境',
    get: (f) => fixed(opt(env(f), 'external_temperature'), 1, ' °C'),
  },
  {
    id: 'breathable',
    label: '可呼吸',
    group: '环境',
    get: (f) => {
      const v = opt(env(f), 'breathable_atmosphere')
      return typeof v === 'boolean' ? (v ? '是' : '否') : undefined
    },
  },
  {
    id: 'radiation',
    label: '辐射',
    group: '环境',
    get: (f) => fixed(opt(env(f), 'ambient_radiation_rate'), 2),
  },

  // ---- 体征 ----
  {
    id: 'body_temp',
    label: '体温',
    group: '体征',
    get: (f) => fixed(opt(vitals(f), 'body_temperature', 'current'), 1, ' °C'),
  },
  {
    id: 'heart_rate',
    label: '心率',
    group: '体征',
    get: (f) => fixed(opt(vitals(f), 'heart_rate'), 0, ' bpm'),
  },
  {
    id: 'gravity',
    label: '重力',
    group: '体征',
    get: (f) => fixed(opt(vitals(f), 'gravity'), 2, ' G'),
  },
  {
    id: 'pressure',
    label: '气压',
    group: '体征',
    get: (f) => fixed(opt(vitals(f), 'pressure'), 2, ' atm'),
  },

  // ---- 账户 ----
  { id: 'player', label: '玩家', group: '账户', get: (f) => opt(state(f), 'player_name') },
  { id: 'balance', label: '余额', group: '账户', get: (f) => fmtAuec(opt(state(f), 'uec_balance')) },
  { id: 'crime', label: '犯罪等级', group: '账户', get: (f) => fmtInt(opt(state(f), 'crime_stat')) },
  {
    id: 'locomotion',
    label: '移动方式',
    group: '账户',
    get: (f) => enumName('locomotion', opt(state(f), 'locomotion')),
  },
  {
    id: 'crew_role',
    label: '职责',
    group: '账户',
    get: (f) => {
      const v = opt(state(f), 'crew_role')
      return v && v !== 'ACTOR_CREW_ROLE_UNSPECIFIED' ? enumName('crewRole', v) : undefined
    },
  },
  {
    id: 'operator_mode',
    label: '操作模式',
    group: '账户',
    get: (f) => {
      const v = opt(state(f), 'operator_mode')
      return v ? enumName('operatorMode', v) : undefined
    },
  },

  // ---- 性能（需要游戏内开启 Game Telemetry Debug Info）----
  { id: 'fps', label: 'FPS', group: '性能', get: (f) => fmtNum(opt(dbg(f), 'fps'), 1) },
  {
    id: 'frame_time',
    label: '帧时间',
    group: '性能',
    get: (f) => {
      const v = opt(dbg(f), 'frame_time_ms')
      return typeof v === 'number' ? v.toFixed(1) + ' ms' : undefined
    },
  },
  {
    id: 'main_thread',
    label: '主线程',
    group: '性能',
    get: (f) => {
      const v = opt(dbg(f), 'main_thread_ms')
      return typeof v === 'number' ? v.toFixed(1) + ' ms' : undefined
    },
  },
  {
    id: 'render_thread',
    label: '渲染线程',
    group: '性能',
    get: (f) => {
      const v = opt(dbg(f), 'render_thread_ms')
      return typeof v === 'number' ? v.toFixed(1) + ' ms' : undefined
    },
  },
  {
    id: 'gpu',
    label: 'GPU',
    group: '性能',
    get: (f) => {
      const v = opt(dbg(f), 'gpu_ms')
      return typeof v === 'number' ? v.toFixed(1) + ' ms' : undefined
    },
  },
  {
    id: 'vram',
    label: '显存',
    group: '性能',
    get: (f) => {
      const v = opt(dbg(f), 'vram')
      return v && typeof v.used_mb === 'number'
        ? fmtBytes(v.used_mb) + ' / ' + fmtBytes(v.budget_mb)
        : undefined
    },
  },
  {
    id: 'ping',
    label: '延迟',
    group: '性能',
    get: (f) => {
      const v = opt(dbg(f), 'network', 'ping_ms')
      return typeof v === 'number' ? v.toFixed(0) + ' ms' : undefined
    },
  },
  {
    id: 'net_in',
    label: '下行',
    group: '性能',
    get: (f) => {
      const v = opt(dbg(f), 'network', 'bits_per_second_in')
      return typeof v === 'number' ? (v / 1e6).toFixed(2) + ' Mbps' : undefined
    },
  },
  {
    id: 'net_out',
    label: '上行',
    group: '性能',
    get: (f) => {
      const v = opt(dbg(f), 'network', 'bits_per_second_out')
      return typeof v === 'number' ? (v / 1e6).toFixed(2) + ' Mbps' : undefined
    },
  },
  {
    id: 'server_fps',
    label: '服务器 FPS',
    group: '性能',
    get: (f) => fmtNum(opt(dbg(f), 'server', 'fps'), 1),
  },
  { id: 'shard', label: '分片', group: '性能', get: (f) => opt(dbg(f), 'shard_id') },

  // ---- 武器 ----
  {
    id: 'decoy',
    label: '诱饵',
    group: '武器',
    get: (f) => countermeasure(f, 'COUNTERMEASURE_TYPE_DECOY'),
  },
  {
    id: 'noise',
    label: '干扰弹',
    group: '武器',
    get: (f) => countermeasure(f, 'COUNTERMEASURE_TYPE_NOISE'),
  },
]

/* ============================================================
   整块区块
   full = true 的区块独占一行（告警灯）；其余区块可并排，放不下自动换行
   ============================================================ */

export const BLOCKS = [
  { id: 'annunciator', label: '告警灯', full: true },
  { id: 'weapons', label: '武器' },
  { id: 'location', label: '位置' },
  { id: 'contract', label: '追踪合约' },
]
