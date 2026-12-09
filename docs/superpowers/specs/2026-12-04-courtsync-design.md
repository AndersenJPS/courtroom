# CourtSync — Design

Date: 2026-12-04 · Owner: Jo · Status: approved

## 1. Intent

CourtSync is a phone-first web app (PWA) the host holds court-side during a recreational padel session. It runs Americano / Mexicano / Casual rotations, takes live scores, keeps a fair leaderboard, and settles the bill at the end.

Why: it is a **portfolio piece that real groups can actually use**. So it has to look polished, work with bad court Wi-Fi, need no sign-up, and survive real-session chaos.

The headline feature is the **sit-out**: someone goes to the toilet, his court is ready, and nobody should wait. The host benches him for that match, a fair fill-in plays, he plays later, and the leaderboard stays fair by Americano rules.

## 2. Goals, non-goals, anti-goals

**Goals (MVP)**
- Run a full session on one phone, offline, from lobby to WhatsApp recap.
- One-tap sit-out with a fair fill-in and automatic payback.
- Leaderboard that follows common Americano convention (rest credit = round average).
- Proportional bill split + copy-paste WhatsApp recap + Instagram Story card.
- Engine (scheduling, leaderboard, billing) in framework-free TypeScript, unit-tested, reusable later from React Native.

