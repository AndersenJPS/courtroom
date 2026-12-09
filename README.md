# CourtRoom

*Every match gets a verdict.*

A phone-first web app for recreational padel sessions. The host holds one phone court-side and CourtRoom runs the rest: Americano, Mexicano or casual rotations, live scoring, a fair leaderboard, sit-outs when someone needs a break, and an equal bill split with a WhatsApp recap and an Instagram Story card.

It is local-first: no account, no backend, works offline after the first load, and installs to the home screen as a PWA.

## What makes it different

**Sit-outs that don't wreck the leaderboard.** Someone goes to the toilet and his court is ready. Tap his name, pick *Sit out this match*, and a fair fill-in takes the seat:

- In Americano the fill-in is whoever is resting and has played the fewest matches. In Mexicano it's the resting player closest in the standings, so the match stays even.
- The benched player is treated exactly like a planned rest: he gets that round's **average points** (12 in a 24-point game) and the rest never counts as a match, so W-L and point difference are untouched. This follows the common Americano convention used by americano-padel.app and others.
- In Americano the app also looks for a later round where the fill-in plays and the benched player rests, and **swaps them back** there, so both end the night with the same number of matches. Mexicano gets the same effect from its rest-fairness rule.
- If nobody is resting (8 players, 2 courts), that court simply holds while the other keeps playing.

**Nothing finished ever changes.** Every action is an event in an append-only log. Screens are computed from the log, so finished matches can't be touched by later sit-outs, departures or redraws, and **undo** removes one whole action.

## Casual and Tournament modes

A new session starts with one choice:

- **Casual**: rally points (16 / 21 / 24 / 32 / custom), or games: *total N games* (e.g. 4, can end 2–2) or *race to N*. At 40–40 you get golden point or advantage.
- **Tournament**: games scoring with win-first standings. Default is the **FIP set** (to 6, two-game lead, tie-break to 7 at 6–6, **Star Point** from the FIP 2026 rules: advantage twice, then one deciding point at the third deuce). Shorter options: **Best of 4** (exactly 4 games, can end 2–2), **Race to 4**, **Short set to 4**, or a custom Best of / Race to / Set to N with golden point, advantage or Star Point.

**Standings follow the scoring type**: points scoring ranks by total points (a rest earns the round's average); games scoring ranks by wins, then game difference, then games won (a rest earns nothing).

**Partners: rotating or fixed.** With fixed partners you enter teams of two. Americano becomes a round robin (every team plays every other team, teams rest in turn), Mexicano becomes a ladder (1 v 2, 3 v 4 by team standings). Teams are ranked win-first, a team can leave or join mid-session, and there are no sit-outs.

In games scoring the court card shows games large and the live point small (15 / 30 / 40 / AD, "Deuce 2", "Star Point", "Tie-break 5–4"), with one +1 per team and *Undo last point*. Standings count games won.

**Mixed pairs** works in both modes. Every team is one man and one woman, each court gets 2 + 2, Mixed Mexicano ranks men and women separately, sit-outs suggest a same-gender fill-in, and standings can be filtered to Men or Women.

## Features

- Americano (full schedule up front), Mexicano (next round seeded from standings, 1&4 vs 2&3) and Casual (balanced by level).
- Rally points or games scoring (golden point, advantage, Star Point, tie-break); finish early when time runs out.
- Rest rotation: fewest rests first, never twice in a row when avoidable.
- Pairing that avoids repeat partners and opponents, balances levels, and treats left/right side preference as a soft constraint.
- Late arrivals and early leavers: upcoming rounds are redrawn, finished ones are kept.
- Standings: points → wins → point difference → points for. Tap a player for their match history.
- Bill: court price × courts (+ optional extras) ÷ players, each share rounded up to Rp1.000. Untick anyone who's treated.
- WhatsApp recap (copy or open in WhatsApp), QRIS image sharing, 1080×1920 Story card.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # engine + store tests (Vitest)
npm run build        # PWA in dist/
npm run build:artifact   # one self-contained index.html in dist-artifact/
```

Deploy `dist/` to any static host (Vercel, Netlify, GitHub Pages). It uses hash routing, so no rewrite rules are needed.

## Architecture

```
user tap ──► command (engine/commands.ts) ──► SessionEvent[] ──► store (append, persist to IndexedDB)
                     ▲                                                     │
                     └──────── SessionState = reduceEvents(log) ◄──────────┘
                                         │
                     selectors / leaderboard / billing / recap ──► React screens
```

- `src/engine/` is plain TypeScript with no React or browser APIs. It can be reused as-is in a React Native app.
  - `reduce.ts` applies events. `commands.ts` validates intents and produces events; anything random (schedules) is decided here and stored in the event, so replay is deterministic.
  - `schedule/` holds the pairing cost, rest selection, local-search round generator and format schedulers.
  - `sitout.ts`, `leaderboard.ts`, `billing.ts`, `recap.ts` hold the rules described above.
- `src/store/` is a Zustand store of event logs per session, persisted with idb-keyval. Score taps within 3 s are coalesced; undo pops one command's events.
- `src/features/` holds the screens: lobby, court, standings, settle.

Design and plan: `docs/superpowers/specs/` and `docs/superpowers/plans/`.

## Roadmap

- Live sync across phones (one per court) via Supabase Realtime. The append-only log is ready for it.
- Shared slot (two players alternating one seat).
- Groups and knockout brackets for club tournaments.
- React Native app on the same engine.
