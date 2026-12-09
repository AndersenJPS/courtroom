import type { ExpenseConfig, Format, Gender, HostPayment, ID, Mode, Partners, Player, SessionEvent, SessionPatch, SessionState, Side, SkillTier } from './types'
import { scoringOf, validGames, gamesTally, type Scoring, type Team } from './scoring'
import { applyEvent } from './reduce'
import { activeInRound, currentRoundNumber, lastRoundNumber } from './selectors'
import { defaultPlannedRounds, estMatchMinutes, generateUpcoming, roundRobinRounds, type IdFactory } from './schedule'
import { activeTeams, isFixed, partnerOf, teamName, teamOf } from './teams'
import { findPayback, sitOutCandidates } from './sitout'

export class CommandError extends Error {}

let fallbackSeq = 0
const defaultIdf: IdFactory = () => `m${Date.now().toString(36)}${(fallbackSeq++).toString(36)}`

const fail = (msg: string): never => {
  throw new CommandError(msg)
}

export const MAX_NAME = 24
export const MIN_PLAYERS = 4

const cleanName = (s: SessionState | null, raw: string, exceptId?: ID): string => {
  const name = raw.trim().replace(/\s+/g, ' ')
  if (!name) fail('Name is required')
  if (name.length > MAX_NAME) fail(`Name must be ${MAX_NAME} characters or fewer`)
  if (s) {
    const lower = name.toLowerCase()
    const clash = Object.values(s.players).some((p) => p.id !== exceptId && p.name.toLowerCase() === lower)
    if (clash) fail(`${name} is already in this session`)
  }
  return name
}

const getMatch = (s: SessionState, id: ID) => s.matches[id] ?? fail('Match not found')

const assertCurrentRound = (s: SessionState, round: number) => {
  const cur = currentRoundNumber(s)
  if (cur !== null && round > cur) fail(`Finish round ${cur} first`)
}

const checkScoring = (sc: Scoring): Scoring => {
  if (sc.kind === 'POINTS') {
    if (!Number.isInteger(sc.target) || sc.target < 4 || sc.target > 99) fail('Points per match must be between 4 and 99')
    return sc
  }
  const [min, max] = sc.length === 'SET' ? [2, 9] : sc.length === 'TOTAL' ? [1, 12] : [1, 9]
  if (!Number.isInteger(sc.games) || sc.games < min || sc.games > max) fail(`Games must be between ${min} and ${max}`)
  return sc
}

const checkHours = (h: number) => {
  if (!Number.isInteger(h) || h < 1 || h > 12) fail('Booked hours must be a whole number from 1 to 12')
}

const firstUnstartedRound = (s: SessionState): number => {
  const started = Object.values(s.matches).filter((m) => m.status !== 'UPCOMING')
  return started.reduce((mx, m) => Math.max(mx, m.roundNumber), 0) + 1
}

const regenerate = (original: SessionState, provisional: SessionState, fromRound: number, idf: IdFactory) =>
  lastRoundNumber(original) >= fromRound ? generateUpcoming(provisional, fromRound, idf) : []

export interface NewSessionInput {
  title: string
  format: Format
  pointsPerMatch: number
  courtsCount: number
  bookedHours: number
  mode?: Mode
  scoring?: Scoring
  mixed?: boolean
  partners?: Partners
}

export interface NewPlayerInput {
  name: string
  skillTier: SkillTier
  preferredSide: Side
  status: 'ACTIVE' | 'RESERVE'
  isHost?: boolean
  gender?: Gender
}

