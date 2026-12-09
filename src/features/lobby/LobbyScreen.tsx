import { useMemo, useRef, useState } from 'react'
import { ArrowLeft, Settings2, UserPlus } from 'lucide-react'
import type { Gender, SessionState, SkillTier } from '../../engine/types'
import { describeScoring, scoringOf } from '../../engine/scoring'
import { genderBalance } from '../../engine/leaderboard'
import { cmd } from '../../engine/commands'
import { activeInRound } from '../../engine/selectors'
import { defaultPlannedRounds, estMatchMinutes, roundRobinRounds } from '../../engine/schedule'
import { FORMAT_LABEL, plural } from '../../engine/format'
import { newId, useCommand, useInlineCommand } from '../../store/hooks'
import { go } from '../../app/router'
import { Button, IconButton, Screen, Section, Segmented, Sheet, Stepper, inputClass } from '../../ui/kit'
import { PlayerRow } from './PlayerRow'
import { TeamsSection } from './TeamsSection'
import { activeTeams } from '../../engine/teams'
import { SessionSettings, type SettingsValue } from './SessionSettings'

const clock = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

export function LobbyScreen({ id, state }: { id: string; state: SessionState }) {
  const run = useCommand(id)
  const add = useInlineCommand(id)
  const [name, setName] = useState('')
  const [tier, setTier] = useState<SkillTier>('INT')
  const [asReserve, setAsReserve] = useState(false)
  const [gender, setGender] = useState<Gender>('M')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<SettingsValue | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const { session } = state

  const players = state.playerOrder.map((pid) => state.players[pid])
  const active = activeInRound(state, 1).length
  const reserves = players.filter((p) => p.status === 'RESERVE').length
  const scoring = scoringOf(session)
  const fixed = session.partners === 'FIXED'
  const teamCount = fixed ? activeTeams(state, 1).length : 0
  const byTime = Math.max(1, Math.floor((session.bookedHours * 60) / estMatchMinutes(scoring)))
  const auto = fixed
    ? Math.max(1, Math.min(session.format === 'AMERICANO' ? roundRobinRounds(teamCount, session.courtsCount) : Infinity, byTime))
    : defaultPlannedRounds(Math.max(active, 4), session.bookedHours, scoring)
  const planned = session.plannedRounds || auto
  const courtsInPlay = fixed ? Math.min(session.courtsCount, Math.floor(teamCount / 2)) : Math.min(session.courtsCount, Math.floor(active / 4))
  const perMatch = estMatchMinutes(scoring)
  const finishAt = useMemo(() => new Date(Date.now() + planned * perMatch * 60_000), [planned, perMatch])
  const balance = session.mixed ? genderBalance(state) : null
  const mixedWarning = !balance
    ? null
    : balance.unset.length
      ? `Set M or F for ${balance.unset.join(', ')}.`
      : balance.men !== balance.women
        ? `${plural(balance.men, 'man', 'men')} and ${plural(balance.women, 'woman', 'women')}. Some teams will be two ${balance.men > balance.women ? 'men' : 'women'}.`
        : null

  const submit = () => {
    const err = add.run((s) => cmd.addPlayer(s, { name, skillTier: tier, preferredSide: 'BOTH', status: asReserve ? 'RESERVE' : 'ACTIVE', ...(session.mixed ? { gender } : {}) }, Date.now(), newId))
    if (!err) setName('')
    inputRef.current?.focus()
  }

  const openSettings = () => {
    setDraft({
      title: session.title,
      format: session.format,
      mode: session.mode ?? 'SOCIAL',
      scoring,
      courtsCount: session.courtsCount,
      bookedHours: Math.max(1, Math.round(session.bookedHours)),
      mixed: !!session.mixed,
      partners: session.partners ?? 'ROTATING',
    })
    setEditing(true)
  }
  const saveSettings = () => {
    if (!draft) return
    const err = run((s) => cmd.updateSession(s, { ...draft, plannedRounds: 0 }, Date.now()))
    if (!err) setEditing(false)
  }

  const startReason = fixed
    ? teamCount < 2
      ? `Add ${plural(2 - teamCount, 'more team')} to start`
      : null
    : active < 4
      ? `Add ${plural(4 - active, 'more active player')} to start`
      : null

  return (
    <Screen>
      <header className="-ml-2 flex items-center gap-1">
        <IconButton label="Back to sessions" onClick={() => go('/')}>
          <ArrowLeft size={22} />
        </IconButton>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-3xl font-bold leading-tight">{session.title}</h1>
          <p className="text-sm text-mute">
            {session.mode === 'TOURNAMENT' ? 'Tournament' : 'Casual'} {FORMAT_LABEL[session.format]}
            {session.mixed ? ' (mixed)' : ''}
            {fixed ? ', fixed partners' : ''}. {describeScoring(scoring)}. {plural(session.courtsCount, 'court')}, {session.bookedHours}h booked
          </p>
        </div>
        <IconButton label="Session settings" onClick={openSettings}>
          <Settings2 size={22} />
        </IconButton>
      </header>

      {fixed ? (
        <TeamsSection id={id} state={state} />
      ) : (
      <Section title="Players" action={<span className="text-sm text-mute">{active} active{reserves ? `, ${reserves} reserve` : ''}</span>}>
        <form
          className="rounded-2xl bg-surface p-3 ring-1 ring-line"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <div className="flex gap-2">
            <input
              ref={inputRef}
              className={inputClass}
              placeholder="Player name"
              aria-label="Player name"
              value={name}
              maxLength={24}
              autoComplete="off"
              enterKeyHint="next"
              onChange={(e) => {
                setName(e.target.value)
                add.setError(null)
              }}
            />
            <Button type="submit" variant="primary" className="shrink-0" aria-label="Add player" disabled={!name.trim()}>
              <UserPlus size={20} />
            </Button>
          </div>
          {add.error && (
            <p role="alert" className="mt-2 text-sm text-danger">
              {add.error}
            </p>
          )}
          <div className="mt-3 space-y-2">
            <Segmented
              label="Level for new player"
              size="sm"
              value={tier}
              onChange={setTier}
              options={[
                { value: 'BEGINNER', label: 'Beginner' },
                { value: 'LOWER_INT', label: 'Lower int' },
                { value: 'INT', label: 'Int' },
                { value: 'UPPER', label: 'Upper' },
              ]}
            />
            {session.mixed && (
              <Segmented
                label="Gender for new player"
                size="sm"
                value={gender}
                onChange={setGender}
                options={[
                  { value: 'M', label: 'Man' },
                  { value: 'F', label: 'Woman' },
                ]}
              />
            )}
            <label className="flex min-h-10 items-center gap-2 px-1 text-sm text-chalk/80">
              <input type="checkbox" className="h-5 w-5 accent-volt" checked={asReserve} onChange={(e) => setAsReserve(e.target.checked)} />
              Add as reserve (not in the rotation until you bring them in)
            </label>
          </div>
        </form>

        {mixedWarning && players.length > 0 && (
          <p className="mt-3 rounded-xl bg-amber/10 px-4 py-3 text-sm text-amber ring-1 ring-amber/30">{mixedWarning}</p>
        )}
        {players.length === 0 ? (
          <p className="mt-3 text-mute">Type a name and press Enter. The field stays ready for the next one.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {players.map((p, i) => (
              <PlayerRow key={p.id} index={i + 1} player={p} sessionId={id} mixed={!!session.mixed} />
            ))}
          </ul>
        )}
      </Section>
      )}

      <Section title="Rounds">
        <div className="rounded-2xl bg-surface p-4 ring-1 ring-line">
          {session.format === 'AMERICANO' || fixed ? (
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold">
                  {plural(planned, 'round')}
                  {session.plannedRounds ? '' : <span className="font-normal text-mute"> suggested</span>}
                </p>
                <p className="text-sm text-mute">{courtsInPlay > 0 ? `Done around ${clock(finishAt)} if you start now` : `Fits ${session.bookedHours}h of court time`}</p>
              </div>
              <Stepper label="Rounds" value={planned} min={1} max={30} onChange={(v) => run((s) => cmd.updateSession(s, { plannedRounds: v }, Date.now()))} />
            </div>
          ) : (
            <p className="text-chalk/85">Rounds are drawn one at a time. Play as many as your booking allows, then finish the session.</p>
          )}
          {(fixed ? teamCount >= 2 : active >= 4) && (
            <p className="mt-3 border-t border-line pt-3 text-sm text-chalk/80">
              {plural(courtsInPlay, 'court')} in play each round
              {fixed
                ? teamCount - courtsInPlay * 2 > 0
                  ? `, ${plural(teamCount - courtsInPlay * 2, 'team')} resting in turn`
                  : ', no team rests'
                : active - courtsInPlay * 4 > 0
                  ? `, ${plural(active - courtsInPlay * 4, 'player')} resting in turn`
                  : ', nobody rests'}
              .
            </p>
          )}
        </div>
      </Section>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-ink/95 backdrop-blur safe-b">
        <div className="mx-auto max-w-md px-4 pt-3">
          {startReason && <p className="mb-2 text-center text-sm text-mute">{startReason}</p>}
          <Button variant="primary" size="lg" className="w-full" disabled={!!startReason} onClick={() => run((s) => cmd.startSession(s, Date.now(), newId))}>
            Start session
          </Button>
        </div>
      </div>

      <Sheet open={editing} onClose={() => setEditing(false)} title="Session settings">
        {draft && <SessionSettings value={draft} onChange={setDraft} />}
        <Button variant="primary" size="lg" className="mt-6 w-full" onClick={saveSettings}>
          Save settings
        </Button>
      </Sheet>
    </Screen>
  )
}
