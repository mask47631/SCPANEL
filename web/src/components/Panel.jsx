import { opt, splitShipName, enumName } from '../lib/telemetry'
import Annunciator from './Annunciator'
import SystemButtons, { DangerButtons, shipChips } from './SystemButtons'
import SegRing, { ContRing, GaugeRing } from './Bars'
import Weapons from './Weapons'
import { FlightEnv, Location, Account, Contract, Performance } from './InfoBlocks'

/**
 * 面板主体
 *
 * 所有区块**始终渲染**，无数据时由各组件显示占位（'-' 或「未乘载具」），
 * 而不是整块消失。整块消失会让上下飞船时布局跳动，
 * 面板是给人在驾驶舱里扫一眼用的，位置稳定比省空间重要。
 */
export default function Panel({ frame, actions, dangerous, onTrigger, onDanger, onEmote, busy }) {
  const vehicle = opt(frame, 'vehicle')
  const actor = opt(frame, 'actor')
  const game = opt(frame, 'game')

  const ship = splitShipName(opt(vehicle, 'state', 'name'))
  const maker = opt(vehicle, 'state', 'manufacturer')
  const cls = opt(vehicle, 'state', 'class_name')
  const vtype = enumName('vehicleType', opt(vehicle, 'state', 'type'))
  const chips = shipChips(frame)

  const seated = opt(actor, 'state', 'locomotion') === 'ACTOR_LOCOMOTION_STATE_SEATED'
  const inGame = opt(game, 'state') === 'GAME_STATE_IN_GAME'

  const inst = opt(vehicle, 'state', 'flight', 'instruments')
  const shields = opt(vehicle, 'state', 'shields')
  const vitals = opt(actor, 'vitals')

  return (
    <div className="panel">
      {/* 标题栏 */}
      <header className="p-head">
        <div className="p-title">
          {vehicle ? (
            <>
              <div className="ship-name">
                {ship.main}
                {ship.sub && <span className="ship-en">{ship.sub}</span>}
              </div>
              <div className="ship-meta">
                {[maker, cls, vtype].filter((x) => x && x !== '-').join(' · ')}
              </div>
            </>
          ) : (
            <>
              <div className="ship-name">
                {inGame ? (actor ? '未乘载具' : '等待角色') : enumName('gameState', opt(game, 'state'))}
              </div>
              <div className="ship-meta">
                {opt(actor, 'state', 'player_name') || (inGame ? '' : '未进入游戏')}
              </div>
            </>
          )}
        </div>
        <div className="chips">
          {chips.map((c, i) => (
            <span key={i} className={'chip' + (c.hollow ? ' hollow' : '')}>
              {c.text}
            </span>
          ))}
        </div>
      </header>

      {/* 告警灯：无载具时全部暗态占位，保持高度不变 */}
      <section className="p-sec">
        <div className="block-h">告警</div>
        <Annunciator vehicle={vehicle} />
      </section>

      {/* 系统按钮 */}
      <section className="p-sec">
        <div className="block-h">系统</div>
        <SystemButtons
          frame={frame}
          actions={actions}
          onTrigger={onTrigger}
          onEmote={onEmote}
          busy={busy}
        />
      </section>

      {/* 主体两栏 */}
      <div className="p-body">
        <div className="p-col">
          {/* 无载具时各条显示 '-'，条本身压暗，高度不变 */}
          <div className="block">
            <div className="block-h">可调量</div>
            <div className="rings">
              <SegRing label="护盾" value={opt(shields, 'level')} cells={40} />
              <SegRing label="氢燃料" value={opt(inst, 'hydrogen_fuel')} cells={24} />
              <SegRing label="量子燃料" value={opt(inst, 'quantum_fuel')} cells={12} />
              <SegRing label="推进储备" value={opt(inst, 'boost', 'reserves')} cells={10} />
            </div>
          </div>

          <div className="block">
            <div className="block-h">不可调量</div>
            <div className="rings">
              <ContRing label="船体" value={opt(vehicle, 'state', 'health')} />
              <GaugeRing label="生命" gauge={opt(vitals, 'health')} />
              <GaugeRing label="氧气" gauge={opt(vitals, 'oxygen')} />
              <GaugeRing label="饱食" gauge={opt(vitals, 'hunger')} />
              <GaugeRing label="口渴" gauge={opt(vitals, 'thirst')} />
            </div>
          </div>

          <Weapons frame={frame} />
        </div>

        <div className="p-col">
          <FlightEnv frame={frame} />
          <Contract frame={frame} />
          <Location frame={frame} />
          <Account frame={frame} />
          <Performance frame={frame} />
        </div>
      </div>

      {/* 危险操作放底部：离常用按钮远，降低误点概率 */}
      <section className="p-sec p-sec-danger">
        <DangerButtons
          frame={frame}
          actions={actions}
          dangerous={dangerous}
          onDanger={onDanger}
          busy={busy}
        />
      </section>
    </div>
  )
}
