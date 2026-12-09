import { reduceEvents } from '../reduce'
import { cmd } from '../commands'
import { rounds } from '../selectors'
import type { Format, Mode, Player, SessionEvent, SessionState, SkillTier } from '../types'
import type { Scoring } from '../scoring'

export const idf = () => {
  let n = 0
  return () => `id${++n}`
}

/** A small driver: keeps the event log and applies commands like the store will. */
export function driver(
  format: Format = 'AMERICANO',
  opts: { courts?: number; points?: number; seed?: number; scoring?: Scoring; mode?: Mode; mixed?: boolean; hours?: number; partners?: 'ROTATING' | 'FIXED' } = {},
) {
  const ids = idf()
  let events: SessionEvent[] = cmd.createSession(
    { title: 'T', format, pointsPerMatch: opts.points ?? 24, courtsCount: opts.courts ?? 1, bookedHours: opts.hours ?? 2, scoring: opts.scoring, mode: opts.mode, mixed: opts.mixed, partners: opts.partners },
    0,
    ids,
    opts.seed ?? 11,
  )
  const state = () => reduceEvents(events)
  const run = (f: (s: SessionState) => SessionEvent[]) => {
    const out = f(state())
    events = [...events, ...out]
    return out
  }
  const add = (name: string, over: Partial<{ skillTier: SkillTier; preferredSide: Player['preferredSide']; status: 'ACTIVE' | 'RESERVE'; gender: 'M' | 'F' }> = {}) =>
    run((s) => cmd.addPlayer(s, { name, skillTier: 'INT', preferredSide: 'BOTH', status: 'ACTIVE', ...over }, 0, ids))
  type P = Partial<{ skillTier: SkillTier; gender: 'M' | 'F' }>
  const addTeam = (a: string, b: string, pa: P = {}, pb: P = {}) =>
    run((s) =>
      cmd.addTeam(s, { name: a, skillTier: 'INT', preferredSide: 'BOTH', status: 'ACTIVE', ...pa }, { name: b, skillTier: 'INT', preferredSide: 'BOTH', status: 'ACTIVE', ...pb }, 0, ids),
    )
  const idOf = (name: string) => Object.values(state().players).find((p) => p.name === name)!.id
  const finishRound = (scores: [number, number][]) => {
    const s = state()
    const r = rounds(s).find((x) => !x.complete)!
    r.matches.forEach((m, i) => {
      run((st) => cmd.setScore(st, m.id, scores[i][0], scores[i][1], 0))
      run((st) => cmd.completeMatch(st, m.id, 0))
    })
  }
  return { ids, state, run, add, addTeam, idOf, finishRound, get events() { return events } }
}

