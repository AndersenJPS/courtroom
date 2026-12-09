import { describe, expect, it } from 'vitest'
import { reduceEvents, applyEvent } from '../reduce'
import { buildHistory, pairKey } from '../schedule/history'
import { courtCost, DEFAULT_WEIGHTS, type Court } from '../schedule/cost'
import { generateRound } from '../schedule/generateRound'
import { activeInRound, rounds } from '../selectors'
import { createRng } from '../rng'
import { base, match } from './fixtures'
import type { Player, SessionState } from '../types'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`)

/** Generate `count` rounds one after another, feeding history forward. */
function simulate(n: number, courts: number, count: number, seed = 7, players: Record<string, Partial<Player>> = {}): SessionState {
  let s = reduceEvents([...base(ids(n), { courtsCount: courts }, players), { type: 'SessionStarted', at: 0 }])
  for (let r = 1; r <= count; r++) {
    const g = generateRound({
      round: r,
      active: activeInRound(s, r),
      courtsCount: courts,
      players: s.players,
      history: buildHistory(s, r),
      rng: createRng(seed * 1000 + r),
    })
    s = applyEvent(s, {
      type: 'RoundsGenerated',
      at: 0,
      matches: g.courts.map((c, i) => match(`r${r}c${i + 1}`, r, i + 1, c.teamA, c.teamB)),
    })
  }
  return s
}

describe('courtCost', () => {
  it('adds exactly the side weight when both partners are strict LEFT', () => {
    const s = reduceEvents(
      base(['l1', 'l2', 'r1', 'x'], {}, { l1: { preferredSide: 'LEFT' }, l2: { preferredSide: 'LEFT' }, r1: { preferredSide: 'RIGHT' } }),
    )
    const h = buildHistory(s, 1)
    const conflict: Court = { teamA: ['l1', 'l2'], teamB: ['r1', 'x'] }
    const ok: Court = { teamA: ['l1', 'r1'], teamB: ['l2', 'x'] }
    expect(courtCost(conflict, s.players, h, DEFAULT_WEIGHTS) - courtCost(ok, s.players, h, DEFAULT_WEIGHTS)).toBe(4)
  })

  it('charges partner repeats at 10 each', () => {
    const s = simulate(4, 1, 1)
    const h = buildHistory(s, 2)
    const m = s.matches['r1c1']
    expect(h.partners.get(pairKey(m.teamA[0], m.teamA[1]))).toBe(1)
    const again: Court = { teamA: m.teamA, teamB: m.teamB }
    const fresh: Court = { teamA: [m.teamA[0], m.teamB[0]], teamB: [m.teamA[1], m.teamB[1]] }
    // again: 2 partner repeats (20) + 4 opponent repeats (12); fresh: 0 partner + 2 opponent repeats (6)
    expect(courtCost(again, s.players, h, DEFAULT_WEIGHTS) - courtCost(fresh, s.players, h, DEFAULT_WEIGHTS)).toBe(26)
  })
})

describe('generateRound', () => {
  it('seats 8 of 9 players on 2 courts with nobody twice', () => {
    const s = simulate(9, 2, 1)
    const r = rounds(s)[0]
    const seated = r.matches.flatMap((m) => [...m.teamA, ...m.teamB])
    expect(seated).toHaveLength(8)
    expect(new Set(seated).size).toBe(8)
    expect(r.resting).toHaveLength(1)
  })

  it('rests everyone exactly once over 9 rounds with 9 players', () => {
    const s = simulate(9, 2, 9)
    const h = buildHistory(s, 10)
    expect(ids(9).map((id) => h.rests[id])).toEqual(Array(9).fill(1))
  })

  it('never rests the same player twice in a row when avoidable', () => {
    const s = simulate(5, 1, 10)
    const rs = rounds(s).map((r) => r.resting[0])
    for (let i = 1; i < rs.length; i++) expect(rs[i]).not.toBe(rs[i - 1])
  })

  it('keeps partner repeats low for 8 players over 7 rounds', () => {
    const s = simulate(8, 2, 7)
    const h = buildHistory(s, 8)
    const repeats = [...h.partners.values()].reduce((n, c) => n + Math.max(0, c - 1), 0)
    expect(repeats).toBeLessThanOrEqual(2)
  })

  it('never pairs two strict LEFT players when two strict RIGHT players are available', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = simulate(4, 1, 1, seed, { p1: { preferredSide: 'LEFT' }, p2: { preferredSide: 'LEFT' }, p3: { preferredSide: 'RIGHT' }, p4: { preferredSide: 'RIGHT' } })
      const m = s.matches['r1c1']
      expect([...m.teamA].sort()).not.toEqual(['p1', 'p2'])
      expect([...m.teamB].sort()).not.toEqual(['p1', 'p2'])
    }
  })

  it('is deterministic for the same seed', () => {
    const a = simulate(10, 2, 4, 3)
    const b = simulate(10, 2, 4, 3)
    expect(a.matches).toEqual(b.matches)
  })

  it('uses only floor(active/4) courts when there are fewer players than seats', () => {
    const s = simulate(6, 3, 1)
    expect(rounds(s)[0].matches).toHaveLength(1)
  })
})
