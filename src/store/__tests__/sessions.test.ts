import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { set, clear } from 'idb-keyval'
import { createSessionsStore, STORAGE_KEY } from '../sessions'
import { cmd } from '../../engine/commands'
import { reduceEvents } from '../../engine/reduce'
import { rounds } from '../../engine/selectors'
import type { SessionEvent } from '../../engine/types'

const ids = () => {
  let n = 0
  return () => `x${++n}`
}

async function setupStarted(names = ['A', 'B', 'C', 'D', 'E']) {
  const store = createSessionsStore({ saveDelayMs: 0 })
  await store.getState().load()
  const idf = ids()
  const id = store.getState().create(cmd.createSession({ title: 'T', format: 'AMERICANO', pointsPerMatch: 24, courtsCount: 1, bookedHours: 2 }, 1000, idf, 5))
  const st = () => store.getState()
  for (const n of names) st().run(id, (s) => cmd.addPlayer(s, { name: n, skillTier: 'INT', preferredSide: 'BOTH', status: 'ACTIVE' }, 1000, idf))
  st().run(id, (s) => cmd.startSession(s, 1000, idf))
  return { store, id, idf, st }
}

beforeEach(async () => {
  await clear()
})

describe('sessions store', () => {
  it('coalesces score taps on the same match within 3 seconds', async () => {
    const { st, id } = await setupStarted()
    const m = rounds(st().state(id)!)[0].matches[0]
    const n0 = st().sessions[id].events.length
    st().run(id, (s) => cmd.bump(s, m.id, 'A', 1, 10_000)) // MatchStarted + ScoreSet
    st().run(id, (s) => cmd.bump(s, m.id, 'A', 1, 11_000))
    st().run(id, (s) => cmd.bump(s, m.id, 'B', 1, 12_500))
    expect(st().sessions[id].events.length).toBe(n0 + 2)
    st().run(id, (s) => cmd.bump(s, m.id, 'B', 1, 16_000))
    expect(st().sessions[id].events.length).toBe(n0 + 3)
    expect(st().state(id)!.matches[m.id]).toMatchObject({ scoreA: 2, scoreB: 2 })
  })

  it('RF2: undo after a sit-out restores the exact previous state', async () => {
    const { st, id } = await setupStarted()
    const before = st().state(id)!
    const r1 = rounds(before)[0]
    const m = r1.matches[0]
    st().run(id, (s) => cmd.sitOut(s, m.id, m.teamA[0], r1.resting[0], 2000))
    expect(st().state(id)!.matches[m.id].teamA[0]).toBe(r1.resting[0])
    const undone = st().undo(id)
    expect(undone?.map((e) => e.type)).toEqual(['PlayerSatOut'])
    expect(st().state(id)).toEqual(before)
  })

  it('RF2: undo removes a whole command (start session = 3 events) at once', async () => {
    const { st, id } = await setupStarted()
    const undone = st().undo(id)
    expect(undone?.map((e) => e.type)).toEqual(['SessionUpdated', 'SessionStarted', 'RoundsGenerated'])
    expect(st().state(id)!.session.status).toBe('SETUP')
  })

  it('refuses to undo the session creation', async () => {
    const store = createSessionsStore({ saveDelayMs: 0 })
    await store.getState().load()
    const id = store.getState().create(cmd.createSession({ title: 'T', format: 'AMERICANO', pointsPerMatch: 24, courtsCount: 1, bookedHours: 2 }, 0, ids(), 1))
    expect(store.getState().undo(id)).toBeNull()
  })

  it('run returns the command error message instead of throwing', async () => {
    const { st, id } = await setupStarted()
    expect(st().run(id, (s) => cmd.addPlayer(s, { name: 'a', skillTier: 'INT', preferredSide: 'BOTH', status: 'ACTIVE' }, 0, ids()))).toMatch('already')
  })

  it('persists and restores sessions', async () => {
    const { st, id } = await setupStarted()
    await st().flush()
    const fresh = createSessionsStore({ saveDelayMs: 0 })
    await fresh.getState().load()
    expect(reduceEvents(fresh.getState().sessions[id].events)).toEqual(st().state(id))
    // undo granularity survives reload
    expect(fresh.getState().undo(id)?.map((e) => e.type)).toEqual(['SessionUpdated', 'SessionStarted', 'RoundsGenerated'])
  })

  it('RF5: a session whose events fail to reduce is marked broken, others still load', async () => {
    const good: SessionEvent[] = cmd.createSession({ title: 'Good', format: 'AMERICANO', pointsPerMatch: 24, courtsCount: 1, bookedHours: 2 }, 0, ids(), 1)
    const bad: SessionEvent[] = [{ type: 'MatchStarted', at: 0, matchId: 'nope' }]
    await set(STORAGE_KEY, {
      version: 1,
      sessions: [
        { id: 'good', events: good, batches: [1] },
        { id: 'bad', events: bad, batches: [1] },
      ],
    })
    const store = createSessionsStore({ saveDelayMs: 0 })
    await store.getState().load()
    expect(store.getState().broken).toEqual(['bad'])
    expect(store.getState().state('good')!.session.title).toBe('Good')
    expect(store.getState().state('bad')).toBeNull()
  })

  it('RF5: garbage in storage does not crash load', async () => {
    await set(STORAGE_KEY, 'not an object')
    const store = createSessionsStore({ saveDelayMs: 0 })
    await expect(store.getState().load()).resolves.toBeUndefined()
    expect(store.getState().loaded).toBe(true)
  })
})

