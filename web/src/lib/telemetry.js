/**
 * 遥测数据访问层
 *
 * 后端用 protojson 序列化，零值字段整键缺失（proto3 语义）。
 * 所以这里所有读取都走 opt()，区分「字段不存在」与「值为 0」。
 * 这一点很关键：把「没数据」渲染成 0 会让玩家误读成「没油了」。
 */

/** 安全读取深层字段，缺失返回 undefined */
export function opt(obj, ...path) {
  let cur = obj
  for (const key of path) {
    if (cur === null || cur === undefined) return undefined
    cur = cur[key]
  }
  return cur
}

/** 读取数值，缺失返回 fallback */
export function num(obj, path, fallback) {
  const v = typeof path === 'string' ? opt(obj, path) : opt(obj, ...path)
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

/** 读取字符串，缺失返回 fallback */
export function str(obj, path, fallback = '') {
  const v = typeof path === 'string' ? opt(obj, path) : opt(obj, ...path)
  return typeof v === 'string' ? v : fallback
}

/** Gauge 结构 { current, max } → 0..1 比例；无数据返回 undefined */
export function gaugeRatio(g) {
  if (!g) return undefined
  const cur = g.current
  const max = g.max
  if (typeof cur !== 'number') return undefined
  if (typeof max !== 'number' || max <= 0) return undefined
  return Math.max(0, Math.min(1, cur / max))
}

/** 0..1 的浮点 → 0..1，缺失返回 undefined */
export function ratio(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined
  return Math.max(0, Math.min(1, v))
}

/* ============================================================
   格式化
   ============================================================ */

export function fmtPct(r, digits = 0) {
  if (r === undefined) return '-'
  return (r * 100).toFixed(digits) + '%'
}

export function fmtNum(v, digits = 0) {
  if (v === undefined || v === null) return '-'
  return Number(v).toFixed(digits)
}

export function fmtInt(v) {
  if (v === undefined || v === null) return '-'
  return Math.round(v).toLocaleString('en-US')
}

export function fmtAuec(v) {
  if (v === undefined || v === null) return '-'
  // int64 经 protojson 序列化为字符串
  const n = typeof v === 'string' ? Number(v) : v
  if (!Number.isFinite(n)) return '-'
  return n.toLocaleString('en-US') + ' aUEC'
}

export function fmtBytes(mb) {
  if (typeof mb !== 'number') return '-'
  return Math.round(mb).toLocaleString('en-US') + ' MB'
}

export function fmtSpeed(ms) {
  if (typeof ms !== 'number') return '-'
  return Math.round(ms) + ' m/s'
}

export function fmtAlt(m) {
  if (typeof m !== 'number') return '-'
  if (Math.abs(m) >= 1000) return (m / 1000).toFixed(1) + ' km'
  return Math.round(m) + ' m'
}

/* ============================================================
   飞船名
   遥测给的是 "起源 M80\nOrigin M80"，中英双行带换行符
   ============================================================ */

export function splitShipName(raw) {
  if (!raw || typeof raw !== 'string') return { main: '-', sub: '' }
  const parts = raw.split('\n').map((s) => s.trim()).filter(Boolean)
  if (parts.length === 0) return { main: '-', sub: '' }
  if (parts.length === 1) return { main: parts[0], sub: '' }
  return { main: parts[0], sub: parts.slice(1).join(' ') }
}

/* ============================================================
   武器类名 → 可读名
   遥测 name 是带实例后缀的内部类名，不是显示名
   例：BEHR_LaserCannon_S4_1013473913454 → Behring 激光炮 S4
   ============================================================ */

const MAKER = {
  BEHR: 'Behring',
  ESPR: 'Esperia',
  AEGS: 'Aegis',
  ANVL: 'Anvil',
  DRAK: 'Drake',
  MISC: 'MISC',
  RSI: 'RSI',
  CRUS: 'Crusader',
  ORIG: 'Origin',
  BANU: 'Banu',
  VNCL: 'Vanguard',
  KRNL: 'Kronos',
  TALN: 'Talus',
  MXOX: 'MaxOx',
  AMRS: 'Ammunition',
  GATS: 'Gatac',
  ARCC: 'ArcCorp',
  CONS: 'Consolidated',
  HRST: 'Hurston',
  THCN: 'Thermex',
  TMBL: 'Tumble',
}

// [匹配规则, 完整名, 方块里显示的短名]
// 短名统一控制在 4 个汉字以内：武器方块只有按钮那么宽，再长就出框了。
const WEAPON_TYPE = [
  [/LaserCannon/i, '激光炮', '激光炮'],
  [/LaserRepeater/i, '激光连射炮', '激光连射'],
  [/LaserScattergun/i, '激光散射炮', '激光散射'],
  [/BallisticCannon/i, '弹道炮', '弹道炮'],
  [/BallisticRepeater/i, '弹道连射炮', '弹道连射'],
  [/BallisticScattergun/i, '弹道散射炮', '弹道散射'],
  [/MassDriver/i, '质量投射炮', '质量投射'],
  [/Railgun/i, '轨道炮', '轨道炮'],
  [/Tachyon/i, '快子炮', '快子炮'],
  [/Plasma/i, '等离子炮', '等离子炮'],
  [/Missile/i, '导弹', '导弹'],
  [/Torpedo/i, '鱼雷', '鱼雷'],
  [/Gimbal/i, '万向炮', '万向炮'],
  [/Mining/i, '采矿激光', '采矿激光'],
  [/Salvage/i, '打捞激光', '打捞激光'],
  [/Tractor/i, '牵引光束', '牵引光束'],
]

/**
 * 从类名解析可读武器名；解析不出来时回退到类名主体。
 *
 * name  完整名（进悬停提示）
 * short 方块里显示的短名；认不出型号时退到厂商名，再退到类名主体
 * size  尺寸（S1–S12），没有则为空串
 */
export function weaponName(raw) {
  if (!raw || typeof raw !== 'string') return { name: '-', size: '', short: '-' }

  // 去掉实例后缀（末尾的长数字段）
  const core = raw.replace(/_\d{6,}$/, '')
  const sizeMatch = core.match(/_(S\d+)$/i)
  const size = sizeMatch ? sizeMatch[1].toUpperCase() : ''
  const head = sizeMatch ? core.slice(0, sizeMatch.index) : core

  const segs = head.split('_').filter(Boolean)
  if (segs.length === 0) return { name: raw, size, short: raw }

  const maker = MAKER[segs[0].toUpperCase()]
  const rest = segs.slice(1).join('_')

  let type = ''
  let short = ''
  for (const [re, label, s] of WEAPON_TYPE) {
    if (re.test(rest)) {
      type = label
      short = s
      break
    }
  }

  const name =
    maker && type
      ? `${maker} ${type}`
      : type
        ? type
        : maker
          ? `${maker} ${rest || ''}`.trim()
          : head || raw

  return { name, size, short: short || maker || head || raw }
}

/* ============================================================
   枚举 → 中文
   protojson 默认输出枚举名字符串
   ============================================================ */

const ENUM = {
  gameState: {
    GAME_STATE_UNSPECIFIED: '未知',
    GAME_STATE_FRONT_END: '前端',
    GAME_STATE_LOADING: '加载中',
    GAME_STATE_IN_GAME: '游戏中',
  },
  locomotion: {
    ACTOR_LOCOMOTION_STATE_UNSPECIFIED: '-',
    ACTOR_LOCOMOTION_STATE_ON_FOOT: '步行',
    ACTOR_LOCOMOTION_STATE_EVA: '舱外',
    ACTOR_LOCOMOTION_STATE_SEATED: '落座',
  },
  crewRole: {
    ACTOR_CREW_ROLE_UNSPECIFIED: '-',
    ACTOR_CREW_ROLE_PILOT: '驾驶',
    ACTOR_CREW_ROLE_GUNNER: '炮手',
    ACTOR_CREW_ROLE_CREW: '乘员',
  },
  operatorMode: {
    ACTOR_OPERATOR_MODE_UNSPECIFIED: '-',
    ACTOR_OPERATOR_MODE_INACTIVE: '未激活',
    ACTOR_OPERATOR_MODE_FLIGHT: '飞行',
    ACTOR_OPERATOR_MODE_COMBAT: '战斗',
    ACTOR_OPERATOR_MODE_TURRET: '炮塔',
    ACTOR_OPERATOR_MODE_MISSILE: '导弹',
    ACTOR_OPERATOR_MODE_SCANNING: '扫描',
    ACTOR_OPERATOR_MODE_MINING: '采矿',
    ACTOR_OPERATOR_MODE_QUANTUM_NAVIGATION: '量子导航',
    ACTOR_OPERATOR_MODE_REFUEL: '加油',
    ACTOR_OPERATOR_MODE_SALVAGE: '打捞',
  },
  masterMode: {
    VEHICLE_MASTER_MODE_UNSPECIFIED: '-',
    VEHICLE_MASTER_MODE_NAVIGATION: 'NAV',
    VEHICLE_MASTER_MODE_SCM: 'SCM',
    VEHICLE_MASTER_MODE_STEALTH: '隐身',
  },
  quantum: {
    QUANTUM_TRAVEL_STATE_UNSPECIFIED: '-',
    QUANTUM_TRAVEL_STATE_OFF: '关闭',
    QUANTUM_TRAVEL_STATE_IDLE: '待命',
    QUANTUM_TRAVEL_STATE_ALIGNING: '校准中',
    QUANTUM_TRAVEL_STATE_TRAVELING: '跃迁中',
    QUANTUM_TRAVEL_STATE_COOLDOWN: '冷却中',
  },
  doorOpen: {
    DOOR_OPEN_STATE_UNSPECIFIED: '-',
    DOOR_OPEN_STATE_OPENED: '开启',
    DOOR_OPEN_STATE_CLOSED: '关闭',
  },
  doorLock: {
    DOOR_LOCK_STATE_UNSPECIFIED: '-',
    DOOR_LOCK_STATE_LOCKED: '已锁',
    DOOR_LOCK_STATE_UNLOCKED: '未锁',
  },
  deployment: {
    VEHICLE_COMPONENT_DEPLOYMENT_STATE_UNSPECIFIED: '-',
    VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED: '收起',
    VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING: '展开中',
    VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED: '已放下',
    VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING: '收起中',
  },
  countermeasure: {
    COUNTERMEASURE_TYPE_UNSPECIFIED: '-',
    COUNTERMEASURE_TYPE_DECOY: '诱饵',
    COUNTERMEASURE_TYPE_NOISE: '干扰弹',
  },
  vehicleType: {
    VEHICLE_TYPE_UNSPECIFIED: '-',
    VEHICLE_TYPE_SPACESHIP: '飞船',
    VEHICLE_TYPE_GROUND: '地面载具',
    VEHICLE_TYPE_GRAVLEV: '悬浮载具',
    VEHICLE_TYPE_BOAT: '船',
  },
}

export function enumName(group, value) {
  const map = ENUM[group]
  if (!map) return '-'
  if (value === undefined || value === null) return '-'
  return map[value] ?? String(value)
}

/* ============================================================
   告警灯
   ============================================================ */

export const LAMPS = [
  { key: 'pwr', label: '电力' },
  { key: 'wpn', label: '武器' },
  { key: 'thr', label: '推进' },
  { key: 'shld', label: '护盾' },
  { key: 'cool', label: '冷却' },
  { key: 'qdrv', label: '量子' },
  { key: 'radr', label: '雷达' },
  { key: 'prox', label: '近距' },
  { key: 'hit', label: '受击' },
  { key: 'misl', label: '导弹' },
]

/**
 * 告警灯状态 → CSS 类
 * NOMINAL 白底 / OFF 暗描边 / MINOR 琥珀描边 / MAJOR 红底
 * MINOR_FLASHING / MAJOR_FLASHING 额外加 blink
 */
export function lampClass(state) {
  if (!state || typeof state !== 'string') return 'lamp'
  if (state === 'ANNUNCIATOR_STATE_NOMINAL') return 'lamp nominal'
  if (state.startsWith('ANNUNCIATOR_STATE_MINOR')) {
    return state.endsWith('FLASHING') ? 'lamp minor blink' : 'lamp minor'
  }
  if (state.startsWith('ANNUNCIATOR_STATE_MAJOR')) {
    return state.endsWith('FLASHING') ? 'lamp major blink' : 'lamp major'
  }
  // OFF 与 UNSPECIFIED 都是暗描边
  return 'lamp'
}

/* ============================================================
   电力系统
   未启动电源时多数为 false，proto3 零值不发送 → 用 === true 判断
   ============================================================ */

export const POWER_ITEMS = [
  { key: 'powerplants', label: '反应堆' },
  { key: 'engines', label: '引擎' },
  { key: 'weapons', label: '武器' },
  { key: 'coolers', label: '冷却' },
  { key: 'life_support', label: '维生' },
  { key: 'gravity_generators', label: '重力' },
  { key: 'sensors', label: '传感' },
  { key: 'shield_generators', label: '护盾发生' },
  { key: 'shield_emitters', label: '护盾发射' },
]

/* ============================================================
   动作分类 → 中文
   ============================================================ */

export const CATEGORY_LABEL = {
  player: '角色',
  player_choice: '角色',
  player_emotes: '表情',
  player_input_optical_tracking: '视线追踪',
  lights_controller: '灯光',
  seat_general: '座椅与舱门',
  spaceship_general: '飞船通用',
  spaceship_power: '电力',
  spaceship_movement: '机动',
  spaceship_weapons: '武器',
  spaceship_quantum: '量子',
  spaceship_radar: '雷达',
  spaceship_scanning: '扫描',
  spaceship_mining: '采矿',
  spaceship_salvage: '打捞',
  spaceship_docking: '对接',
  spaceship_target_hailing: '通讯',
}

export function categoryLabel(cat) {
  return CATEGORY_LABEL[cat] ?? cat ?? '其他'
}
