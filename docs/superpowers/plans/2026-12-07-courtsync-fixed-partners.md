# CourtSync Fixed Partners Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Win-first standings for games scoring, custom tournament match lengths, and fixed-partner sessions (round robin and ladder) with team standings.

**Architecture:** Same event-sourced engine. Teams are a list on `SessionState` created by `TeamAdded`; matches stay player-pair based. Fixed scheduling plugs into `generateUpcoming`; team standings are a second derived table.

**Tech Stack:** unchanged.

**Spec:** `docs/superpowers/specs/2026-12-07-courtsync-fixed-partners-design.md`

## Global Constraints

- Games scoring standings: wins → game difference → games won; rests add nothing.
- Points scoring standings unchanged.
- Fixed partners: no sit-out; team standings win-first; leave/join act on the whole team.
- Old sessions (no `partners`) are rotating.

## Review Focus

1. **Games-mode ranking with a rest**: a resting player never jumps above a player who won.
2. **Fixed Americano with odd teams (5 teams, 2 courts)**: every round seats 4 teams, rests rotate, after enough rounds every pair has met once.
3. **Team leaves mid-session**: finished matches untouched; that team never appears again; fewer than 2 teams left is refused.
4. **Undo of "Start session" / "Team left"**: removes the whole action.
5. **Mixed + fixed**: a team of two men can't start a mixed session.

---

### Task 1: Ranking by scoring type and custom match length

**Files:** `src/engine/leaderboard.ts`, `src/engine/scoring.ts`, `src/engine/commands.ts` (checkScoring), `src/engine/schedule/index.ts` (estMatchMinutes); Test `src/engine/__tests__/ranking.test.ts`

**Interfaces — Produces:**
```ts
PRESETS ids: 'BO4' | 'RACE4' | 'SHORT4' | 'FIP_SET'   // BO4 = TOTAL 4 GOLDEN, SHORT4 = SET 4 GOLDEN, FIP_SET = SET 6 STAR
describeScoring(SET n) → n === 6 ? 'One set, tie-break at 6–6, <deuce>' : 'Set to n, tie-break at n–n, <deuce>'; TOTAL 4 → 'Best of 4 games, <deuce>'
computeStandings: games scoring → restCredit 0, order W → diff → pointsFor → name
```
- [ ] Tests: games 6–1 and 7–6 winners rank above the 6–7 loser and above resting players (RF1); resting players have restCredit 0 in games scoring; points scoring order unchanged (existing tests); SET 4 tally finishes 4–2, tie-break at 4–4 → 5–4; checkScoring accepts SET 2–9; estMatchMinutes SET 4 = 35; describeScoring strings.
- [ ] FAIL → implement → PASS → commit.

### Task 2: Teams in the engine

**Files:** `types.ts`, `reduce.ts`, `commands.ts`, `schedule/index.ts`, new `src/engine/teams.ts`, `recap.ts`, `sitout.ts`; Test `src/engine/__tests__/teams.test.ts`

**Interfaces — Produces:**
```ts
Session { …; partners?: 'ROTATING' | 'FIXED' }
interface Team { id: ID; playerIds: [ID, ID] }
SessionState { …; teams: Team[] }
SessionEvent += { type: 'TeamAdded'; team: Team } | { type: 'TeamRemoved'; teamId: ID }
cmd.addTeam(s, a: NewPlayerInput, b: NewPlayerInput, now, idf): SessionEvent[]   // PlayerAdded×2 + TeamAdded; ACTIVE session → reserves
cmd.removeTeam(s, teamId, now)            // SETUP only: TeamRemoved + PlayerRemoved×2
cmd.addPlayer in FIXED → CommandError 'Add players as a team'
cmd.startSession FIXED: ≥ 2 teams in rotation; mixed → each team M+F ('Each team needs a man and a woman: …')
cmd.sitOut FIXED → CommandError 'Sit-outs are off with fixed partners'
cmd.leave / cmd.join FIXED → act on both team members (one batch)
teamOf(state, playerId): Team | undefined; teamName(state, team): string   // "Acong & Jess"
interface TeamRow { teamId; name; rank; played; won; drawn; lost; pointsFor; pointsAgainst; diff; rests; status: 'ACTIVE' | 'LEFT' | 'RESERVE' }
computeTeamStandings(state): TeamRow[]    // W → diff → pointsFor → name
generateUpcoming FIXED: AMERICANO round robin (rest teams fairly; pair seated teams minimising repeat meetings, then level balance); MEXICANO ladder (round 1 by team level, then team standings)
defaultPlannedRounds FIXED americano: min(ceil(pairs / courtsInPlay)…, time) — implemented as min(roundRobinRounds(teams, courts), byTime)
buildRecap FIXED: leaderboard lines per team
```
- [ ] Tests: 4 teams / 2 courts Americano → 3 rounds, every pair meets once; 5 teams / 2 courts → each round 4 teams, after 5 rounds every pair met once (RF2); Mexicano round 2 puts team ranks 1 v 2 on court 1; team standings W-first; sitOut refused; addPlayer refused; team leave (RF3) removes both, finished untouched, refused below 2 teams; mixed team of two men blocks start (RF5); late team added + joined appears in later rounds; recap lists teams.
- [ ] FAIL → implement → PASS → commit.

### Task 3: UI

**Files:** `SessionSettings.tsx`, `NewSessionScreen.tsx`, `LobbyScreen.tsx` (+ new `TeamForm.tsx`, `TeamRow.tsx`), `CourtScreen.tsx`, `PlayerSheets.tsx`, `StandingsScreen.tsx`, `StoryCard.tsx`
- [ ] Settings: Partners segmented **Rotating / Fixed** (Fixed hides Balanced); a single Games editor used by both modes with presets Best of 4 · Race to 4 · Short set to 4 · FIP set · Custom (Set/Race/Total + N + 40–40 all three). Casual offers Points | Games; Tournament is games only.
- [ ] Lobby (fixed): "Add a team" form with two name fields (+ level, + M/F when mixed); team rows; mixed warning per team.
- [ ] Court: no "Sit out" in fixed; player sheet offers "Team left the session"; "Add a team" for late arrivals; reserve teams listed with "Add to rotation".
- [ ] Standings: team table when fixed; footnote explains the order for the scoring type.
- [ ] Story card: team names when fixed.
- [ ] Playwright smoke for a fixed tournament session; re-run existing smokes. Commit.

### Task 4: Build, review, deliver
- [ ] Tests, builds, README, fresh reviewer, fix pass, republish link, zip.
