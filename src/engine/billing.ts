import type { ID, SessionState } from './types'

export interface BillPayer {
  playerId: ID
  name: string
  amount: number
  isHost: boolean
}

export interface Bill {
  courtTotal: number
  extrasTotal: number
  total: number
  perPerson: number
  surplus: number
  payers: BillPayer[]
  excluded: ID[]
}

export function computeBill(state: SessionState): Bill {
  const { pricePerCourt, extraItems, excludedPlayerIds, roundTo } = state.expenses
  const courtTotal = Math.max(0, pricePerCourt) * state.session.courtsCount
  const extrasTotal = extraItems.reduce((sum, x) => sum + Math.max(0, x.amount), 0)
  const total = courtTotal + extrasTotal
  const excludedSet = new Set(excludedPlayerIds)
  const inSession = state.playerOrder.map((id) => state.players[id]).filter((p) => p.status !== 'RESERVE')
  const payersList = inSession.filter((p) => !excludedSet.has(p.id))
  const step = roundTo > 0 ? roundTo : 1
  const perPerson = payersList.length && total > 0 ? Math.ceil(total / payersList.length / step) * step : 0
  return {
    courtTotal,
    extrasTotal,
    total,
    perPerson,
    surplus: Math.max(0, perPerson * payersList.length - total),
    payers: payersList.map((p) => ({ playerId: p.id, name: p.name, amount: perPerson, isHost: !!p.isHost })),
    excluded: inSession.filter((p) => excludedSet.has(p.id)).map((p) => p.id),
  }
}
