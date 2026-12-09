# CourtSync MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local-first padel session PWA: lobby → live courts with sit-outs → standings → equal bill split, WhatsApp recap and Story card.

**Architecture:** A framework-free, event-sourced engine in `src/engine` (events → `SessionState` via a pure reducer; "commands" turn user intents into events, computing anything random or derived at that moment and storing it in the event). React screens read derived state from a Zustand store that holds each session's event log and persists it to IndexedDB.

**Tech Stack:** React 18, TypeScript (strict), Vite, Zustand, Tailwind CSS 3, Vitest, idb-keyval, html-to-image, lucide-react, @fontsource/barlow + @fontsource/barlow-condensed, vite-plugin-pwa, vite-plugin-singlefile.

**Spec:** `docs/superpowers/specs/2026-12-04-courtsync-design.md`

## Global Constraints

- Never store derived numbers (points, ranks, rests, amounts). Everything is computed from events.
- A COMPLETED match is never changed by any later event except `MatchReopened`/`ScoreSet` on that same match.
- Engine code (`src/engine/**`) imports nothing from React, Zustand, DOM or browser APIs.
- All randomness goes through `createRng(seed)` (mulberry32) and its results are stored inside events.
- Rest credit = total points scored in a **complete** round ÷ number of player-seats in that round (24-pt fixed → 12). Not a match: never changes P, W/D/L, PD.
- Standings order: Pts → W → PD → points for → name.
- Bill: (pricePerCourt × courtsCount + Σ extras) ÷ payers, each share rounded **up** to `roundTo` (default 1000); payers = players active at any point, minus `excludedPlayerIds`; never-activated reserves excluded.
- Pairing cost weights: partner repeat 10, opponent repeat 3, side conflict 4 (both strict LEFT or both strict RIGHT), skill imbalance 2 × |tier sum A − tier sum B| (tiers 1–4). Casual: skill weight ×5 (=10).
- Rounds are synchronised: round N+1 may start only when every match of round N is COMPLETED.
- Default plannedRounds = `min(activeCount − 1, floor(bookedHours × 60 ÷ (pointsPerMatch × 0.42 + 1)))`, minimum 1.
- Touch targets ≥ 48px; primary actions ≥ 56px; score +1 buttons ≥ 72px.
- Colours: bg `#0E0F11`, surface `#17191C` / `#1F2226`, text `#F4F5F2`, volt `#D4FF3A`, court green `#22C55E`, amber `#F59E0B`, red `#EF4444`. Fonts Barlow Condensed 700/800 (display) + Barlow 400/500/600 (body), bundled.
- UI copy English; money formatted `Rp40.000` (id-ID grouping).
- Player names: trimmed, 1–24 chars, unique case-insensitively within a session.

## Review Focus

1. **Rapid +1 taps at the target** (e.g. 23–0 then two quick taps on either team): score never exceeds `pointsPerMatch` total; the second tap is a no-op.
2. **Undo right after a sit-out or a regeneration**: state returns exactly to before (payback swap undone, regenerated rounds restored).
3. **Two sit-outs in the same round**: a fill-in already pulled into a match is no longer offered as a candidate.
4. **Drop below 4 active players** via "Left the session": regeneration is refused with a clear message instead of producing empty/invalid rounds.
5. **Reload or a corrupted stored session**: sessions restore after reload; a session whose events fail to reduce is listed as "Couldn't load" and doesn't crash the app.

Each is pinned by a test in the owning task (marked **RF1–RF5**).

---

### Task 1: Project scaffold, engine types, RNG, reducer core

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `tailwind.config.ts`, `postcss.config.js`, `index.html`, `src/main.tsx`, `src/index.css`
- Create: `src/engine/types.ts`, `src/engine/rng.ts`, `src/engine/reduce.ts`, `src/engine/selectors.ts`
- Test: `src/engine/__tests__/reduce.test.ts`

