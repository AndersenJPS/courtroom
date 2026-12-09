import { useStore } from 'zustand'
import { useCallback, useState } from 'react'
import { sessionsStore, type SessionsStore } from './sessions'
import type { SessionEvent, SessionState } from '../engine/types'
import { toast } from '../ui/Toast'

export const useSessions = <T,>(selector: (s: SessionsStore) => T): T => useStore(sessionsStore, selector)

/** Derived state for one session; re-renders when its event log changes. */
export function useSession(id: string): SessionState | null {
  const events = useSessions((s) => s.sessions[id]?.events)
  return events ? sessionsStore.getState().state(id) : null
}

let seq = 0
export const newId = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** Run a command against a session; shows the error as a toast and returns it. */
export function useCommand(id: string) {
  return useCallback(
    (f: (s: SessionState) => SessionEvent[]) => {
      const err = sessionsStore.getState().run(id, f)
      if (err) toast(err, 'error')
      return err
    },
    [id],
  )
}

/** Like useCommand but keeps the error inline instead of a toast. */
export function useInlineCommand(id: string) {
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(
    (f: (s: SessionState) => SessionEvent[]) => {
      const err = sessionsStore.getState().run(id, f)
      setError(err)
      return err
    },
    [id],
  )
  return { run, error, setError }
}
