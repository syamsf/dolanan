# Split screen for tennis and badminton

Date: 2026-12-24. Status: approved 2026-12-24.

## Intent

The user, about playing with a friend on one screen: "the screen is not split for local multiplayer, it's
different behaviour compare with nintendo switch". They also want play over the internet, where each player's
own screen shows that player's own view. This is step 1 of 3, in the order they agreed to on 2026-12-24:

1. **Split screen for tennis and badminton** (this document).
2. Online for all four sports: the laptop runs the match and sends positions; each screen draws its own view.
3. Bowling and archery all at once, each player with their own part of the screen.

Today there is one picture from one camera. With two sides played by people it is a fixed camera behind the
orange team, so the blue player looks at their own face and has left and right the wrong way round.

Which Switch sports split the screen could not be confirmed: one fan wiki lists only bowling, football and
volleyball, one guide says all of them. The user wants it split, and that decides it.

## Goals

1. When people play on both sides, each side has its own half, seen from behind its own player.
2. Both halves are equally good: the same distance, scenery, light and help.
3. A player finds everything they need in their own half.
4. The drawing takes a "side to look from", so that step 2 can show either side full screen.

## Non-goals

- Bowling and archery (step 3), anything online (step 2), a new phone app.
- More than two parts. Partners in doubles share their side's view.
- A setting to turn it off or to stack the halves. Later, if wanted.
- Any change to how a match is played, judged or stored.

## It would be a failure if

- the blue player's half looked unfinished or had less help than the orange one;
- the timing got harder to read than it is alone;
- a match on one full screen looked different from today, other than where this document says so.

## Approaches

| Approach | For | Against |
|---|---|---|
| **A. Two cameras, one world, side by side** (chosen) | Tall halves suit a court seen from behind: the player is about a quarter bigger than in B, and high balls stay in view | Seen a little wider than alone |
| B. The same, one above the other | Same lens as alone | Players are small, and most of the width goes to the crowd |
| C. Two renderers, one per half | No shared state to think about | Everything loaded and updated twice |

A and B were compared in pictures drawn by the real game. The user chose the order and the online approach
in the conversation; they approved A over B with this document.

## Which view when

A side has a view if a person plays on it when the match starts.

| Match | Picture |
|---|---|
| One player, or one player with two on court | As today |
| Two players against each other | Split |
| Doubles, people on both sides | Split |
| Doubles, people on one side only | One full picture from behind their side. New for blue; as today for orange |
| Demo, title, lobby, calibration, measuring | As today |

- Orange is on the left and blue on the right, as on the scoreboard.
- The layout stays the same for the whole match, also when someone leaves and the computer takes over.
- Someone who joins on a side without a half plays on the full picture, with the same rings and warnings as before.
- Results are shown over the split picture, in the middle, as now.

## Inside a half

- **Camera.** Behind the player, easing after them as the one-player camera does. In doubles it takes in both
  partners. The lens is chosen per sport for a half; on a narrower window it widens rather than cutting off the sides.
- **Scenery.** It was built to be seen from one end only: nothing stands behind the orange end. For the blue view
  the surroundings (stands, sky, trees, arches, sun) are turned half round, while the court, players and ball stay.
  Both players see the same backdrop and light. Tried with the real game: it works in both sports.
- **Timing ring and landing spot** only in the half of the side they are for.
- **Smash warning** only in the half of the side being smashed at.
- **Hit words** ("Perfect", "Too early") only in the half of the player who swung, beside them.
- **"Chance! Smash it"** in the half of the player who has it.
- **Trail, starburst and sparks** in both; those that turn to face the camera do so for each half.
- **Camera shake** after a hard hit in both.

## Shared, over both halves

- The scoreboard stays at the top in the middle. Its orange and blue parts then sit over their own halves.
- The rally count, point messages, "Waiting for ..." and sound stay as they are.
- A thin line divides the halves.
- The score fades when the ball is behind it in either half.

## Controls

A tennis aim is already stored as the hitter's own left, middle or right, so in their own view it is right for the blue
player too. No change to swings, calibration, keyboard or phone.

## Speed

At least 60 pictures a second at 1920 x 1080 on the user's laptop, and at most 450 draw calls for both halves
together. The trial used 264 to 336. Its times were too rough to trust; to be measured in the finished game.

## Tests

- The existing framing tests, for both sides and at a half's shape: across whole matches the player's feet and
  head, and the next contact while the ring shows, are always in view. In doubles, both partners are.
- The two sides are mirror images: a match turned half round gives the same camera and the same aids.
- Which layout each kind of match gets, as in the table above.
- Aids, labels and the chance message land in the right half, and only there.
- Drawing the second half does not move time on: trails, rings and shakes run at the same speed split or not.
- The existing one-player framing tests still pass unchanged.
- By eye: both sports, singles and doubles, on the running game, and a match with two keyboard players.

## Left to the builder

- Exact camera distances and lenses, within the framing tests. The trial used lenses of 56 and 66 degrees for
  singles and 60 and 70 for doubles (tennis, badminton).
- How the code is divided, as long as `core` never imports `games` and drawing is asked for by side.
- The dividing line's look.
