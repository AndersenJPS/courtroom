import type { ID, Player } from '../types'
import { tierValue } from '../selectors'
import { pairKey, type History } from './history'

export interface CostWeights {
  partner: number
  opponent: number
  side: number
  skill: number
  mixed?: number
}

export const DEFAULT_WEIGHTS: CostWeights = { partner: 10, opponent: 3, side: 4, skill: 2 }
export const MIXED_WEIGHT = 50

const sameGender = (a: Player, b: Player) => !!a.gender && a.gender === b.gender

export type Court = { teamA: [ID, ID]; teamB: [ID, ID] }

const sideConflict = (a: Player, b: Player) =>
  (a.preferredSide === 'LEFT' && b.preferredSide === 'LEFT') || (a.preferredSide === 'RIGHT' && b.preferredSide === 'RIGHT')

export function courtCost(c: Court, players: Record<ID, Player>, h: History, w: CostWeights): number {
  const [a1, a2] = c.teamA
  const [b1, b2] = c.teamB
  let cost = 0
  cost += w.partner * ((h.partners.get(pairKey(a1, a2)) ?? 0) + (h.partners.get(pairKey(b1, b2)) ?? 0))
  for (const a of c.teamA) for (const b of c.teamB) cost += w.opponent * (h.opponents.get(pairKey(a, b)) ?? 0)
  if (sideConflict(players[a1], players[a2])) cost += w.side
  if (sideConflict(players[b1], players[b2])) cost += w.side
  if (w.mixed) {
    if (sameGender(players[a1], players[a2])) cost += w.mixed
    if (sameGender(players[b1], players[b2])) cost += w.mixed
  }
  const tierA = tierValue(players[a1].skillTier) + tierValue(players[a2].skillTier)
  const tierB = tierValue(players[b1].skillTier) + tierValue(players[b2].skillTier)
  cost += w.skill * Math.abs(tierA - tierB)
  return cost
}
