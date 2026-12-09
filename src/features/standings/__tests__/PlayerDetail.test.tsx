// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PlayerDetail } from '../StandingsScreen'
import { reduceEvents } from '../../../engine/reduce'
import { base, match, play } from '../../../engine/__tests__/fixtures'
import type { SessionEvent } from '../../../engine/types'

const rested = (games: boolean): SessionEvent[] => [
  ...base(['a', 'b', 'c', 'd', 'e'], games ? { scoring: { kind: 'GAMES', length: 'TOTAL', games: 4, deuce: 'GOLDEN' } } : {}),
  { type: 'SessionStarted', at: 0 },
  { type: 'RoundsGenerated', at: 0, matches: [match('m1', 1, 1, ['a', 'b'], ['c', 'd'])] },
  ...play('m1', 3, 1),
]

describe('PlayerDetail (review I3)', () => {
  it('shows no rest bonus in games scoring', () => {
    render(<PlayerDetail state={reduceEvents(rested(true))} playerId="e" onClose={() => {}} />)
    expect(screen.getByText('Rested')).toBeTruthy()
    expect(screen.queryByText(/^\+/)).toBeNull()
  })

  it('still shows the average for points scoring', () => {
    render(<PlayerDetail state={reduceEvents(rested(false))} playerId="e" onClose={() => {}} />)
    expect(screen.getByText('+2')).toBeTruthy()
  })
})
