import { describe, expect, it } from 'vitest'
import { describeAction } from '../describe'
import { reduceEvents } from '../reduce'
import { base, match } from './fixtures'
import type { SessionEvent } from '../types'

const ev: SessionEvent[] = [
  ...base(['a', 'b', 'c', 'd', 'e'], {}, { a: { name: 'Budi' }, e: { name: 'Dewi' } }),
  { type: 'SessionStarted', at: 0 },
  { type: 'RoundsGenerated', at: 0, matches: [match('m1', 1, 1, ['a', 'b'], ['c', 'd'])] },
]
const s = reduceEvents(ev)

describe('describeAction', () => {
  it('names sit-outs by player', () => {
    expect(describeAction([{ type: 'PlayerSatOut', at: 0, matchId: 'm1', outId: 'a', inId: 'e' }], s)).toBe('Budi sat out, Dewi in')
  })
  it('names score changes by court', () => {
    expect(describeAction([{ type: 'MatchStarted', at: 0, matchId: 'm1' }, { type: 'ScoreSet', at: 0, matchId: 'm1', scoreA: 3, scoreB: 1 }], s)).toBe('Score 3–1 on court 1')
  })
  it('names starting the session', () => {
    expect(describeAction([{ type: 'SessionStarted', at: 0 }, { type: 'RoundsGenerated', at: 0, matches: [] }], s)).toBe('Start the session')
  })
  it('names leaving and finishing', () => {
    expect(describeAction([{ type: 'PlayerLeft', at: 0, playerId: 'e', atRound: 2, fromRound: 2, matches: [] }], s)).toBe('Dewi left the session')
    expect(describeAction([{ type: 'MatchCompleted', at: 0, matchId: 'm1' }], s)).toBe('Finish the match on court 1')
  })
})
