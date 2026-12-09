import { forwardRef } from 'react'
import type { SessionState } from '../../engine/types'
import { computeStandings } from '../../engine/leaderboard'
import { rounds } from '../../engine/selectors'
import { FORMAT_LABEL, formatDate, formatPoints } from '../../engine/format'
import { scoringOf } from '../../engine/scoring'
import { computeTeamStandings, isFixed } from '../../engine/teams'

export type StoryTheme = 'volt' | 'court'

const THEMES: Record<StoryTheme, { bg: string; line: string; accent: string; ink: string; soft: string }> = {
  volt: { bg: '#0E0F11', line: 'rgba(212,255,58,0.11)', accent: '#D4FF3A', ink: '#F4F5F2', soft: '#9BA1A6' },
  court: { bg: '#0F3B2B', line: 'rgba(244,245,242,0.12)', accent: '#F4F5F2', ink: '#F4F5F2', soft: 'rgba(244,245,242,0.62)' },
}

/** 1080×1920 Instagram Story. Rendered at full size; scale it with a wrapper for previews. */
export const StoryCard = forwardRef<HTMLDivElement, { state: SessionState; theme: StoryTheme; date: Date }>(function StoryCard({ state, theme, date }, ref) {
  const t = THEMES[theme]
  const table = isFixed(state)
    ? computeTeamStandings(state).map((r) => ({ playerId: r.teamId, name: r.name, rank: r.rank, points: r.pointsFor, won: r.won, lost: r.lost }))
    : computeStandings(state)
  const done = rounds(state).filter((r) => r.complete)
  const matches = done.flatMap((r) => r.matches)
  const rallies = matches.reduce((n, m) => n + m.scoreA + m.scoreB, 0) // games mode: total games
  const tight = [...matches].sort((a, b) => Math.abs(a.scoreA - a.scoreB) - Math.abs(b.scoreA - b.scoreB) || b.roundNumber - a.roundNumber)[0]
  const [first, second, third] = table
  const games = scoringOf(state.session).kind === 'GAMES'
  const nameSize = (n: string) => (n.length > 16 ? 110 : n.length > 10 ? 150 : n.length > 7 ? 190 : 230)

  return (
    <div
      ref={ref}
      style={{ width: 1080, height: 1920, background: t.bg, color: t.ink, position: 'relative', overflow: 'hidden', fontFamily: 'Barlow, system-ui, sans-serif' }}
    >
      {/* court from above */}
      <div style={{ position: 'absolute', left: 90, right: 90, top: 300, bottom: 300, border: `6px solid ${t.line}`, borderRadius: 28 }} />
      <div style={{ position: 'absolute', left: 90, right: 90, top: 1103, height: 10, background: t.line }} />
      <div style={{ position: 'absolute', left: 90, right: 90, top: 560, height: 4, background: t.line }} />
      <div style={{ position: 'absolute', left: 90, right: 90, bottom: 440, height: 4, background: t.line }} />
      <div style={{ position: 'absolute', left: 538, width: 4, top: 560, bottom: 440, background: t.line }} />

      <div style={{ position: 'absolute', left: 90, right: 90, top: 110, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontFamily: '"Barlow Condensed"', fontWeight: 800, fontSize: 64, lineHeight: 1, color: t.accent }}>CourtRoom</div>
          <div style={{ fontSize: 34, marginTop: 10, color: t.soft }}>{formatDate(date)}</div>
        </div>
        <div style={{ textAlign: 'right', fontSize: 34, color: t.soft, lineHeight: 1.3 }}>
          <div>
            {state.session.mode === 'TOURNAMENT' ? 'Tournament ' : ''}
            {FORMAT_LABEL[state.session.format]}
            {state.session.mixed ? ' mixed' : ''}
          </div>
          <div>{state.session.title}</div>
        </div>
      </div>

      {first && (
        <div style={{ position: 'absolute', left: 140, right: 140, top: 640 }}>
          <div style={{ fontSize: 44, fontWeight: 600, color: t.accent }}>Top of the table</div>
          <div style={{ fontFamily: '"Barlow Condensed"', fontWeight: 800, fontSize: nameSize(first.name), lineHeight: 0.92, marginTop: 8, wordBreak: 'break-word' }}>{first.name}</div>
          <div style={{ fontFamily: '"Barlow Condensed"', fontWeight: 700, fontSize: 84, marginTop: 14, color: t.accent }}>
            {formatPoints(first.points)} {games ? 'games' : 'pts'} <span style={{ color: t.soft, fontSize: 54 }}>{first.won}–{first.lost}</span>
          </div>
        </div>
      )}

      <div style={{ position: 'absolute', left: 140, right: 140, top: 1170, display: 'flex', flexDirection: 'column', gap: 26 }}>
        {[second, third].filter(Boolean).map((r) => (
          <div key={r!.playerId} style={{ display: 'flex', alignItems: 'baseline', gap: 28 }}>
            <span style={{ fontFamily: '"Barlow Condensed"', fontWeight: 800, fontSize: 96, color: t.soft, width: 70 }}>{r!.rank}</span>
            <span style={{ fontFamily: '"Barlow Condensed"', fontWeight: 800, fontSize: 96, flex: 1, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{r!.name}</span>
            <span style={{ fontFamily: '"Barlow Condensed"', fontWeight: 700, fontSize: 72, color: t.accent }}>{formatPoints(r!.points)}</span>
          </div>
        ))}
      </div>

      <div style={{ position: 'absolute', left: 90, right: 90, bottom: 110, display: 'flex', justifyContent: 'space-between', fontSize: 36, color: t.soft }}>
        <div>
          <div style={{ fontFamily: '"Barlow Condensed"', fontWeight: 800, fontSize: 84, color: t.ink, lineHeight: 1 }}>{done.length}</div>
          rounds
        </div>
        <div>
          <div style={{ fontFamily: '"Barlow Condensed"', fontWeight: 800, fontSize: 84, color: t.ink, lineHeight: 1 }}>{rallies}</div>
          {games ? 'games' : 'rallies'}
        </div>
        {tight && (
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontFamily: '"Barlow Condensed"', fontWeight: 800, fontSize: 84, color: t.ink, lineHeight: 1 }}>
              {Math.max(tight.scoreA, tight.scoreB)}–{Math.min(tight.scoreA, tight.scoreB)}
            </div>
            tightest, round {tight.roundNumber}
          </div>
        )}
      </div>
    </div>
  )
})
