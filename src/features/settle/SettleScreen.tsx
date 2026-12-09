import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Copy, Crown, Download, ImagePlus, MessageCircle, Plus, QrCode, Share2, Trash2, X } from 'lucide-react'
import { toBlob } from 'html-to-image'
import type { ExpenseConfig, HostPayment, SessionState } from '../../engine/types'
import { cmd } from '../../engine/commands'
import { computeBill } from '../../engine/billing'
import { buildRecap } from '../../engine/recap'
import { formatRp, parseRp, plural } from '../../engine/format'
import { useCommand } from '../../store/hooks'
import { go } from '../../app/router'
import { Button, Field, IconButton, Screen, Section, Segmented, inputClass } from '../../ui/kit'
import { TabBar } from '../../ui/TabBar'
import { toast } from '../../ui/Toast'
import { StoryCard, type StoryTheme } from './StoryCard'
import { compressImage, copyText, dataUrlToBlob, downloadBlob, shareFile, slug, whatsappUrl } from './share'

const groupDigits = (n: number) => (n ? n.toLocaleString('id-ID') : '')

function MoneyInput({ value, onCommit, label }: { value: number; onCommit: (n: number) => void; label: string }) {
  const [text, setText] = useState(groupDigits(value))
  useEffect(() => setText(groupDigits(value)), [value])
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute">Rp</span>
      <input
        className={`${inputClass} pl-11 font-display text-2xl font-bold tabular`}
        inputMode="numeric"
        aria-label={label}
        placeholder="0"
        value={text}
        onChange={(e) => setText(groupDigits(parseRp(e.target.value)))}
        onBlur={() => parseRp(text) !== value && onCommit(parseRp(text))}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
    </div>
  )
}

