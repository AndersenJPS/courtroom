import { useState } from 'react'
import type { Format, Mode, Partners } from '../../engine/types'
import { PRESETS, type Deuce, type GamesScoring, type Scoring } from '../../engine/scoring'
import { Field, Segmented, Stepper, inputClass } from '../../ui/kit'

export interface SettingsValue {
  title: string
  format: Format
  mode: Mode
  scoring: Scoring
  courtsCount: number
  bookedHours: number
  mixed: boolean
  partners: Partners
}

const FIXED_HELP: Record<Format, string> = {
  AMERICANO: 'Round robin: every team plays every other team. Teams rest in turn when there are more teams than courts.',
  MEXICANO: 'Ladder: round 1 by level, then the top two teams meet on court 1, the next two on court 2, and so on.',
  CASUAL: '',
}

const FORMAT_HELP: Record<Format, string> = {
  AMERICANO: 'New partner every round. Everyone keeps their own score. The full schedule is set at the start.',
  MEXICANO: 'Round 1 is seeded by level. After that, players of similar standing meet each other.',
  CASUAL: 'Teams balanced by level, drawn one round at a time.',
}

export const FIP_SET: GamesScoring = PRESETS.find((p) => p.id === 'FIP_SET')!.scoring
export const defaultScoring = (mode: Mode): Scoring => (mode === 'TOURNAMENT' ? FIP_SET : { kind: 'POINTS', target: 24 })

const POINTS = [16, 21, 24, 32]

function Chip({ on, onClick, children, big }: { on: boolean; onClick: () => void; children: React.ReactNode; big?: boolean }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={`min-h-12 rounded-xl px-3 ring-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt ${
        big ? 'min-w-14 font-display text-2xl font-bold' : 'font-semibold'
      } ${on ? 'bg-volt text-ink ring-volt' : 'bg-ink text-chalk ring-line'}`}
    >
      {children}
    </button>
  )
}

function DeucePicker({ value, onChange, options }: { value: Deuce; onChange: (d: Deuce) => void; options: Deuce[] }) {
  const label: Record<Deuce, string> = { GOLDEN: 'Golden point', ADVANTAGE: 'Advantage', STAR: 'Star Point' }
  const help: Record<Deuce, string> = {
    GOLDEN: 'At 40–40 the next point wins the game.',
    ADVANTAGE: 'At 40–40 a team needs two points in a row.',
    STAR: 'Advantage twice; at the third deuce one point decides (FIP 2026).',
  }
  return (
    <div>
      <span className="mb-1.5 block text-sm font-medium text-mute">At 40–40</span>
      <Segmented label="At 40–40" value={value} onChange={onChange} options={options.map((d) => ({ value: d, label: options.length > 2 && d === 'GOLDEN' ? 'Golden' : label[d] }))} />
      <p className="mt-2 text-sm text-chalk/75">{help[value]}</p>
    </div>
  )
}

const LENGTH_HELP = (g: GamesScoring) =>
  g.length === 'TOTAL'
    ? `Exactly ${g.games} games are played${g.games % 2 === 0 ? `, so a match can end level at ${g.games / 2}–${g.games / 2}` : ''}.`
    : g.length === 'RACE'
      ? `First team to ${g.games} games wins.`
      : `First to ${g.games} games with a two-game lead. At ${g.games}–${g.games} a tie-break to 7 decides it.`

/** Games scoring: presets plus a fully custom match length and 40–40 rule. Used by both modes. */
export function GamesEditor({ value, onChange }: { value: GamesScoring; onChange: (s: GamesScoring) => void }) {
  const match = PRESETS.find((p) => p.scoring.length === value.length && p.scoring.games === value.games && p.scoring.deuce === value.deuce)
  const [custom, setCustom] = useState(!match)
  const ranges = { TOTAL: [1, 12], RACE: [1, 9], SET: [2, 9] } as const
  const [min, max] = ranges[value.length]
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Match length">
        {PRESETS.map((p) => (
          <Chip
            key={p.id}
            on={!custom && match?.id === p.id}
            onClick={() => {
              setCustom(false)
              onChange(p.scoring)
            }}
          >
            {p.label}
          </Chip>
        ))}
        <Chip on={custom} onClick={() => setCustom(true)}>
          Custom
        </Chip>
      </div>
      {custom && (
        <div className="space-y-3 rounded-2xl bg-ink p-3 ring-1 ring-line">
          <Segmented
            label="Match type"
            size="sm"
            value={value.length}
            onChange={(length) => {
              const [lo, hi] = ranges[length]
              onChange({ ...value, length, games: Math.min(hi, Math.max(lo, value.games)) })
            }}
            options={[
              { value: 'TOTAL', label: 'Best of N' },
              { value: 'RACE', label: 'Race to N' },
              { value: 'SET', label: 'Set to N' },
            ]}
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-mute">N (games)</span>
            <Stepper label="Games" value={value.games} min={min} max={max} onChange={(games) => onChange({ ...value, games })} />
          </div>
        </div>
      )}
      <p className="text-sm text-chalk/75">{LENGTH_HELP(value)}</p>
      <DeucePicker value={value.deuce} onChange={(deuce) => onChange({ ...value, deuce })} options={['GOLDEN', 'ADVANTAGE', 'STAR']} />
    </div>
  )
}

