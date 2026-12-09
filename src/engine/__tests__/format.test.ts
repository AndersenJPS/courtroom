import { describe, expect, it } from 'vitest'
import { parseRp, formatPoints, formatDiff } from '../format'

describe('parseRp', () => {
  it('reads typed rupiah in any common form', () => {
    expect(parseRp('200.000')).toBe(200000)
    expect(parseRp('Rp 200,000')).toBe(200000)
    expect(parseRp('')).toBe(0)
    expect(parseRp('abc')).toBe(0)
  })
})

describe('formatPoints / formatDiff', () => {
  it('shows halves and signs', () => {
    expect(formatPoints(24.5)).toBe('24.5')
    expect(formatPoints(12)).toBe('12')
    expect(formatDiff(3)).toBe('+3')
    expect(formatDiff(-3)).toBe('-3')
    expect(formatDiff(0)).toBe('0')
  })
})
