import {
  opt,
  num,
  fmtNum,
  fmtInt,
  fmtAuec,
  fmtSpeed,
  fmtAlt,
  fmtBytes,
  enumName,
} from '../lib/telemetry'

/**
 * 数值方块
 *
 * 与圆环量表同一套语言：按钮大小、圆角方形、蓝色（--val），
 * 与白色按钮区分——按钮能按，这里只能看。
 * 结构也一致：数值在上、标签在下，都在方块内。
 *
 * 数值长短不一（分片 ID、余额、显存），按长度自动降字号避免溢出。
 */
function Tile({ label, value }) {
  const text = value === undefined || value === null ? '-' : String(value)
  const len = text.length
  const size = len > 16 ? 'xs' : len > 10 ? 's' : ''
  return (
    <div className="tile">
      <span className={'tile-val num' + (size ? ' ' + size : '')}>{text}</span>
      <span className="tile-lbl">{label}</span>
    </div>
  )
}

/** 一组数值方块 */
function Tiles({ rows }) {
  return (
    <div className="tiles">
      {rows.map(([k, val]) => (
        <Tile key={k} label={k} value={val} />
      ))}
    </div>
  )
}

/** 飞行与环境 */
export function FlightEnv({ frame }) {
  const v = opt(frame, 'vehicle')
  const actor = opt(frame, 'actor')
  const inst = opt(v, 'state', 'flight', 'instruments')
  const env = opt(actor, 'environment')
  const vitals = opt(actor, 'vitals')

  const rows = []
  const push = (k, val) => rows.push([k, val])

  if (inst) {
    push('速度', fmtSpeed(inst.speed))
    push('雷达高度', fmtAlt(inst.radar_altitude))
    if (typeof inst.altitude === 'number') push('海拔', fmtAlt(inst.altitude))
    push('垂直速度', fmtSpeed(inst.vertical_speed_indicator))
    if (typeof inst.atmospheric_density === 'number') {
      push('大气密度', inst.atmospheric_density.toFixed(2) + ' kg/m³')
    }
    if (typeof inst.heading === 'number') push('航向', inst.heading.toFixed(0) + '°')
    const gm = opt(inst, 'g_meter')
    if (gm && typeof gm.current === 'number') {
      push('过载', gm.current.toFixed(2) + ' G')
      if (typeof gm.max === 'number') push('峰值过载', gm.max.toFixed(2) + ' G')
    }
  }

  if (env) {
    if (typeof env.external_temperature === 'number') {
      push('外部温度', env.external_temperature.toFixed(1) + ' °C')
    }
    if (typeof env.breathable_atmosphere === 'boolean') {
      push('可呼吸', env.breathable_atmosphere ? '是' : '否')
    }
    if (typeof env.ambient_radiation_rate === 'number' && env.ambient_radiation_rate > 0) {
      push('辐射', env.ambient_radiation_rate.toFixed(2))
    }
  }

  if (vitals) {
    // 体温是摄氏度，max=100 无意义，不做条也不做百分比
    const t = opt(vitals, 'body_temperature', 'current')
    if (typeof t === 'number') push('体温', t.toFixed(1) + ' °C')
    if (typeof vitals.heart_rate === 'number') push('心率', vitals.heart_rate.toFixed(0) + ' bpm')
    if (typeof vitals.gravity === 'number') push('重力', vitals.gravity.toFixed(2) + ' G')
    if (typeof vitals.pressure === 'number') push('气压', vitals.pressure.toFixed(2) + ' atm')
  }

  // 无数据时渲染占位块而不是整块消失：整块消失会让上下飞船时布局跳动。
  if (rows.length === 0) {
    return (
      <div className="block">
        <div className="block-h">飞行与环境</div>
        <div className="block-empty">未乘载具</div>
      </div>
    )
  }

  return (
    <div className="block">
      <div className="block-h">飞行与环境</div>
      <Tiles rows={rows} />
    </div>
  )
}

