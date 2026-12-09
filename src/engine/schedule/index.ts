import type { ID, Match, Player, SessionState } from '../types'
import type { Scoring } from '../scoring'
import { applyEvent } from '../reduce'
import { activeInRound, lastRoundNumber, tierValue } from '../selectors'
import { createRng, subSeed, type Rng } from '../rng'
import { computeStandings } from '../leaderboard'
import { buildHistory, type History } from './history'
import { DEFAULT_WEIGHTS, MIXED_WEIGHT, type Court } from './cost'
import { generateRound, pickResters } from './generateRound'
import { activeTeams, computeTeamStandings, teamKey, teamLevel } from '../teams'

export type IdFactory = () => ID

const MIN_PER_GAME = 5

export function estMatchMinutes(scoring: Scoring | number): number {
  const s: Scoring = typeof scoring === 'number' ? { kind: 'POINTS', target: scoring } : scoring
  if (s.kind === 'POINTS') return s.target * 0.42 + 1
  if (s.length === 'TOTAL') return s.games * MIN_PER_GAME
  if (s.length === 'RACE') return Math.round((2 * s.games - 1) * 0.8 * MIN_PER_GAME)
  return Math.round((s.games * 5) / 3) * MIN_PER_GAME
}

export function defaultPlannedRounds(activeCount: number, bookedHours: number, scoring: Scoring | number): number {
  const byTime = Math.floor((bookedHours * 60) / estMatchMinutes(scoring))
  return Math.max(1, Math.min(activeCount - 1, byTime))
}

const sideConflict = (players: Record<ID, Player>, a: ID, b: ID) => {
  const x = players[a].preferredSide
  const y = players[b].preferredSide
  return x !== 'BOTH' && x === y
}

export function mexicanoCourt(group: ID[], players: Record<ID, Player>): Court {
  const [p1, p2, p3, p4] = group
  const conflicts = (a: [ID, ID], b: [ID, ID]) => Number(sideConflict(players, a[0], a[1])) + Number(sideConflict(players, b[0], b[1]))
  const primary: Court = { teamA: [p1, p4], teamB: [p2, p3] }
  const alt: Court = { teamA: [p1, p3], teamB: [p2, p4] }
  return conflicts(alt.teamA, alt.teamB) < conflicts(primary.teamA, primary.teamB) ? alt : primary
}

const toMatches = (round: number, courts: Court[], idf: IdFactory, courtNumbers: number[]): Match[] =>
  courts.map((c, i) => ({
    id: idf(),
    roundNumber: round,
    courtNumber: courtNumbers[i],
    teamA: c.teamA,
    teamB: c.teamB,
    scoreA: 0,
    scoreB: 0,
    status: 'UPCOMING',
  }))

function mexicanoRound(state: SessionState, round: number, history: History, rng: Rng, active: ID[], courtsAvail: number): Court[] {
  const courtsInPlay = Math.min(courtsAvail, Math.floor(active.length / 4))
  if (courtsInPlay === 0) return []
  const mixed = !!state.session.mixed
  const resting = new Set(pickResters(active, courtsInPlay * 4, history, round, rng, state.players, mixed))
  const seated = active.filter((id) => !resting.has(id))
  let ordered: ID[]
  if (round === 1 || !state.matchOrder.some((id) => state.matches[id].status === 'COMPLETED')) {
    const jitter = new Map(rng.shuffle(seated).map((id, i) => [id, i]))
    ordered = [...seated].sort(
      (a, b) => tierValue(state.players[b].skillTier) - tierValue(state.players[a].skillTier) || jitter.get(a)! - jitter.get(b)!,
    )
  } else {
    const rank = new Map(computeStandings(state).map((r, i) => [r.playerId, i]))
    ordered = [...seated].sort((a, b) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999))
  }
  if (mixed) return mixedMexicanoCourts(ordered, state.players, courtsInPlay)
  const courts: Court[] = []
  for (let i = 0; i < courtsInPlay; i++) courts.push(mexicanoCourt(ordered.slice(i * 4, i * 4 + 4), state.players))
  return courts
}

export function mixedMexicanoCourts(ordered: ID[], players: Record<ID, Player>, courts: number): Court[] {
  const men = ordered.filter((id) => players[id].gender === 'M')
  const women = ordered.filter((id) => players[id].gender === 'F')
  const used = new Set<ID>()
  const out: Court[] = []
  for (let i = 0; i < courts; i++) {
    const m = men.filter((id) => !used.has(id)).slice(0, 2)
    const w = women.filter((id) => !used.has(id)).slice(0, 2)
    if (m.length === 2 && w.length === 2) {
      ;[...m, ...w].forEach((id) => used.add(id))
      out.push({ teamA: [m[0], w[1]], teamB: [m[1], w[0]] })
      continue
    }
    const group = ordered.filter((id) => !used.has(id)).slice(0, 4)
    group.forEach((id) => used.add(id))
    const gm = group.filter((id) => players[id].gender === 'M')
    const gw = group.filter((id) => players[id].gender === 'F')
    if (gm.length >= 1 && gw.length >= 1 && group.length === 4) {
      const rest = group.filter((id) => id !== gm[0] && id !== gw[gw.length - 1])
      out.push({ teamA: [gm[0], gw[gw.length - 1]], teamB: [rest[0], rest[1]] })
    } else out.push(mexicanoCourt(group, players))
  }
  return out
}

