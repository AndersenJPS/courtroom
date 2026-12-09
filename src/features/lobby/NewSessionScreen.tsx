import { useState } from 'react'
import { ArrowLeft, Coffee, Trophy } from 'lucide-react'
import type { Mode } from '../../engine/types'
import { cmd, CommandError } from '../../engine/commands'
import { sessionsStore } from '../../store/sessions'
import { newId } from '../../store/hooks'
import { go } from '../../app/router'
import { Button, IconButton, Screen } from '../../ui/kit'
import { toast } from '../../ui/Toast'
import { SessionSettings, defaultScoring, type SettingsValue } from './SessionSettings'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const MODES: { mode: Mode; title: string; body: string; icon: typeof Trophy }[] = [
  { mode: 'SOCIAL', title: 'Casual', body: 'Rally points to 24, or a few quick games with golden point.', icon: Coffee },
  { mode: 'TOURNAMENT', title: 'Tournament', body: 'Win-first standings. FIP set by default, or shorter matches like best of 4.', icon: Trophy },
]

export function NewSessionScreen() {
  const [value, setValue] = useState<SettingsValue | null>(null)
  const day = DAYS[new Date().getDay()]

  const pick = (mode: Mode) =>
    setValue({
      title: mode === 'TOURNAMENT' ? `${day} tournament` : `${day} padel`,
      format: 'AMERICANO',
      mode,
      scoring: defaultScoring(mode),
      courtsCount: 1,
      bookedHours: 2,
      mixed: false,
      partners: 'ROTATING',
    })

  const create = () => {
    if (!value) return
    try {
      const pointsPerMatch = value.scoring.kind === 'POINTS' ? value.scoring.target : 24
      const events = cmd.createSession({ ...value, pointsPerMatch }, Date.now(), newId, Math.floor(Math.random() * 2 ** 31))
      const id = sessionsStore.getState().create(events)
      go(`/s/${id}`)
    } catch (e) {
      if (e instanceof CommandError) toast(e.message, 'error')
      else throw e
    }
  }

  return (
    <Screen>
      <header className="-ml-2 flex items-center gap-1">
        <IconButton label={value ? 'Back to mode' : 'Back to sessions'} onClick={() => (value ? setValue(null) : go('/'))}>
          <ArrowLeft size={22} />
        </IconButton>
        <h1 className="font-display text-3xl font-bold">New session</h1>
      </header>

      {!value ? (
        <div className="mt-6 space-y-3">
          <p className="text-chalk/80">What kind of session is it?</p>
          {MODES.map(({ mode, title, body, icon: Icon }) => (
            <button
              key={mode}
              type="button"
              onClick={() => pick(mode)}
              className="court-lines flex w-full items-start gap-4 rounded-3xl bg-surface p-5 text-left ring-1 ring-line transition-colors hover:ring-volt/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-volt text-ink">
                <Icon size={24} />
              </span>
              <span>
                <span className="block font-display text-3xl font-extrabold leading-none">{title}</span>
                <span className="mt-1.5 block text-chalk/80">{body}</span>
              </span>
            </button>
          ))}
          <p className="pt-2 text-sm text-mute">You can change scoring details on the next step.</p>
        </div>
      ) : (
        <>
          <div className="mt-5">
            <SessionSettings value={value} onChange={setValue} />
          </div>
          <div className="fixed inset-x-0 bottom-0 border-t border-line bg-ink/95 backdrop-blur safe-b">
            <div className="mx-auto max-w-md px-4 pt-3">
              <Button variant="primary" size="lg" className="w-full" onClick={create}>
                Next: add players
              </Button>
            </div>
          </div>
        </>
      )}
    </Screen>
  )
}
