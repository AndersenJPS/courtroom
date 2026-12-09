import { describe, expect, it } from 'vitest'
import { reduceEvents } from '../reduce'
import { computeBill } from '../billing'
import { buildRecap } from '../recap'
import { formatRp } from '../format'
import { cmd } from '../commands'
import { base, match, play } from './fixtures'
import type { ExpenseConfig, SessionEvent } from '../types'

const exp = (over: Partial<ExpenseConfig> = {}): SessionEvent => ({
  type: 'ExpensesSet',
  at: 0,
  expenses: { pricePerCourt: 200000, extraItems: [], excludedPlayerIds: [], roundTo: 1000, ...over },
})

const withPlayers = (n: number, courts = 1) =>
  base(
    Array.from({ length: n }, (_, i) => `p${i + 1}`),
    { courtsCount: courts },
  )

describe('formatRp', () => {
  it('groups with dots', () => {
    expect(formatRp(40000)).toBe('Rp40.000')
    expect(formatRp(1234567)).toBe('Rp1.234.567')
    expect(formatRp(0)).toBe('Rp0')
  })
})

describe('computeBill', () => {
  it('splits one court equally: 200k / 5 = 40k', () => {
    const b = computeBill(reduceEvents([...withPlayers(5), exp()]))
    expect(b).toMatchObject({ courtTotal: 200000, total: 200000, perPerson: 40000, surplus: 0 })
    expect(b.payers).toHaveLength(5)
  })

  it('rounds each share up to Rp1.000 and reports the surplus', () => {
    const b = computeBill(reduceEvents([...withPlayers(6), exp()]))
    expect(b).toMatchObject({ perPerson: 34000, surplus: 4000 })
  })

  it('adds courts and extra costs', () => {
    const b = computeBill(reduceEvents([...withPlayers(8, 2), exp({ extraItems: [{ label: 'Balls', amount: 120000 }] })]))
    expect(b).toMatchObject({ courtTotal: 400000, extrasTotal: 120000, total: 520000, perPerson: 65000 })
  })

  it('skips excluded players and never-activated reserves, keeps players who left', () => {
    const ev: SessionEvent[] = [
      ...base(['a', 'b', 'c', 'd', 'e', 'r'], {}, { r: { status: 'RESERVE' }, e: { status: 'LEFT', leftRound: 2 } }),
      exp({ excludedPlayerIds: ['d'] }),
    ]
    const b = computeBill(reduceEvents(ev))
    expect(b.payers.map((p) => p.playerId)).toEqual(['a', 'b', 'c', 'e'])
    expect(b.excluded).toEqual(['d'])
    expect(b.perPerson).toBe(50000)
  })

  it('handles zero price and zero payers without dividing by zero', () => {
    expect(computeBill(reduceEvents([...withPlayers(4), exp({ pricePerCourt: 0 })])).perPerson).toBe(0)
    expect(computeBill(reduceEvents([...base([]), exp()])).perPerson).toBe(0)
  })

  it('flags the host', () => {
    const b = computeBill(reduceEvents([...base(['a', 'b'], {}, { a: { isHost: true } }), exp()]))
    expect(b.payers.find((p) => p.playerId === 'a')!.isHost).toBe(true)
  })
})

describe('expense commands', () => {
  it('rejects negative or fractional amounts', () => {
    const s = reduceEvents(withPlayers(4))
    expect(() => cmd.setExpenses(s, { pricePerCourt: -1, extraItems: [], excludedPlayerIds: [], roundTo: 1000 }, 0)).toThrow()
    expect(() => cmd.setExpenses(s, { pricePerCourt: 100, extraItems: [{ label: 'x', amount: 1.5 }], excludedPlayerIds: [], roundTo: 1000 }, 0)).toThrow()
  })
})

describe('buildRecap', () => {
  const ev: SessionEvent[] = [
    ...base(['r', 'b', 's', 'd', 'e'], { title: 'Saturday Padel' }, { r: { name: 'Rina', isHost: true }, b: { name: 'Budi' }, s: { name: 'Sari' }, d: { name: 'Dewi' }, e: { name: 'Eko' } }),
    { type: 'SessionStarted', at: 0 },
    { type: 'RoundsGenerated', at: 0, matches: [match('m1', 1, 1, ['r', 'b'], ['s', 'd']), match('m2', 2, 1, ['r', 'e'], ['b', 's'])] },
    ...play('m1', 15, 9),
    ...play('m2', 13, 11),
    exp(),
    { type: 'HostPaymentSet', at: 0, hostPayment: { name: 'Rina', bankLines: 'BCA 123456789 a.n. Rina' } },
  ]

  it('formats leaderboard, bill and payment details', () => {
    const text = buildRecap(reduceEvents(ev), new Date(2026, 11, 5))
    expect(text).toBe(
      [
        '🎾 CourtRoom · Saturday Padel',
        'Sat 5 Dec 2026 · Americano · 24 pts · 1 court · 2 rounds',
        '',
        '🏆 Leaderboard',
        '1. Rina  28 pts · 2-0 · +8',
        '2. Budi  26 pts · 1-1 · +4',
        '3. Eko   25 pts · 1-0 · +2',
        '4. Dewi  21 pts · 0-1 · -6',
        '5. Sari  20 pts · 0-2 · -8',
        '',
        '💸 Bill · Rp200.000 (1 court × Rp200.000)',
        'Rp40.000 / person · 5 players',
        '',
        'Pay to: Rina',
        'BCA 123456789 a.n. Rina',
      ].join('\n'),
    )
  })

  it('heads a finished session with the verdict', () => {
    const text = buildRecap(reduceEvents([...ev, { type: 'SessionFinished', at: 0 }]), new Date(2026, 11, 5))
    expect(text.split('\n')[3]).toBe('⚖️ The verdict')
  })
})
