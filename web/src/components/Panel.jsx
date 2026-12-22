import { opt, splitShipName, enumName } from '../lib/telemetry'
import Annunciator from './Annunciator'
import SystemButtons, { DangerButtons, shipChips } from './SystemButtons'
import SegBar, { ContBar, GaugeBar } from './Bars'
import Weapons from './Weapons'
import { FlightEnv, Location, Account, Contract, Performance } from './InfoBlocks'

/**
 * 面板主体
 * 各区块按「有没有数据」决定是否渲染：
 * 步行时没有 vehicle，飞行仪表与武器区块直接不出现，而不是显示一堆 0。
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

      {/* 告警灯：仅在有载具时显示 */}
      {vehicle && (
        <section className="p-sec">
          <div className="block-h">告警</div>
          <Annunciator vehicle={vehicle} />
        </section>
      )}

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
          {vehicle && (
            <div className="block">
              <div className="block-h">可调量</div>
              <div className="bars">
                <SegBar label="护盾" value={opt(shields, 'level')} cells={40} />
                <SegBar label="氢燃料" value={opt(inst, 'hydrogen_fuel')} cells={24} />
                <SegBar label="量子燃料" value={opt(inst, 'quantum_fuel')} cells={12} />
                <SegBar label="推进储备" value={opt(inst, 'boost', 'reserves')} cells={10} />
              </div>
            </div>
          )}

          {vitals && (
            <div className="block">
              <div className="block-h">不可调量</div>
              <div className="bars">
                {vehicle && <ContBar label="船体" value={opt(vehicle, 'state', 'health')} />}
                <GaugeBar label="生命" gauge={opt(vitals, 'health')} />
                <GaugeBar label="氧气" gauge={opt(vitals, 'oxygen')} suffix="%" />
                <GaugeBar label="饱食" gauge={opt(vitals, 'hunger')} suffix="%" />
                <GaugeBar label="口渴" gauge={opt(vitals, 'thirst')} suffix="%" />
              </div>
            </div>
          )}

          <Weapons frame={frame} />
        </div>

        <div className="p-col">
          {seated && <FlightEnv frame={frame} />}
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
