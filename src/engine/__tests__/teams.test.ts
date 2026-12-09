import { describe, expect, it } from 'vitest'
import { cmd } from '../commands'
import { computeTeamStandings, teamName, teamOf } from '../teams'
import { buildRecap } from '../recap'
import { rounds } from '../selectors'
import { PRESETS } from '../scoring'
import { driver } from './driver'
import type { Match, SessionState } from '../types'

const FIP = PRESETS.find((p) => p.id === 'FIP_SET')!.scoring
const key = (t: [string, string]) => [...t].sort().join('+')
const meetings = (s: SessionState) => {
  const m = new Map<string, number>()
  for (const id of s.matchOrder) {
    const x: Match = s.matches[id]
    const k = [key(x.teamA), key(x.teamB)].sort().join(' v ')
    m.set(k, (m.get(k) ?? 0) + 1)
  }
  return m
}

const fixed = (teams: number, courts: number, format: 'AMERICANO' | 'MEXICANO' = 'AMERICANO', extra: Parameters<typeof driver>[1] = {}) => {
  const d = driver(format, { courts, partners: 'FIXED', ...extra })
  for (let i = 1; i <= teams; i++) d.addTeam(`A${i}`, `B${i}`)
  return d
}

describe('teams in the lobby', () => {
  it('addTeam adds two players and a team', () => {
    const d = fixed(1, 1)
    const s = d.state()
    expect(s.teams).toHaveLength(1)
    expect(teamName(s, s.teams[0])).toBe('A1 & B1')
    expect(teamOf(s, d.idOf('B1'))?.id).toBe(s.teams[0].id)
  })

  it('single players can only be added as a team', () => {
    const d = fixed(1, 1)
    expect(() => d.add('Solo')).toThrow('Add players as a team')
  })

  it('needs at least two teams to start', () => {
    const d = fixed(1, 1)
    expect(() => d.run((s) => cmd.startSession(s, 0, d.ids))).toThrow('at least 2 teams')
  })

  it('RF5: mixed sessions need a man and a woman in every team', () => {
    const d = driver('AMERICANO', { courts: 1, partners: 'FIXED', mixed: true })
    d.addTeam('Rina', 'Budi', { gender: 'F' }, { gender: 'M' })
    d.addTeam('Eko', 'Fajar', { gender: 'M' }, { gender: 'M' })
    expect(() => d.run((s) => cmd.startSession(s, 0, d.ids))).toThrow('Each team needs a man and a woman: Eko & Fajar')
  })

  it('removing a team removes both players', () => {
    const d = fixed(2, 1)
    const t = d.state().teams[0]
    d.run((s) => cmd.removeTeam(s, t.id, 0))
    expect(d.state().teams).toHaveLength(1)
    expect(Object.keys(d.state().players)).toHaveLength(2)
  })
})

describe('fixed Americano: round robin', () => {
  it('4 teams on 2 courts: 3 rounds, every pair meets once', () => {
    const d = fixed(4, 2)
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const s = d.state()
    expect(rounds(s)).toHaveLength(3)
    const m = meetings(s)
    expect(m.size).toBe(6)
    expect([...m.values()].every((n) => n === 1)).toBe(true)
    // partners never change
    for (const id of s.matchOrder) {
      const x = s.matches[id]
      expect(teamOf(s, x.teamA[0])!.playerIds).toContain(x.teamA[1])
      expect(teamOf(s, x.teamB[0])!.playerIds).toContain(x.teamB[1])
    }
  })

  it('RF2: 5 teams on 2 courts: 4 teams play each round, one rests, all 10 pairs in 5 rounds', () => {
    const d = fixed(5, 2, 'AMERICANO', { hours: 4 })
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const s = d.state()
    const rs = rounds(s)
    expect(rs).toHaveLength(5)
    for (const r of rs) {
      expect(r.matches).toHaveLength(2)
      expect(r.resting).toHaveLength(2) // one team = two players
    }
    expect(meetings(s).size).toBe(10)
  })

  it('caps rounds by booked time', () => {
    const d = fixed(6, 1, 'AMERICANO', { hours: 1, scoring: FIP, mode: 'TOURNAMENT' })
    d.run((s) => cmd.startSession(s, 0, d.ids))
    expect(rounds(d.state())).toHaveLength(1) // a 50-minute set fits once in 1 hour
  })
})

