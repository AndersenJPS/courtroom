# CourtSync Modes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Casual/Tournament modes, games scoring (total/race/FIP set, golden/advantage/Star Point, tie-break), Mixed pairs, whole booked hours.

**Architecture:** Same event-sourced engine. A pure `engine/scoring.ts` derives games/point/tie-break state from a per-match rally log; the reducer keeps `scoreA/scoreB` = games so leaderboard, rest credit, billing and recap work unchanged. Mixed is a session flag plus `Player.gender`, enforced through pairing cost, gender-aware rest picking and a Mixed-Mexicano grouping.

**Tech Stack:** unchanged (React 18, TS, Vite, Zustand, Tailwind, Vitest).

**Spec:** `docs/superpowers/specs/2026-12-04-courtsync-modes-design.md` (+ base spec `2026-12-04-courtsync-design.md`)

## Global Constraints

- Sessions saved before this change (no `scoring`/`mode`/`mixed`) must still load and behave as points sessions: `scoringOf(session)` falls back to `{ kind: 'POINTS', target: session.pointsPerMatch }`.
- In games mode `match.scoreA/scoreB` are games; never store derived games anywhere else.
- Tie-break: first to 7 with a 2-point lead, counts as one game. Set: 6 with 2-game lead, or 7–5, or 7–6 via tie-break at 6–6.
- Star Point: advantage at deuce 1 and deuce 2; deciding point at deuce 3. Golden point: deciding point at deuce 1.
- Mixed pairing cost: +50 per same-gender team.
- Booked hours for new sessions: integers 1–6.
- UI labels: modes "Casual" / "Tournament"; format "Balanced" (enum stays `CASUAL`).

## Review Focus

1. **Undo last point across a game/set boundary** (e.g. undo right after a game is won, or after the tie-break ends the set): games and live point return exactly to before.
2. **Typed score in games mode, then more points**: points continue from the typed games, not from 0–0.
3. **Star Point sequence where the advantage changes hands** (A adv → deuce 2 → B adv → deuce 3 → star point): the deciding point is at deuce 3, regardless of who had advantage.
4. **Mixed with uneven numbers (5 M + 3 F, 2 courts)**: rounds still seat 8, never 2 women on one team while a mixed option exists, and the lobby warns.
5. **Old saved session (no scoring field) after upgrade**: loads, scores in points, standings unchanged.

---

### Task 1: Scoring engine (pure)

**Files:** Create `src/engine/scoring.ts`; Test `src/engine/__tests__/scoring.test.ts`

**Interfaces — Produces:**
```ts
type Team = 'A' | 'B'
type Deuce = 'GOLDEN' | 'ADVANTAGE' | 'STAR'
type GamesScoring = { kind: 'GAMES'; length: 'TOTAL' | 'RACE' | 'SET'; games: number; deuce: Deuce }
type Scoring = { kind: 'POINTS'; target: number } | GamesScoring
interface Tally { gamesA: number; gamesB: number; pointA: string; pointB: string; label: string | null; tiebreak: boolean; finished: boolean }
function tally(rallies: Team[], s: GamesScoring, base?: { a: number; b: number }): Tally
const PRESETS: { id: 'QUICK' | 'RACE4' | 'FIP_SET'; label: string; scoring: GamesScoring }[]
// QUICK = TOTAL 4 GOLDEN; RACE4 = RACE 4 GOLDEN; FIP_SET = SET 6 STAR
function describeScoring(s: Scoring): string   // "24 points", "Total 4 games, golden point", "Race to 4, advantage", "One set, tie-break at 6–6, Star Point"
```
Point labels: "0","15","30","40","AD" (side with advantage) / "" (other side). `label`: null in normal play; "Deuce", "Deuce 2", "Deuce 3" (+ " · Star Point" when STAR), "Golden point" at 40–40 for GOLDEN, "Advantage" when AD, "Tie-break" during a tie-break (points shown as numbers).

