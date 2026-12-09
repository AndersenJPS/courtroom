import type { Gender, ID, PlayerStatus, SessionState } from './types'
import { rounds, type Round } from './selectors'
import { scoringOf } from './scoring'

export interface StandingRow {
  playerId: ID
  name: string
  rank: number
  points: number
  restCredit: number
  played: number
  won: number
  drawn: number
  lost: number
  pointsFor: number
  pointsAgainst: number
  diff: number
  rests: number
  pending: number
  joinedRound?: number
  leftRound?: number
  status: PlayerStatus
}

export function roundRestCredit(round: Round): number | null {
  if (!round.complete || round.matches.length === 0) return null
  const playerPoints = round.matches.reduce((sum, m) => sum + 2 * (m.scoreA + m.scoreB), 0)
  return playerPoints / (4 * round.matches.length)
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function computeStandings(state: SessionState, opts: { gender?: Gender } = {}): StandingRow[] {
  
  const gamesScoring = scoringOf(state.session).kind === 'GAMES'
  const rows = new Map<ID, StandingRow>()
  for (const id of state.playerOrder) {
    const p = state.players[id]
    if (p.status === 'RESERVE') continue
    if (opts.gender && p.gender !== opts.gender) continue
    rows.set(id, {
      playerId: id,
      name: p.name,
      rank: 0,
      points: 0,
      restCredit: 0,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      diff: 0,
      rests: 0,
      pending: 0,
      joinedRound: p.joinedRound,
      leftRound: p.leftRound,
      status: p.status,
    })
  }

  for (const r of rounds(state)) {
    for (const m of r.matches) {
      const sides: [ID[], number, number][] = [
        [m.teamA, m.scoreA, m.scoreB],
        [m.teamB, m.scoreB, m.scoreA],
      ]
      for (const [team, own, opp] of sides) {
        for (const id of team) {
          const row = rows.get(id)
          if (!row) continue
          if (m.status === 'LIVE') row.pending += own
          if (m.status !== 'COMPLETED') continue
          row.played++
          row.pointsFor += own
          row.pointsAgainst += opp
          if (own > opp) row.won++
          else if (own < opp) row.lost++
          else row.drawn++
        }
      }
    }
    const credit = gamesScoring ? (r.complete ? 0 : null) : roundRestCredit(r)
    if (credit === null) continue
    for (const id of r.resting) {
      const row = rows.get(id)
      if (!row) continue
      row.rests++
      row.restCredit += credit
    }
  }

  const list = [...rows.values()].map((r) => ({
    ...r,
    restCredit: round2(r.restCredit),
    points: round2(r.pointsFor + r.restCredit),
    diff: r.pointsFor - r.pointsAgainst,
  }))

  const cmp = gamesScoring
    ? (a: StandingRow, b: StandingRow) => b.won - a.won || b.diff - a.diff || b.pointsFor - a.pointsFor
    : (a: StandingRow, b: StandingRow) => b.points - a.points || b.won - a.won || b.diff - a.diff || b.pointsFor - a.pointsFor
  list.sort((a, b) => cmp(a, b) || a.name.localeCompare(b.name))
  list.forEach((r, i) => {
    r.rank = i > 0 && cmp(list[i - 1], r) === 0 ? list[i - 1].rank : i + 1
  })
  return list
}

export function genderBalance(state: SessionState): { men: number; women: number; unset: string[] } {
  const inRotation = state.playerOrder.map((id) => state.players[id]).filter((p) => p.status === 'ACTIVE')
  return {
    men: inRotation.filter((p) => p.gender === 'M').length,
    women: inRotation.filter((p) => p.gender === 'F').length,
    unset: inRotation.filter((p) => !p.gender).map((p) => p.name),
  }
}
