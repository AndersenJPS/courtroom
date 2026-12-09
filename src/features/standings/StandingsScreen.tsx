import { useMemo, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import type { Gender, ID, SessionState } from '../../engine/types'
import { scoringOf } from '../../engine/scoring'
import { computeTeamStandings, isFixed } from '../../engine/teams'
import { computeStandings, roundRestCredit, type StandingRow } from '../../engine/leaderboard'
import { rounds } from '../../engine/selectors'
import { formatDiff, formatPoints } from '../../engine/format'
import { go } from '../../app/router'
import { IconButton, Screen, Segmented, Sheet } from '../../ui/kit'
import { TabBar } from '../../ui/TabBar'

const record = (r: StandingRow) => (r.drawn ? `${r.won}-${r.drawn}-${r.lost}` : `${r.won}-${r.lost}`)

export function StandingsScreen({ id, state }: { id: string; state: SessionState }) {
  const [gender, setGender] = useState<'ALL' | Gender>('ALL')
  const fixed = isFixed(state)
  const table = useMemo(
    () =>
      fixed
        ? computeTeamStandings(state).map((r) => {
            const t = state.teams.find((x) => x.id === r.teamId)!
            return {
              playerId: t.playerIds[0],
              name: r.name,
              rank: r.rank,
              points: r.pointsFor,
              restCredit: 0,
              played: r.played,
              won: r.won,
              drawn: r.drawn,
              lost: r.lost,
              pointsFor: r.pointsFor,
              pointsAgainst: r.pointsAgainst,
              diff: r.diff,
              rests: r.rests,
              pending: r.pending,
              joinedRound: undefined as number | undefined,
              leftRound: undefined as number | undefined,
              status: r.status,
            }
          })
        : computeStandings(state, gender === 'ALL' ? {} : { gender }),
    [state, gender, fixed],
  )
  const [detail, setDetail] = useState<ID | null>(null)
  const games = scoringOf(state.session).kind === 'GAMES'
  const unit = games ? 'games' : 'points'
  const played = rounds(state).filter((r) => r.complete).length
  const finished = state.session.status === 'FINISHED'

  return (
    <Screen>
      <header className="-ml-2 flex items-center gap-1">
        <IconButton label="Back to sessions" onClick={() => go('/')}>
          <ArrowLeft size={22} />
        </IconButton>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-mute">{state.session.title}</p>
          <h1 className="font-display text-4xl font-extrabold leading-none">{finished ? 'The verdict' : 'Standings'}</h1>
        </div>
      </header>
      <p className="mt-2 text-sm text-mute">
        {played === 0 ? 'No round finished yet.' : `After ${played} ${played === 1 ? 'round' : 'rounds'}.`} Tap a player for their matches.
      </p>

      {state.session.mixed && !fixed && (
        <div className="mt-4">
          <Segmented
            label="Show"
            value={gender}
            onChange={setGender}
            options={[
              { value: 'ALL', label: 'All' },
              { value: 'M', label: 'Men' },
              { value: 'F', label: 'Women' },
            ]}
          />
        </div>
      )}

      <div className="mt-4 overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
        <table className="w-full text-left tabular">
          <thead>
            <tr className="border-b border-line text-sm text-mute">
              <th scope="col" className="w-10 py-2.5 pl-3 font-medium">
                #
              </th>
              <th scope="col" className="py-2.5 font-medium">
                {fixed ? 'Team' : 'Player'}
              </th>
              <th scope="col" className="py-2.5 text-right font-medium" title="Matches played">
                P
              </th>
              <th scope="col" className="py-2.5 pl-3 text-right font-medium" title="Won-lost">
                W-L
              </th>
              <th scope="col" className="py-2.5 pl-3 text-right font-medium" title={games ? 'Game difference' : 'Point difference'}>
                +/-
              </th>
              <th scope="col" className="py-2.5 pl-3 pr-3 text-right font-medium">
                {games ? 'Games' : 'Pts'}
              </th>
            </tr>
          </thead>
          <tbody>
            {table.map((r, i) => {
              const out = r.status === 'LEFT'
              return (
                <tr
                  key={r.playerId}
                  onClick={() => setDetail(r.playerId)}
                  className={`cursor-pointer border-b border-line/60 last:border-0 hover:bg-white/[0.03] ${i === 0 && played > 0 ? 'bg-volt/[0.06]' : ''}`}
                >
                  <td className={`py-3 pl-3 font-display text-2xl font-bold ${r.rank === 1 && played > 0 ? 'text-volt' : 'text-mute'}`}>{r.rank}</td>
                  <td className="py-3">
                    <button
                      type="button"
                      className={`block max-w-[9.5rem] truncate text-left font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-volt ${out ? 'text-mute' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setDetail(r.playerId)
                      }}
                    >
                      {r.name}
                    </button>
                    <span className="block text-xs text-mute">
                      {[r.joinedRound && r.joinedRound > 1 ? `joined R${r.joinedRound}` : null, out && r.leftRound ? `left R${r.leftRound}` : null, r.rests ? `${r.rests} rest${r.rests > 1 ? 's' : ''}` : null]
                        .filter(Boolean)
                        .join(', ')}
                      {r.pending > 0 && <span className="text-volt">{r.rests || r.joinedRound || out ? ', ' : ''}+{r.pending} live</span>}
                    </span>
                  </td>
                  <td className="py-3 text-right text-chalk/80">{r.played}</td>
                  <td className="py-3 pl-3 text-right text-chalk/80">{record(r)}</td>
                  <td className={`py-3 pl-3 text-right ${r.diff > 0 ? 'text-court' : r.diff < 0 ? 'text-danger' : 'text-mute'}`}>{formatDiff(r.diff)}</td>
                  <td className="py-3 pl-3 pr-3 text-right">
                    <span className="font-display text-2xl font-bold">{formatPoints(r.points)}</span>
                    {r.restCredit > 0 && <span className="block text-xs text-mute">incl. +{formatPoints(r.restCredit)}</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-mute">
        {fixed
          ? `Teams are ranked by wins, then ${games ? 'game' : 'point'} difference, then ${unit} won.`
          : games
            ? `Ranked by wins, then game difference, then games won. A rest adds nothing in games scoring and doesn't count as a match.`
            : `Ranked by points, then wins, then point difference. Each player scores their team's points. Resting, planned or a sit-out, earns that round's average points once the round is finished. It doesn't count as a match.`}
      </p>

      <PlayerDetail state={state} playerId={detail} onClose={() => setDetail(null)} />
      <TabBar id={id} active="standings" />
    </Screen>
  )
}

export function PlayerDetail({ state, playerId, onClose }: { state: SessionState; playerId: ID | null; onClose: () => void }) {
  if (!playerId) return null
  const p = state.players[playerId]
  const name = (id: ID) => state.players[id]?.name ?? '?'
  const items = rounds(state).flatMap((r) => {
    const m = r.matches.find((x) => x.teamA.includes(playerId) || x.teamB.includes(playerId))
    if (m) {
      const onA = m.teamA.includes(playerId)
      const mine = onA ? m.scoreA : m.scoreB
      const theirs = onA ? m.scoreB : m.scoreA
      const partner = (onA ? m.teamA : m.teamB).find((x) => x !== playerId)!
      const opp = onA ? m.teamB : m.teamA
      const result = m.status !== 'COMPLETED' ? (m.status === 'LIVE' ? 'Live' : 'Next') : mine > theirs ? 'Won' : mine < theirs ? 'Lost' : 'Draw'
      return [{ key: m.id, round: r.number, text: `with ${name(partner)} vs ${opp.map(name).join(' & ')}`, score: m.status === 'UPCOMING' ? '' : `${mine}–${theirs}`, result }]
    }
    if (r.resting.includes(playerId)) {
      // rests earn the round average only with rotating partners and points scoring
      const earns = scoringOf(state.session).kind === 'POINTS' && !isFixed(state)
      const credit = earns ? roundRestCredit(r) : null
      return [{ key: `rest${r.number}`, round: r.number, text: 'Rested', score: credit === null ? '' : `+${formatPoints(credit)}`, result: earns && credit === null ? 'Pending' : 'Rest' }]
    }
    return []
  })
  const tone: Record<string, string> = { Won: 'text-court', Lost: 'text-danger', Draw: 'text-chalk', Live: 'text-volt', Rest: 'text-mute', Next: 'text-mute', Pending: 'text-mute' }
  return (
    <Sheet open onClose={onClose} title={p.name}>
      {items.length === 0 ? (
        <p className="text-mute">No matches yet.</p>
      ) : (
        <ol className="space-y-2">
          {items.map((it) => (
            <li key={it.key} className="flex items-center gap-3 rounded-xl bg-ink px-3 py-2.5 ring-1 ring-line">
              <span className="w-8 font-display text-lg font-bold text-mute">R{it.round}</span>
              <span className="min-w-0 flex-1 text-sm">{it.text}</span>
              <span className="text-right">
                <span className="block font-display text-xl font-bold tabular">{it.score}</span>
                <span className={`block text-xs font-semibold ${tone[it.result]}`}>{it.result}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Sheet>
  )
}
