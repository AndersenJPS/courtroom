import type { ID, Match, SessionEvent, SessionState } from './types'
import { scoringOf, tally } from './scoring'

export class ReduceError extends Error {}

const fail = (msg: string): never => {
  throw new ReduceError(msg)
}

const getMatch = (s: SessionState, id: ID): Match => s.matches[id] ?? fail(`Unknown match ${id}`)

const swapSeat = (m: Match, from: ID, to: ID): Match => {
  const sw = (t: [ID, ID]): [ID, ID] => [t[0] === from ? to : t[0], t[1] === from ? to : t[1]]
  return { ...m, teamA: sw(m.teamA), teamB: sw(m.teamB) }
}

const inMatch = (m: Match, id: ID) => m.teamA.includes(id) || m.teamB.includes(id)

const replaceUpcoming = (s: SessionState, fromRound: number | undefined, added: Match[]): SessionState => {
  const matches = { ...s.matches }
  let order = s.matchOrder
  if (fromRound !== undefined) {
    order = order.filter((id) => {
      const m = matches[id]
      const drop = m.status === 'UPCOMING' && m.roundNumber >= fromRound
      if (drop) delete matches[id]
      return !drop
    })
  }
  for (const m of added) {
    if (matches[m.id]) fail(`Duplicate match id ${m.id}`)
    matches[m.id] = m
  }
  return { ...s, matches, matchOrder: [...order, ...added.map((m) => m.id)] }
}

const setMatch = (s: SessionState, m: Match): SessionState => ({ ...s, matches: { ...s.matches, [m.id]: m } })

const withGames = (s: SessionState, m: Match): Match => {
  const sc = scoringOf(s.session)
  if (sc.kind !== 'GAMES') return m
  const t = tally(m.rallies ?? [], sc, m.base)
  return { ...m, scoreA: t.gamesA, scoreB: t.gamesB }
}

