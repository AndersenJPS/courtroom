import type { ID, SessionState } from '../types'
import { rounds } from '../selectors'

export interface History {
  partners: Map<string, number>
  opponents: Map<string, number>
  played: Record<ID, number>
  rests: Record<ID, number>
  lastRestRound: Record<ID, number>
}

export const pairKey = (a: ID, b: ID) => (a < b ? `${a}|${b}` : `${b}|${a}`)

const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1)

export function buildHistory(state: SessionState, beforeRound: number): History {
  const h: History = { partners: new Map(), opponents: new Map(), played: {}, rests: {}, lastRestRound: {} }
  for (const id of state.playerOrder) {
    h.played[id] = 0
    h.rests[id] = 0
  }
  for (const r of rounds(state)) {
    if (r.number >= beforeRound) break
    for (const m of r.matches) {
      bump(h.partners, pairKey(m.teamA[0], m.teamA[1]))
      bump(h.partners, pairKey(m.teamB[0], m.teamB[1]))
      for (const a of m.teamA) for (const b of m.teamB) bump(h.opponents, pairKey(a, b))
      for (const id of [...m.teamA, ...m.teamB]) h.played[id] = (h.played[id] ?? 0) + 1
    }
    for (const id of r.resting) {
      h.rests[id] = (h.rests[id] ?? 0) + 1
      h.lastRestRound[id] = r.number
    }
  }
  return h
}
