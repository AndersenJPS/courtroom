import { describe, expect, it } from 'vitest'
import { cmd, CommandError } from '../commands'
import { defaultPlannedRounds } from '../schedule'
import { rounds } from '../selectors'
import { driver } from './driver'

describe('defaultPlannedRounds', () => {
  it('fits the booked time and the player count', () => {
    expect(defaultPlannedRounds(8, 2, 24)).toBe(7)
    expect(defaultPlannedRounds(12, 2, 24)).toBe(10)
    expect(defaultPlannedRounds(4, 1, 24)).toBe(3)
    expect(defaultPlannedRounds(4, 0, 24)).toBe(1)
  })
})

describe('lobby commands', () => {
  it('rejects empty, too long and duplicate names', () => {
    const d = driver()
    d.add('Budi')
    expect(() => d.add('  ')).toThrow(CommandError)
    expect(() => d.add('x'.repeat(25))).toThrow(CommandError)
    expect(() => d.add(' budi ')).toThrow('already')
  })

  it('needs 4 active players to start', () => {
    const d = driver()
    ;['A', 'B', 'C'].forEach((n) => d.add(n))
    d.add('R', { status: 'RESERVE' })
    expect(() => d.run((s) => cmd.startSession(s, 0, d.ids))).toThrow('Need at least 4 active players')
  })
})

describe('Americano start', () => {
  it('generates all planned rounds with everyone seated when 8 players on 2 courts', () => {
    const d = driver('AMERICANO', { courts: 2 })
    ;['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const s = d.state()
    expect(s.session.status).toBe('ACTIVE')
    expect(s.session.plannedRounds).toBe(7)
    const rs = rounds(s)
    expect(rs).toHaveLength(7)
    expect(rs.every((r) => r.matches.length === 2 && r.resting.length === 0)).toBe(true)
  })

  it('refuses scoring a match from a later round (rounds are synchronised)', () => {
    const d = driver('AMERICANO')
    ;['A', 'B', 'C', 'D'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const r2 = rounds(d.state())[1].matches[0]
    expect(() => d.run((s) => cmd.setScore(s, r2.id, 1, 0, 0))).toThrow('Finish round 1 first')
  })
})

describe('scoring', () => {
  const ready = () => {
    const d = driver('AMERICANO')
    ;['A', 'B', 'C', 'D'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const m = rounds(d.state())[0].matches[0]
    return { d, m }
  }

  it('first score starts the match', () => {
    const { d, m } = ready()
    const out = d.run((s) => cmd.bump(s, m.id, 'A', 1, 0))
    expect(out.map((e) => e.type)).toEqual(['MatchStarted', 'ScoreSet'])
    expect(d.state().matches[m.id]).toMatchObject({ status: 'LIVE', scoreA: 1, scoreB: 0 })
  })

  it('RF1: never goes past the target total, extra taps are no-ops', () => {
    const { d, m } = ready()
    d.run((s) => cmd.setScore(s, m.id, 23, 0, 0))
    expect(d.run((s) => cmd.bump(s, m.id, 'A', 1, 0))).toHaveLength(1)
    expect(d.run((s) => cmd.bump(s, m.id, 'A', 1, 0))).toEqual([])
    expect(d.run((s) => cmd.bump(s, m.id, 'B', 1, 0))).toEqual([])
    expect(d.state().matches[m.id]).toMatchObject({ scoreA: 24, scoreB: 0 })
  })

  it('−1 at zero is a no-op', () => {
    const { d, m } = ready()
    expect(d.run((s) => cmd.bump(s, m.id, 'B', -1, 0))).toEqual([])
  })

  it('setScore rejects totals above the target', () => {
    const { d, m } = ready()
    expect(() => d.run((s) => cmd.setScore(s, m.id, 20, 5, 0))).toThrow(CommandError)
  })

  it('complete then reopen', () => {
    const { d, m } = ready()
    d.run((s) => cmd.setScore(s, m.id, 13, 11, 0))
    d.run((s) => cmd.completeMatch(s, m.id, 0))
    expect(d.state().matches[m.id].status).toBe('COMPLETED')
    d.run((s) => cmd.reopenMatch(s, m.id, 0))
    expect(d.state().matches[m.id].status).toBe('LIVE')
  })
})

describe('Mexicano', () => {
  it('round 1 puts the four strongest on court 1', () => {
    const d = driver('MEXICANO', { courts: 2 })
    ;['U1', 'U2', 'U3', 'U4'].forEach((n) => d.add(n, { skillTier: 'UPPER' }))
    ;['B1', 'B2', 'B3', 'B4'].forEach((n) => d.add(n, { skillTier: 'BEGINNER' }))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const rs = rounds(d.state())
    expect(rs).toHaveLength(1)
    const court1 = rs[0].matches[0]
    const names = [...court1.teamA, ...court1.teamB].map((id) => d.state().players[id].name).sort()
    expect(names).toEqual(['U1', 'U2', 'U3', 'U4'])
  })

  it('next round seeds by standings: top four on court 1 as 1&4 vs 2&3', () => {
    const d = driver('MEXICANO', { courts: 2 })
    ;['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    expect(() => d.run((s) => cmd.nextRound(s, 0, d.ids))).toThrow('Finish round 1 first')
    d.finishRound([
      [16, 8],
      [14, 10],
    ])
    const s1 = d.state()
    const r1 = rounds(s1)[0]
    // ranks: court1 winners (16), court2 winners (14), court2 losers (10), court1 losers (8)
    const [w1a, w1b] = r1.matches[0].teamA
    const [w2a, w2b] = r1.matches[1].teamA
    d.run((s) => cmd.nextRound(s, 0, d.ids))
    const c1 = rounds(d.state())[1].matches[0]
    const seated = new Set([...c1.teamA, ...c1.teamB])
    expect(seated).toEqual(new Set([w1a, w1b, w2a, w2b]))
    // ranks 1&2 are the court-1 winners (tied on 16) → they must be opponents (1&4 vs 2&3)
    const together = (x: string, y: string) => (c1.teamA.includes(x) && c1.teamA.includes(y)) || (c1.teamB.includes(x) && c1.teamB.includes(y))
    expect(together(w1a, w1b)).toBe(false)
    expect(together(w2a, w2b)).toBe(false)
  })

  it('swaps to 1&3 vs 2&4 when 1&4 are both strict LEFT', () => {
    const d = driver('MEXICANO', { courts: 1 })
    d.add('A', { preferredSide: 'LEFT' })
    d.add('B')
    d.add('C')
    d.add('D', { preferredSide: 'LEFT' })
    d.run((s) => cmd.startSession(s, 0, d.ids))
    // force ranks A > B > C > D by playing round 1 with A,B vs C,D? Use scores instead: set explicit round 1 result.
    const m = rounds(d.state())[0].matches[0]
    const s0 = d.state()
    // give A the most: whichever team A is on wins 20-4
    const aOnA = m.teamA.includes(d.idOf('A'))
    d.run((s) => cmd.setScore(s, m.id, aOnA ? 20 : 4, aOnA ? 4 : 20, 0))
    d.run((s) => cmd.completeMatch(s, m.id, 0))
    void s0
    d.run((s) => cmd.nextRound(s, 0, d.ids))
    const c = rounds(d.state())[1].matches[0]
    const A = d.idOf('A')
    const D = d.idOf('D')
    const partners = c.teamA.includes(A) ? c.teamA : c.teamB
    expect(partners.includes(D)).toBe(false)
  })
})
