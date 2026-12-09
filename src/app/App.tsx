import { useEffect } from 'react'
import { useRoute, go } from './router'
import { useSessions, useSession } from '../store/hooks'
import { onWriteError, sessionsStore } from '../store/sessions'
import { Toaster, toast } from '../ui/Toast'
import { HistoryScreen } from '../features/history/HistoryScreen'
import { NewSessionScreen } from '../features/lobby/NewSessionScreen'
import { LobbyScreen } from '../features/lobby/LobbyScreen'
import { CourtScreen } from '../features/court/CourtScreen'
import { StandingsScreen } from '../features/standings/StandingsScreen'
import { SettleScreen } from '../features/settle/SettleScreen'
import { Button, Screen } from '../ui/kit'

function Missing() {
  return (
    <Screen>
      <h1 className="mt-10 font-display text-4xl font-bold">Session not found</h1>
      <p className="mt-2 text-mute">It may have been deleted on this phone, or the link is from another device.</p>
      <Button variant="primary" className="mt-6" onClick={() => go('/')}>
        Go to your sessions
      </Button>
    </Screen>
  )
}

function SessionRoute({ id, view }: { id: string; view: 'session' | 'standings' | 'settle' }) {
  const state = useSession(id)
  if (!state) return <Missing />
  if (view === 'standings') return <StandingsScreen id={id} state={state} />
  if (view === 'settle') return <SettleScreen id={id} state={state} />
  return state.session.status === 'SETUP' ? <LobbyScreen id={id} state={state} /> : <CourtScreen id={id} state={state} />
}

export function App() {
  const loaded = useSessions((s) => s.loaded)
  const route = useRoute()
  useEffect(() => {
    onWriteError((m) => toast(m, 'error'))
    void sessionsStore.getState().load()
  }, [])
  return (
    <>
      <Toaster />
      {!loaded ? null : route.name === 'home' ? (
        <HistoryScreen />
      ) : route.name === 'new' ? (
        <NewSessionScreen />
      ) : (
        <SessionRoute id={route.id} view={route.name} />
      )}
    </>
  )
}
