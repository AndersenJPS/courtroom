import { useEffect, useState } from 'react'
import { Check, Minus, MoreHorizontal, Pencil, RotateCcw, Undo2 } from 'lucide-react'
import type { ID, Match, SessionState } from '../../engine/types'
import { cmd } from '../../engine/commands'
import { gamesTally, isFinished, scoringOf } from '../../engine/scoring'
import { useCommand } from '../../store/hooks'
import { Button, Confirm, IconButton, Sheet, inputClass } from '../../ui/kit'

type Team = 'A' | 'B'

const buzz = () => {
  try {
    navigator.vibrate?.(8)
  } catch {
    /* not supported */
  }
}

export function CourtCard({
  id,
  state,
  match,
  canScore,
  holdFor,
  onPlayer,
}: {
  id: string
  state: SessionState
  match: Match
  /** false when an earlier round is still being played */
  canScore: boolean
  holdFor?: string
  onPlayer: (playerId: ID, match: Match) => void
}) {
  const run = useCommand(id)
  const [menu, setMenu] = useState(false)
  const [edit, setEdit] = useState(false)
  const [confirmEarly, setConfirmEarly] = useState(false)
  const sc = scoringOf(state.session)
  const games = sc.kind === 'GAMES'
  const target = sc.kind === 'POINTS' ? sc.target : null
  const t = sc.kind === 'GAMES' ? gamesTally(match, sc) : null
  const total = match.scoreA + match.scoreB
  const done = match.status === 'COMPLETED'
  const live = match.status === 'LIVE'
  const full = isFinished(match, state.session)
  const winner: Team | null = done ? (match.scoreA > match.scoreB ? 'A' : match.scoreB > match.scoreA ? 'B' : null) : null

  const bump = (team: Team, delta: 1 | -1) => {
    if (run((s) => cmd.bump(s, match.id, team, delta, Date.now())) === null) buzz()
  }

  const half = (team: Team) => {
    const ids = team === 'A' ? match.teamA : match.teamB
    const score = team === 'A' ? match.scoreA : match.scoreB
    const won = winner === team
    return (
      <div className={`relative flex items-center gap-2 px-3 py-3 ${team === 'A' ? 'pb-4' : 'pt-4'}`}>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {ids.map((pid) => (
            <button
              key={pid}
              type="button"
              onClick={() => onPlayer(pid, match)}
              className="flex min-h-11 max-w-full items-center rounded-lg px-2 text-left text-lg font-semibold leading-tight hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt"
            >
              <span className="truncate">{state.players[pid]?.name}</span>
            </button>
          ))}
        </div>
        <div className="flex w-[4.5rem] flex-col items-center">
          <div
            className={`text-center font-display text-[4.25rem] font-extrabold leading-none tabular ${
              done ? (won ? 'text-court' : 'text-chalk/50') : live ? 'text-volt' : 'text-chalk/35'
            }`}
            aria-label={`Team ${team === 'A' ? 'one' : 'two'} ${games ? 'games' : 'score'} ${score}`}
          >
            {score}
          </div>
          {games && !done && !full && t && (
            <div
              className={`mt-1 min-h-7 min-w-11 rounded-lg px-2 text-center font-display text-xl font-bold leading-7 tabular ${
                (team === 'A' ? t.pointA : t.pointB) === 'AD' ? 'bg-volt text-ink' : 'bg-ink text-chalk ring-1 ring-line'
              }`}
              aria-label={`Team ${team === 'A' ? 'one' : 'two'} point ${team === 'A' ? t.pointA : t.pointB || 'none'}`}
            >
              {team === 'A' ? t.pointA : t.pointB}
            </div>
          )}
        </div>
        {!done && (
          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              aria-label={`Point to ${ids.map((p) => state.players[p]?.name).join(' and ')}`}
              disabled={!canScore || full}
              onClick={() => bump(team, 1)}
              className="flex h-[4.5rem] w-[4.5rem] items-center justify-center rounded-2xl bg-volt font-display text-3xl font-extrabold text-ink active:scale-95 disabled:bg-surface2 disabled:text-mute focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chalk"
            >
              +1
            </button>
            {games ? (
              <span className="h-9" aria-hidden />
            ) : (
              <IconButton label={`Remove a point from team ${team === 'A' ? 'one' : 'two'}`} className="h-9 w-[4.5rem] text-mute" disabled={!canScore || score === 0} onClick={() => bump(team, -1)}>
                <Minus size={18} />
              </IconButton>
            )}
          </div>
        )}
      </div>
    )
  }

  const statusLine = done
    ? winner
      ? 'Final'
      : 'Final, a draw'
    : holdFor
      ? `Waiting for ${holdFor}`
      : !canScore
        ? 'Starts after this round'
        : live
          ? t
            ? full
              ? 'Ready to finish'
              : (t.label ?? 'In play')
            : `${(target ?? 0) - total} points left`
          : 'Tap +1 to start'

  return (
    <article
      className={`relative overflow-hidden rounded-3xl bg-surface ring-1 ${live ? 'ring-volt/60' : holdFor ? 'ring-amber/60' : 'ring-line'}`}
      aria-label={`Court ${match.courtNumber}`}
    >
      {/* service lines, court seen from above */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute inset-x-6 top-[22%] h-px bg-white/[0.06]" />
        <div className="absolute inset-x-6 bottom-[22%] h-px bg-white/[0.06]" />
        <div className="absolute bottom-[22%] left-1/2 top-[22%] w-px bg-white/[0.06]" />
      </div>
      <header className="relative flex items-center justify-between px-4 pt-3">
        <div className="flex items-center gap-2">
          <h3 className="font-display text-xl font-bold">Court {match.courtNumber}</h3>
          {match.isPayback && <span className="rounded-md bg-court/15 px-2 py-0.5 text-xs font-semibold text-court">Swap back</span>}
        </div>
        <div className="flex items-center gap-1">
          <span
            className={`text-sm ${
              holdFor ? 'text-amber' : t?.label && live && !full ? `rounded-md px-2 py-0.5 font-semibold ${t.label.includes('Star') || t.label === 'Golden point' ? 'bg-volt text-ink' : 'bg-surface2 text-chalk'}` : 'text-mute'
            }`}
          >
            {statusLine}
          </span>
          <IconButton label={`More for court ${match.courtNumber}`} className="h-10 w-10 text-mute" onClick={() => setMenu(true)}>
            <MoreHorizontal size={20} />
          </IconButton>
        </div>
      </header>

      <div className="relative">
        {half('A')}
        <div className="relative mx-3 flex items-center" aria-hidden>
          <div className="h-[3px] flex-1 rounded-full bg-chalk/80" />
        </div>
        {half('B')}
      </div>

      {games && live && canScore && (match.rallies?.length ?? 0) > 0 && (
        <div className="relative flex justify-center px-3 pb-2">
          <Button size="sm" variant="ghost" className="text-mute" onClick={() => bump('A', -1)}>
            <Undo2 size={16} /> Undo last point
          </Button>
        </div>
      )}

      {!done && canScore && live && full && (
        <div className="relative px-3 pb-3">
          <Button variant="primary" size="lg" className="w-full" onClick={() => run((s) => cmd.completeMatch(s, match.id, Date.now()))} disabled={!live}>
            <Check size={22} /> Finish match {match.scoreA}–{match.scoreB}
          </Button>
        </div>
      )}

      <Sheet open={menu} onClose={() => setMenu(false)} title={`Court ${match.courtNumber}`}>
        <div className="space-y-2">
          {!done && (
            <Button
              className="w-full justify-start"
              disabled={!canScore}
              onClick={() => {
                setMenu(false)
                setEdit(true)
              }}
            >
              <Pencil size={18} /> Type the score
            </Button>
          )}
          {!done && live && !full && (
            <Button
              className="w-full justify-start"
              onClick={() => {
                setMenu(false)
                setConfirmEarly(true)
              }}
            >
              <Check size={18} /> Finish early at {match.scoreA}–{match.scoreB}
            </Button>
          )}
          {done && state.session.status === 'ACTIVE' && (
            <Button
              className="w-full justify-start"
              onClick={() => {
                if (run((s) => cmd.reopenMatch(s, match.id, Date.now())) === null) setMenu(false)
              }}
            >
              <RotateCcw size={18} /> Reopen to fix the score
            </Button>
          )}
          <p className="pt-2 text-sm text-mute">To bench a player for this match, tap their name.</p>
        </div>
      </Sheet>

      <ScoreEditor id={id} match={match} target={target} unit={games ? 'games' : 'points'} open={edit} onClose={() => setEdit(false)} />

      <Confirm
        open={confirmEarly}
        title="Finish early?"
        body={`Time's up? The match ends ${match.scoreA}–${match.scoreB} and those points count.`}
        confirmLabel="Finish match"
        onConfirm={() => run((s) => cmd.completeMatch(s, match.id, Date.now()))}
        onClose={() => setConfirmEarly(false)}
      />
    </article>
  )
}

export function ScoreEditor({
  id,
  match,
  target,
  unit = 'points',
  open,
  onClose,
}: {
  id: string
  match: Match
  target: number | null
  unit?: 'points' | 'games'
  open: boolean
  onClose: () => void
}) {
  const run = useCommand(id)
  const [a, setA] = useState(String(match.scoreA))
  const [b, setB] = useState(String(match.scoreB))
  // start from the live score every time the editor opens
  useEffect(() => {
    if (!open) return
    setA(String(match.scoreA))
    setB(String(match.scoreB))
  }, [open, match.scoreA, match.scoreB])
  const num = (v: string) => Number(v.replace(/\D/g, '') || 0)
  return (
    <Sheet open={open} onClose={onClose} title={unit === 'games' ? 'Type the games' : 'Type the score'}>
      <div className="grid grid-cols-2 gap-3">
        {[
          ['Team one', a, setA],
          ['Team two', b, setB],
        ].map(([label, value, set]) => (
          <label key={label as string} className="block">
            <span className="mb-1.5 block text-sm text-mute">{label as string}</span>
            <input
              className={`${inputClass} text-center font-display text-4xl font-bold`}
              inputMode="numeric"
              value={value as string}
              onFocus={(e) => e.target.select()}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, '').slice(0, 3)
                ;(set as (v: string) => void)(v)
                if (target !== null && v !== '') {
                  const other = Math.max(0, target - Number(v))
                  ;(label === 'Team one' ? setB : setA)(String(other))
                }
              }}
            />
          </label>
        ))}
      </div>
      {target !== null && <p className="mt-2 text-sm text-mute">The other score fills in so both add up to {target}. You can change it.</p>}
      <Button
        variant="primary"
        size="lg"
        className="mt-5 w-full"
        onClick={() => {
          if (run((s) => cmd.setScore(s, match.id, num(a), num(b), Date.now())) === null) onClose()
        }}
      >
        Save score
      </Button>
    </Sheet>
  )
}