function CasualScoring({ scoring, onChange }: { scoring: Scoring; onChange: (s: Scoring) => void }) {
  const [customPoints, setCustomPoints] = useState(scoring.kind === 'POINTS' && !POINTS.includes(scoring.target))
  return (
    <div className="space-y-5">
      <div>
        <span className="mb-1.5 block text-sm font-medium text-mute">Scoring</span>
        <Segmented
          label="Scoring"
          value={scoring.kind}
          onChange={(k) => onChange(k === 'POINTS' ? { kind: 'POINTS', target: 24 } : PRESETS.find((p) => p.id === 'BO4')!.scoring)}
          options={[
            { value: 'POINTS', label: 'Points' },
            { value: 'GAMES', label: 'Games' },
          ]}
        />
      </div>

      {scoring.kind === 'POINTS' ? (
        <div>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Points per match">
            {POINTS.map((p) => (
              <Chip
                key={p}
                big
                on={!customPoints && scoring.target === p}
                onClick={() => {
                  setCustomPoints(false)
                  onChange({ kind: 'POINTS', target: p })
                }}
              >
                {p}
              </Chip>
            ))}
            <Chip on={customPoints} onClick={() => setCustomPoints(true)}>
              Custom
            </Chip>
          </div>
          {customPoints && (
            <input
              className={`${inputClass} mt-2 w-32`}
              inputMode="numeric"
              aria-label="Custom points per match"
              value={scoring.target || ''}
              onChange={(e) => onChange({ kind: 'POINTS', target: Math.min(99, Number(e.target.value.replace(/\D/g, '')) || 0) })}
            />
          )}
          <p className="mt-2 text-sm text-mute">Every rally is a point. The two scores add up to this number. Standings rank by total points.</p>
        </div>
      ) : (
        <>
          <GamesEditor value={scoring} onChange={onChange} />
          <p className="text-sm text-mute">Standings rank by wins, then game difference, then games won.</p>
        </>
      )}
    </div>
  )
}

export function SessionSettings({ value, onChange, showMode = true }: { value: SettingsValue; onChange: (v: SettingsValue) => void; showMode?: boolean }) {
  const set = (patch: Partial<SettingsValue>) => onChange({ ...value, ...patch })
  const tournament = value.mode === 'TOURNAMENT'

  return (
    <div className="space-y-6">
      <Field label="Session name">
        <input className={inputClass} value={value.title} maxLength={40} onChange={(e) => set({ title: e.target.value })} />
      </Field>

      {showMode && (
        <div>
          <span className="mb-1.5 block text-sm font-medium text-mute">Mode</span>
          <Segmented
            label="Mode"
            value={value.mode}
            onChange={(mode) => set({ mode, scoring: defaultScoring(mode) })}
            options={[
              { value: 'SOCIAL', label: 'Casual' },
              { value: 'TOURNAMENT', label: 'Tournament' },
            ]}
          />
        </div>
      )}

      <div>
        <span className="mb-1.5 block text-sm font-medium text-mute">Format</span>
        <Segmented
          label="Format"
          value={value.format}
          onChange={(format) => set({ format })}
          options={[
            { value: 'AMERICANO', label: 'Americano' },
            { value: 'MEXICANO', label: 'Mexicano' },
            ...(value.partners === 'FIXED' ? [] : [{ value: 'CASUAL' as const, label: 'Balanced' }]),
          ]}
        />
        <p className="mt-2 text-sm text-chalk/75">{value.partners === 'FIXED' ? FIXED_HELP[value.format] : FORMAT_HELP[value.format]}</p>
      </div>

      {tournament ? (
        <div className="space-y-4 rounded-2xl bg-ink/40 p-4 ring-1 ring-line">
          <p className="text-sm text-chalk/75">FIP set by default. Pick a shorter match if you don't want to play every set to 6.</p>
          <GamesEditor value={value.scoring.kind === 'GAMES' ? value.scoring : FIP_SET} onChange={(scoring) => set({ scoring })} />
          <p className="text-sm text-mute">Standings rank by wins, then game difference, then games won.</p>
        </div>
      ) : (
        <CasualScoring scoring={value.scoring} onChange={(scoring) => set({ scoring })} />
      )}

      <div>
        <span className="mb-1.5 block text-sm font-medium text-mute">Partners</span>
        <Segmented
          label="Partners"
          value={value.partners}
          onChange={(partners) => set({ partners, format: partners === 'FIXED' && value.format === 'CASUAL' ? 'AMERICANO' : value.format })}
          options={[
            { value: 'ROTATING', label: 'Rotating' },
            { value: 'FIXED', label: 'Fixed' },
          ]}
        />
        <p className="mt-2 text-sm text-chalk/75">
          {value.partners === 'FIXED'
            ? 'You enter teams of two. They keep the same partner all session and are ranked as a team. No sit-outs.'
            : 'Everyone gets a new partner each round and is ranked on their own.'}
        </p>
      </div>

      <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-2xl bg-ink px-4 ring-1 ring-line">
        <span>
          <span className="block font-semibold">Mixed pairs</span>
          <span className="block text-sm text-mute">Every team is one man and one woman.</span>
        </span>
        <input type="checkbox" role="switch" className="h-6 w-6 accent-volt" checked={value.mixed} onChange={(e) => set({ mixed: e.target.checked })} />
      </label>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <span className="mb-1.5 block text-sm font-medium text-mute">Courts</span>
          <Stepper label="Courts" value={value.courtsCount} min={1} max={6} onChange={(courtsCount) => set({ courtsCount })} />
        </div>
        <div>
          <span className="mb-1.5 block text-sm font-medium text-mute">Booked hours</span>
          <Stepper label="Hours" value={value.bookedHours} min={1} max={6} format={(h) => `${h}h`} onChange={(bookedHours) => set({ bookedHours })} />
        </div>
      </div>
    </div>
  )
}
