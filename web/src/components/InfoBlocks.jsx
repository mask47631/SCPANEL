import { opt } from '../lib/telemetry'

/**
 * 整块区块：位置、追踪合约
 *
 * 飞行、账户、性能这些数值已经拆成可单独放置的数值方块（见 lib/widgets.js），
 * 这里只留不适合拆成方块的两块。
 */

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
