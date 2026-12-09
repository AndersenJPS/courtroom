import type { ID, SessionState, Team } from './types'
import { activeInRound, rounds } from './selectors'
import { tierValue } from './selectors'

export const isFixed = (state: SessionState) => state.session.partners === 'FIXED'

export const teamKey = (pair: [ID, ID] | ID[]) => [...pair].sort().join('+')

export function teamOf(state: SessionState, playerId: ID): Team | undefined {
  return state.teams.find((t) => t.playerIds.includes(playerId))
}

export function teamByPair(state: SessionState, pair: [ID, ID]): Team | undefined {
  const k = teamKey(pair)
  return state.teams.find((t) => teamKey(t.playerIds) === k)
}

export function teamName(state: SessionState, team: Team): string {
  return team.playerIds.map((id) => state.players[id]?.name ?? '?').join(' & ')
}

export function partnerOf(state: SessionState, playerId: ID): ID | undefined {
  return teamOf(state, playerId)?.playerIds.find((id) => id !== playerId)
}

export function activeTeams(state: SessionState, round: number): Team[] {
  const active = new Set(activeInRound(state, round))
  return state.teams.filter((t) => t.playerIds.every((id) => active.has(id)))
}

export const teamLevel = (state: SessionState, t: Team) => t.playerIds.reduce((n, id) => n + tierValue(state.players[id].skillTier), 0)

export interface TeamRow {
  teamId: ID
  name: string
  rank: number
  played: number
  won: number
  drawn: number
  lost: number
  pointsFor: number
  pointsAgainst: number
  diff: number
  rests: number
  pending: number
  status: 'ACTIVE' | 'LEFT' | 'RESERVE'
}

export function computeTeamStandings(state: SessionState): TeamRow[] {
  const rows = new Map<string, TeamRow>()
  for (const t of state.teams) {
    const ps = t.playerIds.map((id) => state.players[id])
    const status = ps.some((p) => p.status === 'LEFT') ? 'LEFT' : ps.every((p) => p.status === 'ACTIVE') ? 'ACTIVE' : 'RESERVE'
    rows.set(teamKey(t.playerIds), {
      teamId: t.id,
      name: teamName(state, t),
      rank: 0,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      diff: 0,
      rests: 0,
      pending: 0,
      status,
    })
  }
  for (const r of rounds(state)) {
    const playing = new Set<string>()
    for (const m of r.matches) {
      for (const [pair, own, opp] of [
        [m.teamA, m.scoreA, m.scoreB],
        [m.teamB, m.scoreB, m.scoreA],
      ] as const) {
        const row = rows.get(teamKey(pair))
        if (!row) continue
        playing.add(teamKey(pair))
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
    if (!r.complete) continue
    for (const t of activeTeams(state, r.number)) if (!playing.has(teamKey(t.playerIds))) rows.get(teamKey(t.playerIds))!.rests++
  }
  const list = [...rows.values()].filter((r) => r.status !== 'RESERVE' || r.played > 0).map((r) => ({ ...r, diff: r.pointsFor - r.pointsAgainst }))
  const cmp = (a: TeamRow, b: TeamRow) => b.won - a.won || b.diff - a.diff || b.pointsFor - a.pointsFor
  list.sort((a, b) => cmp(a, b) || a.name.localeCompare(b.name))
  list.forEach((r, i) => {
    r.rank = i > 0 && cmp(list[i - 1], r) === 0 ? list[i - 1].rank : i + 1
  })
  return list
}
