import { describe, expect, it } from 'vitest'
import { reduceEvents } from '../reduce'
import { computeStandings, roundRestCredit } from '../leaderboard'
import { rounds } from '../selectors'
import { base, match, play } from './fixtures'
import type { SessionEvent } from '../types'

const started = (ids: string[], matches: ReturnType<typeof match>[], extra: Partial<Parameters<typeof base>[1]> = {}, players = {}): SessionEvent[] => [
  ...base(ids, extra, players),
  { type: 'SessionStarted', at: 0 },
  { type: 'RoundsGenerated', at: 0, matches },
]

const row = (s: ReturnType<typeof reduceEvents>, id: string) => computeStandings(s).find((r) => r.playerId === id)!

describe('computeStandings', () => {
  it('gives a resting player the round average without counting a match', () => {
    const s = reduceEvents([...started(['a', 'b', 'c', 'd', 'e'], [match('m1', 1, 1, ['a', 'b'], ['c', 'd'])]), ...play('m1', 15, 9)])
    const e = row(s, 'e')
    expect(e).toMatchObject({ points: 12, restCredit: 12, played: 0, won: 0, drawn: 0, lost: 0, diff: 0, rests: 1 })
    expect(row(s, 'a')).toMatchObject({ points: 15, played: 1, won: 1, diff: 6, pointsFor: 15, pointsAgainst: 9 })
    expect(row(s, 'c')).toMatchObject({ points: 9, lost: 1, diff: -6 })
  })

  it('gives no rest credit until the round is complete', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']
    const s = reduceEvents([
      ...started(ids, [match('m1', 1, 1, ['a', 'b'], ['c', 'd']), match('m2', 1, 2, ['e', 'f'], ['g', 'h'])], { courtsCount: 2 }),
      ...play('m1', 15, 9),
    ])
    expect(row(s, 'i')).toMatchObject({ points: 0, restCredit: 0, rests: 0 })
  })

  it('uses the actual average when a match finished early', () => {
    const s = reduceEvents([...started(['a', 'b', 'c', 'd', 'e'], [match('m1', 1, 1, ['a', 'b'], ['c', 'd'])]), ...play('m1', 10, 8)])
    expect(row(s, 'e').restCredit).toBe(9)
    expect(roundRestCredit(rounds(s)[0])).toBe(9)
  })

  it('counts a draw for all four players', () => {
    const s = reduceEvents([...started(['a', 'b', 'c', 'd'], [match('m1', 1, 1, ['a', 'b'], ['c', 'd'])]), ...play('m1', 12, 12)])
    expect(computeStandings(s).every((r) => r.drawn === 1 && r.won === 0 && r.lost === 0)).toBe(true)
  })

  it('orders by points, then wins, then diff, and shares rank on a full tie', () => {
    // m1: a,b 13 – c,d 11.  m2: a,c 12 – b,d 12  → a 25 (1W1D), b 25 (1W1D), c 23, d 23
    const s = reduceEvents([
      ...started(['a', 'b', 'c', 'd'], [match('m1', 1, 1, ['a', 'b'], ['c', 'd']), match('m2', 2, 1, ['a', 'c'], ['b', 'd'])]),
      ...play('m1', 13, 11),
      ...play('m2', 12, 12),
    ])
    const t = computeStandings(s)
    expect(t.map((r) => r.playerId)).toEqual(['a', 'b', 'c', 'd'])
    expect(t.map((r) => r.rank)).toEqual([1, 1, 3, 3])
  })

  it('breaks equal points by wins before diff', () => {
    // a: 14+10=24, 1W 1L, diff +4-4=0 ; c: 10+14=24... make x with 2 draws (12+12) vs y with 1W1L (16+8)
    const s = reduceEvents([
      ...started(
        ['x', 'p', 'q', 'r', 'y', 's', 't', 'u'],
        [match('m1', 1, 1, ['x', 'p'], ['q', 'r']), match('m2', 1, 2, ['y', 's'], ['t', 'u']), match('m3', 2, 1, ['x', 'q'], ['p', 'r']), match('m4', 2, 2, ['y', 't'], ['s', 'u'])],
        { courtsCount: 2 },
      ),
      ...play('m1', 12, 12),
      ...play('m2', 16, 8),
      ...play('m3', 12, 12),
      ...play('m4', 8, 16),
    ])
    const t = computeStandings(s)
    const ix = (id: string) => t.findIndex((r) => r.playerId === id)
    expect(row(s, 'x').points).toBe(24)
    expect(row(s, 'y').points).toBe(24)
    expect(ix('y')).toBeLessThan(ix('x'))
  })

  it('gives no credit for rounds before joining or after leaving', () => {
    const s = reduceEvents([
      ...started(
        ['a', 'b', 'c', 'd', 'e', 'f'],
        [match('m1', 1, 1, ['a', 'b'], ['c', 'd']), match('m2', 2, 1, ['a', 'b'], ['c', 'd']), match('m3', 3, 1, ['a', 'b'], ['c', 'd'])],
        {},
        { e: { joinedRound: 3 }, f: { leftRound: 2, status: 'LEFT' } },
      ),
      ...play('m1', 12, 12),
      ...play('m2', 12, 12),
      ...play('m3', 12, 12),
    ])
    expect(row(s, 'e')).toMatchObject({ rests: 1, restCredit: 12, joinedRound: 3 })
    expect(row(s, 'f')).toMatchObject({ rests: 1, restCredit: 12, leftRound: 2 })
  })

  it('shows own team score of a live match as pending', () => {
    const s = reduceEvents([
      ...started(['a', 'b', 'c', 'd'], [match('m1', 1, 1, ['a', 'b'], ['c', 'd'])]),
      { type: 'ScoreSet', at: 0, matchId: 'm1', scoreA: 7, scoreB: 4 },
    ])
    expect(row(s, 'a')).toMatchObject({ points: 0, pending: 7 })
    expect(row(s, 'c').pending).toBe(4)
  })

  it('excludes reserves who never joined', () => {
    const s = reduceEvents(started(['a', 'b', 'c', 'd', 'r'], [match('m1', 1, 1, ['a', 'b'], ['c', 'd'])], {}, { r: { status: 'RESERVE' } }))
    expect(computeStandings(s).map((r) => r.playerId)).not.toContain('r')
  })
})
