# Tennis set-ups, solo 2v2 and 5-point badminton: implementation plan

**Goal:** step 2 of the sports complex. **Spec:** `docs/superpowers/specs/2026-12-23-sports-complex-design.md`

**Architecture:** tennis gets its own `pressure.ts` (games never import each other) and tags hits with the same
`kind` as badminton, so trails, labels, the figure, the banner and the phone's vibration need no new code. In solo
2v2 the session sends one phone's swings to whichever of its two players has the ball.

## Global constraints

- `PROTOCOL_VERSION` stays 4 and the phone app does not change. Swing detection and timing windows stay.
- Badminton plays exactly as before, apart from the extra match length.
- A human is never slowed, never beaten without a swing, and always gets time to react.
- Not committed until the user says so.

## Measured first (2026-12-23, simulated player, singles)

| Rival | Timing error | Player wins | Hits per point | Player's run: half / a tenth over |
|---|---|---|---|---|
| Easy | 0.09 s | 40 of 40 | 4.3 | 5.1 / 6.3 m |
| Normal | 0.09 s | 40 of 40 | 12.4 | 5.7 / 8.9 m |
| Hard | 0.06 s | 30 of 30, 10 never ended | 32.4 | 5.9 / 10.0 m |

The longest runs are to lobs, which leave 2.3 s, so a lob must not count as a stretch. In doubles, half the balls to
a human front player came within 0.48 s: too fast to react to.

## Tasks

1. **Rules** (`src/games/tennis/{pressure,shot,ai,match,index}.ts`): off balance, the short lob, a smash off it, a save,
   the stumble, an AI beaten when stretched twice running, the warning before an AI's smash.
2. **Balance** (`scripts/{simPlayer,balance}.ts`): one script for both games; set the run limit by measuring.
3. **Solo 2v2** (`src/core/{game,lobby,helpers,session,ui}.ts`, `src/host/main.ts`, tennis `players.ts`): the lobby
   choice, one phone for two players, time to react, and the record and report counting one person once.
4. **5-point badminton** (`src/games/badminton/{scoring,match,index}.ts`): win by two, 7 at most.
5. **Check:** all tests, build, badminton unchanged, camera framing, a browser match of each, an independent review.

## Review focus

1. The phone drops out in 2v2: both players pause, go to the AI, and come back together.
2. A swing that arrives after the ball has moved on goes to the player it was meant for.
3. A weak lob from the baseline corner still clears the net and lands in.
4. Two people in doubles are unaffected by the 2v2 rules.
5. Match reports count a 2v2 match once.
