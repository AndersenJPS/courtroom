# CourtSync — Ranking by scoring type, custom tournament scoring, fixed partners

Date: 2026-12-07 · Owner: Jo · Status: approved (Jo, 10:23)
Builds on the base design and the modes addendum. Everything there holds unless changed here.

## Why

Jo noticed that in a set match the loser of 7–6 and the winner of 6–1 sat side by side in the table (both 6 games). Total-games ranking is right for fixed-length rally points, wrong when matches are decided by games. Jo also wants fixed partners (Qlutch's Fix Americano / Fix Mexicano) and the freedom to play shorter tournament matches instead of a full set with deuce.

## Decisions (Jo)

1. **Standings follow the scoring type.**
   - Points scoring: total points → wins → point difference → points for (unchanged).
   - Games scoring (any mode): **wins → game difference → total games won** (FIP hierarchy).
   - In games scoring a rest earns **nothing** (no average games). The schedule spreads rests evenly.
2. **Tournament scoring is customisable.** Default *FIP set* (set to 6, tie-break at 6–6, Star Point). Custom match length: **Set to N** (tie-break at N–N), **Race to N**, **Total N games**; at 40–40 any of Golden point / Advantage / Star Point.
   - Presets everywhere: **Best of 4** (= 4 games total, can end 2–2), **Race to 4**, **Short set to 4** (tie-break at 4–4), **FIP set**.
3. **Partners: Rotating (current) or Fixed.**
   - Fixed: the host enters **teams** (two players each). With Mixed on, every team must be a man and a woman.
   - **Fixed Americano** = round robin: every team plays every other team; with more teams than courts allow, teams rest in turn.
   - **Fixed Mexicano** = ladder: teams ranked by standings, 1 v 2, 3 v 4… on courts 1, 2…; round 1 seeded by team level.
   - **Standings per team**, always win-first: wins → difference → total (points or games).
   - **No sit-out** in fixed partners.
   - A team can **leave** (both players); a late team can be **added and brought into the rotation**.
   - Bill split stays per person.
   - Balanced format isn't offered with fixed partners.

## Rules the builder applies

- Matches keep `teamA/teamB` as player pairs, so scoring, undo, rest rounds, billing work unchanged. A fixed team is identified by its sorted player pair.
- Team scheduling treats teams as units: rest picking uses the same fairness order; pairing of seated teams minimises repeat meetings (round robin coverage first).
- Default planned rounds, fixed Americano: `min(rounds to complete one round robin, rounds that fit booked time)`.
- Team level for Mexicano round 1 = sum of both players' tiers.
- Set to N: N in 2–9; Race to N: 1–9; Total N: 1–12. Estimated minutes: Set to N ≈ round(N × 5/3) games × 5 min (set to 6 = 50 min, set to 4 = 35 min).

## Not in scope

Groups / knockout brackets, best-of-3 sets, editing a team's members after start, sit-outs with fixed partners.
