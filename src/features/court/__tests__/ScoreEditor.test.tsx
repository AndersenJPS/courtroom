// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ScoreEditor } from '../CourtCard'
import type { Match } from '../../../engine/types'

const m = (scoreA: number, scoreB: number): Match => ({ id: 'm1', roundNumber: 1, courtNumber: 1, teamA: ['a', 'b'], teamB: ['c', 'd'], scoreA, scoreB, status: 'LIVE' })

describe('ScoreEditor (review #3)', () => {
  it('shows the current score each time it opens, not the score from when the card first rendered', () => {
    const { rerender } = render(<ScoreEditor id="s" match={m(0, 0)} target={24} open={false} onClose={() => {}} />)
    rerender(<ScoreEditor id="s" match={m(14, 9)} target={24} open onClose={() => {}} />)
    const inputs = screen.getAllByRole('textbox') as HTMLInputElement[]
    expect(inputs.map((i) => i.value)).toEqual(['14', '9'])
  })
})
