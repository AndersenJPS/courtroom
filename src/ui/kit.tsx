import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Minus, Plus, X } from 'lucide-react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const VARIANT: Record<Variant, string> = {
  primary: 'bg-volt text-ink hover:brightness-95 active:brightness-90 disabled:bg-surface2 disabled:text-mute',
  secondary: 'bg-surface2 text-chalk border border-line hover:border-mute/60 active:bg-line disabled:text-mute',
  ghost: 'text-chalk hover:bg-surface2 active:bg-line disabled:text-mute',
  danger: 'bg-danger/15 text-danger border border-danger/40 hover:bg-danger/25',
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  const sz = size === 'lg' ? 'min-h-14 px-5 text-lg' : size === 'sm' ? 'min-h-10 px-3 text-sm' : 'min-h-12 px-4 text-base'
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-volt disabled:cursor-not-allowed ${sz} ${VARIANT[variant]} ${className}`}
      {...rest}
    />
  )
}

export function IconButton({ label, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex h-12 w-12 items-center justify-center rounded-xl text-chalk hover:bg-surface2 active:bg-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt disabled:text-line ${className}`}
      {...rest}
    />
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = 'md',
}: {
  value: T
  options: { value: T; label: ReactNode; title?: string }[]
  onChange: (v: T) => void
  label: string
  size?: 'sm' | 'md'
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl bg-ink p-1 ring-1 ring-line">
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={`flex-1 rounded-lg font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt ${
              size === 'sm' ? 'min-h-9 px-2 text-sm' : 'min-h-11 px-3'
            } ${on ? 'bg-chalk text-ink' : 'text-mute hover:text-chalk'}`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function Stepper({
  value,
  onChange,
  min,
  max,
  step = 1,
  label,
  format = (v: number) => String(v),
}: {
  value: number
  onChange: (v: number) => void
  min: number
  max: number
  step?: number
  label: string
  format?: (v: number) => string
}) {
  return (
    <div className="flex items-center gap-1 rounded-xl bg-ink p-1 ring-1 ring-line" role="group" aria-label={label}>
      <IconButton label={`Fewer ${label.toLowerCase()}`} className="h-10 w-10" disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        <Minus size={18} />
      </IconButton>
      <output className="min-w-12 text-center font-display text-2xl font-bold tabular" aria-live="polite">
        {format(value)}
      </output>
      <IconButton label={`More ${label.toLowerCase()}`} className="h-10 w-10" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        <Plus size={18} />
      </IconButton>
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-mute">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-sm text-mute">{hint}</span>}
    </label>
  )
}

export const inputClass =
  'block w-full min-h-12 rounded-xl bg-ink px-4 text-base text-chalk ring-1 ring-line placeholder:text-mute/70 focus:outline-none focus:ring-2 focus:ring-volt'

/** Bottom sheet dialog. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      prev?.focus?.()
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        className="sheet-in relative max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-surface p-5 pt-3 ring-1 ring-line focus:outline-none safe-b"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" />
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="font-display text-3xl font-bold leading-none">{title}</h2>
          <IconButton label="Close" className="-mr-2 -mt-2" onClick={onClose}>
            <X size={20} />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Confirm({
  open,
  title,
  body,
  confirmLabel,
  danger,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  body: ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="mb-5 text-chalk/90">{body}</div>
      <div className="grid grid-cols-2 gap-3">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant={danger ? 'danger' : 'primary'}
          onClick={() => {
            onConfirm()
            onClose()
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </Sheet>
  )
}

export function Screen({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <main className={`mx-auto w-full max-w-md px-4 pb-32 pt-4 ${className}`}>{children}</main>
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-7">
      <div className="mb-3 flex items-end justify-between gap-3">
        <h2 className="font-display text-2xl font-bold leading-none">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