export function generateUpcoming(state: SessionState, fromRound: number, idf: IdFactory): Match[] {
  let work = applyEvent(state, { type: 'RoundsGenerated', at: 0, matches: [], replaceFromRound: fromRound })
  const { format, plannedRounds, courtsCount, seed } = state.session
  const last = format === 'AMERICANO' ? Math.max(fromRound, plannedRounds) : fromRound
  const out: Match[] = []
  for (let r = fromRound; r <= last; r++) {
    const started = work.matchOrder.map((id) => work.matches[id]).filter((m) => m.roundNumber === r)
    const busy = new Set(started.flatMap((m) => [...m.teamA, ...m.teamB]))
    const used = new Set(started.map((m) => m.courtNumber))
    const free = Array.from({ length: courtsCount }, (_, i) => i + 1).filter((n) => !used.has(n))
    const active = activeInRound(work, r).filter((id) => !busy.has(id))
    const history = buildHistory(work, r)
    const rng = createRng(subSeed(seed, r, work.matchOrder.length))
    const courts =
      state.session.partners === 'FIXED'
        ? fixedRound(work, r, busy, free.length, history, rng)
        : format === 'MEXICANO'
        ? mexicanoRound(work, r, history, rng, active, free.length)
        : generateRound({
            round: r,
            active,
            courtsCount: free.length,
            players: work.players,
            history,
            rng,
            weights: { ...DEFAULT_WEIGHTS, ...(format === 'CASUAL' ? { skill: 10 } : {}), ...(state.session.mixed ? { mixed: MIXED_WEIGHT } : {}) },
            mixed: !!state.session.mixed,
          }).courts
    const matches = toMatches(r, courts, idf, free)
    out.push(...matches)
    work = applyEvent(work, { type: 'RoundsGenerated', at: 0, matches })
  }
  return out
}

export { lastRoundNumber }

export function circlePairs<T>(items: T[]): [T, T][] {
  const arr: (T | null)[] = [...items]
  if (arr.length % 2) arr.push(null)
  const n = arr.length
  const out: [T, T][] = []
  for (let k = 0; k < n - 1; k++) {
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i]
      const b = arr[n - 1 - i]
      if (a !== null && b !== null) out.push([a, b])
    }
    arr.splice(1, 0, arr.pop()!)
  }
  return out
}

export const roundRobinRounds = (teams: number, courts: number) => {
  const perRound = Math.min(courts, Math.floor(teams / 2))
  return perRound > 0 ? Math.ceil((teams * (teams - 1)) / 2 / perRound) : 1
}

function fixedRound(state: SessionState, round: number, busy: Set<ID>, courtsAvail: number, history: History, rng: Rng): Court[] {
  const teams = activeTeams(state, round).filter((t) => !t.playerIds.some((id) => busy.has(id)))
  const courtsInPlay = Math.min(courtsAvail, Math.floor(teams.length / 2))
  if (courtsInPlay === 0) return []
  const toCourt = (a: (typeof teams)[number], b: (typeof teams)[number]): Court => ({ teamA: a.playerIds, teamB: b.playerIds })

  if (state.session.format === 'MEXICANO') {
    const teamHist: History = { ...history, rests: {}, lastRestRound: {} }
    for (const t of teams) {
      teamHist.rests[t.id] = history.rests[t.playerIds[0]] ?? 0
      if (history.lastRestRound[t.playerIds[0]] !== undefined) teamHist.lastRestRound[t.id] = history.lastRestRound[t.playerIds[0]]
    }
    const teamPlayers = Object.fromEntries(teams.map((t) => [t.id, state.players[t.playerIds[0]]]))
    const resting = new Set(pickResters(teams.map((t) => t.id), courtsInPlay * 2, teamHist, round, rng, teamPlayers))
    const seated = teams.filter((t) => !resting.has(t.id))
    const anyDone = state.matchOrder.some((id) => state.matches[id].status === 'COMPLETED')
    let ordered: typeof seated
    if (!anyDone) {
      const jitter = new Map(rng.shuffle(seated).map((t, i) => [t.id, i]))
      ordered = [...seated].sort((a, b) => teamLevel(state, b) - teamLevel(state, a) || jitter.get(a.id)! - jitter.get(b.id)!)
    } else {
      const rank = new Map(computeTeamStandings(state).map((r, i) => [r.teamId, i]))
      ordered = [...seated].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999))
    }
    const out: Court[] = []
    for (let i = 0; i < courtsInPlay; i++) out.push(toCourt(ordered[2 * i], ordered[2 * i + 1]))
    return out
  }

  const met = new Map<string, number>()
  for (const id of state.matchOrder) {
    const m = state.matches[id]
    if (m.roundNumber >= round) continue
    const k = [teamKey(m.teamA), teamKey(m.teamB)].sort().join(' v ')
    met.set(k, (met.get(k) ?? 0) + 1)
  }
  const pairKeyOf = (a: (typeof teams)[number], b: (typeof teams)[number]) => [teamKey(a.playerIds), teamKey(b.playerIds)].sort().join(' v ')
  const order = state.teams.filter((t) => teams.includes(t))
  const pairs = circlePairs(order).map((p, idx) => ({ p, idx, met: met.get(pairKeyOf(p[0], p[1])) ?? 0 }))
  pairs.sort((x, y) => x.met - y.met || x.idx - y.idx)
  const used = new Set<ID>()
  const out: Court[] = []
  for (const { p } of pairs) {
    if (out.length >= courtsInPlay) break
    if (used.has(p[0].id) || used.has(p[1].id)) continue
    used.add(p[0].id)
    used.add(p[1].id)
    out.push(toCourt(p[0], p[1]))
  }
  return out
}