/** 位置面包屑 */
export function Location({ frame }) {
  const loc = opt(frame, 'actor', 'state', 'location')
  if (!loc) return null

  const hier = Array.isArray(loc.hierarchy) ? loc.hierarchy : []
  const jur = loc.jurisdiction

  if (hier.length === 0 && !jur) return null

  return (
    <div className="block">
      <div className="block-h">位置</div>
      <div className="crumbs">
        {hier.map((h, i) => (
          <span key={(h && h.id) || i} className="crumb-wrap">
            {i > 0 && <span className="sep">/</span>}
            <span className="crumb">{(h && h.display_name) || (h && h.id) || '-'}</span>
          </span>
        ))}
        {jur && (
          <span className="jur" title={jur.id || ''}>
            {jur.display_name || jur.id || '-'}
          </span>
        )}
      </div>
    </div>
  )
}

/** 账户与角色 */
export function Account({ frame }) {
  const s = opt(frame, 'actor', 'state')
  if (!s) return null

  const rows = []
  if (s.player_name) rows.push(['玩家', s.player_name])
  rows.push(['余额', fmtAuec(s.uec_balance)])
  rows.push(['犯罪等级', fmtInt(s.crime_stat)])
  rows.push(['移动方式', enumName('locomotion', s.locomotion)])

  if (s.crew_role && s.crew_role !== 'ACTOR_CREW_ROLE_UNSPECIFIED') {
    rows.push(['职责', enumName('crewRole', s.crew_role)])
  }
  if (s.operator_mode) {
    rows.push(['操作模式', enumName('operatorMode', s.operator_mode)])
  }

  return (
    <div className="block">
      <div className="block-h">账户</div>
      <Tiles rows={rows} />
    </div>
  )
}

/** 追踪合约 */
export function Contract({ frame }) {
  const tc = opt(frame, 'actor', 'state', 'tracked_contract')
  if (!tc) return null

  const det = tc.details
  const obj = opt(det, 'current_objective')
  const text = obj && obj.text
  if (!text) return null

  return (
    <div className="block">
      <div className="block-h">追踪合约</div>
      <div className="contract-text">{text}</div>
    </div>
  )
}

/** 性能（需要游戏内开启 Game Telemetry Debug Info） */
export function Performance({ frame }) {
  const d = opt(frame, 'game', 'debug')
  if (!d) return null

  const items = []
  const add = (k, val) => {
    if (val !== '-' && val !== undefined) items.push([k, val])
  }

  add('FPS', fmtNum(d.fps, 1))
  add('帧时间', fmtNum(d.frame_time_ms, 1) + ' ms')
  add('主线程', fmtNum(d.main_thread_ms, 1) + ' ms')
  add('渲染线程', fmtNum(d.render_thread_ms, 1) + ' ms')
  if (typeof d.gpu_ms === 'number') add('GPU', d.gpu_ms.toFixed(1) + ' ms')

  const vram = d.vram
  if (vram && typeof vram.used_mb === 'number') {
    add('显存', fmtBytes(vram.used_mb) + ' / ' + fmtBytes(vram.budget_mb))
  }

  const net = d.network
  if (net) {
    if (typeof net.ping_ms === 'number') add('延迟', net.ping_ms.toFixed(0) + ' ms')
    if (typeof net.bits_per_second_in === 'number') {
      add('下行', (net.bits_per_second_in / 1e6).toFixed(2) + ' Mbps')
    }
    if (typeof net.bits_per_second_out === 'number') {
      add('上行', (net.bits_per_second_out / 1e6).toFixed(2) + ' Mbps')
    }
  }

  const srv = d.server
  if (srv && typeof srv.fps === 'number') add('服务器 FPS', srv.fps.toFixed(1))

  if (d.shard_id) add('分片', d.shard_id)

  if (items.length === 0) return null

  return (
    <div className="block">
      <div className="block-h">性能</div>
      <Tiles rows={items} />
    </div>
  )
}
