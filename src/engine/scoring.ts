import type { Match, Session } from './types'

export type Team = 'A' | 'B'
export type Deuce = 'GOLDEN' | 'ADVANTAGE' | 'STAR'
export type GamesScoring = { kind: 'GAMES'; length: 'TOTAL' | 'RACE' | 'SET'; games: number; deuce: Deuce }
export type PointsScoring = { kind: 'POINTS'; target: number }
export type Scoring = PointsScoring | GamesScoring

export interface Tally {
  gamesA: number
  gamesB: number

  pointA: string
  pointB: string

  label: string | null
  tiebreak: boolean
  finished: boolean
}

export const TIEBREAK_TO = 7

export const PRESETS: { id: 'BO4' | 'RACE4' | 'SHORT4' | 'FIP_SET'; label: string; scoring: GamesScoring }[] = [
  { id: 'BO4', label: 'Best of 4', scoring: { kind: 'GAMES', length: 'TOTAL', games: 4, deuce: 'GOLDEN' } },
  { id: 'RACE4', label: 'Race to 4', scoring: { kind: 'GAMES', length: 'RACE', games: 4, deuce: 'GOLDEN' } },
  { id: 'SHORT4', label: 'Short set to 4', scoring: { kind: 'GAMES', length: 'SET', games: 4, deuce: 'GOLDEN' } },
  { id: 'FIP_SET', label: 'FIP set', scoring: { kind: 'GAMES', length: 'SET', games: 6, deuce: 'STAR' } },
]

export const preset = (id: (typeof PRESETS)[number]['id']): GamesScoring => PRESETS.find((p) => p.id === id)!.scoring

const DEUCE_LABEL: Record<Deuce, string> = { GOLDEN: 'golden point', ADVANTAGE: 'advantage', STAR: 'Star Point' }

export function describeScoring(s: Scoring): string {
  if (s.kind === 'POINTS') return `${s.target} points`
  if (s.length === 'SET') return `${s.games === 6 ? 'One set' : `Set to ${s.games}`}, tie-break at ${s.games}–${s.games}, ${DEUCE_LABEL[s.deuce]}`
  if (s.length === 'RACE') return `Race to ${s.games}, ${DEUCE_LABEL[s.deuce]}`
  return `Best of ${s.games} games, ${DEUCE_LABEL[s.deuce]}`
}

const POINT = ['0', '15', '30', '40']

function setFinished(a: number, b: number, n: number) {
  const hi = Math.max(a, b)
  const lo = Math.min(a, b)
  return (hi >= n && hi - lo >= 2) || hi === n + 1
}

function matchFinished(a: number, b: number, s: GamesScoring) {
  if (s.length === 'TOTAL') return a + b >= s.games
  if (s.length === 'RACE') return Math.max(a, b) >= s.games
  return setFinished(a, b, s.games)
}

function gameState(pa: number, pb: number, deuce: Deuce): { winner: Team | null; pointA: string; pointB: string; label: string | null } {
  if (pa < 3 || pb < 3) {
    if (pa >= 4) return { winner: 'A', pointA: '0', pointB: '0', label: null }
    if (pb >= 4) return { winner: 'B', pointA: '0', pointB: '0', label: null }
    return { winner: null, pointA: POINT[pa], pointB: POINT[pb], label: null }
  }

  const extra = pa + pb - 6
  const lead = pa - pb
  if (deuce === 'GOLDEN') {
    if (extra === 0) return { winner: null, pointA: '40', pointB: '40', label: 'Golden point' }
    return { winner: lead > 0 ? 'A' : 'B', pointA: '0', pointB: '0', label: null }
  }
  if (Math.abs(lead) >= 2) return { winner: lead > 0 ? 'A' : 'B', pointA: '0', pointB: '0', label: null }
  if (lead === 0) {
    const n = extra / 2 + 1
    if (deuce === 'STAR' && n >= 3) {
      return { winner: null, pointA: '40', pointB: '40', label: 'Deuce 3 · Star Point' }
    }
    return { winner: null, pointA: '40', pointB: '40', label: deuce === 'STAR' && n > 1 ? `Deuce ${n}` : 'Deuce' }
  }

  if (deuce === 'STAR' && extra >= 5) return { winner: lead > 0 ? 'A' : 'B', pointA: '0', pointB: '0', label: null }
  return { winner: null, pointA: lead > 0 ? 'AD' : '', pointB: lead > 0 ? '' : 'AD', label: 'Advantage' }
}

export function tally(rallies: Team[], s: GamesScoring, base?: { a: number; b: number }): Tally {
  let gamesA = base?.a ?? 0
  let gamesB = base?.b ?? 0
  let pa = 0
  let pb = 0
  let finished = matchFinished(gamesA, gamesB, s)
  const inTiebreak = () => s.length === 'SET' && gamesA === s.games && gamesB === s.games

  for (const r of rallies) {
    if (finished) break
    if (r === 'A') pa++
    else pb++
    if (inTiebreak()) {
      if (Math.max(pa, pb) >= TIEBREAK_TO && Math.abs(pa - pb) >= 2) {
        if (pa > pb) gamesA++
        else gamesB++
        pa = pb = 0
      }
    } else {
      const g = gameState(pa, pb, s.deuce)
      if (g.winner) {
        if (g.winner === 'A') gamesA++
        else gamesB++
        pa = pb = 0
      }
    }
    finished = matchFinished(gamesA, gamesB, s)
  }

  if (inTiebreak() && !finished) {
    return { gamesA, gamesB, pointA: String(pa), pointB: String(pb), label: 'Tie-break', tiebreak: true, finished }
  }
  const g = finished ? { pointA: '0', pointB: '0', label: null } : gameState(pa, pb, s.deuce)
  return { gamesA, gamesB, pointA: g.pointA, pointB: g.pointB, label: g.label, tiebreak: false, finished }
}

export function scoringOf(session: Session): Scoring {
  return session.scoring ?? { kind: 'POINTS', target: session.pointsPerMatch }
}

export const gamesTally = (m: Match, s: GamesScoring) => tally(m.rallies ?? [], s, m.base)

export function isFinished(m: Match, session: Session): boolean {
  const s = scoringOf(session)
  if (s.kind === 'POINTS') return m.scoreA + m.scoreB >= s.target
  return gamesTally(m, s).finished
}

export function validGames(a: number, b: number, s: GamesScoring): boolean {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return false
  if (s.length === 'TOTAL') return a + b <= s.games
  if (s.length === 'RACE') return Math.max(a, b) <= s.games && !(a === s.games && b === s.games)
  const hi = Math.max(a, b)
  const lo = Math.min(a, b)
  if (hi <= s.games) return true
  return hi === s.games + 1 && lo >= s.games - 1 && lo < hi
}
