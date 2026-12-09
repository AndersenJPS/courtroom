import { describe, expect, it } from 'vitest'
import { reduceEvents } from '../reduce'
import { rounds, currentRoundNumber } from '../selectors'
import { createRng } from '../rng'
import { base, match, play } from './fixtures'
import type { SessionEvent } from '../types'

describe('reduceEvents', () => {
  it('builds a session with players in setup', () => {
    const s = reduceEvents(base(['a', 'b']))
    expect(s.playerOrder).toHaveLength(2)
    expect(s.session.status).toBe('SETUP')
  })

  it('throws when the first event is not SessionCreated', () => {
    expect(() => reduceEvents([{ type: 'SessionStarted', at: 0 }])).toThrow()
  })

  it('RoundsGenerated with replaceFromRound keeps started matches and drops upcoming ones from that round', () => {
    const ev: SessionEvent[] = [
      ...base(['a', 'b', 'c', 'd']),
      { type: 'SessionStarted', at: 0 },
      {
        type: 'RoundsGenerated',
        at: 0,
        matches: [
          match('m1', 1, 1, ['a', 'b'], ['c', 'd']),
          match('m2', 2, 1, ['a', 'c'], ['b', 'd']),
          match('m3', 3, 1, ['a', 'd'], ['b', 'c']),
          match('m4', 4, 1, ['a', 'b'], ['c', 'd']),
        ],
      },
      ...play('m1', 13, 11),
      { type: 'RoundsGenerated', at: 0, replaceFromRound: 3, matches: [match('n3', 3, 1, ['a', 'c'], ['b', 'd'])] },
    ]
    const s = reduceEvents(ev)
    expect(s.matchOrder).toEqual(['m1', 'm2', 'n3'])
    expect(s.matches.m1.status).toBe('COMPLETED')
  })

  it('PlayerSatOut swaps the seat now and the payback seat later', () => {
    const ev: SessionEvent[] = [
      ...base(['a', 'b', 'c', 'd', 'e']),
      { type: 'SessionStarted', at: 0 },
      {
        type: 'RoundsGenerated',
        at: 0,
        matches: [match('m1', 1, 1, ['a', 'b'], ['c', 'd']), match('m2', 2, 1, ['e', 'b'], ['c', 'd'])],
      },
      { type: 'PlayerSatOut', at: 0, matchId: 'm1', outId: 'a', inId: 'e', paybackMatchId: 'm2' },
    ]
    const s = reduceEvents(ev)
    expect(s.matches.m1.teamA).toEqual(['e', 'b'])
    expect(s.matches.m2.teamA).toEqual(['a', 'b'])
    expect(s.matches.m2.isPayback).toBe(true)
    expect(s.sitOuts).toEqual([{ matchId: 'm1', round: 1, outId: 'a', inId: 'e', paybackMatchId: 'm2' }])
  })

  it('PlayerSatOut with a reserve activates them from that round', () => {
    const ev: SessionEvent[] = [
      ...base(['a', 'b', 'c', 'd', 'r'], {}, { r: { status: 'RESERVE' } }),
      { type: 'SessionStarted', at: 0 },
      { type: 'RoundsGenerated', at: 0, matches: [match('m1', 1, 1, ['a', 'b'], ['c', 'd']), match('m2', 2, 1, ['a', 'b'], ['c', 'd'])] },
      ...play('m1', 12, 12),
      { type: 'PlayerSatOut', at: 0, matchId: 'm2', outId: 'a', inId: 'r' },
    ]
    const s = reduceEvents(ev)
    expect(s.players.r.status).toBe('ACTIVE')
    expect(s.players.r.joinedRound).toBe(2)
  })

  it('ScoreSet on a completed match throws', () => {
    const ev: SessionEvent[] = [
      ...base(['a', 'b', 'c', 'd']),
      { type: 'SessionStarted', at: 0 },
      { type: 'RoundsGenerated', at: 0, matches: [match('m1', 1, 1, ['a', 'b'], ['c', 'd'])] },
      ...play('m1', 13, 11),
      { type: 'ScoreSet', at: 0, matchId: 'm1', scoreA: 1, scoreB: 1 },
    ]
    expect(() => reduceEvents(ev)).toThrow()
  })

  it('PlayerLeft replaces upcoming rounds from fromRound and marks the player', () => {
    const ev: SessionEvent[] = [
      ...base(['a', 'b', 'c', 'd', 'e']),
      { type: 'SessionStarted', at: 0 },
      { type: 'RoundsGenerated', at: 0, matches: [match('m1', 1, 1, ['a', 'b'], ['c', 'd']), match('m2', 2, 1, ['e', 'b'], ['c', 'd'])] },
      ...play('m1', 13, 11),
      { type: 'PlayerLeft', at: 0, playerId: 'e', atRound: 2, fromRound: 2, matches: [match('x2', 2, 1, ['a', 'c'], ['b', 'd'])] },
    ]
    const s = reduceEvents(ev)
    expect(s.players.e.status).toBe('LEFT')
    expect(s.players.e.leftRound).toBe(2)
    expect(s.matchOrder).toEqual(['m1', 'x2'])
  })
})

describe('selectors', () => {
  const ev: SessionEvent[] = [
    ...base(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], { courtsCount: 2 }),
    { type: 'SessionStarted', at: 0 },
    {
      type: 'RoundsGenerated',
      at: 0,
      matches: [
        match('m1', 1, 1, ['a', 'b'], ['c', 'd']),
        match('m2', 1, 2, ['e', 'f'], ['g', 'h']),
        match('m3', 2, 1, ['i', 'b'], ['c', 'd']),
        match('m4', 2, 2, ['e', 'f'], ['g', 'h']),
      ],
    },
    ...play('m1', 15, 9),
  ]

  it('rounds() reports resting players and completeness', () => {
    const r = rounds(reduceEvents(ev))
    expect(r.map((x) => x.number)).toEqual([1, 2])
    expect(r[0].resting).toEqual(['i'])
    expect(r[1].resting).toEqual(['a'])
    expect(r[0].complete).toBe(false)
    const done = rounds(reduceEvents([...ev, ...play('m2', 12, 12)]))
    expect(done[0].complete).toBe(true)
  })

  it('currentRoundNumber is the lowest round with an unfinished match', () => {
    expect(currentRoundNumber(reduceEvents(ev))).toBe(1)
    expect(currentRoundNumber(reduceEvents([...ev, ...play('m2', 12, 12)]))).toBe(2)
  })
})

describe('createRng', () => {
  it('is deterministic for a seed', () => {
    const a = createRng(42)
    const b = createRng(42)
    const xs = [a.next(), a.next(), a.next(), a.next(), a.next()]
    expect([b.next(), b.next(), b.next(), b.next(), b.next()]).toEqual(xs)
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true)
  })
})
