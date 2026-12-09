import type { SessionState } from './types'
import { computeStandings } from './leaderboard'
import { computeBill } from './billing'
import { rounds } from './selectors'
import { scoringOf, describeScoring } from './scoring'
import { computeTeamStandings, isFixed } from './teams'
import { FORMAT_LABEL, formatDate, formatDiff, formatPoints, formatRp, plural } from './format'

export function buildRecap(state: SessionState, date: Date): string {
  const { session } = state
  const played = rounds(state).filter((r) => r.complete).length
  const meta = [formatDate(date), FORMAT_LABEL[session.format]]
  const sc = scoringOf(session)
  meta.push(sc.kind === 'POINTS' ? `${sc.target} pts` : describeScoring(sc))
  const unit = sc.kind === 'POINTS' ? 'pts' : 'games'
  meta.push(plural(session.courtsCount, 'court'), plural(played, 'round'))

  const heading = session.status === 'FINISHED' ? '⚖️ The verdict' : '🏆 Leaderboard'
  const lines = [`🎾 CourtRoom · ${session.title}`, meta.join(' · '), '', heading]
  const table = isFixed(state) ? computeTeamStandings(state).map((r) => ({ ...r, points: r.pointsFor })) : computeStandings(state)
  const width = Math.max(0, ...table.map((r) => r.name.length))
  for (const r of table) {
    const record = r.drawn ? `${r.won}-${r.drawn}-${r.lost}` : `${r.won}-${r.lost}`
    lines.push(`${r.rank}. ${r.name.padEnd(width)}  ${formatPoints(r.points)} ${unit} · ${record} · ${formatDiff(r.diff)}`)
  }

  const bill = computeBill(state)
  if (bill.total > 0) {
    lines.push('', `💸 Bill · ${formatRp(bill.total)} (${plural(session.courtsCount, 'court')} × ${formatRp(state.expenses.pricePerCourt)})`)
    for (const x of state.expenses.extraItems) if (x.amount > 0) lines.push(`+ ${x.label || 'Other'} ${formatRp(x.amount)}`)
    lines.push(`${formatRp(bill.perPerson)} / person · ${plural(bill.payers.length, 'player')}`)
  }

  const pay = state.hostPayment
  if (pay.name || pay.bankLines || pay.qrisImage) {
    lines.push('')
    if (pay.name) lines.push(`Pay to: ${pay.name}`)
    if (pay.bankLines.trim()) lines.push(...pay.bankLines.trim().split(/\r?\n/))
    if (pay.qrisImage) lines.push('QRIS in the group 👆')
  }
  return lines.join('\n')
}
