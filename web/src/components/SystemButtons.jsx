import { opt, enumName } from '../lib/telemetry'
import Icon from './Icon'

/** 表情按钮的伪动作名：点击不触发动作，而是打开选择框 */
export const EMOTE_PICKER = '__emote_picker__'

/**
 * 34 个表情动作，显示名用中文。
 * 分两组：动作（肢体动作）与表情（情绪反应），选择框里分开显示。
 */
export const EMOTES = [
  // ---- 动作：肢体动作 ----
  { action: 'emote_attention', label: '立正', group: 'action' },
  { action: 'emote_atease', label: '稍息', group: 'action' },
  { action: 'emote_bow', label: '鞠躬', group: 'action' },
  { action: 'emote_clap', label: '鼓掌', group: 'action' },
  { action: 'emote_come', label: '过来', group: 'action' },
  { action: 'emote_dance', label: '跳舞', group: 'action' },
  { action: 'emote_flex', label: '秀肌肉', group: 'action' },
  { action: 'emote_launch', label: '发射', group: 'action' },
  { action: 'emote_point', label: '指向', group: 'action' },
  { action: 'emote_salute', label: '敬礼', group: 'action' },
  { action: 'emote_sit', label: '坐下', group: 'action' },
  { action: 'emote_sleep', label: '睡觉', group: 'action' },
  { action: 'emote_smell', label: '闻', group: 'action' },
  { action: 'emote_wave', label: '挥手', group: 'action' },
  { action: 'emote_whistle', label: '吹口哨', group: 'action' },
  // ---- 表情：情绪反应 ----
  { action: 'emote_agree', label: '同意', group: 'emote' },
  { action: 'emote_angry', label: '生气', group: 'emote' },
  { action: 'emote_blah', label: '废话', group: 'emote' },
  { action: 'emote_bored', label: '无聊', group: 'emote' },
  { action: 'emote_burp', label: '打嗝', group: 'emote' },
  { action: 'emote_cheer', label: '欢呼', group: 'emote' },
  { action: 'emote_chicken', label: '小鸡', group: 'emote' },
  { action: 'emote_cry', label: '哭泣', group: 'emote' },
  { action: 'emote_disagree', label: '反对', group: 'emote' },
  { action: 'emote_failure', label: '失败', group: 'emote' },
  { action: 'emote_flirt', label: '调情', group: 'emote' },
  { action: 'emote_gasp', label: '倒吸气', group: 'emote' },
  { action: 'emote_gloat', label: '幸灾乐祸', group: 'emote' },
  { action: 'emote_greet', label: '问候', group: 'emote' },
  { action: 'emote_laugh', label: '大笑', group: 'emote' },
  { action: 'emote_rude', label: '无礼', group: 'emote' },
  { action: 'emote_taunt', label: '嘲讽', group: 'emote' },
  { action: 'emote_threaten', label: '威胁', group: 'emote' },
  { action: 'emote_wait', label: '等待', group: 'emote' },
]

/** 表情选择框的分组标题 */
export const EMOTE_GROUPS = [
  { id: 'action', label: '动作' },
  { id: 'emote', label: '表情' },
]

/**
 * 系统按钮配置
 *
 * 动作名必须与 exe 运行时 ListTriggerableActions 返回的一致。
 * 这里只声明「想要哪些按钮」，实际可用性由运行时清单决定：
 *   - 动作不在清单里 → 不可用（灰）
 *   - 动作在黑名单里 → 不可用（灰），exe 侧也会拒绝
 *   - 上下文不匹配（步行时点飞船按钮）→ 不可用（灰）
 *
 * 这样游戏版本更新、动作改名或增删时，按钮会自动变灰而不是报错。
 *
 * on(state) 返回 true 表示激活态。
 */