**Interfaces — Produces:**
```ts
// types.ts
type ID = string
type Format = 'AMERICANO' | 'MEXICANO' | 'CASUAL'
type SkillTier = 'BEGINNER' | 'LOWER_INT' | 'INT' | 'UPPER'      // tier value 1..4
type Side = 'LEFT' | 'RIGHT' | 'BOTH'
type PlayerStatus = 'ACTIVE' | 'RESERVE' | 'LEFT'
type MatchStatus = 'UPCOMING' | 'LIVE' | 'COMPLETED'
interface Session { id; title; format; pointsPerMatch: number; courtsCount: number; bookedHours: number;
  plannedRounds: number; status: 'SETUP' | 'ACTIVE' | 'FINISHED'; createdAt: number; seed: number }
interface Player { id; name; skillTier; preferredSide: Side; status: PlayerStatus; joinedRound?: number; leftRound?: number; isHost?: boolean }
interface Match { id; roundNumber; courtNumber; teamA: [ID, ID]; teamB: [ID, ID]; scoreA; scoreB; status: MatchStatus; isPayback?: boolean }
interface ExpenseConfig { pricePerCourt: number; extraItems: { label: string; amount: number }[]; excludedPlayerIds: ID[]; roundTo: number }
interface HostPayment { name: string; bankLines: string; qrisImage?: string }
interface SitOutRecord { matchId: ID; round: number; outId: ID; inId: ID; paybackMatchId?: ID }
interface SessionState { session: Session; players: Record<ID, Player>; playerOrder: ID[];
  matches: Record<ID, Match>; matchOrder: ID[]; sitOuts: SitOutRecord[]; expenses: ExpenseConfig; hostPayment: HostPayment }
type SessionEvent = { at: number } & (
  | { type: 'SessionCreated'; session: Session }
  | { type: 'SessionUpdated'; patch: Partial<Pick<Session,'title'|'format'|'pointsPerMatch'|'courtsCount'|'bookedHours'|'plannedRounds'>> }
  | { type: 'PlayerAdded'; player: Player } | { type: 'PlayerUpdated'; playerId: ID; patch: Partial<Player> } | { type: 'PlayerRemoved'; playerId: ID }
  | { type: 'SessionStarted' }
  | { type: 'RoundsGenerated'; matches: Match[]; replaceFromRound?: number }
  | { type: 'MatchStarted'; matchId: ID } | { type: 'ScoreSet'; matchId: ID; scoreA: number; scoreB: number }
  | { type: 'MatchCompleted'; matchId: ID } | { type: 'MatchReopened'; matchId: ID }
  | { type: 'PlayerSatOut'; matchId: ID; outId: ID; inId: ID; paybackMatchId?: ID }
  | { type: 'PlayerLeft'; playerId: ID; atRound: number; matches: Match[] }
  | { type: 'PlayerJoined'; playerId: ID; atRound: number; matches: Match[] }
  | { type: 'ExpensesSet'; expenses: ExpenseConfig } | { type: 'HostPaymentSet'; hostPayment: HostPayment }
  | { type: 'SessionFinished' })
// rng.ts
function createRng(seed: number): { next(): number /*[0,1)*/; int(maxExclusive: number): number; shuffle<T>(a: readonly T[]): T[] }
// reduce.ts
function applyEvent(state: SessionState | null, e: SessionEvent): SessionState
function reduceEvents(events: SessionEvent[]): SessionState        // throws on first event ≠ SessionCreated
// selectors.ts
interface Round { number: number; matches: Match[]; resting: ID[]; complete: boolean }
function tierValue(t: SkillTier): 1 | 2 | 3 | 4
function activeInRound(state: SessionState, round: number): ID[]   // joinedRound ?? 1 <= round < leftRound ?? ∞, status !== 'RESERVE'
function rounds(state: SessionState): Round[]                      // sorted by number, matches by court
function currentRoundNumber(state: SessionState): number | null    // lowest round with a non-COMPLETED match
```

- [ ] **Step 1:** `npm create vite@latest . -- --template react-ts`, then install the stack above (dev: vitest, tailwindcss@3, postcss, autoprefixer, vite-plugin-pwa, vite-plugin-singlefile). Add scripts `test: vitest run`, `build`, `build:artifact: vite build --mode artifact`. `git init`.
- [ ] **Step 2: Write failing tests** in `reduce.test.ts`:
  - `reduceEvents` of SessionCreated + 2×PlayerAdded → `playerOrder.length === 2`, `session.status === 'SETUP'`.
  - `RoundsGenerated` with `replaceFromRound: 3` removes UPCOMING matches with `roundNumber >= 3` and keeps COMPLETED/LIVE ones, then adds the new ones.
  - `PlayerSatOut` swaps `outId`→`inId` in the match; with `paybackMatchId`, swaps `inId`→`outId` in that match; a RESERVE `inId` becomes ACTIVE with `joinedRound` = the match's round.
  - `ScoreSet` on a COMPLETED match throws (must reopen first).
  - `rounds()` reports `resting` = activeInRound minus players in that round's matches; `complete` only when all its matches are COMPLETED.
  - `createRng(42)` produces the same 5 numbers twice.