export function SettleScreen({ id, state }: { id: string; state: SessionState }) {
  const run = useCommand(id)
  const bill = useMemo(() => computeBill(state), [state])
  const exp = state.expenses
  const setExp = (patch: Partial<ExpenseConfig>) => run((s) => cmd.setExpenses(s, { ...s.expenses, ...patch }, Date.now()))
  const setPay = (patch: Partial<HostPayment>) => run((s) => cmd.setHostPayment(s, { ...s.hostPayment, ...patch }, Date.now()))
  const [extrasOpen, setExtrasOpen] = useState(exp.extraItems.length > 0)
  const [payName, setPayName] = useState(state.hostPayment.name)
  const [payLines, setPayLines] = useState(state.hostPayment.bankLines)
  const [theme, setTheme] = useState<StoryTheme>('volt')
  const [busy, setBusy] = useState(false)
  const storyRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const date = useMemo(() => new Date(state.session.createdAt || Date.now()), [state.session.createdAt])
  const inSession = state.playerOrder.map((p) => state.players[p]).filter((p) => p.status !== 'RESERVE')
  const excluded = new Set(exp.excludedPlayerIds)
  const host = inSession.find((p) => p.isHost)

  useEffect(() => {
    if (!state.hostPayment.name && host) setPayName(host.name)
  }, [host, state.hostPayment.name])

  const recap = () => buildRecap(state, date)

  const renderStory = async () => {
    if (!storyRef.current) throw new Error('Story not ready')
    await document.fonts.ready
    const blob = await toBlob(storyRef.current, { width: 1080, height: 1920, pixelRatio: 1, cacheBust: true })
    if (!blob) throw new Error('Could not draw the story image')
    return blob
  }
  const storyAction = async (mode: 'download' | 'share') => {
    setBusy(true)
    try {
      const blob = await renderStory()
      const name = `courtroom-${slug(state.session.title)}.png`
      if (mode === 'download') await downloadBlob(blob, name)
      else if ((await shareFile(blob, name, state.session.title)) === 'downloaded') toast('Saved the image. Sharing files isn’t supported in this browser.')
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not create the image', 'error')
    } finally {
      setBusy(false)
    }
  }

  const PREVIEW = 0.28

  return (
    <Screen>
      <header className="-ml-2 flex items-center gap-1">
        <IconButton label="Back to sessions" onClick={() => go('/')}>
          <ArrowLeft size={22} />
        </IconButton>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-mute">{state.session.title}</p>
          <h1 className="font-display text-4xl font-extrabold leading-none">Settle up</h1>
        </div>
      </header>

      <div className="mt-5 rounded-3xl bg-surface p-5 ring-1 ring-line">
        <p className="text-sm text-mute">Each person pays</p>
        <p className="font-display text-6xl font-extrabold leading-none text-volt tabular">{formatRp(bill.perPerson)}</p>
        <p className="mt-2 text-chalk/80">
          {formatRp(bill.total)} split between {plural(bill.payers.length, 'player')}
          {bill.surplus > 0 ? `. Rounded up, so the host collects ${formatRp(bill.surplus)} extra.` : '.'}
        </p>
      </div>

      <Section title="Costs">
        <div className="space-y-4 rounded-2xl bg-surface p-4 ring-1 ring-line">
          <Field label={`Court price, per court (${plural(state.session.courtsCount, 'court')} booked)`}>
            <MoneyInput label="Court price per court" value={exp.pricePerCourt} onCommit={(pricePerCourt) => setExp({ pricePerCourt })} />
          </Field>
          {!extrasOpen ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setExtrasOpen(true)
                setExp({ extraItems: [...exp.extraItems, { label: 'Balls', amount: 0 }] })
              }}
            >
              <Plus size={16} /> Add other cost
            </Button>
          ) : (
            <div className="space-y-2">
              <span className="block text-sm font-medium text-mute">Other costs</span>
              {exp.extraItems.map((x, i) => (
                <div key={i} className="grid grid-cols-[1fr_9rem_auto] gap-2">
                  <input
                    className={inputClass}
                    aria-label="Cost name"
                    defaultValue={x.label}
                    placeholder="Balls, drinks…"
                    onBlur={(e) => e.target.value !== x.label && setExp({ extraItems: exp.extraItems.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)) })}
                  />
                  <MoneyInput label={`${x.label || 'Cost'} amount`} value={x.amount} onCommit={(amount) => setExp({ extraItems: exp.extraItems.map((y, j) => (j === i ? { ...y, amount } : y)) })} />
                  <IconButton label={`Remove ${x.label || 'cost'}`} onClick={() => setExp({ extraItems: exp.extraItems.filter((_, j) => j !== i) })}>
                    <Trash2 size={18} />
                  </IconButton>
                </div>
              ))}
              <Button size="sm" variant="ghost" onClick={() => setExp({ extraItems: [...exp.extraItems, { label: '', amount: 0 }] })}>
                <Plus size={16} /> Another cost
              </Button>
            </div>
          )}
        </div>
      </Section>

      <Section title="Who pays" action={<span className="text-sm text-mute">Untick anyone who's treated</span>}>
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
          {inSession.map((p) => {
            const pays = !excluded.has(p.id)
            return (
              <li key={p.id}>
                <label className="flex min-h-14 cursor-pointer items-center gap-3 px-4">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-volt"
                    checked={pays}
                    onChange={() => setExp({ excludedPlayerIds: pays ? [...exp.excludedPlayerIds, p.id] : exp.excludedPlayerIds.filter((x) => x !== p.id) })}
                  />
                  <span className={`flex-1 font-semibold ${pays ? '' : 'text-mute line-through'}`}>
                    {p.name}
                    {p.isHost && <Crown size={14} className="ml-1.5 inline text-volt" aria-label="Host" />}
                    {p.status === 'LEFT' && <span className="ml-2 text-sm font-normal text-mute">left early</span>}
                  </span>
                  <span className="font-display text-xl font-bold tabular">{pays ? formatRp(bill.perPerson) : '–'}</span>
                </label>
              </li>
            )
          })}
        </ul>
      </Section>

      <Section title="Pay to">
        <div className="space-y-4 rounded-2xl bg-surface p-4 ring-1 ring-line">
          <Field label="Name">
            <input className={inputClass} value={payName} maxLength={40} onChange={(e) => setPayName(e.target.value)} onBlur={() => payName !== state.hostPayment.name && setPay({ name: payName })} />
          </Field>
          <Field label="Bank or e-wallet" hint="Shown in the WhatsApp recap exactly as typed.">
            <textarea
              className={`${inputClass} min-h-24 py-3`}
              placeholder={'BCA 1234567890 a.n. Rina\nGoPay 0812 3456 7890'}
              value={payLines}
              maxLength={300}
              onChange={(e) => setPayLines(e.target.value)}
              onBlur={() => payLines !== state.hostPayment.bankLines && setPay({ bankLines: payLines })}
            />
          </Field>
          <div>
            <span className="mb-1.5 block text-sm font-medium text-mute">QRIS</span>
            {state.hostPayment.qrisImage ? (
              <div className="flex items-center gap-3">
                <img src={state.hostPayment.qrisImage} alt="QRIS code" className="h-24 w-24 rounded-lg bg-white object-contain" />
                <div className="flex flex-col gap-2">
                  <Button
                    size="sm"
                    onClick={async () => {
                      const r = await shareFile(await dataUrlToBlob(state.hostPayment.qrisImage!), 'qris.jpg', 'QRIS')
                      if (r === 'downloaded') toast('Saved the QRIS image')
                    }}
                  >
                    <Share2 size={16} /> Share QRIS
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setPay({ qrisImage: undefined })}>
                    <X size={16} /> Remove
                  </Button>
                </div>
              </div>
            ) : (
              <Button size="sm" onClick={() => fileRef.current?.click()}>
                <ImagePlus size={16} /> Add QRIS image
              </Button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                try {
                  setPay({ qrisImage: await compressImage(f) })
                } catch (err) {
                  toast(err instanceof Error ? err.message : 'Could not read that image', 'error')
                }
              }}
            />
          </div>
        </div>
      </Section>

      <Section title="Send the recap">
        <div className="grid grid-cols-2 gap-3">
          <Button variant="primary" size="lg" onClick={async () => toast((await copyText(recap())) ? 'Recap copied. Paste it in your group.' : 'Copy failed. Use Open in WhatsApp.', 'success')}>
            <Copy size={20} /> Copy recap
          </Button>
          <a
            href={whatsappUrl(recap())}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-14 items-center justify-center gap-2 rounded-xl border border-line bg-surface2 px-5 text-lg font-semibold text-chalk hover:border-mute/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-volt"
          >
            <MessageCircle size={20} /> WhatsApp
          </a>
        </div>
        {state.hostPayment.qrisImage && (
          <p className="mt-2 flex items-center gap-1.5 text-sm text-mute">
            <QrCode size={14} /> QRIS can't go in a text message. Share it right after the recap.
          </p>
        )}
        <details className="mt-3 rounded-2xl bg-surface ring-1 ring-line">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 text-sm font-semibold text-mute">Preview the text</summary>
          <pre className="whitespace-pre-wrap px-4 pb-4 font-body text-sm text-chalk/90">{recap()}</pre>
        </details>
      </Section>

      <Section title="Story card" action={<Segmented label="Story colours" size="sm" value={theme} onChange={setTheme} options={[{ value: 'volt', label: 'Night' }, { value: 'court', label: 'Court' }]} />}>
        <div className="flex gap-4">
          <div className="shrink-0 overflow-hidden rounded-xl ring-1 ring-line" style={{ width: 1080 * PREVIEW, height: 1920 * PREVIEW }}>
            <div style={{ transform: `scale(${PREVIEW})`, transformOrigin: 'top left', width: 1080, height: 1920 }}>
              <StoryCard ref={storyRef} state={state} theme={theme} date={date} />
            </div>
          </div>
          <div className="flex flex-1 flex-col justify-end gap-2">
            <p className="text-sm text-mute">1080 × 1920, ready for an Instagram Story.</p>
            <Button variant="primary" disabled={busy} onClick={() => storyAction('share')}>
              <Share2 size={18} /> Share
            </Button>
            <Button disabled={busy} onClick={() => storyAction('download')}>
              <Download size={18} /> Download
            </Button>
          </div>
        </div>
      </Section>

      <TabBar id={id} active="settle" />
    </Screen>
  )
}
