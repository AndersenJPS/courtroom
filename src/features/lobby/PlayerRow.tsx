import { useState } from 'react'
import { ChevronDown, Crown, Trash2 } from 'lucide-react'
import type { Player, Side, SkillTier } from '../../engine/types'
import { cmd } from '../../engine/commands'
import { useCommand } from '../../store/hooks'
import { Button, Segmented, inputClass } from '../../ui/kit'

export const TIER_LABEL: Record<SkillTier, string> = { BEGINNER: 'Beginner', LOWER_INT: 'Lower int', INT: 'Intermediate', UPPER: 'Upper' }
export const SIDE_LABEL: Record<Side, string> = { LEFT: 'Left side', RIGHT: 'Right side', BOTH: 'Either side' }

export function PlayerRow({ player, sessionId, index, mixed = false }: { player: Player; sessionId: string; index: number; mixed?: boolean }) {
  const run = useCommand(sessionId)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(player.name)
  const update = (patch: Partial<Omit<Player, 'id'>>) => run((s) => cmd.updatePlayer(s, player.id, patch, Date.now()))
  const reserve = player.status === 'RESERVE'

  return (
    <li className={`rounded-2xl bg-surface ring-1 ${open ? 'ring-mute/50' : 'ring-line'}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt"
      >
        <span className="w-5 text-right font-display text-lg font-bold text-mute tabular">{index}</span>
        <span className="min-w-0 flex-1">
          <span className={`flex items-center gap-1.5 font-semibold ${reserve ? 'text-mute' : ''}`}>
            <span className="truncate">{player.name}</span>
            {player.isHost && <Crown size={15} className="shrink-0 text-volt" aria-label="Host" />}
          </span>
          <span className="block text-sm text-mute">
            {mixed ? (player.gender === 'M' ? 'Man, ' : player.gender === 'F' ? 'Woman, ' : 'M/F not set, ') : ''}
            {TIER_LABEL[player.skillTier]}
            {player.preferredSide !== 'BOTH' ? `, ${SIDE_LABEL[player.preferredSide].toLowerCase()}` : ''}
          </span>
        </span>
        {reserve && <span className="rounded-md bg-amber/15 px-2 py-0.5 text-sm font-medium text-amber">Reserve</span>}
        <ChevronDown size={20} className={`shrink-0 text-mute transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="space-y-4 border-t border-line px-4 pb-4 pt-4">
          <input
            className={inputClass}
            aria-label="Name"
            value={name}
            maxLength={24}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => {
              if (name.trim() !== player.name && update({ name })) setName(player.name)
            }}
          />
          {mixed && (
            <div>
              <span className="mb-1.5 block text-sm text-mute">Gender</span>
              <Segmented
                label="Gender"
                size="sm"
                value={player.gender ?? ('' as 'M')}
                onChange={(gender) => update({ gender })}
                options={[
                  { value: 'M', label: 'Man' },
                  { value: 'F', label: 'Woman' },
                ]}
              />
            </div>
          )}
          <div>
            <span className="mb-1.5 block text-sm text-mute">Level</span>
            <Segmented
              label="Level"
              size="sm"
              value={player.skillTier}
              onChange={(skillTier) => update({ skillTier })}
              options={[
                { value: 'BEGINNER', label: 'Beginner' },
                { value: 'LOWER_INT', label: 'Lower int' },
                { value: 'INT', label: 'Int' },
                { value: 'UPPER', label: 'Upper' },
              ]}
            />
          </div>
          <div>
            <span className="mb-1.5 block text-sm text-mute">Plays on</span>
            <Segmented
              label="Preferred side"
              size="sm"
              value={player.preferredSide}
              onChange={(preferredSide) => update({ preferredSide })}
              options={[
                { value: 'LEFT', label: 'Left' },
                { value: 'BOTH', label: 'Either' },
                { value: 'RIGHT', label: 'Right' },
              ]}
            />
            <p className="mt-1.5 text-sm text-mute">Two left-only players won't be paired together when there's another option.</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" onClick={() => update({ status: reserve ? 'ACTIVE' : 'RESERVE' })}>
              {reserve ? 'Make active' : 'Make reserve'}
            </Button>
            <Button size="sm" onClick={() => update({ isHost: !player.isHost })}>
              <Crown size={16} /> {player.isHost ? 'Not host' : 'Set as host'}
            </Button>
          </div>
          <Button size="sm" variant="danger" className="w-full" onClick={() => run((s) => cmd.removePlayer(s, player.id, Date.now()))}>
            <Trash2 size={16} /> Remove {player.name}
          </Button>
        </div>
      )}
    </li>
  )
}
