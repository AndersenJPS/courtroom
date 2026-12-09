import { describe, expect, it } from 'vitest'
import { cmd } from '../commands'
import { rounds } from '../selectors'
import { driver } from './driver'

describe('review I1: mixed fixed sessions stay mixed after the start', () => {
  const mixedFixed = () => {
    const d = driver('AMERICANO', { courts: 1, partners: 'FIXED', mixed: true })
    d.addTeam('Rina', 'Budi', { gender: 'F' }, { gender: 'M' })
    d.addTeam('Sari', 'Eko', { gender: 'F' }, { gender: 'M' })
    return d
  }

  it('refuses a late team of two men', () => {
    const d = mixedFixed()
    d.run((s) => cmd.startSession(s, 0, d.ids))
    expect(() => d.addTeam('Fajar', 'Gilang', { gender: 'M' }, { gender: 'M' })).toThrow('Each team needs a man and a woman')
  })

  it('refuses to bring a non-mixed reserve team into the rotation', () => {
    const d = mixedFixed()
    d.run((s) =>
      cmd.addTeam(s, { name: 'X', skillTier: 'INT', preferredSide: 'BOTH', status: 'RESERVE' }, { name: 'Y', skillTier: 'INT', preferredSide: 'BOTH', status: 'RESERVE' }, 0, d.ids),
    )
    d.run((s) => cmd.startSession(s, 0, d.ids))
    expect(() => d.run((s) => cmd.join(s, d.idOf('X'), 0, d.ids))).toThrow('Each team needs a man and a woman')
  })
})

describe('review I2: fixed Mexicano does not bench a late team first', () => {
  it('a team that just joined plays the next round', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const d = driver('MEXICANO', { courts: 2, partners: 'FIXED', seed })
      for (let i = 1; i <= 5; i++) d.addTeam(`A${i}`, `B${i}`)
      d.run((s) => cmd.startSession(s, 0, d.ids))
      for (let r = 1; r <= 5; r++) {
        d.finishRound([
          [13, 11],
          [12, 12],
        ])
        if (r < 5) d.run((s) => cmd.nextRound(s, 0, d.ids))
      }
      d.addTeam('Late1', 'Late2')
      d.run((s) => cmd.join(s, d.idOf('Late1'), 0, d.ids))
      d.run((s) => cmd.nextRound(s, 0, d.ids))
      const r6 = rounds(d.state())[5]
      expect(r6.resting).not.toContain(d.idOf('Late1'))
    }
  })
})
