# Tennis and badminton, part 3: living places

**Goal:** both courts stand in a place that is alive, and the ball and the shuttle are at least as easy to see as before.

**Design:** `docs/superpowers/specs/2026-12-26-court-sports-design.md`, part 3. **Branch:** `feat/court-places`, local, from part 2 (a257c51).

## Limits

- Archery, bowling and the sword duel stay the same to the pixel. Matches, sounds, what is sent and stored, and the cameras stay as they are.
- 450 draw calls a view at most, 60 pictures a second at 1920×1080 with one and two views. `core` never imports `games`.
- With less motion asked for, nothing in the place goes to and fro.

## Before: how far the ball is from what is behind it

Whole rallies, three matches each, CIE Lab. "Poor": more than 40% of what is behind it looks like it (closer than 30).

| | alone | TV | split |
|---|---|---|---|
| Shuttle: middle value, lowest tenth, poor | 46, 36, 13% | 56, 33, 25% | 46, 35, 12% |
| Tennis ball | 98, 87, 0% | 98, 86, 0% | 97, 88, 0% |

## Tasks

1. **Shared pieces to `core/render`**, moved without a change in what is seen: `flags.ts` (from archery, now told where its poles stand), `wood.ts` (the boards of
   the bowling floor), `sea.ts` and `boats.ts` (from the sword duel, told where). The light from all round turns with the surroundings for side 1.
2. **`core/render/fans.ts`: people who watch a court.** `Fans(seats, rng, { behind })` with `onEvent`, `out(by)`, `update(phase, dt)`, `cut`. A new `hush` in `Crowd`:
   - Clap for a point. All jump after a smash that won, after 8 hits or more, and for the match. "Oh" for a ball out by less than 0.7 m, or a serve that missed its box.
   - All sit still from `serveWait` until the serve is hit. In a rally whoever sits behind the ball (`behind`) keeps still; the others clap for a smash.
3. **`core/render/courtside.ts`:** boards with the name, tribunes on three sides, benches with towels, bottles and a bag. Both courts use it.
4. **Badminton hall** (`games/badminton/render/hall.ts`): wooden floor, wooden arches and roof, tinted glass wall with dark bars and a garden behind it, windows at the
   sides, lamps over the sides, plants in the corners. Nothing white in the middle of the picture above the net.
5. **Tennis by the water** (`games/tennis/render/shore.ts`, `umpire.ts`): warm floor, hedges and trees in the wind, flags, sea with boats, a proper chair for the umpire. `mat.ts`:
   finer grain, and wear at the baselines.
6. **Clean-up:** `stands.ts` and the building of `complex.ts` go; the view, the sky and its colours stay for the other sports.
7. **Whole check:** suite, types, build; both sports by eye with one and two views and from each side; the table above again; draw calls and speed; the other sports' pictures
   compared byte by byte; a fresh reviewer.

## Tests

- Fans: each of the reasons above; still during a serve; whoever is behind the ball still during a rally; the next match begins quiet; less motion.
- Whole rallies in every view: nobody who may move in a rally is behind the ball.
- Nobody, no leaf, flag or lamp between any camera and the court, up to 3 m above it. The number of draw calls, counted from the scene.
- All tests of today stay, but for those of `stands.ts`, which get the new crowd.

## Review focus

- A match that is left in the middle of a cheer; someone who joins at the end of a point; a pause while somebody serves.
- Side 1 and the split screen: light, sun, and who sits behind the ball there.
- The first picture after switching between sports, and everything given back to the graphics card.

## What came out

All tasks are done. How far the ball is from what is behind it, on the same rallies as before (middle value, lowest tenth, poor):

| | alone | TV | split |
|---|---|---|---|
| Shuttle | 59, 47, 0% | 66, 55, 0% | 59, 46, 0% |
| Tennis ball | 101, 90, 0% | 102, 86, 0% | 100, 91, 0% |

- **Speed** at 1920×1080: 60 pictures a second with one and two views, 144 to 332 draw calls a frame, 5 to 7 ms a picture on the graphics card.
- **The other sports:** six pictures of archery, bowling and the sword duel are the same byte for byte.
- **People behind the ball** who may move in a rally: none in 66,000 pictures.
- **Changed on purpose:** the sharpness of the picture now also goes down on a slow computer in tennis and badminton, as in the other sports. Two old tests that said
  that only three sports have light from the sky, and one that tennis keeps its sharpness, say the new thing.
- **Found by the review and put right:** an "oh" for balls into the net, arches that were inside out, lamps that hung from nothing, a sea too narrow for its quay and boats, no
  "oh" for a first serve that missed, a rally that could count one hit too few on another screen, tests that could not fail.
- **Known and left:** the hall is open behind the camera, which nothing shows today; the replay of part 4 must not look that way, or needs a wall there. People jump
  for every hard shot that wins, such as an ace, and not only for smashes. A long rally that ends just out gets an "oh".