export const cmd = {
  createSession(input: NewSessionInput, now: number, idf: IdFactory, seed: number): SessionEvent[] {
    const title = input.title.trim() || 'Padel session'
    if (input.courtsCount < 1) fail('At least 1 court')
    checkHours(input.bookedHours)
    if (input.partners === 'FIXED' && input.format === 'CASUAL') fail("Balanced isn't available with fixed partners")
    const scoring = checkScoring(input.scoring ?? { kind: 'POINTS', target: input.pointsPerMatch })
    const pointsPerMatch = scoring.kind === 'POINTS' ? scoring.target : input.pointsPerMatch
    return [
      {
        type: 'SessionCreated',
        at: now,
        session: {
          id: idf(),
          title,
          format: input.format,
          pointsPerMatch,
          courtsCount: input.courtsCount,
          bookedHours: input.bookedHours,
          plannedRounds: 0,
          status: 'SETUP',
          createdAt: now,
          seed: seed >>> 0,
          mode: input.mode ?? 'SOCIAL',
          scoring,
          mixed: !!input.mixed,
          partners: input.partners ?? 'ROTATING',
        },
      },
    ]
  },

  updateSession(s: SessionState, patch: SessionPatch, now: number): SessionEvent[] {
    const structural = (['format', 'pointsPerMatch', 'courtsCount', 'bookedHours', 'mode', 'scoring', 'mixed', 'partners'] as const).some((k) => k in patch)
    if (structural && s.session.status !== 'SETUP') fail('Format, scoring and courts can only change before the session starts')
    if (patch.courtsCount !== undefined && patch.courtsCount < 1) fail('At least 1 court')
    if (patch.bookedHours !== undefined) checkHours(patch.bookedHours)
    const partners = patch.partners ?? s.session.partners ?? 'ROTATING'
    if (partners === 'FIXED' && (patch.format ?? s.session.format) === 'CASUAL') fail("Balanced isn't available with fixed partners")
    if (patch.partners && patch.partners !== (s.session.partners ?? 'ROTATING') && s.playerOrder.length) fail('Remove the players before switching between rotating and fixed partners')
    if (patch.scoring) patch = { ...patch, scoring: checkScoring(patch.scoring), ...(patch.scoring.kind === 'POINTS' ? { pointsPerMatch: patch.scoring.target } : {}) }
    else if (patch.pointsPerMatch !== undefined) {
      const sc = checkScoring({ kind: 'POINTS', target: patch.pointsPerMatch })
      if (scoringOf(s.session).kind === 'POINTS') patch = { ...patch, scoring: sc }
    }
    if (patch.plannedRounds !== undefined && s.session.status !== 'SETUP') fail('Use "Add a round" during the session')
    return [{ type: 'SessionUpdated', at: now, patch: patch.title !== undefined ? { ...patch, title: patch.title.trim() || s.session.title } : patch }]
  },

  addPlayer(s: SessionState, input: NewPlayerInput, now: number, idf: IdFactory): SessionEvent[] {
    if (s.session.status === 'FINISHED') fail('Session is finished')
    if (isFixed(s)) fail('Add players as a team')
    const name = cleanName(s, input.name)
    if (s.session.mixed && s.session.status === 'ACTIVE' && !input.gender) fail(`Set M or F for ${name}`)
    const status = s.session.status === 'ACTIVE' ? 'RESERVE' : input.status
    const player: Player = { id: idf(), name, skillTier: input.skillTier, preferredSide: input.preferredSide, status, ...(input.isHost ? { isHost: true } : {}), ...(input.gender ? { gender: input.gender } : {}) }
    return [{ type: 'PlayerAdded', at: now, player }]
  },

  addTeam(s: SessionState, a: NewPlayerInput, b: NewPlayerInput, now: number, idf: IdFactory): SessionEvent[] {
    if (!isFixed(s)) fail('Teams are only used with fixed partners')
    if (s.session.status === 'FINISHED') fail('Session is finished')
    const na = cleanName(s, a.name)
    const nb = cleanName(s, b.name)
    if (na.toLowerCase() === nb.toLowerCase()) fail('The two players need different names')
    if (s.session.mixed && s.session.status === 'ACTIVE') {
      if (!a.gender || !b.gender) fail(`Set M or F for ${!a.gender ? na : nb}`)
      if (a.gender === b.gender) fail(`Each team needs a man and a woman: ${na} & ${nb}`)
    }
    const status = s.session.status === 'ACTIVE' ? 'RESERVE' : a.status
    const mk = (input: NewPlayerInput, name: string): Player => ({
      id: idf(),
      name,
      skillTier: input.skillTier,
      preferredSide: input.preferredSide,
      status,
      ...(input.isHost ? { isHost: true } : {}),
      ...(input.gender ? { gender: input.gender } : {}),
    })
    const pa = mk(a, na)
    const pb = mk(b, nb)
    return [
      { type: 'PlayerAdded', at: now, player: pa },
      { type: 'PlayerAdded', at: now, player: pb },
      { type: 'TeamAdded', at: now, team: { id: idf(), playerIds: [pa.id, pb.id] } },
    ]
  },

  removeTeam(s: SessionState, teamId: ID, now: number): SessionEvent[] {
    if (s.session.status !== 'SETUP') fail('Teams can only be removed before the session starts')
    const t = s.teams.find((x) => x.id === teamId) ?? fail('Team not found')
    return [{ type: 'TeamRemoved', at: now, teamId }, ...t!.playerIds.map((playerId): SessionEvent => ({ type: 'PlayerRemoved', at: now, playerId }))]
  },

  updatePlayer(s: SessionState, playerId: ID, patch: Partial<Omit<Player, 'id'>>, now: number): SessionEvent[] {
    const p = s.players[playerId] ?? fail('Player not found')
    const out: Partial<Omit<Player, 'id'>> = { ...patch }
    if (patch.name !== undefined) out.name = cleanName(s, patch.name, p.id)
    if (patch.status !== undefined && s.session.status !== 'SETUP') fail('Use sit out, leave or add to rotation during the session')
    const events: SessionEvent[] = []

    if (patch.isHost) {
      for (const other of Object.values(s.players)) if (other.isHost && other.id !== p.id) events.push({ type: 'PlayerUpdated', at: now, playerId: other.id, patch: { isHost: false } })
    }
    events.push({ type: 'PlayerUpdated', at: now, playerId, patch: out })
    return events
  },

  removePlayer(s: SessionState, playerId: ID, now: number): SessionEvent[] {
    if (s.session.status !== 'SETUP') fail('Players can only be removed before the session starts')
    if (!s.players[playerId]) fail('Player not found')
    if (isFixed(s)) fail('Remove the whole team instead')
    return [{ type: 'PlayerRemoved', at: now, playerId }]
  },

  startSession(s: SessionState, now: number, idf: IdFactory): SessionEvent[] {
    if (s.session.status !== 'SETUP') fail('Session already started')
    const active = activeInRound(s, 1)
    if (isFixed(s)) {
      const teams = activeTeams(s, 1)
      if (teams.length < 2) fail('Need at least 2 teams to start')
      if (s.session.mixed) {
        const bad = teams.filter((t) => new Set(t.playerIds.map((id) => s.players[id].gender)).size !== 2 || t.playerIds.some((id) => !s.players[id].gender))
        if (bad.length) fail(`Each team needs a man and a woman: ${bad.map((t) => teamName(s, t)).join(', ')}`)
      }
    } else if (active.length < MIN_PLAYERS) fail(`Need at least ${MIN_PLAYERS} active players`)
    if (s.session.mixed && !isFixed(s)) {
      const unset = active.filter((id) => !s.players[id].gender).map((id) => s.players[id].name)
      if (unset.length) fail(`Set M or F for ${unset.join(', ')}`)
    }
    const events: SessionEvent[] = []
    if (!s.session.plannedRounds) {
      const sc = scoringOf(s.session)
      const planned = isFixed(s)
        ? Math.max(
            1,
            Math.min(
              s.session.format === 'AMERICANO' ? roundRobinRounds(activeTeams(s, 1).length, s.session.courtsCount) : Infinity,
              Math.floor((s.session.bookedHours * 60) / estMatchMinutes(sc)),
            ),
          )
        : defaultPlannedRounds(active.length, s.session.bookedHours, sc)
      events.push({ type: 'SessionUpdated', at: now, patch: { plannedRounds: planned } })
    }
    events.push({ type: 'SessionStarted', at: now })
    let work = s
    for (const e of events) work = applyEvent(work, e)
    events.push({ type: 'RoundsGenerated', at: now, matches: generateUpcoming(work, 1, idf) })
    return events
  },

  nextRound(s: SessionState, now: number, idf: IdFactory): SessionEvent[] {
    if (s.session.status !== 'ACTIVE') fail('Session is not running')
    const cur = currentRoundNumber(s)
    if (cur !== null) fail(`Finish round ${cur} first`)
    const next = lastRoundNumber(s) + 1
    if (isFixed(s) ? activeTeams(s, next).length < 2 : activeInRound(s, next).length < MIN_PLAYERS)
      fail(isFixed(s) ? 'Need at least 2 teams to keep playing' : `Need at least ${MIN_PLAYERS} active players to keep playing`)
    const events: SessionEvent[] = []
    let work = s
    if (s.session.format === 'AMERICANO' || next > s.session.plannedRounds) {
      const e: SessionEvent = { type: 'SessionUpdated', at: now, patch: { plannedRounds: Math.max(next, s.session.plannedRounds) } }
      events.push(e)
      work = applyEvent(work, e)
    }
    events.push({ type: 'RoundsGenerated', at: now, matches: generateUpcoming(work, next, idf) })
    return events
  },

  setScore(s: SessionState, matchId: ID, scoreA: number, scoreB: number, now: number): SessionEvent[] {
    const m = getMatch(s, matchId)
    if (m.status === 'COMPLETED') fail('This match is finished. Reopen it to change the score')
    assertCurrentRound(s, m.roundNumber)
    if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB) || scoreA < 0 || scoreB < 0) fail('Scores must be whole numbers, 0 or more')
    const sc = scoringOf(s.session)
    if (sc.kind === 'POINTS' && scoreA + scoreB > sc.target) fail(`Scores add up to more than ${sc.target}`)
    if (sc.kind === 'GAMES' && !validGames(scoreA, scoreB, sc)) fail(`${scoreA}–${scoreB} isn't a possible score for this match`)
    if (m.scoreA === scoreA && m.scoreB === scoreB && m.status === 'LIVE' && !(sc.kind === 'GAMES' && m.rallies?.length)) return []
    const events: SessionEvent[] = []
    if (m.status === 'UPCOMING') events.push({ type: 'MatchStarted', at: now, matchId })
    events.push({ type: 'ScoreSet', at: now, matchId, scoreA, scoreB })
    return events
  },

  bump(s: SessionState, matchId: ID, team: 'A' | 'B', delta: 1 | -1, now: number): SessionEvent[] {
    const m = getMatch(s, matchId)
    if (m.status === 'COMPLETED') return []
    const sc = scoringOf(s.session)
    if (sc.kind === 'GAMES') return delta === 1 ? cmd.point(s, matchId, team, now) : cmd.undoPoint(s, matchId, now)
    const a = m.scoreA + (team === 'A' ? delta : 0)
    const b = m.scoreB + (team === 'B' ? delta : 0)
    if (a < 0 || b < 0) return []
    if (a + b > sc.target) return []
    return cmd.setScore(s, matchId, a, b, now)
  },

  point(s: SessionState, matchId: ID, team: Team, now: number): SessionEvent[] {
    const m = getMatch(s, matchId)
    const sc = scoringOf(s.session)
    if (sc.kind !== 'GAMES') fail('This session is scored in points')
    if (m.status === 'COMPLETED') return []
    assertCurrentRound(s, m.roundNumber)
    if (gamesTally(m, sc as Extract<Scoring, { kind: 'GAMES' }>).finished) return []
    const events: SessionEvent[] = []
    if (m.status === 'UPCOMING') events.push({ type: 'MatchStarted', at: now, matchId })
    events.push({ type: 'PointWon', at: now, matchId, team })
    return events
  },

  undoPoint(s: SessionState, matchId: ID, now: number): SessionEvent[] {
    const m = getMatch(s, matchId)
    if (m.status === 'COMPLETED' || !m.rallies?.length) return []
    return [{ type: 'PointUndone', at: now, matchId }]
  },

  completeMatch(s: SessionState, matchId: ID, now: number): SessionEvent[] {
    const m = getMatch(s, matchId)
    if (m.status === 'COMPLETED') return []
    if (m.status === 'UPCOMING') fail('This match has not started')
    return [{ type: 'MatchCompleted', at: now, matchId }]
  },

  sitOut(s: SessionState, matchId: ID, outId: ID, inId: ID, now: number, idf: IdFactory = defaultIdf): SessionEvent[] {
    if (isFixed(s)) fail('Sit-outs are off with fixed partners')
    const m = getMatch(s, matchId)
    if (m.status === 'COMPLETED') fail('This match is already finished')
    if (![...m.teamA, ...m.teamB].includes(outId)) fail('That player is not in this match')
    const candidate = sitOutCandidates(s, matchId, outId).find((c) => c.playerId === inId)
    if (!candidate) fail(`${s.players[inId]?.name ?? 'That player'} can't fill in for this match`)
    const crossGender = !!s.session.mixed && s.players[outId]?.gender !== s.players[inId]?.gender
    const payback =
      s.session.format === 'AMERICANO' && candidate!.kind === 'RESTING' && !crossGender ? findPayback(s, m.roundNumber, outId, inId) : undefined
    const satOut: SessionEvent = { type: 'PlayerSatOut', at: now, matchId, outId, inId, ...(payback ? { paybackMatchId: payback } : {}) }
    if (candidate!.kind !== 'RESERVE') return [satOut]
    const provisional = applyEvent(s, satOut)
    const fromRound = Math.max(firstUnstartedRound(provisional), m.roundNumber + 1)
    if (lastRoundNumber(provisional) < fromRound) return [satOut]
    return [satOut, { type: 'RoundsGenerated', at: now, replaceFromRound: fromRound, matches: generateUpcoming(provisional, fromRound, idf) }]
  },

  leave(s: SessionState, playerId: ID, now: number, idf: IdFactory): SessionEvent[] {
    if (s.session.status !== 'ACTIVE') fail('Session is not running')
    const p = s.players[playerId] ?? fail('Player not found')
    if (p.status !== 'ACTIVE') fail(`${p.name} is not in the rotation`)
    if (isFixed(s)) return leaveTeam(s, playerId, now, idf)
    const mine = Object.values(s.matches).filter((m) => [...m.teamA, ...m.teamB].includes(playerId))
    if (mine.some((m) => m.status === 'LIVE')) fail(`Finish or sit out ${p.name}'s live match first`)
    const unstarted = firstUnstartedRound(s)
    const waiting = mine.find((m) => m.status === 'UPCOMING' && m.roundNumber < unstarted)
    const fromRound = waiting ? waiting.roundNumber : unstarted
    const provisional = applyEvent(s, { type: 'PlayerLeft', at: now, playerId, atRound: fromRound, fromRound, matches: [] })
    if (activeInRound(provisional, Math.max(fromRound, unstarted)).length < MIN_PLAYERS) fail(`Need at least ${MIN_PLAYERS} active players to keep playing`)
    return [{ type: 'PlayerLeft', at: now, playerId, atRound: fromRound, fromRound, matches: regenerate(s, provisional, fromRound, idf) }]
  },

  join(s: SessionState, playerId: ID, now: number, idf: IdFactory): SessionEvent[] {
    if (s.session.status !== 'ACTIVE') fail('Session is not running')
    const p = s.players[playerId] ?? fail('Player not found')
    if (p.status === 'ACTIVE') fail(`${p.name} is already playing`)
    if (isFixed(s)) return joinTeam(s, playerId, now, idf)
    if (s.session.mixed && !p.gender) fail(`Set M or F for ${p.name} first`)
    const fromRound = firstUnstartedRound(s)
    const provisional = applyEvent(s, { type: 'PlayerJoined', at: now, playerId, atRound: fromRound, fromRound, matches: [] })
    return [{ type: 'PlayerJoined', at: now, playerId, atRound: fromRound, fromRound, matches: regenerate(s, provisional, fromRound, idf) }]
  },

  setExpenses(s: SessionState, expenses: ExpenseConfig, now: number): SessionEvent[] {
    const money = (n: number) => Number.isInteger(n) && n >= 0
    if (!money(expenses.pricePerCourt)) fail('Court price must be a whole amount, 0 or more')
    if (!expenses.extraItems.every((x) => money(x.amount))) fail('Each extra cost must be a whole amount, 0 or more')
    if (!(expenses.roundTo >= 1)) fail('Rounding must be at least 1')
    const excludedPlayerIds = expenses.excludedPlayerIds.filter((id) => s.players[id])
    return [{ type: 'ExpensesSet', at: now, expenses: { ...expenses, excludedPlayerIds, extraItems: expenses.extraItems.map((x) => ({ label: x.label.trim(), amount: x.amount })) } }]
  },

  setHostPayment(_s: SessionState, hostPayment: HostPayment, now: number): SessionEvent[] {
    return [{ type: 'HostPaymentSet', at: now, hostPayment: { ...hostPayment, name: hostPayment.name.trim() } }]
  },

  finish(s: SessionState, now: number): SessionEvent[] {
    if (s.session.status !== 'ACTIVE') fail('Session is not running')
    if (Object.values(s.matches).some((m) => m.status === 'LIVE')) fail('Finish the live matches first')
    return [{ type: 'SessionFinished', at: now }]
  },

  reopenMatch(s: SessionState, matchId: ID, now: number): SessionEvent[] {
    const m = getMatch(s, matchId)
    if (m.status !== 'COMPLETED') return []
    if (s.session.status === 'FINISHED') fail('Session is finished')
    return [{ type: 'MatchReopened', at: now, matchId }]
  },
}

