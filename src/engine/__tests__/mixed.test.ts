import { describe, expect, it } from 'vitest'
import { cmd } from '../commands'
import { computeStandings, genderBalance } from '../leaderboard'
import { sitOutCandidates } from '../sitout'
import { rounds } from '../selectors'
import { driver } from './driver'
import type { SessionState } from '../types'

const mixed = (men: number, women: number, courts: number, format: 'AMERICANO' | 'MEXICANO' = 'AMERICANO') => {
  const d = driver(format, { courts, mixed: true })
  for (let i = 1; i <= men; i++) d.add(`M${i}`, { gender: 'M' })
  for (let i = 1; i <= women; i++) d.add(`W${i}`, { gender: 'F' })
  return d
}
const g = (s: SessionState, id: string) => s.players[id].gender
const teamKind = (s: SessionState, t: [string, string]) => [g(s, t[0]), g(s, t[1])].sort().join('')

describe('mixed pairs', () => {
  it('every team is one man and one woman with 4 M + 4 F', () => {
    const d = mixed(4, 4, 2)
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const s = d.state()
    for (const r of rounds(s)) for (const m of r.matches) {
      expect(teamKind(s, m.teamA)).toBe('FM')
      expect(teamKind(s, m.teamB)).toBe('FM')
    }
  })

  it('seats 4 men and 4 women each round with 6 M + 6 F on 2 courts', () => {
    const d = mixed(6, 6, 2)
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const s = d.state()
    for (const r of rounds(s)) {
      const seated = r.matches.flatMap((m) => [...m.teamA, ...m.teamB])
      expect(seated.filter((id) => g(s, id) === 'M')).toHaveLength(4)
      expect(seated.filter((id) => g(s, id) === 'F')).toHaveLength(4)
    }
  })

  it('RF4: 5 M + 3 F on 2 courts seats 8 and never pairs two women', () => {
    const d = mixed(5, 3, 2)
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const s = d.state()
    for (const r of rounds(s)) {
      expect(r.matches.flatMap((m) => [...m.teamA, ...m.teamB])).toHaveLength(8)
      const kinds = r.matches.flatMap((m) => [teamKind(s, m.teamA), teamKind(s, m.teamB)])
      expect(kinds).not.toContain('FF')
      expect(kinds.filter((k) => k === 'MM')).toHaveLength(1)
    }
    expect(genderBalance(s)).toEqual({ men: 5, women: 3, unset: [] })
  })

  it('refuses to start when someone has no gender set', () => {
    const d = mixed(2, 1, 1)
    d.add('X')
    expect(() => d.run((s) => cmd.startSession(s, 0, d.ids))).toThrow('Set M or F for X')
  })

  it('mixed Mexicano: court 1 takes the top two men and women, M1+W2 vs M2+W1', () => {
    const d = mixed(4, 4, 2, 'MEXICANO')
    d.run((s) => cmd.startSession(s, 0, d.ids))
    d.finishRound([
      [20, 4],
      [14, 10],
    ])
    d.run((s) => cmd.nextRound(s, 0, d.ids))
    const s = d.state()
    const men = computeStandings(s, { gender: 'M' }).map((r) => r.playerId)
    const women = computeStandings(s, { gender: 'F' }).map((r) => r.playerId)
    const c1 = rounds(s)[1].matches[0]
    expect(new Set([...c1.teamA, ...c1.teamB])).toEqual(new Set([men[0], men[1], women[0], women[1]]))
    const teamOf = (id: string) => (c1.teamA.includes(id) ? c1.teamA : c1.teamB)
    expect(teamOf(men[0])).toContain(women[1])
    expect(teamOf(men[1])).toContain(women[0])
  })

  it('sit-out suggests a resting player of the same gender', () => {
    const d = mixed(3, 3, 1)
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const s = d.state()
    const r1 = rounds(s)[0]
    const m = r1.matches[0]
    const woman = [...m.teamA, ...m.teamB].find((id) => g(s, id) === 'F')!
    const c = sitOutCandidates(s, m.id, woman)
    expect(g(s, c[0].playerId)).toBe('F')
  })

  it('standings can be filtered by gender with their own ranks', () => {
    const d = mixed(2, 2, 1)
    d.run((s) => cmd.startSession(s, 0, d.ids))
    d.finishRound([[15, 9]])
    const women = computeStandings(d.state(), { gender: 'F' })
    expect(women).toHaveLength(2)
    expect(women.map((r) => r.rank).sort()).toEqual([1, 2])
  })
})