describe('fixed Mexicano: ladder', () => {
  it('round 2 puts the top two teams on court 1', () => {
    const d = fixed(4, 2, 'MEXICANO')
    d.run((s) => cmd.startSession(s, 0, d.ids))
    d.finishRound([
      [20, 4],
      [14, 10],
    ])
    d.run((s) => cmd.nextRound(s, 0, d.ids))
    const s = d.state()
    const table = computeTeamStandings(s)
    const c1 = rounds(s)[1].matches[0]
    const onC1 = new Set([teamOf(s, c1.teamA[0])!.id, teamOf(s, c1.teamB[0])!.id])
    expect(onC1).toEqual(new Set([table[0].teamId, table[1].teamId]))
  })
})

describe('team standings and rules', () => {
  it('ranks teams win-first', () => {
    const d = fixed(4, 2, 'AMERICANO', { scoring: FIP, mode: 'TOURNAMENT' })
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const [m1, m2] = rounds(d.state())[0].matches
    d.run((s) => cmd.setScore(s, m1.id, 6, 1, 0))
    d.run((s) => cmd.completeMatch(s, m1.id, 0))
    d.run((s) => cmd.setScore(s, m2.id, 7, 6, 0))
    d.run((s) => cmd.completeMatch(s, m2.id, 0))
    const t = computeTeamStandings(d.state())
    expect(t.map((r) => [r.won, r.diff])).toEqual([
      [1, 5],
      [1, 1],
      [0, -1],
      [0, -5],
    ])
  })

  it('sit-outs are off with fixed partners', () => {
    const d = fixed(3, 1)
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const r1 = rounds(d.state())[0]
    const m = r1.matches[0]
    expect(() => d.run((s) => cmd.sitOut(s, m.id, m.teamA[0], r1.resting[0], 0, d.ids))).toThrow('Sit-outs are off with fixed partners')
  })

  it('RF3: a team leaving takes both players out, keeps finished matches, never appears again', () => {
    const d = fixed(4, 2)
    d.run((s) => cmd.startSession(s, 0, d.ids))
    d.finishRound([
      [13, 11],
      [12, 12],
    ])
    const done = Object.values(d.state().matches).filter((m) => m.status === 'COMPLETED')
    const leaver = d.idOf('A3')
    const partner = d.idOf('B3')
    const out = d.run((s) => cmd.leave(s, leaver, 0, d.ids))
    expect(out.map((e) => e.type)).toEqual(['PlayerLeft', 'PlayerLeft'])
    const s = d.state()
    for (const m of done) expect(s.matches[m.id]).toEqual(m)
    expect(s.players[partner].status).toBe('LEFT')
    for (const r of rounds(s).filter((x) => x.number >= 2)) {
      expect(r.matches.flatMap((m) => [...m.teamA, ...m.teamB])).not.toContain(partner)
    }
  })

  it('RF3: refuses when fewer than 2 teams would remain', () => {
    const d = fixed(2, 1)
    d.run((s) => cmd.startSession(s, 0, d.ids))
    d.finishRound([[13, 11]])
    expect(() => d.run((s) => cmd.leave(s, d.idOf('A1'), 0, d.ids))).toThrow('Need at least 2 teams')
  })

  it('a late team added during the session joins later rounds', () => {
    const d = fixed(3, 1)
    d.run((s) => cmd.startSession(s, 0, d.ids))
    d.addTeam('Late1', 'Late2')
    expect(d.state().players[d.idOf('Late1')].status).toBe('RESERVE')
    d.finishRound([[13, 11]])
    d.run((s) => cmd.join(s, d.idOf('Late1'), 0, d.ids))
    const s = d.state()
    expect(s.players[d.idOf('Late2')].status).toBe('ACTIVE')
    const later = rounds(s).filter((r) => r.number >= 2).flatMap((r) => r.matches.flatMap((m) => [...m.teamA, ...m.teamB]))
    expect(later).toContain(d.idOf('Late1'))
  })

  it('recap lists teams', () => {
    const d = fixed(2, 1)
    d.run((s) => cmd.startSession(s, 0, d.ids))
    d.finishRound([[15, 9]])
    const text = buildRecap(d.state(), new Date(2026, 11, 7))
    expect(text).toMatch(/1\. A1 & B1 +15 pts · 1-0 · \+6/)
    expect(text).toMatch(/2\. A2 & B2 +9 pts · 0-1 · -6/)
  })
})