- [ ] **Step 3:** Run `npx vitest run src/engine/__tests__/reduce.test.ts` → FAIL.
- [ ] **Step 4:** Implement types, `createRng` (mulberry32), `applyEvent` (immutable updates; unknown match/player ids throw), selectors.
- [ ] **Step 5:** Run tests → PASS. Configure Tailwind with the constraint colours as `theme.extend.colors` (`ink`, `surface`, `surface2`, `chalk`, `volt`, `court`, `amber`, `danger`) and fonts `display`/`body`; import fontsource in `main.tsx`.
- [ ] **Step 6:** Commit `feat: scaffold and event-sourced engine core`.

### Task 2: Pairing cost and single-round generator

**Files:**
- Create: `src/engine/schedule/history.ts`, `src/engine/schedule/cost.ts`, `src/engine/schedule/generateRound.ts`
- Test: `src/engine/__tests__/generateRound.test.ts`

**Interfaces:**
- Consumes: Task 1 types, `createRng`.
- Produces:
```ts
interface History { partners: Map<string, number>; opponents: Map<string, number>; // key = sorted "a|b"
  played: Record<ID, number>; rests: Record<ID, number>; lastRestRound: Record<ID, number> }
function buildHistory(state: SessionState, beforeRound: number): History   // counts COMPLETED + UPCOMING/LIVE matches of rounds < beforeRound; rests per activeInRound
interface CostWeights { partner: number; opponent: number; side: number; skill: number }
const DEFAULT_WEIGHTS: CostWeights = { partner: 10, opponent: 3, side: 4, skill: 2 }
type Court = { teamA: [ID, ID]; teamB: [ID, ID] }
function courtCost(c: Court, players: Record<ID, Player>, h: History, w: CostWeights): number
function pickResters(active: ID[], seats: number, h: History, round: number, rng: Rng): ID[]
  // fewest rests → not rested in round-1 → rng order
function generateRound(args: { round: number; active: ID[]; courtsCount: number; players: Record<ID, Player>;
  history: History; rng: Rng; weights?: CostWeights }): { courts: Court[]; resting: ID[] }
  // courts in play = min(courtsCount, floor(active/4)); local search ~500 iterations swapping two seats
```

- [ ] **Step 1: Write failing tests:**
  - `courtCost`: a court where team A is two strict-LEFT players costs exactly `4` more than the same court with team A = one LEFT + one RIGHT (all else equal).
  - 9 players, 2 courts → 8 seated, 1 resting, no player appears twice.
  - Rest fairness: generating 9 consecutive rounds for 9 players (feeding history forward) → every player rests exactly once.
  - 8 players, 7 rounds, Americano weights → total partner repeats across all rounds ≤ 2 (each pair partners at most once ideally).
  - Side soft constraint: 4 players, 2 strict LEFT (L1, L2) + 2 strict RIGHT, empty history, equal tiers → L1 and L2 are never partners.
  - Same seed + same inputs → identical output.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Local search: start from rng shuffle of seated players into courts, try random swaps of two seats (any courts/teams), accept if total cost ≤ current (ties accepted to escape plateaus, but stop after 500 iterations).
- [ ] **Step 4:** Run → PASS. **Step 5:** Commit `feat: pairing cost and round generator`.

### Task 3: Leaderboard with rest credit

**Files:**
- Create: `src/engine/leaderboard.ts`
- Test: `src/engine/__tests__/leaderboard.test.ts`

**Interfaces — Produces:**
```ts
interface StandingRow { playerId: ID; name: string; rank: number; points: number; restCredit: number;
  played: number; won: number; drawn: number; lost: number; pointsFor: number; pointsAgainst: number;
  diff: number; rests: number; pending: number; joinedRound?: number; leftRound?: number; status: PlayerStatus }
function roundRestCredit(round: Round): number | null   // null unless complete; Σ(scoreA+scoreB) / (4 × matches)
function computeStandings(state: SessionState): StandingRow[]   // excludes never-activated reserves
```

