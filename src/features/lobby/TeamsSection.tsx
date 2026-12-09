import { useRef, useState } from 'react'
import { Trash2, UsersRound } from 'lucide-react'
import type { Gender, SessionState, SkillTier } from '../../engine/types'
import { cmd } from '../../engine/commands'
import { teamName } from '../../engine/teams'
import { newId, useCommand, useInlineCommand } from '../../store/hooks'
import { Button, IconButton, Section, Segmented, inputClass } from '../../ui/kit'
import { TIER_LABEL } from './PlayerRow'

const LEVELS: { value: SkillTier; label: string }[] = [
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'LOWER_INT', label: 'Lower int' },
  { value: 'INT', label: 'Int' },
  { value: 'UPPER', label: 'Upper' },
]

/** Fixed partners: enter teams of two; list and remove them. */
export function TeamsSection({ id, state }: { id: string; state: SessionState }) {
  const run = useCommand(id)
  const add = useInlineCommand(id)
  const mixed = !!state.session.mixed
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [ga, setGa] = useState<Gender>('M')
  const [gb, setGb] = useState<Gender>('F')
  const [tier, setTier] = useState<SkillTier>('INT')
  const first = useRef<HTMLInputElement>(null)

  const submit = () => {
    const base = { skillTier: tier, preferredSide: 'BOTH' as const, status: 'ACTIVE' as const }
    const err = add.run((s) =>
      cmd.addTeam(s, { ...base, name: a, ...(mixed ? { gender: ga } : {}) }, { ...base, name: b, ...(mixed ? { gender: gb } : {}) }, Date.now(), newId),
    )
    if (!err) {
      setA('')
      setB('')
      first.current?.focus()
    }
  }

  const genderPicker = (value: Gender, onChange: (g: Gender) => void, label: string) => (
    <Segmented
      label={label}
      size="sm"
      value={value}
      onChange={onChange}
      options={[
        { value: 'M', label: 'M' },
        { value: 'F', label: 'F' },
      ]}
    />
  )

  return (
    <Section title="Teams" action={<span className="text-sm text-mute">{state.teams.length} teams</span>}>
      <form
        className="space-y-3 rounded-2xl bg-surface p-3 ring-1 ring-line"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="grid grid-cols-[1fr_auto] items-center gap-2">
          <input ref={first} className={inputClass} placeholder="Player 1" aria-label="Player 1 name" value={a} maxLength={24} onChange={(e) => (setA(e.target.value), add.setError(null))} />
          {mixed && <div className="w-24">{genderPicker(ga, setGa, 'Player 1 gender')}</div>}
          <input
            className={inputClass}
            placeholder="Player 2"
            aria-label="Player 2 name"
            value={b}
            maxLength={24}
            enterKeyHint="done"
            onChange={(e) => (setB(e.target.value), add.setError(null))}
          />
          {mixed && <div className="w-24">{genderPicker(gb, setGb, 'Player 2 gender')}</div>}
        </div>
        <Segmented label="Team level" size="sm" value={tier} onChange={setTier} options={LEVELS} />
        {add.error && (
          <p role="alert" className="text-sm text-danger">
            {add.error}
          </p>
        )}
        <Button type="submit" variant="primary" className="w-full" disabled={!a.trim() || !b.trim()}>
          <UsersRound size={18} /> Add team
        </Button>
      </form>

      {state.teams.length === 0 ? (
        <p className="mt-3 text-mute">Add each pair once. They stay together for the whole session.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {state.teams.map((t, i) => {
            const ps = t.playerIds.map((pid) => state.players[pid])
            const notMixed = mixed && new Set(ps.map((p) => p.gender)).size !== 2
            return (
              <li key={t.id} className={`flex min-h-14 items-center gap-3 rounded-2xl bg-surface px-4 py-2 ring-1 ${notMixed ? 'ring-amber/50' : 'ring-line'}`}>
                <span className="w-5 text-right font-display text-lg font-bold text-mute tabular">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{teamName(state, t)}</span>
                  <span className={`block text-sm ${notMixed ? 'text-amber' : 'text-mute'}`}>
                    {notMixed ? 'Mixed teams need a man and a woman' : `${TIER_LABEL[ps[0].skillTier]}${mixed ? `, ${ps.map((p) => p.gender ?? '?').join(' + ')}` : ''}`}
                  </span>
                </span>
                <IconButton label={`Remove ${teamName(state, t)}`} className="text-mute" onClick={() => run((s) => cmd.removeTeam(s, t.id, Date.now()))}>
                  <Trash2 size={18} />
                </IconButton>
              </li>
            )
          })}
        </ul>
      )}
    </Section>
  )
}
