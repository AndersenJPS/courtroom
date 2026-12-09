import { describe, expect, it } from 'vitest'
import { reduceEvents } from '../reduce'
import { computeStandings } from '../leaderboard'
import { tally, describeScoring, PRESETS, type GamesScoring, type Team } from '../scoring'
import { cmd } from '../commands'
import { estMatchMinutes } from '../schedule'
import { base, match, play } from './fixtures'
import { driver } from './driver'
import type { SessionEvent } from '../types'

const FIP = PRESETS.find((p) => p.id === 'FIP_SET')!.scoring

/** Jo's screenshot: 10 players, 2 courts, set scoring. 6–1 and 7–6, two resting. */
const jo = (): SessionEvent[] => [
  ...base(['acong', 'jess', 'bryan', 'rafael', 'miceng', 'gb', 'eric', 'feli', 'ansel', 'thomas'], { courtsCount: 2, scoring: FIP }),
  { type: 'SessionStarted', at: 0 },
  {
    type: 'RoundsGenerated',
    at: 0,
    matches: [match('m1', 1, 1, ['acong', 'jess'], ['bryan', 'rafael']), match('m2', 1, 2, ['miceng', 'gb'], ['eric', 'feli'])],
  },
  { type: 'MatchStarted', at: 0, matchId: 'm1' },
  { type: 'ScoreSet', at: 0, matchId: 'm1', scoreA: 6, scoreB: 1 },
  { type: 'MatchCompleted', at: 0, matchId: 'm1' },
  { type: 'MatchStarted', at: 0, matchId: 'm2' },
  { type: 'ScoreSet', at: 0, matchId: 'm2', scoreA: 7, scoreB: 6 },
  { type: 'MatchCompleted', at: 0, matchId: 'm2' },
]

describe('games scoring ranks win-first', () => {
  it('RF1: winners first by game difference, then resting players, then losers', () => {
    const t = computeStandings(reduceEvents(jo()))
    expect(t.map((r) => r.playerId)).toEqual(['acong', 'jess', 'gb', 'miceng', 'ansel', 'thomas', 'eric', 'feli', 'bryan', 'rafael'])
    expect(t.find((r) => r.playerId === 'eric')!.rank).toBe(7)
  })

  it('resting players earn nothing in games scoring', () => {
    const r = computeStandings(reduceEvents(jo())).find((x) => x.playerId === 'ansel')!
    expect(r).toMatchObject({ restCredit: 0, points: 0, rests: 1 })
  })

  it('points scoring still ranks by total points with rest credit', () => {
    const ev: SessionEvent[] = [
      ...base(['a', 'b', 'c', 'd', 'e']),
      { type: 'SessionStarted', at: 0 },
      { type: 'RoundsGenerated', at: 0, matches: [match('m1', 1, 1, ['a', 'b'], ['c', 'd'])] },
      ...play('m1', 13, 11),
    ]
    const t = computeStandings(reduceEvents(ev))
    expect(t.map((r) => r.playerId)).toEqual(['a', 'b', 'e', 'c', 'd'])
    expect(t.find((r) => r.playerId === 'e')!.restCredit).toBe(12)
  })
})

describe('custom set length', () => {
  const set4: GamesScoring = { kind: 'GAMES', length: 'SET', games: 4, deuce: 'GOLDEN' }
  const games = (side: Team, n: number): Team[] => Array(n * 4).fill(side)

  it('short set to 4 ends 4–2, goes to a tie-break at 4–4 and ends 5–4', () => {
    expect(tally([...games('A', 2), ...games('B', 2), ...games('A', 2)], set4)).toMatchObject({ gamesA: 4, gamesB: 2, finished: true })
    const at44 = [...games('A', 3), ...games('B', 3), ...games('A', 1), ...games('B', 1)]
    expect(tally(at44, set4)).toMatchObject({ tiebreak: true, label: 'Tie-break' })
    expect(tally([...at44, ...Array(7).fill('A')], set4)).toMatchObject({ gamesA: 5, gamesB: 4, finished: true })
  })

  it('accepts set lengths 2–9 and keeps the chosen length', () => {
    const d = driver('AMERICANO', { scoring: set4, mode: 'TOURNAMENT' })
    expect(d.state().session.scoring).toEqual(set4)
    expect(() => driver('AMERICANO', { scoring: { ...set4, games: 10 } })).toThrow()
    void cmd
  })

  it('estimates and describes', () => {
    expect(estMatchMinutes(set4)).toBe(35)
    expect(estMatchMinutes(FIP)).toBe(50)
    expect(describeScoring(set4)).toBe('Set to 4, tie-break at 4–4, golden point')
    expect(describeScoring(FIP)).toBe('One set, tie-break at 6–6, Star Point')
    expect(describeScoring({ kind: 'GAMES', length: 'TOTAL', games: 4, deuce: 'GOLDEN' })).toBe('Best of 4 games, golden point')
  })

  it('has the four presets', () => {
    expect(PRESETS.map((p) => [p.id, p.label])).toEqual([
      ['BO4', 'Best of 4'],
      ['RACE4', 'Race to 4'],
      ['SHORT4', 'Short set to 4'],
      ['FIP_SET', 'FIP set'],
    ])
  })
})
