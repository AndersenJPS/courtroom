import type { ID, SessionState } from './types'
import { matchPlayers, rounds } from './selectors'
import { computeStandings } from './leaderboard'
import { buildHistory } from './schedule/history'

export interface Candidate {
  playerId: ID
  name: string
  kind: 'RESTING' | 'RESERVE'
  played: number
  rests: number
  rank: number | null
  suggested: boolean
}

export function sitOutCandidates(state: SessionState, matchId: ID, outId: ID): Candidate[] {
  const m = state.matches[matchId]
  if (state.session.partners === 'FIXED') return []
  if (!m || m.status === 'COMPLETED' || !matchPlayers(m).includes(outId)) return []
  const round = rounds(state).find((r) => r.number === m.roundNumber)
  if (!round) return []
  const h = buildHistory(state, m.roundNumber)
  const table = computeStandings(state)
  const rankOf = new Map(table.map((r) => [r.playerId, r.rank]))
  const outRank = rankOf.get(outId) ?? table.length

  const benched = new Set(state.sitOuts.filter((x) => x.round === m.roundNumber).map((x) => x.outId))
  const resting: Candidate[] = round.resting.filter((id) => !benched.has(id)).map((id) => ({
    playerId: id,
    name: state.players[id].name,
    kind: 'RESTING',
    played: h.played[id] ?? 0,
    rests: h.rests[id] ?? 0,
    rank: rankOf.get(id) ?? null,
    suggested: false,
  }))

  const outGender = state.players[outId]?.gender
  const sameFirst = (a: Candidate, b: Candidate) =>
    state.session.mixed && outGender ? Number(state.players[b.playerId].gender === outGender) - Number(state.players[a.playerId].gender === outGender) : 0
  if (state.session.format === 'MEXICANO') {
    resting.sort(
      (a, b) =>
        sameFirst(a, b) ||
        Math.abs((a.rank ?? 999) - outRank) - Math.abs((b.rank ?? 999) - outRank) || a.played - b.played || a.name.localeCompare(b.name),
    )
  } else {
    resting.sort((a, b) => sameFirst(a, b) || a.played - b.played || b.rests - a.rests || a.name.localeCompare(b.name))
  }

  const reserves: Candidate[] = state.playerOrder
    .map((id) => state.players[id])
    .filter((p) => p.status === 'RESERVE' && (!state.session.mixed || !!p.gender))
    .map((p) => ({ playerId: p.id, name: p.name, kind: 'RESERVE' as const, played: 0, rests: 0, rank: null, suggested: false }))
    .sort((a, b) => a.name.localeCompare(b.name))

  // mixed: anyone of the benched player's gender (resting or reserve) comes before the other gender
  const same = (c: Candidate) => !!state.session.mixed && !!outGender && state.players[c.playerId].gender === outGender
  const all = state.session.mixed && outGender ? [...resting.filter(same), ...reserves.filter(same), ...resting.filter((c) => !same(c)), ...reserves.filter((c) => !same(c))] : [...resting, ...reserves]
  if (all.length) all[0].suggested = true
  return all
}

export function findPayback(state: SessionState, afterRound: number, outId: ID, inId: ID): ID | undefined {
  for (const r of rounds(state)) {
    if (r.number <= afterRound) continue
    if (r.matches.some((m) => m.status !== 'UPCOMING')) continue
    if (!r.resting.includes(outId)) continue
    const m = r.matches.find((x) => matchPlayers(x).includes(inId))
    if (m) return m.id
  }
  return undefined
}
