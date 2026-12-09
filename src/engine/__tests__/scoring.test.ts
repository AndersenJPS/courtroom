import { describe, expect, it } from 'vitest'
import { tally, describeScoring, PRESETS, type GamesScoring, type Team } from '../scoring'

const g = (length: GamesScoring['length'], games: number, deuce: GamesScoring['deuce']): GamesScoring => ({ kind: 'GAMES', length, games, deuce })
const seq = (s: string): Team[] => s.split('').filter((c) => c === 'A' || c === 'B') as Team[]
/** n games to a side, each won to love */
const games = (side: Team, n: number): Team[] => Array.from({ length: n * 4 }, () => side)
const FIP = g('SET', 6, 'STAR')

describe('points within a game', () => {
  it('four straight points win a game', () => {
    const t = tally(seq('AAAA'), g('TOTAL', 4, 'GOLDEN'))
    expect(t).toMatchObject({ gamesA: 1, gamesB: 0, pointA: '0', pointB: '0', finished: false })
  })

  it('shows 15 / 30 / 40', () => {
    expect(tally(seq('AAB'), g('TOTAL', 4, 'GOLDEN'))).toMatchObject({ pointA: '30', pointB: '15', label: null })
  })

  it('golden point: one deciding point at 40–40', () => {
    const s = g('TOTAL', 4, 'GOLDEN')
    expect(tally(seq('AAABBB'), s).label).toBe('Golden point')
    expect(tally(seq('AAABBBB'), s)).toMatchObject({ gamesA: 0, gamesB: 1 })
  })

  it('advantage: two clear points from deuce', () => {
    const s = g('TOTAL', 4, 'ADVANTAGE')
    expect(tally(seq('AAABBB'), s).label).toBe('Deuce')
    expect(tally(seq('AAABBBA'), s)).toMatchObject({ label: 'Advantage', pointA: 'AD', pointB: '' })
    expect(tally(seq('AAABBBAB'), s).label).toBe('Deuce')
    expect(tally(seq('AAABBBABAA'), s)).toMatchObject({ gamesA: 1, gamesB: 0 })
  })

  it('RF3 star point: advantage twice, deciding point at deuce 3 whoever had advantage', () => {
    const s = g('TOTAL', 4, 'STAR')
    expect(tally(seq('AAABBB'), s).label).toBe('Deuce')
    expect(tally(seq('AAABBBA'), s).label).toBe('Advantage')
    expect(tally(seq('AAABBBAB'), s).label).toBe('Deuce 2')
    expect(tally(seq('AAABBBABB'), s)).toMatchObject({ label: 'Advantage', pointB: 'AD' })
    expect(tally(seq('AAABBBABBA'), s).label).toBe('Deuce 3 · Star Point')
    expect(tally(seq('AAABBBABBAB'), s)).toMatchObject({ gamesA: 0, gamesB: 1 })
  })

  it('star point: advantage still wins the game before deuce 3', () => {
    expect(tally(seq('AAABBBAA'), g('TOTAL', 4, 'STAR'))).toMatchObject({ gamesA: 1 })
  })
})

describe('match length', () => {
  it('total N: finished when games add up to N, extra rallies ignored', () => {
    const s = g('TOTAL', 4, 'GOLDEN')
    const r = [...games('A', 2), ...games('B', 2)]
    expect(tally(r, s)).toMatchObject({ gamesA: 2, gamesB: 2, finished: true })
    expect(tally([...r, 'A', 'A', 'A', 'A'], s)).toMatchObject({ gamesA: 2, gamesB: 2 })
  })

  it('race to N: first to N games', () => {
    const s = g('RACE', 4, 'GOLDEN')
    expect(tally([...games('A', 3), ...games('B', 3)], s).finished).toBe(false)
    expect(tally([...games('A', 3), ...games('B', 3), ...games('A', 1)], s)).toMatchObject({ gamesA: 4, gamesB: 3, finished: true })
  })

  it('set: 6 with a two-game lead', () => {
    expect(tally([...games('A', 4), ...games('B', 4), ...games('A', 2)], FIP)).toMatchObject({ gamesA: 6, gamesB: 4, finished: true })
    expect(tally([...games('A', 5), ...games('B', 5), ...games('A', 1)], FIP)).toMatchObject({ gamesA: 6, gamesB: 5, finished: false })
    expect(tally([...games('A', 5), ...games('B', 5), ...games('A', 2)], FIP)).toMatchObject({ gamesA: 7, gamesB: 5, finished: true })
  })

  it('set: tie-break at 6–6 to 7, win by two, counts as one game', () => {
    const at66 = [...games('A', 5), ...games('B', 5), ...games('A', 1), ...games('B', 1)]
    expect(tally(at66, FIP)).toMatchObject({ gamesA: 6, gamesB: 6, tiebreak: true, label: 'Tie-break', pointA: '0', pointB: '0' })
    const tb = (a: number, b: number): Team[] => [...Array(Math.min(a, b)).fill(['A', 'B']).flat(), ...Array(Math.abs(a - b)).fill(a > b ? 'A' : 'B')]
    expect(tally([...at66, ...tb(5, 4)], FIP)).toMatchObject({ pointA: '5', pointB: '4', finished: false })
    expect(tally([...at66, ...tb(7, 5)], FIP)).toMatchObject({ gamesA: 7, gamesB: 6, finished: true, tiebreak: false })
    expect(tally([...at66, ...tb(7, 6)], FIP)).toMatchObject({ finished: false, pointA: '7', pointB: '6' })
    expect(tally([...at66, ...tb(8, 6)], FIP)).toMatchObject({ gamesA: 7, gamesB: 6, finished: true })
  })

  it('base games are added before rallies', () => {
    expect(tally(games('A', 1), g('TOTAL', 6, 'GOLDEN'), { a: 2, b: 1 })).toMatchObject({ gamesA: 3, gamesB: 1 })
  })
})

describe('describeScoring and presets', () => {
  it('describes each kind', () => {
    expect(describeScoring({ kind: 'POINTS', target: 24 })).toBe('24 points')
    expect(describeScoring(g('TOTAL', 4, 'GOLDEN'))).toBe('Best of 4 games, golden point')
    expect(describeScoring(g('RACE', 4, 'ADVANTAGE'))).toBe('Race to 4, advantage')
    expect(describeScoring(FIP)).toBe('One set, tie-break at 6–6, Star Point')
  })
  it('FIP preset is the one-set Star Point format', () => {
    expect(PRESETS.find((p) => p.id === 'FIP_SET')!.scoring).toEqual(FIP)
  })
})
