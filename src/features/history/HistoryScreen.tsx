import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useSessions } from '../../store/hooks'
import { sessionsStore } from '../../store/sessions'
import { go } from '../../app/router'
import { Button, Confirm, IconButton, Screen } from '../../ui/kit'
import { FORMAT_LABEL, formatDate, plural } from '../../engine/format'
import { computeStandings } from '../../engine/leaderboard'
import { Wordmark } from '../../ui/Wordmark'

export function HistoryScreen() {
  const sessions = useSessions((s) => s.sessions)
  const broken = useSessions((s) => s.broken)
  const [deleting, setDeleting] = useState<string | null>(null)

  const list = useMemo(
    () =>
      Object.values(sessions)
        .map((stored) => ({ id: stored.id, state: sessionsStore.getState().state(stored.id), at: stored.events[0]?.at ?? 0 }))
        .sort((a, b) => b.at - a.at),
    [sessions],
  )

  return (
    <Screen>
      <header className="flex items-center justify-between pt-2">
        <Wordmark />
      </header>

      <div className="court-lines -mx-4 mt-6 border-y border-line px-4 py-8">
        <h1 className="font-display text-5xl font-extrabold leading-[0.9]">
          Run the session,
          <br />
          not the spreadsheet.
        </h1>
        <p className="mt-4 max-w-xs text-chalk/80">
          Americano and Mexicano rotations, live scores, fair sit-outs when someone needs a break, and a bill everyone can pay in one tap.
        </p>
        <Button variant="primary" size="lg" className="mt-6 w-full" onClick={() => go('/new')}>
          <Plus size={22} /> New session
        </Button>
      </div>

      <h2 className="mt-8 font-display text-2xl font-bold">Your sessions</h2>
      {list.length === 0 && <p className="mt-2 text-mute">Sessions you run on this phone show up here. Nothing leaves your device.</p>}
      <ul className="mt-3 space-y-2">
        {list.map(({ id, state, at }) => {
          if (!state || broken.includes(id)) {
            return (
              <li key={id} className="flex items-center justify-between rounded-2xl bg-surface p-4 ring-1 ring-danger/40">
                <div>
                  <p className="font-semibold">Couldn't load this session</p>
                  <p className="text-sm text-mute">Its saved data is damaged. You can delete it.</p>
                </div>
                <IconButton label="Delete session" onClick={() => setDeleting(id)}>
                  <Trash2 size={20} />
                </IconButton>
              </li>
            )
          }
          const leader = state.session.status !== 'SETUP' ? computeStandings(state)[0] : undefined
          const players = Object.values(state.players).filter((p) => p.status !== 'RESERVE').length
          const status = state.session.status === 'SETUP' ? 'Setting up' : state.session.status === 'ACTIVE' ? 'In progress' : 'Finished'
          return (
            <li key={id} className="flex items-stretch rounded-2xl bg-surface ring-1 ring-line">
              <button type="button" className="flex-1 rounded-2xl p-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt" onClick={() => go(`/s/${id}`)}>
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${state.session.status === 'ACTIVE' ? 'bg-volt' : state.session.status === 'FINISHED' ? 'bg-court' : 'bg-mute'}`} />
                  <span className="text-sm text-mute">
                    {status}, {formatDate(new Date(at))}
                  </span>
                </div>
                <p className="mt-1 font-display text-2xl font-bold leading-tight">{state.session.title}</p>
                <p className="text-sm text-chalk/80">
                  {FORMAT_LABEL[state.session.format]}, {plural(players, 'player')}
                  {leader ? `. Leading: ${leader.name}` : ''}
                </p>
              </button>
              <IconButton label={`Delete ${state.session.title}`} className="m-2 self-center text-mute" onClick={() => setDeleting(id)}>
                <Trash2 size={20} />
              </IconButton>
            </li>
          )
        })}
      </ul>

      <Confirm
        open={deleting !== null}
        title="Delete session?"
        body="Scores, standings and the bill for this session will be removed from this phone. This can't be undone."
        confirmLabel="Delete"
        danger
        onConfirm={() => deleting && sessionsStore.getState().remove(deleting)}
        onClose={() => setDeleting(null)}
      />
    </Screen>
  )
}