**Non-goals (MVP)**
- Multi-device live sync (Supabase) — v2. The event log is designed so it can be added without a rewrite.
- Accounts, cloud history, public leaderboards.
- Tandem / shared slot (brief's Mode B) — phase 2, after MVP ships.
- Games & sets scoring (tennis-style). Rally points only.
- Translations. UI in English, money in IDR.

**Anti-goals (fails even if it "works")**
- A finished match ever changes because of something that happened later.
- The host has to wait or do arithmetic court-side.
- A player's rank moves just because he went to the toilet.
- Small tap targets / two-handed flows on the court screen.

## 3. Constraints

- Stack: **React 18 + TypeScript + Vite + Zustand + Tailwind CSS**. Chosen for portfolio range and overlap with Jo's React Native learning.
- Local-first: all state on the device (IndexedDB). Must work fully offline after first load.
- Installable PWA (vite-plugin-pwa).
- Runs well on a mid-range Android phone in sunlight: high contrast, large targets (min 48px, primary actions ≥ 56px).

## 4. Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | Vue 3 + Pinia, local-first | Fastest for Jo; adds little to portfolio range | Not chosen |
| B | Any framework + Supabase realtime from day one | One phone per court; needs auth, conflict handling and a live backend for the demo | Deferred to v2 |
| **C** | **React + Zustand, local-first, engine in plain TS** | Slower for Jo at first; shows React, engine reusable in React Native | **Chosen by Jo** |

## 5. Architecture

```
src/
  engine/            ← pure TypeScript, no React. Unit-tested with Vitest.
    types.ts         entities + events
    reduce.ts        events → SessionState
    schedule/        americano.ts, mexicano.ts, casual.ts, cost.ts (pairing cost)
    sitout.ts        candidate ranking + payback
    leaderboard.ts   standings incl. rest credit
    billing.ts       totals, weights, rounding
    recap.ts         WhatsApp text
    rng.ts           seeded RNG (mulberry32)
  store/             Zustand: event log per session, persisted to IndexedDB (idb-keyval)
  features/
    lobby/  court/  leaderboard/  settle/  history/
  ui/                shared components (Stepper, Sheet, Button, PlayerChip…)
```

**Event-sourced.** Each session is `{ id, events: Event[] }`. `SessionState = events.reduce(apply, empty)`. Screens only read derived state. Nothing like `totalPoints` is ever stored.

**Determinism.** Anything random (schedules, tie-breaks) is decided **when the event is created** and the result is stored inside the event (e.g. `RoundsGenerated` carries the full matches). Replaying the log always gives the same state. This also makes future sync trivial (append-only log).

**Undo.** "Undo last action" pops the last event (with a confirm showing what it was). Score taps are coalesced: consecutive score changes on the same match within 3 s become one event.

## 6. Data model

```ts
type Format = 'AMERICANO' | 'MEXICANO' | 'CASUAL'
type SkillTier = 'BEGINNER' | 'LOWER_INT' | 'INT' | 'UPPER'
type Side = 'LEFT' | 'RIGHT' | 'BOTH'

Session  { id, title, format, pointsPerMatch (16|21|24|32|custom), courtsCount,
           plannedRounds, status: 'SETUP'|'ACTIVE'|'FINISHED', createdAt, seed }
Player   { id, name, skillTier, preferredSide,
           status: 'ACTIVE'|'RESERVE'|'LEFT', joinedRound?: number, leftRound?: number }
Match    { id, roundNumber, courtNumber, teamA: [id,id], teamB: [id,id],
           scoreA, scoreB, status: 'UPCOMING'|'LIVE'|'COMPLETED' }
Round    (derived) { number, matches, resting: id[], complete: boolean }
ExpenseConfig { pricePerCourt, extraItems: {label, amount}[],
                excludedPlayerIds: string[], roundTo (default 1000) }
Session also has bookedHours (drives the planned-round estimate only)
HostPayment   { name, bankLines: string, qrisImage?: dataURL }
```

**Events**

| Event | Payload | Effect |
|---|---|---|
| SessionCreated | session fields | — |
| PlayerAdded / PlayerUpdated / PlayerRemoved | player | lobby only (Removed only before start) |
| SessionStarted | — | status ACTIVE |
| RoundsGenerated | `matches[]` (+ `replaceFromRound?`) | adds rounds; with `replaceFromRound`, drops UPCOMING matches from that round on first |
| MatchStarted | matchId | UPCOMING → LIVE |
| ScoreSet | matchId, scoreA, scoreB | sets score (coalesced taps) |
| MatchCompleted | matchId | LIVE → COMPLETED |
| MatchReopened | matchId | COMPLETED → LIVE (fix a wrong score; confirm dialog) |
| PlayerSatOut | matchId, outId, inId, payback?: {matchId, round} | seat swap now (+ planned swap later) |
| PlayerLeft | playerId, atRound, regenerated matches | permanent drop (Mode C) |
| PlayerJoined | playerId, atRound, regenerated matches | reserve/late arrival enters rotation |
| ExpensesSet / HostPaymentSet | config | settle screen |
| SessionFinished | — | status FINISHED |

## 7. Scoring a match

- Rally points. Each match is played to `pointsPerMatch` total (24 → scores sum to 24, e.g. 15–9, 12–12).
- Court card: big score per team, `+1` buttons (≥ 72px) per team, small `−1`, tap score to edit directly.
- `+1` is disabled once `scoreA + scoreB === pointsPerMatch`; the card then shows **Finish match**.
- **Finish early** is allowed (time ran out): host confirms, match completes with the current score.
- Casual format: no target; host finishes manually.
- First score tap on an UPCOMING match starts it (implicit MatchStarted).

## 8. Scheduling

Shared rules for every format:
- Courts in play per round = `min(courtsCount, floor(active / 4))`. The rest rest.
- **Who rests:** fewest rests so far → not rested last round → seeded random. Nobody rests twice before everyone has rested once (when possible).
- **Pairing cost** for a candidate round (lower is better):
  - partner repeat: 10 per previous time together
  - opponent repeat: 3 per previous meeting
  - side conflict: 4 when both partners are strict `LEFT` (or both strict `RIGHT`). `BOTH` never conflicts. **Soft**: only wins when an alternative of similar cost exists.
  - skill imbalance: 2 × |tier sum team A − tier sum team B| (tiers 1–4)
- Search: seeded random start + local search (swap two players across/within courts, keep if cost drops), ~500 iterations per round. Fast enough on phones for ≤ 24 players.

**Americano** — all `plannedRounds` generated at start (one `RoundsGenerated` event). Default `plannedRounds` = `min(active players − 1, floor(sessionMinutes ÷ estMatchMinutes))`, where `sessionMinutes` comes from the booked hours entered in the lobby (shared with expenses' `totalHours`) and `estMatchMinutes ≈ pointsPerMatch × 0.42 + 1` (24 pts ≈ 11 min). Host can override; the lobby shows the estimated finish time.

**Rounds are synchronised:** round N+1 starts when every match of round N is complete (standard in Americano apps; keeps rest credit and Mexicano ranking well-defined). A court that finishes early shows "Waiting for court 2".

**Mexicano** — round 1 seeded by skill tier (strongest four on court 1). Each next round is generated when the previous round completes ("Generate round N" button, also auto-offered): rank by current standings (incl. rest credit), take active non-resting players in rank order, groups of 4 → court 1 gets the top group. Within a group of ranks 1-2-3-4: **1&4 vs 2&3**; if that gives a side conflict and **1&3 vs 2&4** doesn't, use the latter.

**Casual** — like Americano's cost function but skill balance weighted higher (×5), generated one round at a time.

## 9. Sit-out (headline feature)

**Trigger.** On any UPCOMING or LIVE match card, tap a player chip → sheet → **Sit out this match**.

**Choose the fill-in.** Candidates = active players **resting this round**. Suggested order:
- Americano / Casual: fewest matches played → most rests so far → name.
- Mexicano: closest current rank to the benched player → fewest matches played.
The top suggestion is preselected; the host can pick anyone in the list. Each row shows `played · rests · rank` so the choice is visible.

If no one is resting (e.g. exactly 8 players on 2 courts): sheet says *"Nobody is resting this round. This court can start later — other courts keep playing."* → **Hold this court** (match stays UPCOMING, card shows "Waiting for Budi" badge). No event needed.

If the match is LIVE with a score already: allowed with a warning. The fill-in takes the seat **and the match**; the benched player is treated as having rested that round. (Rare: injury mid-match.)

**Payback.** So nobody ends with an extra or missing match:
- Pre-generated rounds (Americano): find the earliest later UPCOMING round where the **fill-in plays and the benched player rests**, and swap them there. Store it in the event (`payback`). Card in that round shows a small "payback" tag. If no such round exists, no payback; rest credit evens it out (below).
- Rounds generated on the fly (Mexicano, Casual, regenerated rounds): no explicit swap. The rest-fairness rule already picks the fill-in to rest sooner and the benched player to play, because their rest counts changed.

**Leaderboard effect.** A sit-out is exactly a rest for the benched player and exactly a match for the fill-in. No special case: section 10 rules apply.

## 10. Leaderboard (derived, never stored)

Per player, over COMPLETED matches:
- **Pts** = sum of own team's score + rest credits
- **P** played, **W / D / L**, **PD** = points for − points against (match points only)
- **Rests** count

**Rest credit** (chosen convention, as americano-padel.app): for each **complete round** in which a player was active but did not play (planned rest or sit-out), they get **that round's average** = total points scored in the round ÷ number of player-seats in it. With fixed 24-point matches this is 12. A rest is not a match: it never changes P, W/D/L or PD. Shown on the table as e.g. `186 (+24)`.

No rest credit for rounds before a player joined or after they left. Those rows show "joined R4" / "left R6".

**Order:** Pts → W → PD → points for → name. Ties after all that share a rank.

Leaderboard is live during play (counts COMPLETED matches only; LIVE matches show a faint "+x pending" on the row).

## 11. Players joining or leaving mid-session

- **Leave for good** (brief Mode C): player chip → **Left the session**. Confirm. COMPLETED matches stay. Any LIVE match with them: host must finish it or sit them out first. All UPCOMING rounds are regenerated for the remaining active players (Americano: same number of remaining rounds; Mexicano: only the next round).
- **Join late / activate a reserve:** Lobby or leaderboard → **Add to rotation**. UPCOMING rounds regenerate including them.
- Reserves listed in the lobby are not scheduled until activated. They're also offered at the bottom of the sit-out candidate list ("Reserve — not in rotation"); picking one activates them.

## 12. Bill split (simple, decided by Jo)

Keep it simple: **split the court price equally**. No per-round weighting.

- Input: **price per court** for the whole booking (e.g. Rp200.000) × number of courts.
- Optional, collapsed by default: **+ Add other cost** (balls, drinks) as label + amount lines, added to the total.
- Who pays: every player who was in the session (active at any point, incl. someone who left early). Reserves never brought into rotation are excluded. Host can untick anyone (e.g. a guest who's treated).
- Share = total ÷ number of payers, **rounded up** to Rp1,000 so the host is never short. Example: 1 court, Rp200.000, 5 players → Rp40.000 each. 6 players → Rp34.000 each, screen shows "Host collects +Rp4.000 extra".
- The host is a player like anyone else; their line is marked "(host)".

**Host payment:** name, free-text bank / e-wallet lines, optional QRIS image (stored locally as data URL, compressed to ≤ 300 KB).

## 13. WhatsApp recap

**Copy WhatsApp recap** writes plain text to the clipboard. **Open in WhatsApp** opens `https://wa.me/?text=…`. Format:

```
🎾 CourtSync · Saturday Padel
Americano · 24 pts · 2 courts · 7 rounds

🏆 Leaderboard
1. Rina    186 pts · 5-1 · +34
2. Budi    170 pts · 4-2 · +12
…

💸 Bill · Rp400.000 (2 courts × Rp200.000)
Rp50.000 / person · 8 players

Pay to: Jo — BCA 123456789 a.n. Jo
QRIS in the group 👆
```

QRIS can't go in text, so there's a **Share QRIS** button (Web Share API with the image file; falls back to download).

## 14. Instagram Story card

1080×1920 element rendered off-screen, exported with `html-to-image` (`toPng`, pixelRatio 1). Content: session title + date, format, podium (top 3), best match (biggest margin or closest finish), total rallies played, CourtSync wordmark. Two colour themes (volt / court-green). **Download** and **Share** (Web Share API with file).

## 15. Screens

Bottom tab bar on an active session: **Court · Standings · Settle**. Lobby is the pre-start state of the same session.

1. **Home / History** — list of sessions on this device, "New session".
2. **Lobby** — title, format segmented control, points chips (16/21/24/32/custom), courts stepper, planned rounds with duration estimate, player list (name, tier chips, side L/R/Both, Active/Reserve toggle), expenses (collapsible; can be filled later). **Start session** (needs ≥ 4 active).
3. **Court** — current round header ("Round 3 of 7 · Resting: Dewi, Sari"). One card per court: team A / team B rows with player chips, giant score, +1 buttons, Finish. Tap a chip → player sheet (Sit out · Left the session · View stats). Upcoming round peek below. Undo button in header.
4. **Standings** — table described in §10, tap a row for that player's match list.
5. **Settle** — expenses form, split mode, per-player amounts, host payment, **Copy WhatsApp recap**, **Open in WhatsApp**, **Story card** preview + download/share, **Finish session**.

## 16. Visual direction

Dark sports editorial. Background charcoal `#0E0F11`, surfaces `#17191C` / `#1F2226`, text `#F4F5F2`, volt accent `#D4FF3A` for primary actions and the live score, court green `#22C55E` for wins / completed, amber for "waiting", red only for destructive actions. Display type: a condensed sport face (Barlow Condensed 700/800) for scores, round numbers and headers; body: Barlow. Bundled locally (fontsource), no network fonts. Big numerals, tight caps labels, subtle court-line motifs. Respect `prefers-reduced-motion`.

## 17. Quality

- Vitest unit tests for the engine: schedule invariants (no player twice in a round, rest fairness, partner-repeat counts), rest credit maths, sit-out candidates + payback, leave/join regeneration keeps COMPLETED matches byte-identical, billing totals and rounding, recap text snapshot.
- Manual check on a phone-sized viewport for each screen.
- Lighthouse PWA installable + offline.

## 18. Deliverables

1. Source repo (zip) with README (run, test, build, deploy to Vercel/Netlify).
2. A single-file build published as a private artifact link so Jo can try it on his phone immediately (PWA install/offline only in the real deploy).

## 19. Left to the builder

Exact component breakdown, animation details, icon set (lucide-react), empty states and copy, how the duration estimate is worded, the local-search iteration count.

## 20. Calls made by Claude (for Jo to check)

1. Rest credit only for **complete** rounds (so the average is final).
2. Bill split = **court price ÷ players, equal** (Jo's decision). Optional extra-cost lines, collapsed by default.
3. Shares **round up** to Rp1,000; surplus shown to host.
4. Mid-match sit-out with a score: fill-in gets the whole match.
5. Tandem / shared slot moved to phase 2.
6. English UI, IDR currency.
7. Ranking tie-breaks: Pts → W → PD → points for.
8. Rounds are synchronised (next round waits for every court).
9. Booked hours are entered in the lobby and only drive the suggested round count.

Status: **approved by Jo 2026-12-04** with the simplified bill split above.
