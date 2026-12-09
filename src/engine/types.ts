import type { Scoring, Team as RallyTeam } from './scoring'

export type ID = string
export type Mode = 'SOCIAL' | 'TOURNAMENT'
export type Gender = 'M' | 'F'
export type Partners = 'ROTATING' | 'FIXED'
export type Format = 'AMERICANO' | 'MEXICANO' | 'CASUAL'
export type SkillTier = 'BEGINNER' | 'LOWER_INT' | 'INT' | 'UPPER'
export type Side = 'LEFT' | 'RIGHT' | 'BOTH'
export type PlayerStatus = 'ACTIVE' | 'RESERVE' | 'LEFT'
export type MatchStatus = 'UPCOMING' | 'LIVE' | 'COMPLETED'
export type SessionStatus = 'SETUP' | 'ACTIVE' | 'FINISHED'

export interface Session {
  id: ID
  title: string
  format: Format
  pointsPerMatch: number
  courtsCount: number
  bookedHours: number
  plannedRounds: number
  status: SessionStatus
  createdAt: number
  seed: number
  mode?: Mode
  scoring?: Scoring
  mixed?: boolean
  partners?: Partners
}

export interface Team {
  id: ID
  playerIds: [ID, ID]
}

export interface Player {
  id: ID
  name: string
  skillTier: SkillTier
  preferredSide: Side
  status: PlayerStatus
  joinedRound?: number
  leftRound?: number
  absences?: { from: number; until: number }[]
  isHost?: boolean
  gender?: Gender
}

export interface Match {
  id: ID
  roundNumber: number
  courtNumber: number
  teamA: [ID, ID]
  teamB: [ID, ID]
  scoreA: number
  scoreB: number
  status: MatchStatus
  isPayback?: boolean
  rallies?: RallyTeam[]
  base?: { a: number; b: number }
}

export interface ExpenseConfig {
  pricePerCourt: number
  extraItems: { label: string; amount: number }[]
  excludedPlayerIds: ID[]
  roundTo: number
}

export interface HostPayment {
  name: string
  bankLines: string
  qrisImage?: string
}

export interface SitOutRecord {
  matchId: ID
  round: number
  outId: ID
  inId: ID
  paybackMatchId?: ID
}

export interface SessionState {
  session: Session
  players: Record<ID, Player>
  playerOrder: ID[]
  matches: Record<ID, Match>
  matchOrder: ID[]
  sitOuts: SitOutRecord[]
  teams: Team[]
  expenses: ExpenseConfig
  hostPayment: HostPayment
}

export type SessionPatch = Partial<
  Pick<Session, 'title' | 'format' | 'pointsPerMatch' | 'courtsCount' | 'bookedHours' | 'plannedRounds' | 'mode' | 'scoring' | 'mixed' | 'partners'>
>

export type SessionEvent = { at: number } & (
  | { type: 'SessionCreated'; session: Session }
  | { type: 'SessionUpdated'; patch: SessionPatch }
  | { type: 'PlayerAdded'; player: Player }
  | { type: 'PlayerUpdated'; playerId: ID; patch: Partial<Omit<Player, 'id'>> }
  | { type: 'PlayerRemoved'; playerId: ID }
  | { type: 'TeamAdded'; team: Team }
  | { type: 'TeamRemoved'; teamId: ID }
  | { type: 'SessionStarted' }
  | { type: 'RoundsGenerated'; matches: Match[]; replaceFromRound?: number }
  | { type: 'MatchStarted'; matchId: ID }
  | { type: 'ScoreSet'; matchId: ID; scoreA: number; scoreB: number }
  | { type: 'PointWon'; matchId: ID; team: RallyTeam }
  | { type: 'PointUndone'; matchId: ID }
  | { type: 'MatchCompleted'; matchId: ID }
  | { type: 'MatchReopened'; matchId: ID }
  | { type: 'PlayerSatOut'; matchId: ID; outId: ID; inId: ID; paybackMatchId?: ID }
  | { type: 'PlayerLeft'; playerId: ID; atRound: number; fromRound: number; matches: Match[] }
  | { type: 'PlayerJoined'; playerId: ID; atRound: number; fromRound: number; matches: Match[] }
  | { type: 'ExpensesSet'; expenses: ExpenseConfig }
  | { type: 'HostPaymentSet'; hostPayment: HostPayment }
  | { type: 'SessionFinished' }
)

export type EventType = SessionEvent['type']
