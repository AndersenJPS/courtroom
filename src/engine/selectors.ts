import type { ID, Match, SessionState, SkillTier } from './types'

export interface Round {
  number: number
  matches: Match[]
  resting: ID[]
  complete: boolean
}

const TIER: Record<SkillTier, 1 | 2 | 3 | 4> = { BEGINNER: 1, LOWER_INT: 2, INT: 3, UPPER: 4 }
export const tierValue = (t: SkillTier): 1 | 2 | 3 | 4 => TIER[t]

export function activeInRound(state: SessionState, round: number): ID[] {
  return state.playerOrder.filter((id) => {
    const p = state.players[id]
    if (p.status === 'RESERVE') return false
    const from = p.joinedRound ?? 1
    const until = p.leftRound ?? Infinity
    if (p.absences?.some((a) => a.from <= round && round < a.until)) return false
    return from <= round && round < until
  })
}

export const matchPlayers = (m: Match): ID[] => [...m.teamA, ...m.teamB]

export function rounds(state: SessionState): Round[] {
  const byRound = new Map<number, Match[]>()
  for (const id of state.matchOrder) {
    const m = state.matches[id]
    const list = byRound.get(m.roundNumber) ?? []
    list.push(m)
    byRound.set(m.roundNumber, list)
  }
  return [...byRound.keys()]
    .sort((a, b) => a - b)
    .map((n) => {
      const matches = byRound.get(n)!.sort((a, b) => a.courtNumber - b.courtNumber)
      const playing = new Set(matches.flatMap(matchPlayers))
      return {
        number: n,
        matches,
        resting: activeInRound(state, n).filter((id) => !playing.has(id)),
        complete: matches.every((m) => m.status === 'COMPLETED'),
      }
    })
}

export function currentRoundNumber(state: SessionState): number | null {
  const open = rounds(state).find((r) => !r.complete)
  return open ? open.number : null
}

export function lastRoundNumber(state: SessionState): number {
  return state.matchOrder.reduce((mx, id) => Math.max(mx, state.matches[id].roundNumber), 0)
}

export function roundOf(state: SessionState, n: number): Round | undefined {
  return rounds(state).find((r) => r.number === n)
}
