import { describe, expect, it } from 'vitest'
import { cmd } from '../commands'
import { computeStandings } from '../leaderboard'
import { rounds } from '../selectors'
import { driver } from './driver'

const eight = (courts = 2) => {
  const d = driver('AMERICANO', { courts })
  ;['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].forEach((n) => d.add(n))
  d.run((s) => cmd.startSession(s, 0, d.ids))
  return d
}
const two: [number, number][] = [
  [13, 11],
  [12, 12],
]
const everyone = (r: ReturnType<typeof rounds>[number]) => r.matches.flatMap((m) => [...m.teamA, ...m.teamB])

describe('leave', () => {
  it('keeps finished rounds identical and removes the player from every later round', () => {
    const d = eight()
    d.finishRound(two)
    d.finishRound(two)
    const before = d.state()
    const done = Object.values(before.matches).filter((m) => m.status === 'COMPLETED')
    const x = d.idOf('C')
    d.run((s) => cmd.leave(s, x, 0, d.ids))
    const after = d.state()
    for (const m of done) expect(after.matches[m.id]).toEqual(m)
    const rs = rounds(after)
    expect(rs).toHaveLength(7)
    for (const r of rs.filter((r) => r.number >= 3)) expect(everyone(r)).not.toContain(x)
    expect(after.players[x]).toMatchObject({ status: 'LEFT', leftRound: 3 })
  })

  it('refuses while the player is in a live match', () => {
    const d = eight()
    const m = rounds(d.state())[0].matches[0]
    d.run((s) => cmd.bump(s, m.id, 'A', 1, 0))
    const name = d.state().players[m.teamA[0]].name
    expect(() => d.run((s) => cmd.leave(s, m.teamA[0], 0, d.ids))).toThrow(`Finish or sit out ${name}'s live match first`)
  })

  it('lets a resting player leave mid-round; they keep that round', () => {
    const d = driver('AMERICANO', { courts: 1 })
    ;['A', 'B', 'C', 'D', 'E'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const r1 = rounds(d.state())[0]
    const resting = r1.resting[0]
    d.run((s) => cmd.bump(s, r1.matches[0].id, 'A', 1, 0))
    d.run((s) => cmd.leave(s, resting, 0, d.ids))
    expect(d.state().players[resting].leftRound).toBe(2)
    d.finishRound([[13, 11]])
    expect(computeStandings(d.state()).find((r) => r.playerId === resting)).toMatchObject({ rests: 1, restCredit: 12 })
  })

  it('RF4: refuses when fewer than 4 active players would remain', () => {
    const d = driver('AMERICANO', { courts: 1 })
    ;['A', 'B', 'C', 'D'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    const n = d.events.length
    expect(() => d.run((s) => cmd.leave(s, d.idOf('A'), 0, d.ids))).toThrow('Need at least 4 active players to keep playing')
    expect(d.events).toHaveLength(n)
  })
})

describe('join', () => {
  it('adds a reserve into regenerated rounds from the next unstarted round', () => {
    const d = eight()
    d.add('Res')
    d.finishRound(two)
    d.finishRound(two)
    d.finishRound(two)
    const r = d.idOf('Res')
    d.run((s) => cmd.join(s, r, 0, d.ids))
    const s = d.state()
    expect(s.players[r]).toMatchObject({ status: 'ACTIVE', joinedRound: 4 })
    const later = rounds(s).filter((x) => x.number >= 4)
    expect(later.length).toBe(4)
    expect(later.some((x) => everyone(x).includes(r))).toBe(true)
    expect(computeStandings(s).find((x) => x.playerId === r)).toMatchObject({ rests: 0, restCredit: 0 })
  })

  it('in Mexicano between rounds, just activates the player for the next round', () => {
    const d = driver('MEXICANO', { courts: 1 })
    ;['A', 'B', 'C', 'D'].forEach((n) => d.add(n))
    d.run((s) => cmd.startSession(s, 0, d.ids))
    d.add('E')
    d.finishRound([[13, 11]])
    const e = d.idOf('E')
    const out = d.run((s) => cmd.join(s, e, 0, d.ids))
    expect(out[0]).toMatchObject({ type: 'PlayerJoined', atRound: 2, matches: [] })
    d.run((s) => cmd.nextRound(s, 0, d.ids))
    expect(rounds(d.state())[1].resting.length + everyone(rounds(d.state())[1]).length).toBe(5)
  })
})
