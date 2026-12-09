import { describe, expect, it } from 'vitest'
import { cmd, CommandError } from '../commands'
import { reduceEvents } from '../reduce'
import { scoringOf, isFinished, PRESETS, tally, type GamesScoring } from '../scoring'
import { estMatchMinutes } from '../schedule'
import { buildRecap } from '../recap'
import { rounds } from '../selectors'
import { driver } from './driver'
import { base, match } from './fixtures'
import type { SessionEvent } from '../types'

const FIP = PRESETS.find((p) => p.id === 'FIP_SET')!.scoring
const total = (n: number): GamesScoring => ({ kind: 'GAMES', length: 'TOTAL', games: n, deuce: 'GOLDEN' })

const ready = (scoring: GamesScoring, mode: 'SOCIAL' | 'TOURNAMENT' = 'SOCIAL') => {
  const d = driver('AMERICANO', { scoring, mode })
  ;['A', 'B', 'C', 'D'].forEach((n) => d.add(n))
  d.run((s) => cmd.startSession(s, 0, d.ids))
  const m = rounds(d.state())[0].matches[0]
  const pts = (team: 'A' | 'B', n: number) => {
    for (let i = 0; i < n; i++) d.run((s) => cmd.point(s, m.id, team, 0))
  }
  return { d, m, pts, get match() { return d.state().matches[m.id] } }
}

describe('session scoring', () => {
  it('tournament session uses one FIP set with Star Point', () => {
    const d = driver('AMERICANO', { scoring: FIP, mode: 'TOURNAMENT' })
    expect(scoringOf(d.state().session)).toEqual(FIP)
    expect(d.state().session.mode).toBe('TOURNAMENT')
  })

  it('RF5: an old session without scoring behaves as points', () => {
    const ev: SessionEvent[] = [
      ...base(['a', 'b', 'c', 'd']),
      { type: 'SessionStarted', at: 0 },
      { type: 'RoundsGenerated', at: 0, matches: [match('m1', 1, 1, ['a', 'b'], ['c', 'd'])] },
    ]
    const s = reduceEvents(ev)
    expect(scoringOf(s.session)).toEqual({ kind: 'POINTS', target: 24 })
    expect(cmd.bump(s, 'm1', 'A', 1, 0).map((e) => e.type)).toEqual(['MatchStarted', 'ScoreSet'])
  })

  it('refuses booked hours that are not whole', () => {
    expect(() => driver('AMERICANO', { hours: 2.5 })).toThrow('Booked hours must be a whole number')
  })

  it('Balanced format respects the points target now', () => {
    const d = driver('CASUAL')
    ;['A', 'B', 'C', 'D'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const m = rounds(d.state())[0].matches[0]
    d.run((s) => cmd.setScore(s, m.id, 24, 0, 0))
    expect(d.run((s) => cmd.bump(s, m.id, 'B', 1, 0))).toEqual([])
  })
})

describe('games scoring commands', () => {
  it('four points win a game and start the match', () => {
    const t = ready(total(4))
    t.pts('A', 4)
    expect(t.match).toMatchObject({ status: 'LIVE', scoreA: 1, scoreB: 0 })
  })

  it('RF1: undo right after the game-winning point restores 40–0', () => {
    const t = ready(total(4))
    t.pts('A', 4)
    t.d.run((s) => cmd.undoPoint(s, t.m.id, 0))
    expect(t.match).toMatchObject({ scoreA: 0, scoreB: 0 })
    expect(tally(t.match.rallies!, total(4))).toMatchObject({ pointA: '40', pointB: '0' })
  })

  it('undo with no points is a no-op', () => {
    const t = ready(total(4))
    expect(t.d.run((s) => cmd.undoPoint(s, t.m.id, 0))).toEqual([])
  })

  it('bump +1/−1 maps to point/undo in games mode', () => {
    const t = ready(total(4))
    expect(t.d.run((s) => cmd.bump(s, t.m.id, 'B', 1, 0)).map((e) => e.type)).toEqual(['MatchStarted', 'PointWon'])
    expect(t.d.run((s) => cmd.bump(s, t.m.id, 'B', -1, 0)).map((e) => e.type)).toEqual(['PointUndone'])
  })

  it('RF2: typed games then points continue from the typed score', () => {
    const t = ready(total(6))
    t.d.run((s) => cmd.setScore(s, t.m.id, 3, 2, 0))
    t.pts('B', 4)
    expect(t.match).toMatchObject({ scoreA: 3, scoreB: 3 })
    expect(isFinished(t.match, t.d.state().session)).toBe(true)
  })

  it('ignores points once the match is finished', () => {
    const t = ready(total(1))
    t.pts('A', 4)
    expect(t.d.run((s) => cmd.point(s, t.m.id, 'B', 0))).toEqual([])
  })

  it('refuses typed scores outside the rule', () => {
    const t = ready(total(4))
    expect(() => t.d.run((s) => cmd.setScore(s, t.m.id, 3, 2, 0))).toThrow(CommandError)
    const r = ready(FIP, 'TOURNAMENT')
    expect(() => r.d.run((s) => cmd.setScore(s, r.m.id, 8, 2, 0))).toThrow(CommandError)
    expect(() => r.d.run((s) => cmd.setScore(s, r.m.id, 7, 6, 0))).not.toThrow()
  })

  it('a full FIP set via tie-break ends 7–6', () => {
    const t = ready(FIP, 'TOURNAMENT')
    for (let i = 0; i < 5; i++) t.pts('A', 4)
    for (let i = 0; i < 5; i++) t.pts('B', 4)
    t.pts('A', 4)
    t.pts('B', 4)
    t.pts('A', 7)
    expect(t.match).toMatchObject({ scoreA: 7, scoreB: 6 })
    expect(isFinished(t.match, t.d.state().session)).toBe(true)
  })
})

describe('estimates and recap', () => {
  it('estimates match minutes per scoring', () => {
    expect(estMatchMinutes({ kind: 'POINTS', target: 24 })).toBeCloseTo(11.08, 2)
    expect(estMatchMinutes(total(4))).toBe(20)
    expect(estMatchMinutes(FIP)).toBe(50)
  })

  it('recap says games in games mode', () => {
    const t = ready(total(4))
    t.pts('A', 16)
    t.d.run((s) => cmd.completeMatch(s, t.m.id, 0))
    const text = buildRecap(t.d.state(), new Date(2026, 11, 5))
    expect(text).toContain('Americano · Best of 4 games, golden point')
    expect(text).toMatch(/4 games · 1-0 · \+4/)
  })
})