export const BUTTONS = [
  {
    id: 'power',
    label: '电源',
    icon: 'power',
    action: 'v_power_toggle',
    scope: 'ship',
    on: (v) => opt(v, 'state', 'power', 'powerplants') === true,
  },
  {
    id: 'shield',
    label: '护盾',
    icon: 'shield',
    action: 'v_power_toggle_shields',
    scope: 'ship',
    on: (v) => opt(v, 'state', 'power', 'shield_generators') === true,
  },
  {
    id: 'thrust',
    label: '推进',
    icon: 'thrust',
    action: 'v_power_toggle_thrusters',
    scope: 'ship',
    on: (v) => opt(v, 'state', 'power', 'engines') === true,
  },
  {
    id: 'weapon',
    label: '武器',
    icon: 'weapon',
    action: 'v_power_toggle_weapons',
    scope: 'ship',
    on: (v) => opt(v, 'state', 'power', 'weapons') === true,
  },
  {
    id: 'gear',
    label: '起落架',
    icon: 'gear',
    action: 'v_deploy_landing_system',
    scope: 'ship',
    // 官方文档给出的动作名；运行时不在清单里会自动变灰
    on: (v) => opt(v, 'state', 'flight', 'state', 'gear') === 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED',
  },
  {
    id: 'lights',
    label: '灯光',
    icon: 'light',
    action: 'v_lights',
    scope: 'ship',
    on: (v) => opt(v, 'state', 'lights_enabled') === true,
  },
  {
    id: 'doors',
    label: '舱门',
    icon: 'door',
    action: 'v_toggle_all_doors',
    scope: 'ship',
    on: (v) => opt(v, 'state', 'doors', 'open_state') === 'DOOR_OPEN_STATE_OPENED',
  },
  {
    id: 'master',
    label: '主模式',
    icon: 'mode',
    action: 'v_master_mode_cycle',
    scope: 'ship',
    // 默认键位是长按 B，在 SCM / NAV 之间切换。
    // 遥测有 master_mode.mode 与 spooled，能准确判断激活态。
    on: (v) => {
      const m = opt(v, 'state', 'master_mode')
      return !!m && m.spooled === true
    },
  },
  {
    id: 'vtol',
    label: 'VTOL',
    icon: 'thrust',
    action: 'v_vtol_toggle',
    scope: 'ship',
    // 默认键位 K。遥测 flight.state.vtol 是三态部署枚举。
    on: (v) => opt(v, 'state', 'flight', 'state', 'vtol') === 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED',
  },
  {
    id: 'transform',
    label: '变形',
    icon: 'refresh',
    action: 'v_transform_cycle',
    scope: 'ship',
    // 飞船形态切换（如展开/收回），遥测有 transformation 字段。
    on: (v) =>
      opt(v, 'state', 'flight', 'state', 'transformation') === 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED',
  },
  {
    id: 'coupled',
    label: '耦合',
    icon: 'link',
    action: 'v_ifcs_vector_decoupling_toggle',
    scope: 'ship',
    // 默认键位 C。Availability 结构：enabled=装了能切，active=当前生效。
    on: (v) => opt(v, 'state', 'flight', 'settings', 'ifcs_coupled', 'active') === true,
  },
  {
    id: 'gsafe',
    label: 'G 限制',
    icon: 'shield',
    action: 'v_ifcs_toggle_gforce_safety',
    scope: 'ship',
    on: (v) => opt(v, 'state', 'flight', 'settings', 'ifcs_g_safe', 'active') === true,
  },
  {
    id: 'stability',
    label: '稳定',
    icon: 'sensor',
    action: 'v_ifcs_stability_toggle',
    scope: 'ship',
    on: (v) => opt(v, 'state', 'flight', 'settings', 'ifcs_stability', 'active') === true,
  },
  {
    id: 'prox',
    label: '近距辅助',
    icon: 'eye',
    action: 'v_ifcs_proximity_assist_toggle',
    scope: 'ship',
    on: (v) => opt(v, 'state', 'flight', 'settings', 'ifcs_proximity_assist', 'active') === true,
  },
  {
    id: 'stagger',
    label: '交叉开火',
    icon: 'weapon',
    action: 'v_weapon_staggered_fire_toggle',
    scope: 'ship',
    // 同一组武器依次开火而非同时齐射。遥测有 staggered_fire 布尔。
    on: (_v, f) => opt(f, 'weapons', 'settings', 'staggered_fire') === true,
  },
  {
    id: 'gimbal',
    label: '万向架',
    icon: 'weapon',
    action: 'v_weapon_gimbals_state_toggle',
    scope: 'ship',
    // 遥测有 gimbals_locked 布尔；按钮激活表示「已锁定」。
    // 注意：weapons 是顶层帧字段（与 vehicle 平级），gimbals_locked 在 settings 下。
    on: (_v, f) => opt(f, 'weapons', 'settings', 'gimbals_locked') === true,
  },
  {
    id: 'mode',
    label: '操作模式',
    icon: 'menu',
    action: 'v_operator_mode_cycle_forward',
    scope: 'ship',
    on: () => false,
  },
  {
    id: 'quantum',
    label: '量子',
    icon: 'quantum',
    action: 'v_toggle_qdrive_engagement',
    scope: 'ship',
    // 这是量子旅行的最后一步（默认键位是长按左键），不是长按 B。
    // 长按 B 是切换主模式，见上面的「主模式」按钮。
    need: '需先切到 NAV 模式、选好目的地并完成校准',
    on: (v) => {
      const s = opt(v, 'state', 'quantum_travel', 'state')
      return !!s && s !== 'QUANTUM_TRAVEL_STATE_OFF' && s !== 'QUANTUM_TRAVEL_STATE_UNSPECIFIED'
    },
  },
  {
    id: 'atc',
    label: 'ATC',
    icon: 'hail',
    action: 'v_atc_request',
    scope: 'ship',
    // 默认键位是 Alt+N，联系塔台请求着陆或起飞许可。
    need: '需在着陆点 5–7 公里范围内',
    on: () => false,
  },
  {
    id: 'ping',
    label: '扫描',
    icon: 'ping',
    action: 'v_invoke_ping',
    scope: 'ship',
    // 蓄力扫描，支持按住
    on: () => false,
  },
  {
    id: 'ready',
    label: '就绪',
    icon: 'ready',
    action: 'v_flightready',
    scope: 'ship',
    // 默认键位右 Alt+R：一键冷启动全船系统，再按一次全船断电。
    // 遥测没有「flight ready」标志，用「电源 + 引擎都通电」近似判断。
    on: (v) => {
      const p = opt(v, 'state', 'power')
      return !!p && p.powerplants === true && p.engines === true
    },
  },
  {
    id: 'dock',
    label: '对接',
    icon: 'dock',
    action: 'v_toggle_docking_request',
    scope: 'ship',
    need: '需已飞到可停靠范围内',
    on: () => false,
  },
  {
    id: 'hail',
    label: '呼叫',
    icon: 'link',
    action: 'v_target_hail',
    scope: 'ship',
    // 默认没有键位绑定；对当前锁定的目标发起通讯呼叫，不是联系塔台。
    need: '需先在游戏内锁定目标',
    on: () => false,
  },
  {
    id: 'mobiglas',
    label: '终端',
    icon: 'mobiglas',
    action: 'mobiglas',
    scope: 'player',
    on: () => false,
  },
  {
    id: 'starmap',
    label: '星图',
    icon: 'starmap',
    action: 'v_starmap',
    scope: 'player',
    on: () => false,
  },
  {
    id: 'visor',
    label: '面罩',
    icon: 'visor',
    action: 'visor_wipe',
    scope: 'player',
    on: () => false,
  },
  {
    id: 'emote',
    label: '表情',
    icon: 'emote',
    tip: '选择动作或表情',
    // 特殊：点击打开选择框，选中后才触发具体表情动作。
    action: '__emote_picker__',
    // 表情只在步行 / EVA 时可用，坐进驾驶舱游戏会返回 MAP_INACTIVE。
    // 所以用 foot 作用域：坐姿时置灰，而不是让人点了才知道不行。
    scope: 'foot',
    on: () => false,
  },
]

