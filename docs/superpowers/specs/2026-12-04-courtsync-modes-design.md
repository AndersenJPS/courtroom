# CourtSync — Modes, games scoring, mixed pairs (addendum)

Date: 2026-12-04 · Owner: Jo · Status: approved ("sure", 15:14)
Builds on `2026-12-04-courtsync-design.md`. Everything there still holds unless changed here.

## Intent

Jo's groups don't always play rally points. Casual sessions often play a few games with golden point; competitive players want a proper FIP set with Star Point. Mixed sessions are common. The app should cover these without a wall of settings: one choice up front (Casual or Tournament), sensible presets, and a Mixed pairs switch.

## Decisions (Jo)

1. **Start screen: two modes, Casual and Tournament.** Brackets/fixed pairs are future work.
2. **Casual mode** — formats Americano, Mexicano, Balanced (the old "Casual" format, renamed so it doesn't clash). Scoring:
   - **Points**: 16 / 21 / 24 / 32 / custom (scores add up to the target).
   - **Games**: *Total N games* (match ends when games add up to N; draws possible) or *Race to N* (first to N games).
   - At 40–40: **Golden point** (default) or **Advantage**.
3. **Tournament mode** — same formats and rotation. Every match is **one FIP set**: race to 6, win by 2, **tie-break to 7 (win by 2) at 6–6**. At 40–40: **Star Point** (default), Golden point or Advantage. One set per match (no best-of-3).
4. **Games scoring (both modes)**: the court card shows games large and the live point small ("40–30", "Deuce 2", "Advantage", "Star Point", "Tie-break 5–4"). One **+ point** button per team and **undo last point**. Leaderboard counts **games won**; ± is game difference; a rest earns the round's average games; a tie-break counts as one game (7–6).
5. **Mixed pairs** (switch, both modes): each player M/F; every team one man + one woman; each court 2 men + 2 women where numbers allow. Mixed Mexicano ranks men and women separately: court k takes men ranked 2k−1, 2k and women ranked 2k−1, 2k; pairs are (1st man + 2nd woman) vs (2nd man + 1st woman). Sit-out suggests same-gender fill-ins first. Standings get an All / Men / Women filter. Uneven numbers: leftovers are paired same-gender automatically, with a lobby warning.
6. **Booked hours**: whole hours 1–6. The finish estimate understands games and sets.

## Star Point (FIP Rules of Padel 2026, Rule 1 Option 2)

From 40–40 ("deuce 1") advantage is played; if the side with advantage loses the next point it's "deuce 2" and advantage is played again; if that is lost too it's "deuce 3" and one deciding point — the Star Point — wins the game. Golden point = deciding point at deuce 1. Advantage = unlimited.

## Rules the builder applies

- Games scoring is stored as the sequence of rallies won (`A`/`B`) per match; games, live point and tie-break state are derived from it plus the session's scoring config. `scoreA/scoreB` on a match always hold **games** in games mode (so leaderboard, rest credit, billing and recap keep working unchanged).
- *Total N*: match is finished when games add up to N. *Race to N*: finished when one side reaches N. *Set*: finished at 6 with a 2-game lead, or 7–5, or 7–6 via tie-break.
- Tie-break: first to 7 points with a 2-point lead; counts as one game.
- "Finish early" stays available (time's up) and records the games so far.
- Typing a score in games mode sets games directly and clears the rally log for that match.
- Points scoring keeps working exactly as before; the Balanced format now also respects the points target (the old "play to any score" behaviour goes).
- Mixed: same-gender teams cost +50 in the pairing cost (so they only happen when unavoidable); rest selection seats men and women as evenly as possible (2 + 2 per court).
- Estimated match minutes: points as before; games ≈ 5 min per game, with expected games: Total N → N, Race to N → 2N−1 worst case · 0.8, Set → 10.

## Not in scope

Fixed pairs, groups, knockout brackets, best-of-3 sets, match tie-break to 10, serve tracking, side-change prompts.
