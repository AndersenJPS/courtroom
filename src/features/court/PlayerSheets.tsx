import { useEffect, useMemo, useState } from 'react'
import { Coffee, LogOut, UserCheck } from 'lucide-react'
import type { ID, Match, SessionState } from '../../engine/types'
import { cmd } from '../../engine/commands'
import { computeStandings } from '../../engine/leaderboard'
import { sitOutCandidates } from '../../engine/sitout'
import { formatPoints, plural } from '../../engine/format'
import { scoringOf } from '../../engine/scoring'
import { isFixed, teamName, teamOf, computeTeamStandings } from '../../engine/teams'
import { newId, useCommand } from '../../store/hooks'
import { Button, Confirm, Sheet } from '../../ui/kit'
import { toast } from '../../ui/Toast'

export interface PlayerTarget {
  playerId: ID
  match?: Match
}

/** Actions for one player: sit out this match, leave the session, or join the rotation. */
export function PlayerSheet({
  id,
  state,
  target,
  onClose,
  onSitOut,
}: {
  id: string
  state: SessionState
  target: PlayerTarget | null
  onClose: () => void
  onSitOut: (t: Required<PlayerTarget>) => void
}) {
  const run = useCommand(id)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const p = target ? state.players[target.playerId] : undefined
  const row = useMemo(() => {
    if (!p) return undefined
    if (isFixed(state)) {
      const t = teamOf(state, p.id)
      const r = t ? computeTeamStandings(state).find((x) => x.teamId === t.id) : undefined
      return r ? { rank: r.rank, points: r.pointsFor, played: r.played } : undefined
    }
    return computeStandings(state).find((r) => r.playerId === p.id)
  }, [state, p])
  if (!target || !p) return null
  const m = target.match
  const fixed = isFixed(state)
  const team = fixed ? teamOf(state, p.id) : undefined
  const who = team ? teamName(state, team) : p.name
  const canSit = !fixed && !!m && m.status !== 'COMPLETED' && state.session.status === 'ACTIVE'

  return (
    <>
      <Sheet open onClose={onClose} title={p.name}>
        {row && (
          <dl className="mb-5 grid grid-cols-3 gap-2 text-center">
            {[
              ['Rank', `#${row.rank}`],
              [scoringOf(state.session).kind === 'GAMES' ? 'Games' : 'Points', formatPoints(row.points)],
              ['Played', String(row.played)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-ink py-2 ring-1 ring-line">
                <dt className="text-xs text-mute">{k}</dt>
                <dd className="font-display text-2xl font-bold">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="space-y-2">
          {canSit && (
            <Button variant="primary" size="lg" className="w-full justify-start" onClick={() => onSitOut({ playerId: p.id, match: m! })}>
              <Coffee size={20} /> Sit out this match
            </Button>
          )}
          {p.status === 'ACTIVE' && state.session.status === 'ACTIVE' && (
            <Button className="w-full justify-start" onClick={() => setConfirmLeave(true)}>
              <LogOut size={18} /> {fixed ? 'Team left the session' : 'Left the session'}
            </Button>
          )}
          {p.status !== 'ACTIVE' && state.session.status === 'ACTIVE' && (
            <Button
              variant="primary"
              className="w-full justify-start"
              onClick={() => {
                if (run((s) => cmd.join(s, p.id, Date.now(), newId)) === null) {
                  toast(`${who} ${fixed ? 'join' : 'joins'} from the next round`, 'success')
                  onClose()
                }
              }}
            >
              <UserCheck size={18} /> Add to rotation
            </Button>
          )}
        </div>
        {canSit && (
          <p className="mt-4 text-sm text-mute">
            Toilet break or running late? Someone resting takes this match and {p.name} plays again later.{' '}
            {scoringOf(state.session).kind === 'GAMES' ? 'In games scoring a rest adds nothing to the standings.' : "They get the round's average points for the rest."}
          </p>
        )}
        {fixed && <p className="mt-4 text-sm text-mute">Partners are fixed, so there are no sit-outs. If {who} must stop, mark the team as left.</p>}
      </Sheet>
      <Confirm
        open={confirmLeave}
        title={`${who} left?`}
        body={`Finished matches stay as they are. The rounds that haven't started are redrawn without ${who}.`}
        confirmLabel="Remove from rotation"
        danger
        onConfirm={() => {
          if (run((s) => cmd.leave(s, p.id, Date.now(), newId)) === null) {
            toast(`${who} ${fixed ? 'are' : 'is'} out of the rotation`, 'success')
            onClose()
          }
        }}
        onClose={() => setConfirmLeave(false)}
      />
    </>
  )
}

/** Choose who fills in. Suggested candidate preselected. */
export function SitOutSheet({
  id,
  state,
  target,
  onClose,
  onHold,
}: {
  id: string
  state: SessionState
  target: Required<PlayerTarget> | null
  onClose: () => void
  onHold: (matchId: ID, name: string) => void
}) {
  const run = useCommand(id)
  const candidates = useMemo(() => (target ? sitOutCandidates(state, target.match.id, target.playerId) : []), [state, target])
  const [pick, setPick] = useState<ID | null>(null)
  useEffect(() => setPick(candidates.find((c) => c.suggested)?.playerId ?? null), [candidates])
  if (!target) return null
  const out = state.players[target.playerId]
  const resting = candidates.filter((c) => c.kind === 'RESTING')
  const reserves = candidates.filter((c) => c.kind === 'RESERVE')
  const mexicano = state.session.format === 'MEXICANO'
  const live = target.match.status === 'LIVE' && target.match.scoreA + target.match.scoreB > 0
  const ranked = Object.values(state.matches).some((m) => m.status === 'COMPLETED')

  const confirm = () => {
    if (!pick) return
    if (run((s) => cmd.sitOut(s, target.match.id, out.id, pick, Date.now(), newId)) === null) {
      const after = state.players[pick]?.name
      toast(`${after} plays for ${out.name}`, 'success')
      onClose()
    }
  }

  const row = (c: (typeof candidates)[number]) => {
    const on = pick === c.playerId
    return (
      <li key={c.playerId}>
        <button
          type="button"
          role="radio"
          aria-checked={on}
          onClick={() => setPick(c.playerId)}
          className={`flex min-h-14 w-full items-center gap-3 rounded-xl px-4 text-left ring-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt ${
            on ? 'bg-volt/10 ring-volt' : 'bg-ink ring-line'
          }`}
        >
          <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-2 ${on ? 'ring-volt' : 'ring-mute'}`}>{on && <span className="h-2.5 w-2.5 rounded-full bg-volt" />}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{c.name}</span>
            <span className="block text-sm text-mute">
              {c.kind === 'RESERVE' ? 'Reserve, joins the rotation' : `${plural(c.played, 'match', 'matches')} played, ${plural(c.rests, 'rest')}${ranked && c.rank ? `, #${c.rank} now` : ''}`}
            </span>
          </span>
          {c.suggested && <span className="rounded-md bg-court/15 px-2 py-0.5 text-xs font-semibold text-court">Fairest</span>}
        </button>
      </li>
    )
  }

  return (
    <Sheet open onClose={onClose} title={`${out.name} sits out`}>
      {candidates.length === 0 ? (
        <>
          <p className="text-chalk/90">Nobody is resting this round, so there's no one to swap in. This court can start later while the other courts keep playing.</p>
          <Button
            variant="primary"
            size="lg"
            className="mt-5 w-full"
            onClick={() => {
              onHold(target.match.id, out.name)
              onClose()
            }}
          >
            Hold this court
          </Button>
        </>
      ) : (
        <>
          <p className="mb-4 text-chalk/85">
            Who plays instead? {mexicano ? 'Closest in the standings is suggested, so the match stays even.' : 'Whoever has played least is suggested.'}
          </p>
          {resting.length > 0 && (
            <ul role="radiogroup" aria-label="Resting players" className="space-y-2">
              {resting.map(row)}
            </ul>
          )}
          {reserves.length > 0 && (
            <>
              <h3 className="mb-2 mt-4 text-sm font-medium text-mute">Reserves</h3>
              <ul role="radiogroup" aria-label="Reserves" className="space-y-2">
                {reserves.map(row)}
              </ul>
            </>
          )}
          <p className="mt-4 text-sm text-mute">
            {scoringOf(state.session).kind === 'GAMES'
              ? `${out.name} rests this match; in games scoring a rest adds nothing to the standings.`
              : `${out.name} gets this round's average points, the usual Americano rule for a rest.`}
            {state.session.format === 'AMERICANO' ? ' If a later round allows it, the two swap back so both play the same number of matches.' : ' The next draw lets them play sooner.'}
            {live ? ' The fill-in takes over the score so far.' : ''}
          </p>
          <Button variant="primary" size="lg" className="mt-5 w-full" disabled={!pick} onClick={confirm}>
            Swap in {pick ? state.players[pick]?.name : ''}
          </Button>
          {target.match.status === 'UPCOMING' && (
            <Button
              variant="ghost"
              className="mt-2 w-full"
              onClick={() => {
                onHold(target.match.id, out.name)
                onClose()
              }}
            >
              Hold this court for {out.name} instead
            </Button>
          )}
        </>
      )}
    </Sheet>
  )
}