- [ ] **Step 1: Write failing tests:**
  - 5 players, 1 court, round 1 = 15–9, resting E → E: points 12, restCredit 12, played 0, W/D/L 0, diff 0, rests 1.
  - Round incomplete (one of two courts LIVE) → no rest credit yet for that round's resters.
  - Timed early finish 10–8 in a single-court round → rest credit 9.
  - Draw 12–12 counts `drawn` for all four.
  - Order: equal points, more wins ranks higher; equal wins, better diff ranks higher; full tie shares rank.
  - Player with `joinedRound: 3` gets no credit for rounds 1–2; `leftRound: 4` none from round 4 on.
  - `pending` = own team's current score in a LIVE match.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: standings with round-average rest credit`.

### Task 4: Format schedulers and session commands

**Files:**
- Create: `src/engine/schedule/index.ts`, `src/engine/commands.ts`
- Test: `src/engine/__tests__/schedule.test.ts`, `src/engine/__tests__/commands.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3 (`computeStandings` from Task 3 ranks Mexicano).
- Produces:
```ts
function defaultPlannedRounds(activeCount: number, bookedHours: number, pointsPerMatch: number): number
function generateUpcoming(state: SessionState, fromRound: number, idf: IdFactory): Match[]
  // AMERICANO: rounds fromRound..plannedRounds; MEXICANO and CASUAL: just fromRound
type IdFactory = () => ID
// commands.ts — every command returns SessionEvent[] (empty = no-op) or throws CommandError(message)
class CommandError extends Error {}
const cmd: {
  createSession(input: { title: string; format: Format; pointsPerMatch: number; courtsCount: number; bookedHours: number }, now: number, idf: IdFactory, seed: number): SessionEvent[]
  addPlayer(s, input: { name: string; skillTier: SkillTier; preferredSide: Side; status: 'ACTIVE' | 'RESERVE'; isHost?: boolean }, now, idf): SessionEvent[]
  updatePlayer(s, playerId, patch, now): SessionEvent[]
  removePlayer(s, playerId, now): SessionEvent[]              // SETUP only
  startSession(s, now, idf): SessionEvent[]                   // SessionStarted + RoundsGenerated(round 1..)
  nextRound(s, now, idf): SessionEvent[]                      // MEXICANO/CASUAL after current round complete
  setScore(s, matchId, scoreA, scoreB, now): SessionEvent[]   // implies MatchStarted if UPCOMING
  bump(s, matchId, team: 'A' | 'B', delta: 1 | -1, now): SessionEvent[]
  completeMatch(s, matchId, now): SessionEvent[]
  reopenMatch(s, matchId, now): SessionEvent[]
  // sitOut / leave / join / expenses: Tasks 5–7
}
```

- [ ] **Step 1: Write failing tests:**
  - `defaultPlannedRounds(8, 2, 24) === 7`; `(12, 2, 24) === 10`; `(4, 1, 24) === 3`; never < 1.
  - Americano `startSession` with 8 players → `plannedRounds` rounds, 2 courts each, all 8 seated every round.
  - Mexicano: after round 1 completes with known scores, `nextRound` puts the top-4 by standings on court 1, paired 1&4 vs 2&3; if 1&4 are both strict LEFT and 1&3 vs 2&4 has no side conflict, uses 1&3 vs 2&4.
  - Mexicano round 1: strongest four by tier on court 1.
  - `nextRound` throws CommandError `"Finish round N first"` while the current round has unfinished matches.
  - `addPlayer` rejects empty / >24 chars / duplicate name (case-insensitive) with CommandError.
  - `startSession` with 3 active → CommandError `"Need at least 4 active players"`.
  - **RF1:** `bump` at 23–0 on a 24-pt match then `bump` A again → second returns `[]`; `bump` past target on B also `[]`.
  - `bump` −1 at 0 → `[]`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. Casual uses `{ ...DEFAULT_WEIGHTS, skill: 10 }`. Mexicano ranks by `computeStandings`.
- [ ] **Step 4:** Run → PASS. **Step 5:** Commit `feat: format schedulers and session commands`.

### Task 5: Sit-out candidates, payback and command

**Files:**
- Create: `src/engine/sitout.ts`; Modify: `src/engine/commands.ts` (add `sitOut`)
- Test: `src/engine/__tests__/sitout.test.ts`

**Interfaces:**
- Consumes: `rounds`, `computeStandings`, `applyEvent`.
- Produces:
```ts
interface Candidate { playerId: ID; name: string; kind: 'RESTING' | 'RESERVE'; played: number; rests: number; rank: number | null; suggested: boolean }
function sitOutCandidates(state: SessionState, matchId: ID, outId: ID): Candidate[]
  // RESTING first: AMERICANO/CASUAL by played asc → rests desc → name; MEXICANO by |rank − outRank| asc → played asc.
  // then RESERVE (never-activated) by name. Exactly one suggested (first) when list non-empty.
