# Sunny club: new look, play aids and a fairer Normal AI

Date: 2026-12-23. Status: approved 2026-12-23.

## Intent

The user asked for better looks in tennis and badminton, plus any mechanics worth improving, with a
mockup and plan first. They play solo against the AI with an Android phone, watching a big screen.
They have already hit two "I can't react in time" problems (fixed in b2560e0). So besides
looking better, the game should show *when* to swing and *what* is coming.

They reviewed a playable mockup and chose **A: Sunny club**, and said to skip the hot streak for now.

- Mockup: https://claude.ai/artifact/1HcWt2Pmn46PQvjrQjeH7P (private to the user)
- Its source, for reference: `.superpowers/sdd/2026-12-23-sunny-club/` (git-ignored). `hero.ts` is the
  character, `world.ts` the arenas, `main.ts` the effects, aids, camera and scoreboard. It is
  throwaway code: port the look, not the structure.

## Goals

1. Both games look like the mockup's Sunny club, in every mode (solo, versus, doubles, demo, and the
   court behind the lobby).
2. A human can see when to swing, where the ball will land, and, in badminton, that a smash is coming.
3. In solo tennis the player is always fully on screen. Today, over 8 simulated matches, the feet are
   off screen 35% of the time and the head 17%.
4. Normal badminton is a fair fight for an average player.
5. 60 fps at 1080p on the user's laptop (RTX 2050).

## Non-goals

- The hot streak and power shot (skipped by the user), including its meter.
- The Night final look. Do not build it, or a theme switch, now.
- Changes to swing detection, timing windows, scoring, the phone app or the phone protocol. **Players
  must not need to reinstall the app.**
- Tennis AI balance. It hasn't been measured.
- 3D model files, or post-processing such as bloom.

## Anti-goals

- Aids that lie. The ring must close at the exact moment the game judges as perfect.
- Looks that hide the ball. Nothing in the background may be brighter or busier than the ball.
- A game that needs the internet. It runs on a home network, so fonts and art ship with it.

## Approaches

1. **Build everything from code with three.js shapes (chosen).** It is what the mockup does and how the
   project already works. No downloads, no licences, small, and quick to recolour.
2. **Ready-made 3D models (glTF).** More detailed characters, but they need sourcing, licence checks and
   rigging so swings match the game's timing.
3. **Only recolour the current scene.** Cheapest, but capsule players and empty stands stay.

The user picked the look by choosing mockup A, which is built with approach 1.

## Design

### What a player sees

- **Tennis:** purple hard court with a green surround, blue sky, clouds, trees, an umpire, and
  stands on three sides.
- **Badminton:** green court on a wooden hall floor, tall windows, bunting, and stands on three sides.
- **Characters:** rounded sporty figures with hair, headband, numbered shirt, shorts and shoes. Team A
  is orange and team B blue. They run, get ready, wind up before a hit, and swing overhead, forehand,
  backhand or underhand to match the contact. Partners differ in hair, skin and number.