describe('review fixes', () => {
  it('#5: a stale second tab does not wipe sessions it never touched', async () => {
    const tabA = createSessionsStore({ saveDelayMs: 0 })
    const tabB = createSessionsStore({ saveDelayMs: 0 })
    await tabA.getState().load()
    await tabB.getState().load()
    const a = tabA.getState().create(cmd.createSession({ title: 'From A', format: 'AMERICANO', pointsPerMatch: 24, courtsCount: 1, bookedHours: 2 }, 0, ids(), 1))
    await tabA.getState().flush()
    const b = tabB.getState().create(cmd.createSession({ title: 'From B', format: 'AMERICANO', pointsPerMatch: 24, courtsCount: 1, bookedHours: 2 }, 0, () => 'b' + Math.random(), 2))
    await tabB.getState().flush()
    const fresh = createSessionsStore({ saveDelayMs: 0 })
    await fresh.getState().load()
    expect(Object.keys(fresh.getState().sessions).sort()).toEqual([a, b].sort())
  })

  it('#5: deleting a session removes it from storage', async () => {
    const { st, id } = await setupStarted()
    await st().flush()
    st().remove(id)
    await st().flush()
    const fresh = createSessionsStore({ saveDelayMs: 0 })
    await fresh.getState().load()
    expect(fresh.getState().sessions[id]).toBeUndefined()
  })

  it('#5: reports a failed write', async () => {
    const errors: string[] = []
    const store = createSessionsStore({ saveDelayMs: 0, onWriteError: (m) => errors.push(m), storage: { get: async () => undefined, set: async () => Promise.reject(new Error('quota')), del: async () => undefined, keys: async () => [] } })
    await store.getState().load()
    store.getState().create(cmd.createSession({ title: 'T', format: 'AMERICANO', pointsPerMatch: 24, courtsCount: 1, bookedHours: 2 }, 0, ids(), 1))
    await store.getState().flush()
    expect(errors.length).toBe(1)
  })

  it('#6: run refuses events that would not apply and keeps the log intact', async () => {
    const { st, id } = await setupStarted()
    const n = st().sessions[id].events.length
    const err = st().run(id, () => [{ type: 'MatchStarted', at: 0, matchId: 'missing' }])
    expect(err).toMatch(/wasn't saved/)
    expect(st().sessions[id].events.length).toBe(n)
    expect(st().state(id)).not.toBeNull()
  })
})

describe('legacy migration', () => {
  it('moves the old single-key data to per-session keys and removes the old key', async () => {
    const good = cmd.createSession({ title: 'Old', format: 'AMERICANO', pointsPerMatch: 24, courtsCount: 1, bookedHours: 2 }, 0, () => 'old1', 1)
    await set(STORAGE_KEY, { version: 1, sessions: [{ id: 'old1', events: good, batches: [1] }] })
    const a = createSessionsStore({ saveDelayMs: 0 })
    await a.getState().load()
    a.getState().remove('old1')
    await a.getState().flush()
    const b = createSessionsStore({ saveDelayMs: 0 })
    await b.getState().load()
    expect(b.getState().sessions.old1).toBeUndefined()
  })
})
