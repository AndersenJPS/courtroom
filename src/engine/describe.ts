import type { SessionEvent, SessionState } from './types'

export function describeAction(events: SessionEvent[], state: SessionState): string {
  const name = (id: string) => state.players[id]?.name ?? 'Player'
  const court = (matchId: string) => {
    const m = state.matches[matchId]
    return m ? `court ${m.courtNumber}` : 'a court'
  }
  const types = events.map((e) => e.type)
  if (types.includes('SessionStarted')) return 'Start the session'
  const last = events[events.length - 1]
  switch (last.type) {
    case 'PlayerSatOut':
      return `${name(last.outId)} sat out, ${name(last.inId)} in`
    case 'ScoreSet':
      return `Score ${last.scoreA}–${last.scoreB} on ${court(last.matchId)}`
    case 'PointWon': {
      const m = state.matches[last.matchId]
      const team = m ? (last.team === 'A' ? m.teamA : m.teamB).map(name).join(' & ') : 'a team'
      return `Point to ${team} on ${court(last.matchId)}`
    }
    case 'PointUndone':
      return `Undo a point on ${court(last.matchId)}`
    case 'MatchCompleted':
      return `Finish the match on ${court(last.matchId)}`
    case 'MatchReopened':
      return `Reopen the match on ${court(last.matchId)}`
    case 'MatchStarted':
      return `Start the match on ${court(last.matchId)}`
    case 'PlayerLeft':
      return `${name(last.playerId)} left the session`
    case 'PlayerJoined':
      return `${name(last.playerId)} joined the rotation`
    case 'PlayerAdded':
      return `Add ${last.player.name}`
    case 'PlayerUpdated':
      return `Change ${name(last.playerId)}`
    case 'PlayerRemoved':
      return `Remove ${name(last.playerId)}`
    case 'RoundsGenerated':
      return last.matches.length ? `Draw round ${last.matches[0].roundNumber}` : 'Draw a round'
    case 'SessionUpdated':
      return 'Change session settings'
    case 'ExpensesSet':
      return 'Change the bill'
    case 'HostPaymentSet':
      return 'Change payment details'
    case 'SessionFinished':
      return 'Finish the session'
    case 'SessionCreated':
      return 'Create the session'
    default:
      return 'Last change'
  }
}