function findPayback(state: SessionState, afterRound: number, outId: ID, inId: ID): ID | undefined
  // earliest UPCOMING match in a later round where inId plays and outId is resting in that round
cmd.sitOut(s, matchId, outId, inId, now): SessionEvent[]   // match must be UPCOMING or LIVE; outId must be in it;
  // inId must be a candidate; paybackMatchId only for AMERICANO and RESTING candidates
```

- [ ] **Step 1: Write failing tests:**
  - 9 players Americano: B sits out round 2; candidates = round-2 resters only; suggested = fewest played.
  - After sit-out, B is in round 2's `resting`; the fill-in plays; in the payback match B replaced the fill-in; final `played` counts over all rounds equal what they'd have been without the sit-out (Σ played per player unchanged for both).
  - No later round has inId playing while outId rests → no `paybackMatchId`.
  - Mexicano: suggested = resting player closest in rank to B.
  - 8 players, 2 courts → `sitOutCandidates` returns only reserves (or `[]` with none).
  - **RF3:** two sit-outs in the same round: the first fill-in is not offered for the second.
  - Sit-out on a COMPLETED match → CommandError.
  - Standings after a sit-out in a complete round: B has rest credit for that round, fill-in has the match points.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: sit-out with fair fill-in and payback`.

### Task 6: Leave and join mid-session

**Files:** Modify `src/engine/commands.ts` (add `leave`, `join`); Test `src/engine/__tests__/leavejoin.test.ts`

**Interfaces — Produces:**
```ts
cmd.leave(s, playerId, now, idf): SessionEvent[]   // PlayerLeft{atRound = currentRoundNumber, matches = regenerated UPCOMING from atRound}
cmd.join(s, playerId, now, idf): SessionEvent[]    // PlayerJoined{atRound = first round with no started match, matches = regenerated}
```
Regeneration: drop UPCOMING matches in rounds ≥ atRound whose round has no LIVE/COMPLETED match; for AMERICANO regenerate those same round numbers; MEXICANO/CASUAL regenerate only the first of them. Reducer applies as `replaceFromRound`.

- [ ] **Step 1: Write failing tests:**
  - Leave in round 3 of 7 (8 → 7 players): rounds 1–2 COMPLETED matches deep-equal before/after; rounds 3–7 contain no leaver; round count stays 7.
  - Leave while in a LIVE match → CommandError `"Finish or sit out <name>'s live match first"`.
  - **RF4:** 4 active players, one leaves → CommandError `"Need at least 4 active players to keep playing"` and no events.
  - Join a reserve at round 4 → appears in regenerated rounds, `joinedRound` 4, no credit for rounds 1–3.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: leave and join with schedule regeneration`.

### Task 7: Bill and WhatsApp recap

**Files:** Create `src/engine/billing.ts`, `src/engine/recap.ts`, `src/engine/format.ts`; Modify `commands.ts` (`setExpenses`, `setHostPayment`, `finish`); Test `src/engine/__tests__/billing.test.ts`, `recap.test.ts`

**Interfaces — Produces:**
```ts
function formatRp(n: number): string                 // 40000 → "Rp40.000"
interface Bill { courtTotal: number; extrasTotal: number; total: number; perPerson: number; surplus: number;
  payers: { playerId: ID; name: string; amount: number; isHost: boolean }[]; excluded: ID[] }
function computeBill(state: SessionState): Bill
function buildRecap(state: SessionState, date: Date): string
```

- [ ] **Step 1: Write failing tests:**
  - 1 court, Rp200.000, 5 players → perPerson 40000, surplus 0.
  - 6 players → perPerson 34000, surplus 4000.
  - 2 courts × 200000 + extras [balls 120000] / 8 → total 520000, perPerson 65000.
  - Excluded player and never-activated reserve not in `payers`; a player who left early is.
  - `pricePerCourt` 0 → perPerson 0, no division errors; 0 payers → perPerson 0.
  - `buildRecap` snapshot for a fixed 8-player session: header line `🎾 CourtSync · <title>`, format line, leaderboard lines `1. Rina    186 pts · 5-1 · +34` (rest credit included in pts), bill line `💸 Bill · Rp400.000 (2 courts × Rp200.000)`, `Rp50.000 / person · 8 players`, pay-to block from host payment, `QRIS in the group 👆` only when a QRIS image exists.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: equal bill split and WhatsApp recap`.