export function applyEvent(state: SessionState | null, e: SessionEvent): SessionState {
  if (e.type === 'SessionCreated') {
    if (state) fail('Session already created')
    return {
      session: e.session,
      players: {},
      playerOrder: [],
      matches: {},
      matchOrder: [],
      sitOuts: [],
      teams: [],
      expenses: { pricePerCourt: 0, extraItems: [], excludedPlayerIds: [], roundTo: 1000 },
      hostPayment: { name: '', bankLines: '' },
    }
  }
  const s = state ?? fail('First event must be SessionCreated')

  switch (e.type) {
    case 'SessionUpdated':
      return { ...s, session: { ...s.session, ...e.patch } }
    case 'PlayerAdded':
      if (s.players[e.player.id]) fail(`Duplicate player ${e.player.id}`)
      return { ...s, players: { ...s.players, [e.player.id]: e.player }, playerOrder: [...s.playerOrder, e.player.id] }
    case 'PlayerUpdated': {
      const p = s.players[e.playerId] ?? fail(`Unknown player ${e.playerId}`)
      return { ...s, players: { ...s.players, [p.id]: { ...p, ...e.patch } } }
    }
    case 'PlayerRemoved': {
      if (!s.players[e.playerId]) fail(`Unknown player ${e.playerId}`)
      const players = { ...s.players }
      delete players[e.playerId]
      return { ...s, players, playerOrder: s.playerOrder.filter((id) => id !== e.playerId) }
    }
    case 'TeamAdded': {
      for (const pid of e.team.playerIds) if (!s.players[pid]) fail(`Unknown player ${pid}`)
      if (s.teams.some((t) => t.id === e.team.id)) fail(`Duplicate team ${e.team.id}`)
      return { ...s, teams: [...s.teams, e.team] }
    }
    case 'TeamRemoved':
      if (!s.teams.some((t) => t.id === e.teamId)) fail(`Unknown team ${e.teamId}`)
      return { ...s, teams: s.teams.filter((t) => t.id !== e.teamId) }
    case 'SessionStarted':
      return { ...s, session: { ...s.session, status: 'ACTIVE' } }
    case 'SessionFinished':
      return { ...s, session: { ...s.session, status: 'FINISHED' } }
    case 'RoundsGenerated':
      return replaceUpcoming(s, e.replaceFromRound, e.matches)
    case 'MatchStarted': {
      const m = getMatch(s, e.matchId)
      if (m.status !== 'UPCOMING') fail(`Match ${m.id} already started`)
      return setMatch(s, { ...m, status: 'LIVE' })
    }
    case 'ScoreSet': {
      const m = getMatch(s, e.matchId)
      if (m.status === 'COMPLETED') fail(`Match ${m.id} is completed; reopen it first`)
      if (e.scoreA < 0 || e.scoreB < 0) fail('Scores cannot be negative')
      if (scoringOf(s.session).kind === 'GAMES') {
        return setMatch(s, withGames(s, { ...m, base: { a: e.scoreA, b: e.scoreB }, rallies: [], status: 'LIVE' }))
      }
      return setMatch(s, { ...m, scoreA: e.scoreA, scoreB: e.scoreB, status: 'LIVE' })
    }
    case 'PointWon': {
      const m = getMatch(s, e.matchId)
      if (m.status === 'COMPLETED') fail(`Match ${m.id} is completed; reopen it first`)
      if (scoringOf(s.session).kind !== 'GAMES') fail('Points are only recorded rally by rally in games scoring')
      return setMatch(s, withGames(s, { ...m, rallies: [...(m.rallies ?? []), e.team], status: 'LIVE' }))
    }
    case 'PointUndone': {
      const m = getMatch(s, e.matchId)
      if (m.status === 'COMPLETED') fail(`Match ${m.id} is completed; reopen it first`)
      if (!m.rallies?.length) fail('No point to undo')
      return setMatch(s, withGames(s, { ...m, rallies: (m.rallies ?? []).slice(0, -1) }))
    }
    case 'MatchCompleted': {
      const m = getMatch(s, e.matchId)
      if (m.status === 'COMPLETED') fail(`Match ${m.id} already completed`)
      return setMatch(s, { ...m, status: 'COMPLETED' })
    }
    case 'MatchReopened': {
      const m = getMatch(s, e.matchId)
      if (m.status !== 'COMPLETED') fail(`Match ${m.id} is not completed`)
      return setMatch(s, { ...m, status: 'LIVE' })
    }
    case 'PlayerSatOut': {
      const m = getMatch(s, e.matchId)
      if (m.status === 'COMPLETED') fail('Cannot sit out of a completed match')
      if (!inMatch(m, e.outId)) fail(`${e.outId} is not in match ${m.id}`)
      let next = setMatch(s, swapSeat(m, e.outId, e.inId))
      if (e.paybackMatchId) {
        const pm = getMatch(next, e.paybackMatchId)
        if (!inMatch(pm, e.inId)) fail('Payback match does not contain the fill-in')
        next = setMatch(next, { ...swapSeat(pm, e.inId, e.outId), isPayback: true })
      }
      const fill = next.players[e.inId] ?? fail(`Unknown player ${e.inId}`)
      if (fill.status === 'RESERVE') {
        next = { ...next, players: { ...next.players, [fill.id]: { ...fill, status: 'ACTIVE', joinedRound: m.roundNumber } } }
      }
      return {
        ...next,
        sitOuts: [
          ...next.sitOuts,
          { matchId: m.id, round: m.roundNumber, outId: e.outId, inId: e.inId, ...(e.paybackMatchId ? { paybackMatchId: e.paybackMatchId } : {}) },
        ],
      }
    }
    case 'PlayerLeft': {
      const p = s.players[e.playerId] ?? fail(`Unknown player ${e.playerId}`)
      const next = { ...s, players: { ...s.players, [p.id]: { ...p, status: 'LEFT' as const, leftRound: e.atRound } } }
      return replaceUpcoming(next, e.fromRound, e.matches)
    }
    case 'PlayerJoined': {
      const p = s.players[e.playerId] ?? fail(`Unknown player ${e.playerId}`)
      const rejoin = p.status === 'LEFT' && p.leftRound !== undefined
      const joined = rejoin
        ? { ...p, status: 'ACTIVE' as const, leftRound: undefined, absences: [...(p.absences ?? []), { from: p.leftRound!, until: e.atRound }] }
        : { ...p, status: 'ACTIVE' as const, joinedRound: e.atRound, leftRound: undefined }
      const next = { ...s, players: { ...s.players, [p.id]: joined } }
      return replaceUpcoming(next, e.fromRound, e.matches)
    }
    case 'ExpensesSet':
      return { ...s, expenses: e.expenses }
    case 'HostPaymentSet':
      return { ...s, hostPayment: e.hostPayment }
  }
}

export function reduceEvents(events: SessionEvent[]): SessionState {
  if (events[0]?.type !== 'SessionCreated') fail('First event must be SessionCreated')
  let s: SessionState | null = null
  for (const e of events) s = applyEvent(s, e)
  return s as SessionState
}