- [ ] **Step 1: Write failing tests**:
  - 4 straight points to A → games 1–0, point "0"–"0".
  - GOLDEN: 3–3 points then B wins → games 0–1; label at 3–3 is "Golden point".
  - ADVANTAGE: 3–3, A, B, A, A → A wins game; label after A at deuce = "Advantage", pointA "AD".
  - STAR (RF3): 3–3 (Deuce), A (Advantage), B (Deuce 2), B (Advantage), A (Deuce 3 · Star Point), then B → B wins the game.
  - TOTAL 4: games 2–2 → finished true; further rallies ignored.
  - RACE 4: 4–3 → finished; 3–3 not finished.
  - SET: 6–4 finished; 6–5 not; 7–5 finished; at 6–6 tiebreak true, label "Tie-break", tie-break 7–5 → set 7–6 finished; tie-break 7–6 not finished, 8–6 finished.
  - `base {a:2,b:1}` + 4 rallies to A → games 3–1.
  - `describeScoring` strings above.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: games scoring engine with golden point, advantage, star point and tie-break`.

### Task 2: Session model, events and commands for games scoring

**Files:** Modify `src/engine/types.ts`, `reduce.ts`, `commands.ts`, `schedule/index.ts` (estimates), `recap.ts`, `format.ts`; Test `src/engine/__tests__/games-commands.test.ts`

**Interfaces — Produces:**
```ts
// types.ts additions
type Mode = 'SOCIAL' | 'TOURNAMENT'
Session { …; mode?: Mode; scoring?: Scoring; mixed?: boolean }
Match { …; rallies?: Team[]; base?: { a: number; b: number } }
Player { …; gender?: 'M' | 'F' }
SessionEvent += { type: 'PointWon'; matchId; team: Team } | { type: 'PointUndone'; matchId }
// helpers (engine/scoring.ts)
function scoringOf(session: Session): Scoring
function isFinished(m: Match, session: Session): boolean
// commands
NewSessionInput += { mode?: Mode; scoring?: Scoring; mixed?: boolean }   // POINTS scoring keeps pointsPerMatch in sync
cmd.point(s, matchId, team, now): SessionEvent[]      // [] when finished; MatchStarted first if UPCOMING
cmd.undoPoint(s, matchId, now): SessionEvent[]        // [] when no rallies
cmd.bump(…)  // games mode: +1 → point, −1 → undoPoint
cmd.setScore(…)  // games mode: validates against the length rule; ScoreSet → base = typed games, rallies = []
estMatchMinutes(scoring: Scoring): number           // replaces estMatchMinutes(points); defaultPlannedRounds(active, hours, scoring)
```
Reducer: PointWon/PointUndone/ScoreSet in games mode recompute `scoreA/scoreB` from `tally(rallies, scoring, base)`.

- [ ] **Step 1: Write failing tests**:
  - createSession TOURNAMENT with FIP_SET → `scoringOf` is SET 6 STAR; describe line in recap = "Americano · One set, tie-break at 6–6, Star Point".
  - point ×4 to A → match LIVE, scoreA 1 (games).
  - RF1: undo right after the game-winning point → games 0–0, point "40"–"0".
  - RF2: setScore 3–2 (TOTAL 6) then point ×4 to B → games 3–3, finished true.
  - point on a finished match → `[]`.
  - setScore above the rule (TOTAL 4 with 3–2) → CommandError.
  - Old session (SessionCreated without scoring, pointsPerMatch 24) → `scoringOf` POINTS 24 and bump works as before (RF5).
  - Booked hours: createSession with 2.5 → CommandError "Booked hours must be a whole number".
  - Balanced format with POINTS 24 respects the target (bump past 24 → `[]`).
  - estMatchMinutes: POINTS 24 ≈ 11.08; TOTAL 4 = 20; SET = 50.
  - Recap uses "games" instead of "pts" in games mode.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. Update the existing test "casual has no target" to the new rule. **Step 4:** PASS (whole suite). **Step 5:** Commit.

### Task 3: Mixed pairs in the engine

**Files:** Modify `schedule/cost.ts`, `schedule/generateRound.ts`, `schedule/index.ts`, `sitout.ts`, `leaderboard.ts`, `commands.ts`; Test `src/engine/__tests__/mixed.test.ts`

**Interfaces — Produces:**
```ts
CostWeights += { mixed: number }   // 50 when session.mixed, else 0
pickResters(…, players, mixed?: boolean)   // seats men/women as evenly as possible
function mixedGroups(menRanked: ID[], womenRanked: ID[], courts: number): Court[]  // Mexicano: (M1+W2) vs (M2+W1)
computeStandings(state, opts?: { gender?: 'M' | 'F' }): StandingRow[]   // filtered + re-ranked
function genderBalance(state): { men: number; women: number; unset: string[] }   // for lobby warning
cmd.startSession: mixed and any active player without gender → CommandError "Set M or F for …"
```
- [ ] **Step 1: Write failing tests**:
  - 4 M + 4 F, 2 courts, 7 Americano rounds: every team is 1 M + 1 F.
  - RF4: 5 M + 3 F, 2 courts: every round seats 8; at most one same-gender team per round; never a W+W team while a man rests… (men can't rest when only 3 women: assert no team of 2 women).
  - 6 M + 6 F, 2 courts: each round seats 4 M + 4 F.
  - Mixed Mexicano round 2: court 1 holds top-2 men and top-2 women; teams are (M1+W2) vs (M2+W1).
  - Sit-out in mixed: suggested candidate is same gender when one is resting.
  - `computeStandings(state, { gender: 'F' })` returns only women, ranks 1..n.
  - startSession with a gender missing → CommandError naming the player.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit.

### Task 4: Mode picker and settings UI

**Files:** Modify `features/lobby/NewSessionScreen.tsx`, `SessionSettings.tsx`, `LobbyScreen.tsx`, `PlayerRow.tsx`, `engine/format.ts` (label Balanced)
- [ ] New session opens on two large choices: **Casual** ("Points or a few quick games, golden point") and **Tournament** ("FIP set to 6, tie-break, Star Point").
- [ ] Settings: format (Americano / Mexicano / Balanced); Casual → Scoring segmented Points | Games; Points chips as before; Games → presets "Total 4 games", "Race to 4", Custom (length Total/Race + games stepper 1–9 (Total up to 12) + At 40–40 Golden/Advantage); Tournament → fixed "One set to 6, tie-break at 6–6", At 40–40 Star Point/Golden/Advantage. Mixed pairs switch. Booked hours stepper 1–6 step 1.
- [ ] Lobby: when mixed, add-player form and rows show M/F choice; warning line when men ≠ women or genders missing.
- [ ] Verify with Playwright at 390×844. Commit.

### Task 5: Court card, standings and share for games scoring

**Files:** Modify `features/court/CourtCard.tsx`, `features/standings/StandingsScreen.tsx`, `features/settle/StoryCard.tsx`, `features/settle/SettleScreen.tsx`
- [ ] Games mode card: games large; live point under each team ("40", "AD"); label chip ("Deuce 2", "Star Point", "Tie-break"); **+ point** buttons; **Undo point** replaces −1; Finish when finished; Finish early otherwise; Type the score edits games.
- [ ] Standings: column header "Games" vs "Pts"; mixed sessions get All / Men / Women filter.
- [ ] Story card: "games" unit in games mode.
- [ ] Playwright: a Tournament session to 6–6, tie-break, Star Point labels, standings; a Mixed session. Commit.

### Task 6: Build, review, deliver
- [ ] `npm test`, `npm run build`, `npm run build:artifact`; smoke runs; README section for modes; final reviewer; fix pass; republish artifact; new zip.
