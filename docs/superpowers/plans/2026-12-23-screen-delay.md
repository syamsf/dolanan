# Screen delay setting and an easier Normal: implementation plan

**Goal:** a player whose TV shows the picture late is judged by what they saw, and Normal badminton is an even match
for the person who plays it.

## Measured first (the first stored matches, 2026-12-23, badminton)

- With over 0.8 s to react the phone player's swings came 0 to 40 ms late: the screen's delay is small.
- They swing about 0.73 s after an ordinary shot is hit (0.56 s after a smash they were warned of). A drive arrives in
  0.5 s, so they returned 6 of 23. The balance simulation assumed 0.5 s.
- A simulated player with those figures wins 15% of the points on the old Normal (really 6 of 37) and 4% on Hard
  (really 0 of 21), so it is a fair stand-in. The AI returned 94% of shots, theirs and the simulation's alike.
- Fewer drives alone hardly helped (18%): the AI has to miss more as well.

## Decisions

- **The match takes the delay off a human's swing time** (`GameConfig.screenDelay`, s; none = as before). Rally swings
  and the tennis serve are judged so. The badminton serve and the tennis toss follow the hand, so they are not.
- Every wait for a swing still on its way grows by as much: the grace after the window, a landing (in tennis, the end
  of the point), a wind-up held for the real swing, and the re-toss. So does the history kept.
- The record keeps the phone's own delay unchanged, and stores the setting as `matches.screen_delay_ms`.
- The setting belongs to the screen: kept in the host's browser, 0 to 200 ms in steps of 10, 0 by default.
- **Measure:** a ring closes every 1.5 s; the median of 8 swings made in time with it is the delay. A wind-up
  gives way to the real swing as in a match; uneven or far-off swings change nothing.
- **Levels:** Normal and Easy mistime more, drive and smash less. Hard is unchanged.

## Tasks

1. Simulated player from the records (`scripts/{simPlayer,balance}.ts`), then `B_AI` and its tests.
2. `screenDelay` in both matches, with tests: 0 changes nothing, a swing late by the delay is perfect, no false lag.
3. `src/core/screenDelay.ts` (limits, storage, measuring), the lobby row and the measuring panel.
4. The column, the views and the report.
5. README, all tests, build, a browser check at 1280x720, an independent review.

## Measured after (simulated player with the recorded figures, 40 matches to 11)

Points won: Easy 55%, Normal 45% (was 15%), Hard 4% (unchanged). A quick, steady player (0.09 s) now wins 87% on Normal
and still 15% on Hard, so the step between those two is large.

Known limit: with a long delay a hit reaches the match late, so a Hard AI has a little less time to run.

Not committed until the user says so.