/**
 * 危险动作：游戏端没有确认机制，必须走二次确认。
 * level: 'danger' 后果不可逆 / 'risky' 改变飞船可进入状态
 */
export const DANGER_BUTTONS = [
  {
    id: 'selfdestruct',
    label: '自毁',
    icon: 'boom',
    action: 'v_self_destruct',
    scope: 'ship',
    level: 'danger',
    desc: '启动飞船自毁程序。倒计时结束后飞船爆炸，载具可能永久损失。',
    on: () => false,
  },
  {
    id: 'eject',
    label: '弹射',
    icon: 'eject',
    action: 'v_eject',
    scope: 'ship',
    level: 'danger',
    desc: '从当前座位弹射出去。弹射后你将离开飞船，座椅内其他成员不受影响。',
    on: () => false,
  },
  {
    id: 'poweroff',
    label: '全船断电',
    icon: 'power',
    action: 'v_power_set_off',
    scope: 'ship',
    level: 'danger',
    desc: '关闭全船所有系统供电。护盾、武器、生命维持都会停机，飞船进入瘫痪状态。',
    on: () => false,
  },
  {
    id: 'emergencyexit',
    label: '紧急撤离',
    icon: 'eject',
    action: 'v_emergency_exit',
    scope: 'ship',
    level: 'risky',
    desc: '立即离开当前座位。区别于弹射，不会把座椅弹出去。',
    on: () => false,
  },
  {
    id: 'opendoors',
    label: '开所有门',
    icon: 'door',
    action: 'v_open_all_doors',
    scope: 'ship',
    level: 'risky',
    desc: '打开飞船所有舱门。舱内将暴露，成员可能意外走失。',
    on: () => false,
  },
  {
    id: 'unlockdoors',
    label: '解锁所有门',
    icon: 'unlock',
    action: 'v_unlock_all_doors',
    scope: 'ship',
    level: 'risky',
    desc: '解除所有舱门的锁定。任何人都可以进出飞船。',
    on: () => false,
  },
  {
    id: 'unlockports',
    label: '解锁舱口',
    icon: 'unlock',
    action: 'v_unlock_all_ports',
    scope: 'ship',
    level: 'risky',
    desc: '解除所有舱口的锁定。停靠与对接状态可能受影响。',
    on: () => false,
  },
  {
    id: 'togglelocks',
    label: '切换门锁',
    icon: 'lock',
    action: 'v_toggle_all_doorlocks',
    scope: 'ship',
    level: 'risky',
    desc: '把所有舱门的锁状态取反：已锁的变未锁，未锁的变已锁。',
    on: () => false,
  },
  {
    id: 'toggleportlocks',
    label: '切换舱口锁',
    icon: 'lock',
    action: 'v_toggle_all_portlocks',
    scope: 'ship',
    level: 'risky',
    desc: '把所有舱口的锁状态取反：已锁的变未锁，未锁的变已锁。',
    on: () => false,
  },
]

