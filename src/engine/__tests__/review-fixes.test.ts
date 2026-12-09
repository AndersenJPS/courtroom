import { describe, expect, it } from 'vitest'
import { cmd, CommandError } from '../commands'
import { computeStandings } from '../leaderboard'
import { sitOutCandidates } from '../sitout'
import { rounds } from '../selectors'
import { buildHistory } from '../schedule/history'
import { driver } from './driver'

const seat = (r: ReturnType<typeof rounds>[number]) => r.matches.flatMap((m) => [...m.teamA, ...m.teamB])

describe('review #1: a reserve pulled in as a fill-in joins the rotation', () => {
  it('appears in later Americano rounds and plays about as much as everyone else', () => {
    const d = driver('AMERICANO', { courts: 2 })
    ;['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    d.add('Late')
    const late = d.idOf('Late')
    const m = rounds(d.state())[0].matches[0]
    d.run((s) => cmd.sitOut(s, m.id, m.teamA[0], late, 0))
    const later = rounds(d.state()).filter((r) => r.number >= 2)
    expect(later.length).toBe(6)
    const lateGames = later.filter((r) => seat(r).includes(late)).length
    expect(lateGames).toBeGreaterThanOrEqual(4)
    const played = buildHistory(d.state(), 99).played
    const others = Object.entries(played).filter(([id]) => id !== late).map(([, n]) => n)
    expect(Math.abs(played[late] - Math.min(...others))).toBeLessThanOrEqual(1)
  })
})

describe('review #2: leaving from a court that has not started while another court is live', () => {
  it('cancels that court for this round instead of getting stuck', () => {
    const d = driver('AMERICANO', { courts: 2 })
    ;['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const [c1, c2] = rounds(d.state())[0].matches
    d.run((s) => cmd.bump(s, c1.id, 'A', 1, 0))
    const leaver = c2.teamA[0]
    d.run((s) => cmd.leave(s, leaver, 0, d.ids))
    const s = d.state()
    const r1 = rounds(s)[0]
    expect(r1.matches.map((m) => m.id)).toEqual([c1.id]) // court 2 dropped: 3 left, not enough for a court
    expect(r1.resting.sort()).toEqual(c2.teamA.concat(c2.teamB).filter((p) => p !== leaver).sort())
    expect(s.players[leaver]).toMatchObject({ status: 'LEFT', leftRound: 1 })
    for (const r of rounds(s)) expect(seat(r)).not.toContain(leaver)
    // the round can still be finished and the next one played
    d.run((st) => cmd.setScore(st, c1.id, 13, 11, 0))
    d.run((st) => cmd.completeMatch(st, c1.id, 0))
    expect(rounds(d.state())[1].matches.every((m) => m.status === 'UPCOMING')).toBe(true)
  })

  it('redraws the unstarted courts of the round when enough players remain', () => {
    const d = driver('AMERICANO', { courts: 2 })
    ;['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const [c1, c2] = rounds(d.state())[0].matches
    d.run((s) => cmd.bump(s, c1.id, 'A', 1, 0))
    d.run((s) => cmd.leave(s, c2.teamA[0], 0, d.ids))
    const r1 = rounds(d.state())[0]
    expect(r1.matches).toHaveLength(2)
    expect(r1.matches.map((m) => m.courtNumber).sort()).toEqual([1, 2])
    expect(new Set(seat(r1)).size).toBe(8)
    expect(seat(r1)).not.toContain(c2.teamA[0])
  })
})

describe('review #4: leave then rejoin keeps earlier rest credit', () => {
  it('keeps rounds before leaving as active', () => {
    const d = driver('AMERICANO', { courts: 1 })
    ;['A', 'B', 'C', 'D', 'E'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const r1 = rounds(d.state())[0]
    const e = r1.resting[0]
    d.finishRound([[12, 12]])
    d.run((s) => cmd.leave(s, e, 0, d.ids))
    d.finishRound([[12, 12]])
    d.finishRound([[12, 12]])
    d.run((s) => cmd.join(s, e, 0, d.ids))
    const row = computeStandings(d.state()).find((r) => r.playerId === e)!
    expect(row.rests).toBe(1)
    expect(row.restCredit).toBe(12)
    expect(row.joinedRound ?? 1).toBe(1)
  })
})

describe('review #6/#8: guards', () => {
  it('#8 refuses points per match below 4 in the lobby', () => {
    const d = driver('AMERICANO')
    expect(() => d.run((s) => cmd.updateSession(s, { pointsPerMatch: 0 }, 0))).toThrow(CommandError)
    // Balanced (formerly Casual) now respects the points target too
    expect(() => d.run((s) => cmd.updateSession(s, { format: 'CASUAL', pointsPerMatch: 0 }, 0))).toThrow(CommandError)
  })
})

describe('review #12a: a benched player is not a fill-in elsewhere in the same round', () => {
  it('drops players who sat out this round from the candidate list', () => {
    const d = driver('AMERICANO', { courts: 2 })
    ;['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const [m1, m2] = rounds(d.state())[0].matches
    const away = m1.teamA[0]
    const fill = sitOutCandidates(d.state(), m1.id, away)[0].playerId
    d.run((s) => cmd.sitOut(s, m1.id, away, fill, 0))
    expect(sitOutCandidates(d.state(), m2.id, m2.teamA[0]).map((c) => c.playerId)).not.toContain(away)
  })
})
