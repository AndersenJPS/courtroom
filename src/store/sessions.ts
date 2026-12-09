import { createStore } from 'zustand/vanilla'
import { del as idbDel, get as idbGet, keys as idbKeys, set as idbSet } from 'idb-keyval'
import { applyEvent, reduceEvents } from '../engine/reduce'
import { CommandError } from '../engine/commands'
import type { ID, SessionEvent, SessionState } from '../engine/types'

/** Legacy single-key format (read once, then migrated to one key per session). */
// Keys keep the app's old name on purpose: renaming them would hide every session already saved on the phone.
export const STORAGE_KEY = 'courtsync:v1'
export const SESSION_PREFIX = 'courtsync:s:'

export interface Storage {
  get(key: string): Promise<unknown>
  set(key: string, value: unknown): Promise<void>
  del(key: string): Promise<void>
  keys(): Promise<IDBValidKey[]>
}

const idbStorage: Storage = {
  get: (k) => idbGet(k),
  set: (k, v) => idbSet(k, v),
  del: (k) => idbDel(k),
  keys: () => idbKeys(),
}

/** Wrap so a synchronous throw (no IndexedDB at all) becomes a rejected promise. */
const safe = <T,>(f: () => Promise<T>): Promise<T> => {
  try {
    return f()
  } catch (e) {
    return Promise.reject(e)
  }
}
const COALESCE_MS = 3000

export interface StoredSession {
  id: ID
  events: SessionEvent[]
  /** Number of events each dispatched command added, so undo removes a whole action. */
  batches: number[]
}

interface Persisted {
  version: 1
  sessions: StoredSession[]
}

export interface SessionsStore {
  sessions: Record<ID, StoredSession>
  broken: ID[]
  loaded: boolean
  load(): Promise<void>
  flush(): Promise<void>
  /** Session id (from the SessionCreated event). */
  create(events: SessionEvent[]): ID
  dispatch(id: ID, events: SessionEvent[]): void
  /** Run a command; returns its CommandError message, or null on success. */
  run(id: ID, f: (s: SessionState) => SessionEvent[]): string | null
  undo(id: ID): SessionEvent[] | null
  remove(id: ID): void
  state(id: ID): SessionState | null
}

const isScoreTapOn = (e: SessionEvent | undefined, matchId: string) => e?.type === 'ScoreSet' && e.matchId === matchId

