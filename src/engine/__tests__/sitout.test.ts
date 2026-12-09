import { describe, expect, it } from 'vitest'
import { reduceEvents } from '../reduce'
import { cmd, CommandError } from '../commands'
import { findPayback, sitOutCandidates } from '../sitout'
import { computeStandings } from '../leaderboard'
import { rounds } from '../selectors'
import { buildHistory } from '../schedule/history'
import { driver } from './driver'
import { base, match } from './fixtures'
import type { SessionEvent } from '../types'

const names9 = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']

const americano9 = () => {
  const d = driver('AMERICANO', { courts: 2 })
  names9.forEach((n) => d.add(n))
  d.run((s) => cmd.startSession(s, 0, d.ids))
  return d
}

const playedTotals = (d: ReturnType<typeof driver>) => buildHistory(d.state(), 999).played

describe('sit-out in Americano', () => {
  it('offers only this round’s resters (plus reserves), fewest played suggested', () => {
    const d = americano9()
    d.finishRound([
      [13, 11],
      [12, 12],
    ])
    const r2 = rounds(d.state())[1]
    const out = r2.matches[0].teamA[0]
    const c = sitOutCandidates(d.state(), r2.matches[0].id, out)
    expect(c.filter((x) => x.kind === 'RESTING').map((x) => x.playerId)).toEqual(r2.resting)
    expect(c.filter((x) => x.suggested)).toHaveLength(1)
    expect(c[0].suggested).toBe(true)
  })

  it('swaps now and pays back later so both keep the same number of matches', () => {
    const d = americano9()
    const s0 = d.state()
    const rs = rounds(s0)
    const r1 = rs[0]
    const filler = r1.resting[0]
    // pick someone playing round 1 who rests in a later round (filler plays in that round: only 1 rests per round)
    const later = rs.find((r) => r.number > 1 && r1.matches.some((m) => [...m.teamA, ...m.teamB].includes(r.resting[0])))!
    const out = later.resting[0]
    const m = r1.matches.find((x) => [...x.teamA, ...x.teamB].includes(out))!
    const before = playedTotals(d)

    expect(findPayback(s0, 1, out, filler)).toBeDefined()
    d.run((s) => cmd.sitOut(s, m.id, out, filler, 0))

    const s1 = d.state()
    expect(rounds(s1)[0].resting).toEqual([out])
    const after = playedTotals(d)
    expect(after[out]).toBe(before[out])
    expect(after[filler]).toBe(before[filler])
    expect(Object.values(s1.matches).filter((x) => x.isPayback)).toHaveLength(1)
  })

  it('has no payback when no later round has the fill-in playing while the benched player rests', () => {
    const ev: SessionEvent[] = [
      ...base(['a', 'b', 'c', 'd', 'e']),
      { type: 'SessionStarted', at: 0 },
      { type: 'RoundsGenerated', at: 0, matches: [match('m1', 1, 1, ['a', 'b'], ['c', 'd']), match('m2', 2, 1, ['a', 'b'], ['c', 'e'])] },
    ]
    const s = reduceEvents(ev)
    expect(findPayback(s, 1, 'a', 'e')).toBeUndefined()
    const out = cmd.sitOut(s, 'm1', 'a', 'e', 0)
    expect(out).toEqual([{ type: 'PlayerSatOut', at: 0, matchId: 'm1', outId: 'a', inId: 'e' }])
  })

  it('RF3: a fill-in already pulled into a match is not offered again in that round', () => {
    const d = driver('AMERICANO', { courts: 2 })
    ;['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const r1 = rounds(d.state())[0]
    expect(r1.resting).toHaveLength(2)
    const [m1, m2] = r1.matches
    const first = sitOutCandidates(d.state(), m1.id, m1.teamA[0])[0].playerId
    d.run((s) => cmd.sitOut(s, m1.id, m1.teamA[0], first, 0))
    const second = sitOutCandidates(d.state(), m2.id, m2.teamA[0])
    expect(second.map((c) => c.playerId)).not.toContain(first)
    expect(second.map((c) => c.playerId)).not.toContain(m1.teamA[0]) // benched player is away, not a fill-in
  })

  it('offers only reserves when nobody rests (8 players, 2 courts)', () => {
    const d = driver('AMERICANO', { courts: 2 })
    ;['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const m = rounds(d.state())[0].matches[0]
    expect(sitOutCandidates(d.state(), m.id, m.teamA[0])).toEqual([])
    d.add('Res')
    const c = sitOutCandidates(d.state(), m.id, m.teamA[0])
    expect(c.map((x) => x.kind)).toEqual(['RESERVE'])
    d.run((s) => cmd.sitOut(s, m.id, m.teamA[0], c[0].playerId, 0))
    expect(d.state().players[c[0].playerId]).toMatchObject({ status: 'ACTIVE', joinedRound: 1 })
  })

  it('refuses completed matches and non-candidates', () => {
    const d = americano9()
    const r1 = rounds(d.state())[0]
    const m = r1.matches[0]
    const otherCourtPlayer = r1.matches[1].teamA[0]
    expect(() => d.run((s) => cmd.sitOut(s, m.id, m.teamA[0], otherCourtPlayer, 0))).toThrow(CommandError)
    d.finishRound([
      [13, 11],
      [12, 12],
    ])
    expect(() => d.run((s) => cmd.sitOut(s, m.id, m.teamA[0], r1.resting[0], 0))).toThrow(CommandError)
  })

  it('leaderboard: benched player gets rest credit, fill-in gets the match points', () => {
    const d = americano9()
    const r1 = rounds(d.state())[0]
    const m = r1.matches[0]
    const out = m.teamA[0]
    const fill = r1.resting[0]
    d.run((s) => cmd.sitOut(s, m.id, out, fill, 0))
    d.finishRound([
      [15, 9],
      [12, 12],
    ])
    const t = computeStandings(d.state())
    const row = (id: string) => t.find((r) => r.playerId === id)!
    expect(row(fill)).toMatchObject({ played: 1, pointsFor: 15 })
    expect(row(out)).toMatchObject({ played: 0, rests: 1, restCredit: 12, points: 12 })
  })
})

describe('sit-out in Mexicano', () => {
  it('suggests the resting player closest in rank', () => {
    const d = driver('MEXICANO', { courts: 1 })
    ;['A', 'B', 'C', 'D', 'E', 'F'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    d.finishRound([[17, 7]])
    d.run((s) => cmd.nextRound(s, 0, d.ids))
    const s = d.state()
    const r2 = rounds(s)[1]
    const out = r2.matches[0].teamA[0]
    const table = computeStandings(s)
    const rank = (id: string) => table.find((r) => r.playerId === id)!.rank
    const closest = [...r2.resting].sort((x, y) => Math.abs(rank(x) - rank(out)) - Math.abs(rank(y) - rank(out)))[0]
    const c = sitOutCandidates(s, r2.matches[0].id, out)
    expect(c.find((x) => x.suggested)!.playerId).toBe(closest)
    expect(c.every((x) => x.rank !== null)).toBe(true)
  })

  it('never stores a payback in Mexicano', () => {
    const d = driver('MEXICANO', { courts: 1 })
    ;['A', 'B', 'C', 'D', 'E'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const r1 = rounds(d.state())[0]
    const out = d.run((s) => cmd.sitOut(s, r1.matches[0].id, r1.matches[0].teamA[0], r1.resting[0], 0))
    expect(out[0]).not.toHaveProperty('paybackMatchId')
  })
})

describe('sit-out on a live match', () => {
  it('is allowed and the fill-in takes the whole match', () => {
    const d = americano9()
    const r1 = rounds(d.state())[0]
    const m = r1.matches[0]
    d.run((s) => cmd.setScore(s, m.id, 5, 3, 0))
    d.run((s) => cmd.sitOut(s, m.id, m.teamB[1], r1.resting[0], 0))
    expect(d.state().matches[m.id]).toMatchObject({ status: 'LIVE', scoreA: 5, scoreB: 3 })
    expect(d.state().matches[m.id].teamB[1]).toBe(r1.resting[0])
  })
})

