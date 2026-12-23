# The sports complex look: implementation plan

**Goal:** step 3 of the sports complex: a new place to play, a scoreboard of pills and livelier characters.
**Spec:** `docs/superpowers/specs/2026-12-23-sports-complex-design.md` ("Look"). The approved mockup is the reference.

**Architecture:** one builder in `core/render/complex.ts` makes the surroundings for both games from a few options
(indoors with glass, or open air). Each game keeps its own court lines and cameras. Figures get a mood from the
`point` and `match` events. The page's colours and font change in `style.css`.

## Global constraints

- Looks only: no rule, timing, AI number, camera, message or phone app changes.
- At most 450 draw calls and 60 frames a second at 1080p, with four players.
- Works without a canvas (tests run in Node). The font is served by the game itself.
- Our own look: nothing of Nintendo's.
- Not committed until the user says so.

## Tasks

1. **Place** (`core/render/{complex,kit,stands}.ts`, `games/*/render/{court,scene}.ts`, tennis `umpire.ts`): replaces
   `hall.ts` and `stadium.ts`. The rounded court is a solid shape, not a see-through picture: a see-through one is
   drawn over the landing marker.
2. **Characters** (`core/render/{player,scene}.ts`): smile, brows, ears, a head 13% bigger; the winners of a point
   cheer and the losers droop until the next serve; a stumble and a swing in progress come first.
3. **Score and labels** (`core/{ui,callouts}.ts`, `host/{style.css,font.ts,main.ts}`): two pills at the top centre,
   rounded tags, a point's banner in the colour of who won it. The rally count, the chance banner and the point
   banner never cover each other.
4. **Check:** all tests, build, screenshots of every screen for both games, draw calls, frame times, how often the
   shuttle is behind the score, an independent review.

## Review focus

1. The shuttle and ball stand out against the pale floor, the glass and the blue court.
2. The blue team and the blue drop-shot dots stand out on the blue court.
3. Long names and 4 players' names fit on a 1280x720 screen.
4. A point's mood ends at the next serve, and never carries into another match.
5. Nothing new stays in memory when the game changes.
