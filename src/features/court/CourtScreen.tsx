import { useMemo, useState } from 'react'
import { ArrowLeft, Flag, Plus, Undo2, UserPlus } from 'lucide-react'
import type { Gender, ID, SessionState } from '../../engine/types'
import { cmd } from '../../engine/commands'
import { currentRoundNumber, rounds } from '../../engine/selectors'
import { describeAction } from '../../engine/describe'
import { newId, useCommand, useInlineCommand, useSessions } from '../../store/hooks'
import { sessionsStore } from '../../store/sessions'
import { go } from '../../app/router'
import { Button, Confirm, IconButton, Screen, Segmented, Sheet, inputClass } from '../../ui/kit'
import { TabBar } from '../../ui/TabBar'
import { isFixed, teamName } from '../../engine/teams'
import { toast } from '../../ui/Toast'
import { CourtCard } from './CourtCard'
import { PlayerSheet, SitOutSheet, type PlayerTarget } from './PlayerSheets'

export function CourtScreen({ id, state }: { id: string; state: SessionState }) {
  const run = useCommand(id)
  const [target, setTarget] = useState<PlayerTarget | null>(null)
  const [sitOut, setSitOut] = useState<Required<PlayerTarget> | null>(null)
  const [holds, setHolds] = useState<Record<ID, string>>({})
  const [undoOpen, setUndoOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [finishOpen, setFinishOpen] = useState(false)
  const stored = useSessions((s) => s.sessions[id])

  const all = useMemo(() => rounds(state), [state])
  const cur = currentRoundNumber(state)
  const { session } = state
  const showing = cur ?? all[all.length - 1]?.number ?? 1
  const round = all.find((r) => r.number === showing)
  const next = all.find((r) => r.number === showing + 1)
  const lastBatch = stored && stored.batches.length > 1 ? stored.events.slice(-stored.batches[stored.batches.length - 1]) : null
  const undoLabel = lastBatch ? describeAction(lastBatch, state) : null
  const finished = session.status === 'FINISHED'
  const fixed = isFixed(state)
  const reserves = fixed
    ? state.teams
        .filter((t) => t.playerIds.some((pid) => state.players[pid].status !== 'ACTIVE'))
        .map((t) => ({ id: t.playerIds[0], name: teamName(state, t), status: state.players[t.playerIds[0]].status }))
    : state.playerOrder.map((p) => state.players[p]).filter((p) => p.status !== 'ACTIVE')

  const allDone = cur === null
  const roundLabel = session.format === 'AMERICANO' ? `Round ${showing} of ${session.plannedRounds}` : `Round ${showing}`

  return (
    <Screen>
      <header className="-ml-2 flex items-center gap-1">
        <IconButton label="Back to sessions" onClick={() => go('/')}>
          <ArrowLeft size={22} />
        </IconButton>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-mute">{session.title}</p>
          <h1 className="font-display text-4xl font-extrabold leading-none">{finished ? 'Case closed' : roundLabel}</h1>
        </div>
        <IconButton label={undoLabel ? `Undo: ${undoLabel}` : 'Nothing to undo'} disabled={!undoLabel || finished} onClick={() => setUndoOpen(true)}>
          <Undo2 size={22} />
        </IconButton>
      </header>

      {round && round.resting.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Resting this round">
          <span className="text-sm text-mute">Resting</span>
          {round.resting.map((pid) => (
            <button
              key={pid}
              type="button"
              onClick={() => setTarget({ playerId: pid })}
              className="min-h-10 rounded-full bg-surface2 px-3 text-sm font-semibold ring-1 ring-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt"
            >
              {state.players[pid].name}
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 space-y-4">
        {round?.matches.map((m) => (
          <CourtCard
            key={m.id}
            id={id}
            state={state}
            match={m}
            canScore={!finished && (cur === null || m.roundNumber <= cur)}
            holdFor={m.status === 'UPCOMING' ? holds[m.id] : undefined}
            onPlayer={(playerId, match) => setTarget({ playerId, match })}
          />
        ))}
      </div>

      {!finished && allDone && (
        <div className="mt-5 rounded-3xl bg-surface p-5 ring-1 ring-line">
          {session.format === 'AMERICANO' && showing >= session.plannedRounds ? (
            <>
              <h2 className="font-display text-2xl font-bold">All {session.plannedRounds} rounds played</h2>
              <p className="mt-1 text-chalk/80">Still have court time? Add a round. Otherwise settle up.</p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Button onClick={() => run((s) => cmd.nextRound(s, Date.now(), newId))}>
                  <Plus size={18} /> Add a round
                </Button>
                <Button variant="primary" onClick={() => go(`/s/${id}/settle`)}>
                  Settle up
                </Button>
              </div>
            </>
          ) : (
            <>
              <h2 className="font-display text-2xl font-bold">Round {showing} done</h2>
              <p className="mt-1 text-chalk/80">
                {session.format === 'MEXICANO' ? 'The next round pairs players by the current standings.' : 'Draw the next round when everyone is ready.'}
              </p>
              <Button variant="primary" size="lg" className="mt-4 w-full" onClick={() => run((s) => cmd.nextRound(s, Date.now(), newId))}>
                Draw round {showing + 1}
              </Button>
            </>
          )}
        </div>
      )}

      {next && !finished && (
        <section className="mt-7">
          <h2 className="font-display text-2xl font-bold">Up next</h2>
          <ul className="mt-2 space-y-2">
            {next.matches.map((m) => (
              <li key={m.id} className="rounded-2xl bg-surface px-4 py-3 ring-1 ring-line">
                <div className="flex items-center justify-between text-sm text-mute">
                  <span>Court {m.courtNumber}</span>
                  {m.isPayback && <span className="font-semibold text-court">Swap back</span>}
                </div>
                <p className="mt-1 font-semibold">
                  {m.teamA.map((p) => state.players[p].name).join(' & ')} <span className="font-normal text-mute">vs</span>{' '}
                  {m.teamB.map((p) => state.players[p].name).join(' & ')}
                </p>
              </li>
            ))}
          </ul>
          {next.resting.length > 0 && <p className="mt-2 text-sm text-mute">Resting: {next.resting.map((p) => state.players[p].name).join(', ')}</p>}
        </section>
      )}

      {!finished && (
        <section className="mt-7">
          <div className="flex items-end justify-between">
            <h2 className="font-display text-2xl font-bold">Not in the rotation</h2>
            <Button size="sm" variant="ghost" onClick={() => setAddOpen(true)}>
              <UserPlus size={18} /> {fixed ? 'Add team' : 'Add player'}
            </Button>
          </div>
          {reserves.length === 0 ? (
            <p className="mt-2 text-sm text-mute">Late {fixed ? 'team' : 'arrival'}? Add them here and bring them into the next round.</p>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-2">
              {reserves.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => setTarget({ playerId: p.id })}
                    className="min-h-10 rounded-full bg-ink px-3 text-sm font-semibold text-chalk/80 ring-1 ring-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt"
                  >
                    {p.name}
                    <span className="ml-1 font-normal text-mute">{p.status === 'LEFT' ? 'left' : 'reserve'}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Button variant="ghost" size="sm" className="mt-6 text-mute" onClick={() => setFinishOpen(true)}>
            <Flag size={16} /> Finish session
          </Button>
        </section>
      )}

      <PlayerSheet
        id={id}
        state={state}
        target={target}
        onClose={() => setTarget(null)}
        onSitOut={(t) => {
          setTarget(null)
          setSitOut(t)
        }}
      />
      <SitOutSheet id={id} state={state} target={sitOut} onClose={() => setSitOut(null)} onHold={(matchId, name) => setHolds((h) => ({ ...h, [matchId]: name }))} />
      <Confirm
        open={undoOpen}
        title="Undo?"
        body={undoLabel ? `This takes back: ${undoLabel}.` : ''}
        confirmLabel="Undo"
        onConfirm={() => {
          if (sessionsStore.getState().undo(id)) toast(`Undone: ${undoLabel}`)
        }}
        onClose={() => setUndoOpen(false)}
      />
      <Confirm
        open={finishOpen}
        title="Finish the session?"
        body="Scores are locked and the standings become final. You can still edit the bill."
        confirmLabel="Finish session"
        onConfirm={() => {
          if (run((s) => cmd.finish(s, Date.now())) === null) go(`/s/${id}/standings`)
        }}
        onClose={() => setFinishOpen(false)}
      />
      {fixed ? (
        <AddLateTeam id={id} mixed={!!session.mixed} open={addOpen} onClose={() => setAddOpen(false)} />
      ) : (
        <AddLatePlayer id={id} mixed={!!session.mixed} open={addOpen} onClose={() => setAddOpen(false)} />
      )}
      <TabBar id={id} active="court" />
    </Screen>
  )
}

function AddLatePlayer({ id, mixed, open, onClose }: { id: string; mixed: boolean; open: boolean; onClose: () => void }) {
  const { run, error, setError } = useInlineCommand(id)
  const [name, setName] = useState('')
  const [gender, setGender] = useState<Gender>('M')
  return (
    <Sheet open={open} onClose={onClose} title="Add a player">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (run((s) => cmd.addPlayer(s, { name, skillTier: 'INT', preferredSide: 'BOTH', status: 'RESERVE', ...(mixed ? { gender } : {}) }, Date.now(), newId)) === null) {
            toast(`${name.trim()} added. Tap their name to bring them into the rotation.`, 'success')
            setName('')
            onClose()
          }
        }}
      >
        <input
          className={inputClass}
          placeholder="Player name"
          aria-label="Player name"
          value={name}
          maxLength={24}
          autoFocus
          onChange={(e) => {
            setName(e.target.value)
            setError(null)
          }}
        />
        {mixed && (
          <div className="mt-3">
            <Segmented
              label="Gender"
              value={gender}
              onChange={setGender}
              options={[
                { value: 'M', label: 'Man' },
                { value: 'F', label: 'Woman' },
              ]}
            />
          </div>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" size="lg" className="mt-4 w-full" disabled={!name.trim()}>
          Add player
        </Button>
      </form>
    </Sheet>
  )
}

function AddLateTeam({ id, mixed, open, onClose }: { id: string; mixed: boolean; open: boolean; onClose: () => void }) {
  const { run, error, setError } = useInlineCommand(id)
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [ga, setGa] = useState<Gender>('M')
  const [gb, setGb] = useState<Gender>('F')
  const g = (v: Gender, set: (x: Gender) => void, label: string) => (
    <Segmented
      label={label}
      size="sm"
      value={v}
      onChange={set}
      options={[
        { value: 'M', label: 'M' },
        { value: 'F', label: 'F' },
      ]}
    />
  )
  return (
    <Sheet open={open} onClose={onClose} title="Add a team">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          const base = { skillTier: 'INT' as const, preferredSide: 'BOTH' as const, status: 'RESERVE' as const }
          if (run((s) => cmd.addTeam(s, { ...base, name: a, ...(mixed ? { gender: ga } : {}) }, { ...base, name: b, ...(mixed ? { gender: gb } : {}) }, Date.now(), newId)) === null) {
            toast(`${a.trim()} & ${b.trim()} added. Tap them to bring the team into the rotation.`, 'success')
            setA('')
            setB('')
            onClose()
          }
        }}
      >
        <div className="grid grid-cols-[1fr_auto] items-center gap-2">
          <input className={inputClass} placeholder="Player 1" aria-label="Player 1 name" value={a} maxLength={24} autoFocus onChange={(e) => (setA(e.target.value), setError(null))} />
          {mixed && <div className="w-24">{g(ga, setGa, 'Player 1 gender')}</div>}
          <input className={inputClass} placeholder="Player 2" aria-label="Player 2 name" value={b} maxLength={24} onChange={(e) => (setB(e.target.value), setError(null))} />
          {mixed && <div className="w-24">{g(gb, setGb, 'Player 2 gender')}</div>}
        </div>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!a.trim() || !b.trim()}>
          Add team
        </Button>
      </form>
    </Sheet>
  )
}
