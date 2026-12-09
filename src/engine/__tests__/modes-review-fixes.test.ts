import { describe, expect, it } from 'vitest'
import { cmd } from '../commands'
import { reduceEvents } from '../reduce'
import { describeAction } from '../describe'
import { validGames, PRESETS, tally } from '../scoring'
import { pickResters } from '../schedule/generateRound'
import { buildHistory } from '../schedule/history'
import { sitOutCandidates } from '../sitout'
import { createRng } from '../rng'
import { rounds } from '../selectors'
import { driver } from './driver'
import { base } from './fixtures'
import type { Team } from '../scoring'

const mixedDriver = (men: number, women: number, courts: number) => {
  const d = driver('AMERICANO', { courts, mixed: true })
  for (let i = 1; i <= men; i++) d.add(`M${i}`, { gender: 'M' })
  for (let i = 1; i <= women; i++) d.add(`W${i}`, { gender: 'F' })
  return d
}

describe('C1: late players in a mixed session', () => {
  it('refuses to add a player without M/F once a mixed session is running', () => {
    const d = mixedDriver(2, 2, 1)
    d.run((s) => cmd.startSession(s, 0, d.ids))
    expect(() => d.add('X')).toThrow('Set M or F')
  })

  it('refuses to bring a reserve without M/F into a mixed rotation', () => {
    const d = mixedDriver(2, 2, 1)
    d.add('X', { status: 'RESERVE' })
    d.run((s) => cmd.startSession(s, 0, d.ids))
    expect(() => d.run((s) => cmd.join(s, d.idOf('X'), 0, d.ids))).toThrow('Set M or F')
  })

  it('a player without gender competes on rests instead of only taking leftover seats', () => {
    const ids = ['m1', 'm2', 'm3', 'm4', 'w1', 'w2', 'w3', 'w4', 'x']
    const genders: Record<string, { gender?: 'M' | 'F' }> = Object.fromEntries(ids.map((id) => [id, id === 'x' ? {} : { gender: id[0] === 'm' ? 'M' : 'F' }]))
    const s = reduceEvents(base(ids, { mixed: true, courtsCount: 2 }, genders))
    const h = buildHistory(s, 1)
    h.rests.x = 3 // x has rested a lot already
    const resting = pickResters(ids, 8, h, 4, createRng(1), s.players, true)
    expect(resting).not.toContain('x')
    expect(resting).toHaveLength(1)
  })
})

describe('M2: impossible set scores', () => {
  it('rejects 7–7 and 8–7 in a set', () => {
    const set = PRESETS.find((p) => p.id === 'FIP_SET')!.scoring
    expect(validGames(7, 7, set)).toBe(false)
    expect(validGames(8, 7, set)).toBe(false)
    expect(validGames(7, 6, set)).toBe(true)
    expect(validGames(7, 5, set)).toBe(true)
    expect(validGames(6, 6, set)).toBe(true)
  })
})

describe('M5: undo labels for points', () => {
  it('names point actions by court', () => {
    const d = driver('AMERICANO', { scoring: PRESETS.find((p) => p.id === 'BO4')!.scoring })
    ;['A', 'B', 'C', 'D'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const s = d.state()
    const m = rounds(s)[0].matches[0]
    expect(describeAction([{ type: 'PointWon', at: 0, matchId: m.id, team: 'A' }], s)).toBe(`Point to ${s.players[m.teamA[0]].name} & ${s.players[m.teamA[1]].name} on court 1`)
    expect(describeAction([{ type: 'PointUndone', at: 0, matchId: m.id }], s)).toBe('Undo a point on court 1')
  })
})

describe('M6: mixed sit-out keeps teams mixed', () => {
  it('suggests a same-gender reserve before a resting player of the other gender', () => {
    const d = mixedDriver(2, 3, 1)
    d.run((s) => cmd.startSession(s, 0, d.ids))
    d.add('Mr', { gender: 'M' }) // reserve man
    const s = d.state()
    const r1 = rounds(s)[0]
    const m = r1.matches[0]
    const man = [...m.teamA, ...m.teamB].find((id) => s.players[id].gender === 'M')!
    const c = sitOutCandidates(s, m.id, man)
    expect(r1.resting.every((id) => s.players[id].gender === 'F')).toBe(true)
    expect(c[0].name).toBe('Mr')
  })

  it('skips the swap back when the fill-in is the other gender', () => {
    const d = mixedDriver(5, 5, 2)
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const s = d.state()
    const rs = rounds(s)
    const r1 = rs[0]
    const woman = r1.resting.find((id) => s.players[id].gender === 'F')!
    // a man playing round 1 who rests in a later round where the woman plays: a swap back would exist
    const later = rs.find((r) => r.number > 1 && r.resting.some((id) => s.players[id].gender === 'M' && r1.matches.some((m) => [...m.teamA, ...m.teamB].includes(id))) && !r.resting.includes(woman))!
    const man = later.resting.find((id) => s.players[id].gender === 'M')!
    const m = r1.matches.find((x) => [...x.teamA, ...x.teamB].includes(man))!
    const out = cmd.sitOut(s, m.id, man, woman, 0, d.ids)
    expect(out[0]).not.toHaveProperty('paybackMatchId')
  })
})

describe('extra guards from review', () => {
  it('undo right after a tie-break ends the set returns to 6–6 in the tie-break', () => {
    const set = PRESETS.find((p) => p.id === 'FIP_SET')!.scoring
    const g = (t: Team, n: number): Team[] => Array(n * 4).fill(t)
    const r: Team[] = [...g('A', 5), ...g('B', 5), ...g('A', 1), ...g('B', 1), ...Array(6).fill(['A', 'B']).flat(), 'A', 'A']
    expect(tally(r, set)).toMatchObject({ gamesA: 7, gamesB: 6, finished: true })
    expect(tally(r.slice(0, -1), set)).toMatchObject({ gamesA: 6, gamesB: 6, tiebreak: true, pointA: '7', pointB: '6' })
  })
})