- **Ball and shuttle:** larger than life, with a soft trail. A hard hit gets an orange trail, a
  starburst, sparks and a small camera shake. A hard hit is a badminton smash, a tennis rally shot
  leaving the racket at 30 m/s or more (about 2% of the AI's shots on Normal, 20% on Hard), or a tennis
  POWER SERVE.
- **Crowd:** sways when idle, gets livelier as a rally grows, and jumps at a point.
- **Scoreboard:** top left, one row per team: colour, name, serving dot, games (tennis only), points.
  Solo shows the player's name and "AI"; doubles shows "Team A" and "Team B"; versus shows both names.
  Under it, "Rally N" from the second hit. The phone latency chips stay, below the scoreboard.
- **Callouts:** on each point, "Your point!" / "Rival scores" in solo, "Point, Team A/B" otherwise, or
  "N-shot rally!" for 8 hits or more. Tennis fault, let and game messages use the same style and win
  over the point callout if both happen at once.
- **Title, lobby, results and calibration:** same layout and wording, with the new font and colours.

### Play aids

Always on during a live match, for human players only. Hidden in demo mode, behind the lobby and in
calibration. No settings switch.

| Aid | Shown | Rule |
|---|---|---|
| Timing ring | At the contact point, when the player to hit is human | Appears up to 1.0 s before the contact and shrinks at a steady rate onto a fixed inner ring, meeting it exactly at the contact. White; yellow within 0.15 s; green within the game's own "perfect" window (0.06 s). Gone once the swing is made or 0.1 s after contact. |
| Timing ring, tennis serve | At the top of a human's toss | Same ring, closing at the toss's highest point, green within the serve's perfect window (0.08 s). Badminton serves have no timing, so no ring. |
| Landing spot | On the floor of a human's side | From the opponent's hit until it lands or is returned. Tennis marks the first bounce. |
| Smash warning (badminton only) | Above an AI opponent | From when the AI has planned a smash, at most 0.55 s before its swing, until it swings. Not shown for human opponents: their swing isn't known in advance. |

The contact time and position come from the match itself, so the ring and the judge can't disagree.

**Why tennis has no warning.** The mockup showed one, based on the AI's planned power. But tennis power
sets depth, not speed: on Normal, warned shots averaged 27.7 m/s against 25.4 for the rest, so it would
mislead. It isn't needed either: players nearly always get over 1.1 s before the contact.

**The ring and aiming.** Timing also aims the shot (tennis: only without a learned aim): early goes
cross-court, late down the line, exact goes to the centre. So following the ring to green plays the
centre. That is accepted: a simulated player that times more accurately wins more, not less (table
below). White and yellow still leave room to aim on purpose.

**Screen delay.** The ring is exact in the game's own time. A TV that shows the picture late makes every
visual cue late, and the game can't measure that. No correction is built. The step 1 playtest checks
it on the real screen; if hits that look green read LATE, a delay setting is a follow-up.

### Camera

- Solo cameras follow the player sideways a little. In tennis the camera also moves back when the
  player does, so the whole figure stays in view. The starting numbers are in the mockup.
- Doubles and versus use a lower, closer fixed camera than today's.
- Shake is only for hard hits, lasts about 0.3 s, and is off when the system asks for
  reduced motion.

### Sound

Keep today's synthesized sounds. Add a sharper crack for hard hits, and let the crowd noise
rise with the rally. The existing cheer stays for points.

### Normal badminton AI

A simulated player with human-like reactions and phone delay played 24 matches to 11 per setting:

| Setting | Matches won | Average score |
|---|---|---|
| Easy | 19/24 | 10.7–7.1 |
| Normal today | 0/24 | 4.2–11.0 |
| **Normal proposed** | **10/24** | **8.8–9.5** |
| Hard | 0/24 | 3.0–11.0 |

Proposed Normal: timing error 0.07 → 0.085 s, smash chance 0.55 → 0.40, run speed 5.6 → 5.3 m/s,
reaction 0.22 → 0.28 s. Easy and Hard don't change.

These are starting numbers. The result depends heavily on how accurate the player is, and the timing
ring should make the user more accurate:

| Player's typical timing error | Wins against proposed Normal |
|---|---|
| 0.03 s | 21/24 |
| 0.06 s | 20/24 |
| 0.09 s (used above) | 10/24 |
| 0.12 s | 0/24 |

So balance comes last, after the user has played with the ring. If today's Normal already feels fair by
then, leave it alone.

**Applied 2026-12-23**, before a playtest: the user said to continue. Measured again with more matches
(`npm run balance`), the old Normal lost only 4 of 48 even to a 0.03 s player, so the ring alone could not
make it fair. The new one loses 42 of 96 (44%) to the 0.09 s player. The playtest can still change it.

## Where it goes

Existing boundaries hold: `src/core` never imports a game, and games never import each other.

- **Match → view.** `GameView` gains what the aids and characters need, filled in by each game: the next
  contact (slot, seconds until, position, and the perfect window), the predicted landing (position and
  team), and a coming smash (slot, seconds until; always empty in tennis). `hudScore` becomes per-team games and points
  plus the serving team. `hit` events say whether the shot was hard.
- **Core** draws everything shared: characters, aids, trail, sparks, shake, crowd, stands, boards,
  scoreboard and callouts. `GameRenderer` stays the only owner of the camera.
- **Each game** keeps its own court, surroundings, racket, ball or shuttle, and camera poses.
- The simulation's behaviour changes only through the four Normal badminton numbers.

## Constraints

- three.js 0.187 as installed, no new runtime dependencies. The font (Barlow Condensed, open licence)
  ships in the repo with its licence file, with a system fallback.
- Scenes must still build in Node with no `document`, as today's tests do: canvas textures are optional.
- Swapping games in the lobby must free the old scene's GPU resources, as today.
- One shadow-casting light. The crowd is drawn as instances. Budget at 1080p on the user's laptop: at
  most 8 ms per frame (median) and 450 draw calls. The mockup used about 3 ms and 317–376.

## Build order

Each step leaves a playable game, for the user to playtest before the next.

1. **Aids and camera** on today's look: timing ring, landing spot, smash warning, tennis camera fix.
2. **New look:** characters, then the badminton arena, then the tennis arena.
3. **Effects, scoreboard, callouts, menus' font and colours, and sound.**
4. **Normal badminton balance**, decided after playing with the ring.

## How we know it works

- Unit tests: for both games, the view's contact time equals the time the match judges as perfect (a
  swing at that moment scores perfect); the landing matches where it really lands; the warning
  comes before every AI smash and appears only when one is planned; aids are hidden for AI players.
- The tennis solo camera keeps head and feet on screen for every frame of simulated matches at 16:9.
- Scenes build in Node, and disposing one leaves nothing behind.
- AI matches with a fixed seed give the same result before and after steps 1–3.
- The balance simulation is kept as a script. If step 4 changes Normal, the 0.09 s player wins 35–55%.
- Browser checks: screenshots of each game and mode, no console errors, and frame time in budget.
- The user plays each step with a real phone.

## Left to the builder

Exact colours, proportions, poses, particle counts, camera numbers and file layout, using the mockup as
the reference for the look.
