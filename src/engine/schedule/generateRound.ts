import type { ID, Player } from '../types'
import type { Rng } from '../rng'
import type { History } from './history'
import { courtCost, DEFAULT_WEIGHTS, type CostWeights, type Court } from './cost'

export function pickResters(active: ID[], seats: number, h: History, round: number, rng: Rng, players?: Record<ID, Player>, mixed = false): ID[] {
  const need = Math.max(0, active.length - seats)
  if (need === 0) return []
  if (mixed && players) return pickRestersMixed(active, seats, h, round, rng, players)
  return restOrder(active, h, round, rng, players).slice(0, need)
}

function restOrder(active: ID[], h: History, round: number, rng: Rng, players?: Record<ID, Player>): ID[] {
  const jitter = new Map(rng.shuffle(active).map((id, i) => [id, i]))
  const away = (id: ID) => (players?.[id]?.absences ?? []).reduce((n, a) => n + Math.max(0, Math.min(a.until, round) - a.from), 0)
  const restScore = (id: ID) => (h.rests[id] ?? 0) + Math.max(0, (players?.[id]?.joinedRound ?? 1) - 1) + away(id)
  return [...active].sort(
    (a, b) =>
      restScore(a) - restScore(b) ||
      Number(h.lastRestRound[a] === round - 1) - Number(h.lastRestRound[b] === round - 1) ||
      jitter.get(a)! - jitter.get(b)!,
  )
}

function pickRestersMixed(active: ID[], seats: number, h: History, round: number, rng: Rng, players: Record<ID, Player>): ID[] {
  const order = restOrder(active, h, round, rng, players)
  const playFirst = [...order].reverse()
  const half = Math.floor(seats / 2)
  const count = { M: 0, F: 0 }
  const seated = new Set<ID>()
  for (const id of playFirst) {
    if (seated.size >= seats) break
    const g = players[id].gender
    if (g && count[g] >= half) continue
    seated.add(id)
    if (g) count[g]++
  }
  
  for (const id of playFirst) {
    if (seated.size >= seats) break
    seated.add(id)
  }
  return active.filter((id) => !seated.has(id))
}

const toCourts = (seats: ID[]): Court[] => {
  const out: Court[] = []
  for (let i = 0; i < seats.length; i += 4) out.push({ teamA: [seats[i], seats[i + 1]], teamB: [seats[i + 2], seats[i + 3]] })
  return out
}

const RESTARTS = 6
const ITERATIONS = 400

export function generateRound(args: {
  round: number
  active: ID[]
  courtsCount: number
  players: Record<ID, Player>
  history: History
  rng: Rng
  weights?: CostWeights
  mixed?: boolean
}): { courts: Court[]; resting: ID[] } {
  const { round, active, courtsCount, players, history, rng } = args
  const w = args.weights ?? DEFAULT_WEIGHTS
  const courtsInPlay = Math.min(courtsCount, Math.floor(active.length / 4))
  const resting = pickResters(active, courtsInPlay * 4, history, round, rng, players, args.mixed)
  const restSet = new Set(resting)
  const seated = active.filter((id) => !restSet.has(id))
  if (courtsInPlay === 0) return { courts: [], resting: active }

  const total = (seats: ID[]) => toCourts(seats).reduce((sum, c) => sum + courtCost(c, players, history, w), 0)

  let best = rng.shuffle(seated)
  let bestCost = total(best)
  for (let r = 0; r < RESTARTS && bestCost > 0; r++) {
    let cur = r === 0 ? best : rng.shuffle(seated)
    let curCost = total(cur)
    for (let i = 0; i < ITERATIONS && curCost > 0; i++) {
      const a = rng.int(cur.length)
      const b = rng.int(cur.length)
      if (a === b) continue
      const next = cur.slice()
      ;[next[a], next[b]] = [next[b], next[a]]
      const c = total(next)
      if (c <= curCost) {
        cur = next
        curCost = c
      }
    }
    if (curCost < bestCost) {
      best = cur
      bestCost = curCost
    }
  }
  return { courts: toCourts(best), resting }
}
