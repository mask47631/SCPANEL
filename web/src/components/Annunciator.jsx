import { LAMPS, lampClass, opt } from '../lib/telemetry'

/** 告警灯面板。沿用「填充＝正常」逻辑。 */
export default function Annunciator({ vehicle }) {
  const ann = opt(vehicle, 'state', 'annunciators')

  return (
    <div className="ann">
      {LAMPS.map(({ key, label }) => (
        <div key={key} className={lampClass(ann ? ann[key] : undefined)}>
          {label}
        </div>
      ))}
    </div>
  )
}
