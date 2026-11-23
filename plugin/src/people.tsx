// The table view: every figure the charts draw, per person, in text.
import { React } from './host.ts'
import { RoleMark } from './parts.tsx'
import { numeric, percent, t } from './theme.ts'
import { DEFAULTS, type Participant, type Role } from '../../src/core/index.ts'

/** Why a person counted as human carries a note (METRICS.md § Roles, fast replier). */
export const FAST_NOTE = `Counted as human, but answered at least ${DEFAULTS.fastReplyMin} handoffs with a median reply under ${DEFAULTS.fastReply} seconds. This may be an agent with no marker in its profile. The role and every count are unchanged.`

/**
 * During a replay `whole` is everyone in the whole channel, which fixes the rows and their order;
 * `people` is the channel so far, and someone it has not reached yet is shown faint with no counts.
 */
export function People({ people, whole, names, colors, handoffs = true }: { people: readonly Participant[]; whole?: readonly Participant[]; names: (id: string) => string; colors: Record<Role, string>; handoffs?: boolean }) {
  const sofar = new Map(people.map((p) => [p.id, p] as const))
  const rows = (whole ?? people).map((p) => ({ p: sofar.get(p.id) ?? { ...p, messages: 0, sent: 0, received: 0, answered: 0, fastReplier: false }, here: sofar.has(p.id) }))
  const th: React.CSSProperties = { padding: '0 10px 8px 0', textAlign: 'left', fontWeight: 500, color: t.subtle, fontSize: 12, whiteSpace: 'nowrap' }
  const td: React.CSSProperties = { ...numeric, padding: '7px 10px 7px 0', borderTop: `1px solid ${t.border}`, color: t.text, whiteSpace: 'nowrap' }
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={th}>Person</th>
            <th style={th}>Role</th>
            <th style={th}>Messages</th>
            {handoffs && <th style={th} title="Handoffs this person started">Sent</th>}
            {handoffs && <th style={th} title="Handoffs addressed to this person">Received</th>}
            {handoffs && <th style={th} title="The share of those received that this person answered in time">Answered</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ p, here }) => (
            <tr key={p.id} style={here ? undefined : { opacity: 0.4 }}>
              <td style={td}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <RoleMark role={p.role} color={colors[p.role]} /> {names(p.id)}
                </span>
              </td>
              <td style={{ ...td, color: t.subtle }}>
                {p.role}
                {p.fastReplier && <span title={FAST_NOTE}> · replies fast</span>}
              </td>
              <td style={td}>{p.messages}</td>
              {handoffs && <td style={td}>{p.sent}</td>}
              {handoffs && <td style={td}>{p.received}</td>}
              {handoffs && <td style={td} title={p.received ? `${p.answered} of ${p.received} answered` : undefined}>{percent(p.answered, p.received)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