function leaveTeam(s: SessionState, playerId: ID, now: number, idf: IdFactory): SessionEvent[] {
  const team = teamOf(s, playerId) ?? fail('This player has no team')
  const name = teamName(s, team!)
  const ids = team!.playerIds.filter((id) => s.players[id].status === 'ACTIVE')
  const mine = Object.values(s.matches).filter((m) => ids.some((id) => [...m.teamA, ...m.teamB].includes(id)))
  if (mine.some((m) => m.status === 'LIVE')) fail(`Finish ${name}'s live match first`)
  const unstarted = firstUnstartedRound(s)
  const waiting = mine.find((m) => m.status === 'UPCOMING' && m.roundNumber < unstarted)
  const fromRound = waiting ? waiting.roundNumber : unstarted
  let provisional = s
  for (const id of ids) provisional = applyEvent(provisional, { type: 'PlayerLeft', at: now, playerId: id, atRound: fromRound, fromRound, matches: [] })
  if (activeTeams(provisional, Math.max(fromRound, unstarted)).length < 2) fail('Need at least 2 teams to keep playing')
  const regen = regenerate(s, provisional, fromRound, idf)
  return ids.map((id, i): SessionEvent => ({ type: 'PlayerLeft', at: now, playerId: id, atRound: fromRound, fromRound, matches: i === ids.length - 1 ? regen : [] }))
}

function joinTeam(s: SessionState, playerId: ID, now: number, idf: IdFactory): SessionEvent[] {
  const team = teamOf(s, playerId) ?? fail('This player has no team')
  if (s.session.mixed) {
    const gs = team!.playerIds.map((id) => s.players[id].gender)
    if (!gs[0] || !gs[1] || gs[0] === gs[1]) fail(`Each team needs a man and a woman: ${teamName(s, team!)}`)
  }
  const ids = team!.playerIds.filter((id) => s.players[id].status !== 'ACTIVE')
  const fromRound = firstUnstartedRound(s)
  let provisional = s
  for (const id of ids) provisional = applyEvent(provisional, { type: 'PlayerJoined', at: now, playerId: id, atRound: fromRound, fromRound, matches: [] })
  const regen = regenerate(s, provisional, fromRound, idf)
  return ids.map((id, i): SessionEvent => ({ type: 'PlayerJoined', at: now, playerId: id, atRound: fromRound, fromRound, matches: i === ids.length - 1 ? regen : [] }))
}

export { partnerOf }