### Task 8: Store, persistence, undo, app shell

**Files:**
- Create: `src/store/sessions.ts`, `src/store/persist.ts`, `src/app/router.ts`, `src/app/App.tsx`, `src/ui/{Button,Sheet,Stepper,Segmented,Chip,Toast,TabBar}.tsx`, `src/features/history/HistoryScreen.tsx`
- Test: `src/store/__tests__/sessions.test.ts`

**Interfaces — Produces:**
```ts
interface StoredSession { id: ID; events: SessionEvent[] }
interface SessionsStore {
  sessions: Record<ID, StoredSession>; broken: ID[]; loaded: boolean
  load(): Promise<void>                                   // from idb-keyval key "courtsync:v1"
  dispatch(id: ID, events: SessionEvent[]): void          // append; ScoreSet coalescing: if last event is ScoreSet on same match within 3000 ms → replace it
  create(events: SessionEvent[]): ID
  undo(id: ID): SessionEvent | null                       // pops last; refuses when only SessionCreated remains
  remove(id: ID): void
}
function useSession(id: ID): SessionState | null          // memoised reduceEvents
function run(id: ID, f: (s: SessionState) => SessionEvent[]): string | null   // returns CommandError message or null
// router.ts — hash routes: '#/' | '#/s/:id' (lobby when SETUP, else court) | '#/s/:id/standings' | '#/s/:id/settle'
function useRoute(): { name: 'home' | 'session' | 'standings' | 'settle'; id?: ID }; function go(path: string): void
```

- [ ] **Step 1: Write failing tests** (Vitest with `fake-indexeddb/auto`):
  - Three ScoreSet bumps on one match within 3 s → one event in the log; one at +4 s → two events.
  - **RF2:** after `sitOut` then `undo` → `reduceEvents` deep-equals the state before the sit-out; same for `leave` + `undo`.
  - **RF5:** stored data with a session whose events throw in `reduceEvents` → `load()` resolves, that id is in `broken`, other sessions load.
  - Persist then a fresh store `load()` → same sessions.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. Saves are debounced 300 ms and flushed on `visibilitychange` hidden.
- [ ] **Step 4:** PASS. Build `App.tsx` with routing and `HistoryScreen` (list: title, date, format, status; "New session" button; broken sessions show "Couldn't load" + delete). **Step 5:** Commit `feat: persisted session store with undo`.

### Task 9: Lobby screen

**Files:** Create `src/features/lobby/{LobbyScreen,PlayerRow,AddPlayerForm,NewSessionForm}.tsx`

**Interfaces — Consumes:** `cmd.createSession/addPlayer/updatePlayer/removePlayer/startSession`, `defaultPlannedRounds`, `run`.

- [ ] **Step 1:** New session form: title (default "Padel <weekday>"), format segmented (Americano / Mexicano / Casual with one-line explanations), points chips 16/21/24/32/Custom, courts stepper 1–6, booked hours stepper 0.5–6 step 0.5.
- [ ] **Step 2:** Lobby: player list rows (name, tier segmented B/LI/I/U, side L/R/Both, Active/Reserve toggle, host star, remove). Add-player input with Enter to add and keep focus (fast entry of 8 names). Inline error text from CommandError.
- [ ] **Step 3:** Planned rounds row: default from `defaultPlannedRounds`, stepper override, "≈ finishes 21:40" estimate (Americano only). Start button sticky at bottom, disabled with reason when < 4 active.
- [ ] **Step 4:** Verify in browser at 390×844: add 9 players, start Americano, lands on Court. Commit `feat: lobby`.

### Task 10: Court screen, player sheet, sit-out sheet

**Files:** Create `src/features/court/{CourtScreen,CourtCard,ScorePad,PlayerSheet,SitOutSheet,RoundHeader}.tsx`

**Interfaces — Consumes:** `rounds`, `currentRoundNumber`, `cmd.bump/setScore/completeMatch/reopenMatch/nextRound/sitOut/leave/join`, `sitOutCandidates`.

