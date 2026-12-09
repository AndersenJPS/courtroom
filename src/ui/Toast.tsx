import { useEffect, useState } from 'react'

type Kind = 'info' | 'error' | 'success'
interface Item {
  id: number
  text: string
  kind: Kind
}

let listeners: ((items: Item[]) => void)[] = []
let items: Item[] = []
let n = 0

export function toast(text: string, kind: Kind = 'info') {
  const item = { id: ++n, text, kind }
  items = [...items, item]
  listeners.forEach((l) => l(items))
  setTimeout(() => {
    items = items.filter((x) => x.id !== item.id)
    listeners.forEach((l) => l(items))
  }, 2600)
}

export function Toaster() {
  const [list, setList] = useState<Item[]>([])
  useEffect(() => {
    listeners.push(setList)
    return () => {
      listeners = listeners.filter((l) => l !== setList)
    }
  }, [])
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
      {list.map((t) => (
        <div
          key={t.id}
          role={t.kind === 'error' ? 'alert' : 'status'}
          className={`max-w-sm rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${
            t.kind === 'error' ? 'bg-danger text-white' : t.kind === 'success' ? 'bg-volt text-ink' : 'bg-surface2 text-chalk'
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  )
}