export function createSessionsStore(opts: { saveDelayMs?: number; storage?: Storage; onWriteError?: (message: string) => void } = {}) {
  const delay = opts.saveDelayMs ?? 300
  const storage = opts.storage ?? idbStorage
  const dirty = new Set<ID>()
  const removed = new Set<ID>()
  const cache = new WeakMap<SessionEvent[], SessionState | null>()
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: Promise<void> = Promise.resolve()

  const reduceCached = (events: SessionEvent[]): SessionState | null => {
    if (cache.has(events)) return cache.get(events)!
    let s: SessionState | null = null
    try {
      s = reduceEvents(events)
    } catch {
      s = null
    }
    cache.set(events, s)
    return s
  }

  const store = createStore<SessionsStore>()((set, get) => {
    /** Write only what this tab changed, one key per session, so another tab's sessions are never overwritten. */
    const write = () => {
      const toSave = [...dirty]
      const toDelete = [...removed]
      dirty.clear()
      removed.clear()
      const ops = [
        ...toSave.map((id) => {
          const sess = get().sessions[id]
          return sess ? safe(() => storage.set(SESSION_PREFIX + id, sess)) : Promise.resolve()
        }),
        ...toDelete.map((id) => safe(() => storage.del(SESSION_PREFIX + id))),
      ]
      pending = Promise.allSettled(ops).then((results) => {
        if (results.some((r) => r.status === 'rejected')) opts.onWriteError?.("Couldn't save to this phone. Check storage space; your last changes may be lost on reload.")
      })
      return pending
    }
    const schedule = () => {
      if (timer) clearTimeout(timer)
      if (delay === 0) {
        void write()
        return
      }
      timer = setTimeout(() => {
        timer = null
        void write()
      }, delay)
    }
    const put = (session: StoredSession) => {
      set({ sessions: { ...get().sessions, [session.id]: session } })
      dirty.add(session.id)
      removed.delete(session.id)
      schedule()
    }

    return {
      sessions: {},
      broken: [],
      loaded: false,

      async load() {
        const found: StoredSession[] = []
        let migrating: ID[] = []
        try {
          const legacy = await safe(() => storage.get(STORAGE_KEY))
          if (legacy && typeof legacy === 'object' && Array.isArray((legacy as Persisted).sessions)) {
            // migrate: rewrite each as its own key, then drop the old key
            found.push(...(legacy as Persisted).sessions)
            migrating = (legacy as Persisted).sessions.filter((x) => x && typeof x.id === 'string').map((x) => x.id)
          }
        } catch {
          /* unreadable legacy data is ignored */
        }
        try {
          const all = await safe(() => storage.keys())
          for (const k of all) {
            if (typeof k !== 'string' || !k.startsWith(SESSION_PREFIX)) continue
            try {
              found.push((await storage.get(k)) as StoredSession)
            } catch {
              /* skip one unreadable session */
            }
          }
        } catch {
          /* no storage available: start empty */
        }
        const sessions: Record<ID, StoredSession> = {}
        for (const item of found) {
          if (!item || typeof item.id !== 'string' || !Array.isArray(item.events)) continue
          const batches = Array.isArray(item.batches) && item.batches.reduce((a, b) => a + b, 0) === item.events.length ? item.batches : item.events.map(() => 1)
          sessions[item.id] = { id: item.id, events: item.events, batches }
        }
        // keep anything this tab changed but hasn't written yet; drop what this tab deleted
        const mine = get().sessions
        for (const id of dirty) if (mine[id]) sessions[id] = mine[id]
        for (const id of removed) delete sessions[id]
        const broken = Object.values(sessions)
          .filter((x) => !reduceCached(x.events))
          .map((x) => x.id)
        set({ sessions, broken, loaded: true })
        if (migrating.length) {
          for (const id of migrating) if (sessions[id]) dirty.add(id)
          await write()
          await safe(() => storage.del(STORAGE_KEY)).catch(() => undefined)
        }
      },

      async flush() {
        if (timer) {
          clearTimeout(timer)
          timer = null
          await write()
        }
        await pending
      },

      create(events) {
        const first = events[0]
        if (first?.type !== 'SessionCreated') throw new Error('create() needs a SessionCreated event first')
        const id = first.session.id
        put({ id, events, batches: [events.length] })
        return id
      },

      dispatch(id, events) {
        const cur = get().sessions[id]
        if (!cur || events.length === 0) return
        const last = cur.events[cur.events.length - 1]
        const only = events[0]
        if (events.length === 1 && only.type === 'ScoreSet' && isScoreTapOn(last, only.matchId) && only.at - last.at <= COALESCE_MS) {
          put({ ...cur, events: [...cur.events.slice(0, -1), only] })
          return
        }
        put({ ...cur, events: [...cur.events, ...events], batches: [...cur.batches, events.length] })
      },

      run(id, f) {
        const s = get().state(id)
        if (!s) return 'This session could not be loaded'
        let events: SessionEvent[]
        try {
          events = f(s)
        } catch (e) {
          if (e instanceof CommandError) return e.message
          throw e
        }
        // never store events that don't apply: one bad event would make the whole session unreadable
        try {
          events.reduce<SessionState>((acc, e) => applyEvent(acc, e), s)
        } catch {
          return "Something went wrong, so that action wasn't saved. Try again."
        }
        get().dispatch(id, events)
        return null
      },

      undo(id) {
        const cur = get().sessions[id]
        if (!cur || cur.batches.length <= 1) return null
        const n = cur.batches[cur.batches.length - 1]
        const removed = cur.events.slice(-n)
        put({ ...cur, events: cur.events.slice(0, -n), batches: cur.batches.slice(0, -1) })
        return removed
      },

      remove(id) {
        const sessions = { ...get().sessions }
        delete sessions[id]
        set({ sessions, broken: get().broken.filter((b) => b !== id) })
        dirty.delete(id)
        removed.add(id)
        schedule()
      },

      state(id) {
        const cur = get().sessions[id]
        return cur ? reduceCached(cur.events) : null
      },
    }
  })
  return store
}

let reportWriteError: (message: string) => void = () => undefined
/** The app sets this so failed saves show a toast (the store itself has no UI). */
export const onWriteError = (f: (message: string) => void) => {
  reportWriteError = f
}

export const sessionsStore = createSessionsStore({ onWriteError: (m) => reportWriteError(m) })

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void sessionsStore.getState().flush()
    // another tab or the installed app may have saved in the meantime
    else void sessionsStore.getState().load()
  })
}