- [ ] **Step 1:** RoundHeader: "Round 3 of 7", resting names, Undo button (confirm sheet naming the last action, e.g. "Undo: Budi sat out, Dewi in").
- [ ] **Step 2:** CourtCard: court label, two team rows with player chips, giant score (display font, volt when LIVE), +1 buttons ≥ 72px, small −1, tap score to type it, "Finish match" when total reached, "Finish early" in overflow with confirm, "payback" tag when `isPayback`, "Waiting for court N" state when done before others.
- [ ] **Step 3:** PlayerSheet from a chip: Sit out this match · Left the session · View stats. SitOutSheet: candidate rows with `played · rests · #rank`, suggested preselected, reserves section, empty state copy from spec §9 with "Hold this court" (closes sheet, card shows amber "Waiting for <name>" badge stored in component state only).
- [ ] **Step 4:** Next-round CTA when round complete (Mexicano/Casual) and "Up next" peek of the next round (Americano). Bottom TabBar Court · Standings · Settle.
- [ ] **Step 5:** Verify in browser: play a round, sit someone out, see payback tag later, undo works. Commit `feat: court screen with sit-out`.

### Task 11: Standings screen

**Files:** Create `src/features/standings/{StandingsScreen,PlayerDetail}.tsx`

- [ ] **Step 1:** Table: rank, name, Pts (with `(+24)` rest credit in muted text), P, W-D-L, PD (signed, green/red), rests; "+x pending" for LIVE; "joined R4"/"left R6" tags; top-3 rank badges.
- [ ] **Step 2:** Row tap → PlayerDetail sheet listing their matches (round, partner, opponents, score, W/L) and rests with credit.
- [ ] **Step 3:** Verify against Task 3 numbers in a seeded session. Commit `feat: standings`.

### Task 12: Settle screen and Story card

**Files:** Create `src/features/settle/{SettleScreen,ExpensesForm,HostPaymentForm,StoryCard,storyExport.ts}.tsx`

**Interfaces — Consumes:** `computeBill`, `buildRecap`, `cmd.setExpenses/setHostPayment/finish`.

- [ ] **Step 1:** ExpensesForm: price per court (Rp input with live grouping), "+ Add other cost" collapsed list, payer checklist (untick to exclude), shows total, per person, surplus line `Host collects +Rp4.000 extra`.
- [ ] **Step 2:** HostPaymentForm: name, bank/e-wallet lines textarea, QRIS image picker (downscale to max 800px JPEG q0.8, ≤ 300 KB) stored as data URL.
- [ ] **Step 3:** Buttons: Copy WhatsApp recap (`navigator.clipboard.writeText`, toast "Copied"), Open in WhatsApp (`https://wa.me/?text=` + encoded), Share QRIS (`navigator.share({ files })` → fallback download).
- [ ] **Step 4:** StoryCard 1080×1920 rendered off-screen, scaled preview: title, date, format, podium top 3 with points, closest match ("Tightest: 13–11, Round 4"), total rallies, CourtSync wordmark; theme toggle volt / court. `storyExport.ts`: `exportStory(node: HTMLElement): Promise<Blob>` via `html-to-image` `toBlob` with `pixelRatio: 1`, after `document.fonts.ready`. Download + Share.
- [ ] **Step 5:** Finish session button (confirm). Verify: copy recap text matches Task 7 format; PNG is 1080×1920. Commit `feat: settle, recap and story card`.

### Task 13: PWA, artifact build, README, publish

**Files:** Modify `vite.config.ts`; Create `public/icons/*`, `README.md`

- [ ] **Step 1:** `vite-plugin-pwa` (registerType autoUpdate, manifest name "CourtSync", theme `#0E0F11`, icons 192/512/maskable) enabled for normal builds; `--mode artifact` disables PWA and enables `vite-plugin-singlefile`.
- [ ] **Step 2:** Run `npm test` → all pass; `npm run build` and `npm run build:artifact` succeed; `dist-artifact/index.html` is one file with no external requests.
- [ ] **Step 3:** README: what it is, features, run/test/build, deploy (Vercel/Netlify), architecture diagram of events → reducer → screens, the sit-out and rest-credit rules.
- [ ] **Step 4:** Publish the single-file build as an artifact; zip the repo (without node_modules/dist) and send it. Commit `chore: pwa, artifact build, readme`.