/**
 * 按钮分组：按功能归类，避免按钮排成一长条看不出主次。
 * 组内顺序即配置里的顺序。
 */
export const GROUPS = [
  { id: 'power', label: '电力', ids: ['ready', 'power', 'shield', 'thrust', 'weapon'] },
  { id: 'hull', label: '船体', ids: ['gear', 'lights', 'doors'] },
  { id: 'flight', label: '飞行', ids: ['master', 'mode', 'vtol', 'transform', 'ping'] },
]

/** 第二行：辅助 / 角色 / 需游戏内前置 */
export const ROW2_GROUPS = [
  { id: 'assist', label: '辅助', ids: ['coupled', 'gsafe', 'stability', 'prox', 'gimbal', 'stagger', 'atc'] },
  { id: 'role', label: '角色', ids: ['mobiglas', 'starmap', 'visor', 'emote'] },
]

/**
 * 需游戏内前置条件的按钮：面板无法独立完成，点了可能没反应。
 * 单独成区并带说明，避免用户以为「点了就该立刻生效」。
 */
export const CONDITIONAL_GROUPS = [
  { id: 'cond', label: '需游戏内前置', ids: ['quantum', 'dock', 'hail'] },
]

/**
 * 系统按钮区
 *
 * 三态严格互斥：
 *   激活   = 白底黑字
 *   不激活 = 白描边无底色
 *   不可用 = 全灰
 *
 * 危险按钮额外用红色，并走二次确认。
 * 点击只触发一次动作，不含任何循环或定时逻辑。
 */
/** 汇总渲染按钮需要的上下文，避免两个组件各算一遍 */
function buildCtx(frame, actions) {
  const vehicle = opt(frame, 'vehicle')
  const actor = opt(frame, 'actor')
  return {
    frame,
    vehicle,
    hasShip: !!vehicle,
    seated: opt(actor, 'state', 'locomotion') === 'ACTOR_LOCOMOTION_STATE_SEATED',
    actionSet: new Set((actions || []).map((a) => (typeof a === 'string' ? a : a.action_name))),
    hasEmote: (actions || []).some((a) => {
      const n = typeof a === 'string' ? a : a.action_name
      return typeof n === 'string' && n.startsWith('emote_')
    }),
    holdableSet: new Set(
      (actions || []).filter((a) => a && a.holdable).map((a) => (typeof a === 'string' ? a : a.action_name))
    ),
  }
}

/**
 * 单个按钮。
 * 三态严格互斥：激活＝白底黑字 / 不激活＝白描边 / 不可用＝全灰。
 * 危险按钮额外用红色，但仍受「不可用＝灰」约束。
 */
