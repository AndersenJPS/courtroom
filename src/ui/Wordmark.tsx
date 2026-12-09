/** Mark: a court seen from above (two halves + net), then the name. */
export function Wordmark({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg width={size} height={size * 1.3} viewBox="0 0 20 26" aria-hidden="true">
        <rect x="1" y="1" width="18" height="24" rx="2.5" fill="none" stroke="#D4FF3A" strokeWidth="2" />
        <line x1="1" y1="13" x2="19" y2="13" stroke="#D4FF3A" strokeWidth="2.5" />
        <line x1="10" y1="5.5" x2="10" y2="20.5" stroke="#D4FF3A" strokeWidth="1.2" opacity=".55" />
        <line x1="1" y1="5.5" x2="19" y2="5.5" stroke="#D4FF3A" strokeWidth="1.2" opacity=".55" />
        <line x1="1" y1="20.5" x2="19" y2="20.5" stroke="#D4FF3A" strokeWidth="1.2" opacity=".55" />
      </svg>
      <span className="font-display text-2xl font-extrabold tracking-tight">CourtRoom</span>
    </span>
  )
}
