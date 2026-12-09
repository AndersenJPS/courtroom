import type { Match, Player, Session, SessionEvent, SkillTier, Side } from '../types'

export const session = (over: Partial<Session> = {}): Session => ({
  id: 's1',
  title: 'Test',
  format: 'AMERICANO',
  pointsPerMatch: 24,
  courtsCount: 1,
  bookedHours: 2,
  plannedRounds: 5,
  status: 'SETUP',
  createdAt: 0,
  seed: 1,
  ...over,
})

export const player = (id: string, over: Partial<Player> = {}): Player => ({
  id,
  name: id.toUpperCase(),
  skillTier: 'INT' as SkillTier,
  preferredSide: 'BOTH' as Side,
  status: 'ACTIVE',
  ...over,
})

export const match = (
  id: string,
  round: number,
  court: number,
  a: [string, string],
  b: [string, string],
  over: Partial<Match> = {},
): Match => ({
  id,
  roundNumber: round,
  courtNumber: court,
  teamA: a,
  teamB: b,
  scoreA: 0,
  scoreB: 0,
  status: 'UPCOMING',
  ...over,
})

/** Session with given player ids added (all ACTIVE unless overridden). */
export const base = (ids: string[], s: Partial<Session> = {}, players: Record<string, Partial<Player>> = {}): SessionEvent[] => [
  { type: 'SessionCreated', at: 0, session: session(s) },
  ...ids.map((id): SessionEvent => ({ type: 'PlayerAdded', at: 0, player: player(id, players[id]) })),
]

/** Events that play a match to a final score. */
export const play = (matchId: string, scoreA: number, scoreB: number): SessionEvent[] => [
  { type: 'MatchStarted', at: 0, matchId },
  { type: 'ScoreSet', at: 0, matchId, scoreA, scoreB },
  { type: 'MatchCompleted', at: 0, matchId },
]
