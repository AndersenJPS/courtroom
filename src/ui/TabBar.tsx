import { Receipt, Trophy, LayoutGrid } from 'lucide-react'
import { go } from '../app/router'

export type Tab = 'court' | 'standings' | 'settle'

export function TabBar({ id, active }: { id: string; active: Tab }) {
  const tabs: { key: Tab; label: string; icon: typeof Trophy; path: string }[] = [
    { key: 'court', label: 'Courts', icon: LayoutGrid, path: `/s/${id}` },
    { key: 'standings', label: 'Standings', icon: Trophy, path: `/s/${id}/standings` },
    { key: 'settle', label: 'Settle up', icon: Receipt, path: `/s/${id}/settle` },
  ]
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ink/95 backdrop-blur safe-b" aria-label="Session">
      <div className="mx-auto grid max-w-md grid-cols-3 px-2 pt-1.5">
        {tabs.map((t) => {
          const on = t.key === active
          const Icon = t.icon
          return (
            <button
              key={t.key}
              type="button"
              aria-current={on ? 'page' : undefined}
              onClick={() => go(t.path)}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt ${
                on ? 'text-volt' : 'text-mute hover:text-chalk'
              }`}
            >
              <Icon size={22} strokeWidth={on ? 2.5 : 2} />
              {t.label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