function Button({ b, ctx, isDanger, onTrigger, onDanger, onEmote, busy }) {
  // 动作必须在运行时清单里才算可用。
  // 不能用「清单为空就当作都有」兜底：游戏没连上时清单是空的，
  // 那样会让所有按钮都可点，点了发出去也没人执行。
  const known =
    b.action === EMOTE_PICKER ? ctx.hasEmote : ctx.actionSet.has(b.action)
  // 作用域：
  //   player —— 任何时候都可用（终端、星图、面罩）
  //   foot   —— 只在非坐姿时可用（表情：坐进驾驶舱游戏返回 MAP_INACTIVE）
  //   ship   —— 需在飞船里且已入座
  const ctxOk =
    b.scope === 'player'
      ? true
      : b.scope === 'foot'
        ? !ctx.seated
        : ctx.hasShip && ctx.seated
  const available = known && ctxOk
  const active = available && b.on(ctx.vehicle, ctx.frame)

  let cls = 'btn'
  if (!available) cls += ' off'
  else if (active) cls += ' on'
  if (isDanger && available) cls += ' danger'

  const isBusy = busy === b.action

  return (
    <button
      type="button"
      className={cls}
      disabled={!available || isBusy}
      title={
        ctx.actionSet.size === 0
          ? '未获取到游戏动作清单（游戏未运行或遥测未连接）'
          : !known
            ? `当前游戏版本未提供动作 ${b.action}`
          : !ctxOk
            ? b.scope === 'foot'
              ? '坐进驾驶舱后不可用（表情只能在步行时做）'
              : '当前情境不可用'
            : b.tip
              ? b.tip
              : b.need
                ? `${b.need}\n动作：${b.action}`
                : b.action
      }
      onClick={() => {
        if (isDanger) onDanger(b)
        else if (b.action === EMOTE_PICKER) onEmote(b)
        else onTrigger(b.action, ctx.holdableSet.has(b.action))
      }}
    >
      <Icon name={b.icon} />
      <span className="lbl">{b.label}</span>
    </button>
  )
}

/** 常规系统按钮：即时生效的四组 + 需游戏内前置的一组 */
export default function SystemButtons({ frame, actions, onTrigger, onEmote, busy }) {
  const ctx = buildCtx(frame, actions)
  const byId = new Map(BUTTONS.map((b) => [b.id, b]))

  const renderGroups = (groups) =>
    groups.map((g) => {
      const items = g.ids.map((id) => byId.get(id)).filter(Boolean)
      if (items.length === 0) return null
      return (
        <div
          className={'btn-group' + (g.id === 'cond' ? ' btn-group-cond' : '')}
          key={g.id}
        >
          <div className="btn-group-h">{g.label}</div>
          <div className="btns">
            {items.map((b) => (
              <Button
                key={b.id}
                b={b}
                ctx={ctx}
                onTrigger={onTrigger}
                onEmote={onEmote}
                busy={busy}
              />
            ))}
          </div>
        </div>
      )
    })

  return (
    <>
      {/* 第一行按钮放大 50%，是最常用的一排 */}
      <div className="btn-groups btn-groups-lg">{renderGroups(GROUPS)}</div>
      <div className="btn-groups btn-groups-row2">
        {renderGroups(ROW2_GROUPS)}
        {renderGroups(CONDITIONAL_GROUPS)}
      </div>
    </>
  )
}

/**
 * 危险操作按钮。
 * 单独成区放在面板底部，离常用按钮远，降低误点概率；
 * 点击后走两步确认，确认完成才真正触发。
 */
export function DangerButtons({ frame, actions, dangerous, onDanger, busy }) {
  const ctx = buildCtx(frame, actions)
  const dangerSet = new Set(dangerous || [])

  return (
    <div className="btn-groups btn-groups-center">
      <div className="btn-group btn-group-danger">
        <div className="btn-group-h btn-group-h-danger">危险操作 · 需二次确认</div>
        <div className="btns">
          {DANGER_BUTTONS.map((b) => (
            <Button
              key={b.id}
              b={b}
              ctx={ctx}
              isDanger={dangerSet.has(b.action)}
              onDanger={onDanger}
              busy={busy}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

/** 飞船状态摘要，给标题栏用 */
export function shipChips(frame) {
  const v = opt(frame, 'vehicle')
  const chips = []
  if (!v) return chips

  const mm = opt(v, 'state', 'master_mode')
  if (mm && mm.mode) {
    const spooled = mm.spooled === true
    chips.push({
      text: enumName('masterMode', mm.mode) + (spooled ? ' 已就绪' : ' 充能中'),
      hollow: !spooled,
    })
  }

  const fl = opt(v, 'state', 'flight', 'state')
  if (fl && fl.is_landed === true) chips.push({ text: '已着陆' })
  if (fl && fl.is_landed === false) chips.push({ text: '飞行中', hollow: true })

  const q = opt(v, 'state', 'quantum_travel', 'state')
  if (q) {
    const label = enumName('quantum', q)
    if (label && label !== '-') chips.push({ text: '量子 ' + label, hollow: q === 'QUANTUM_TRAVEL_STATE_OFF' })
  }

  return chips
}
