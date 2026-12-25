# Tennis and badminton: fairer play and the polished look

Asked for on 2026-12-26 ("could you improve the tennis and badminton too?"). The user said yes to four parts, in this order: fairer play, new players,
living places, big moments. Each part is played before the next one starts.

## Why

- **Badminton is too fast to answer.** About 65% of the points people lost against each other and against Normal were "swung too late".
- **Normal is harder for the user than intended:** 3 of 20 points on today's Normal, where 45% was predicted.
- **A perfect tennis serve cannot be answered:** it leaves about 0.5 s, and people need about 0.75 s.
- **They look old** beside archery, bowling and the sword duel: simple figures, a crowd of pills, empty white floors, flat light.

## Goals

1. People get back most shots they have a fair chance at, so rallies are longer.
2. Easy is a win for somebody like the user, Normal is even, and Hard is even for somebody quick and steady.
3. The same four people as in the other sports, who run, reach and swing with weight, with the racket on the ball in the picture of the hit.
4. Both places feel alive and belong with the other three.
5. A smash and the end of a great rally feel big.
6. 60 fps at 1080p with four players, also with two views side by side. At most 200 meshes in the scene and 450 draw calls for each view.

## Not now

- Scoring, how the phone is held, the swings it reads, the phone app (1.8) and the protocol (4) stay as they are.
- Tennis rallies keep their speed and Tennis Easy and Hard their rallies: there are too few tennis points to judge them.
- Hot streaks and power shots, new shots, choosing a character, new clothes per match.
- Characters, places, names or logos of anybody else. The feel and the quality are the example, the look is ours.

## Approaches

1. **Play first, then the look (chosen).** The smallest part helps the fun most, and the new swings are then made for the final speed of the shuttle.
2. **Look first.** Shows more at once, but the swings would be timed to a flight that changes afterwards.
3. **Only new levels, same flight.** Quicker still, but it helps nobody who plays against a person, and that is where most late swings were.

## What has been measured

Shots that came back in real badminton matches, everybody together:

| Time to react | Came back |
|---|---|
| under 0.5 s | 25% (5 of 20) |
| 0.5 to 0.8 s | 49% (85 of 175) |
| 0.8 to 1.2 s | 79% (69 of 87) |
| over 1.2 s | 89% (41 of 46) |
| a drive, whatever the time | 20% (13 of 64) |

The simulated player `RECORDED` is too good at 0.5 to 0.8 s: 78%, where the user has 56% against Normal. A slower one fits better: 0.07 s late, 0.14 s
error, 4% skipped, reaction 0.79 s (0.65 s when warned) with a spread of 0.12 s. This is "the usual player" below. Simulated, in points won:

| | Today | Lighter flight, levels as they are |
|---|---|---|
| Usual player, Easy | 56% | 55% |
| Usual player, Normal | 32% | 45% |
| Usual player, Hard | 6% | 7% |
| Quick, steady player (0.09 s error, reaction 0.5 s), Hard | 11% | 18% |

A Hard that is a step gentler gave 14% and 66% in the same test, so the targets below can be met.

Perfect tennis serves the computer does not answer: Easy 95 to 100%, Normal 62 to 63%, Hard 43%. They reach it after 0.45 to 0.55 s.

These are simulations fitted to few real points. Real matches decide in the end.

## Part 1: fairer play

**Lighter shuttle.** Gravity ×0.7, all launch speed caps ×√0.7, the drag per metre as it is. Every shot then flies exactly the same path and takes 1.195
times as long: a drive 1.02 s to the floor instead of 0.85 s, a smash 0.66 s instead of 0.55 s. The windows for a perfect and a good hit, in seconds,
stay. Players run as fast as today.

**A later moment to hit.** People are asked to hit the shuttle 0.5 s or more after the other one's hit (`COMFORT.time`). A slower shuttle alone does not change
that, and a drive would still ask for a hit after 0.5 s. So the moment moves to about 0.65 s, unless the shuttle would be too low by then (as today).
Simulated for the usual player against Normal, drives that come back:

| | Asked for after | Come back | Height |
|---|---|---|---|
| Today | 0.49 s | 25% | 1.2 m |
| Lighter, moment as it is | 0.49 s | 54% | 1.1 m |
| Lighter, moment at 0.6 to 0.7 s | 0.58 to 0.66 s | 55 to 67% | 0.9 to 0.8 m |

The computer hits few drives (about 40 to 60 in each test), so these are rough. The later moment is lower, so more drives are answered with a lift and
fewer with another drive. That is wanted: people were losing most points to drives. It costs nothing in the levels (45% and 44 to 46% on Normal).

**Badminton levels.** The new usual player takes the place of `RECORDED` in `scripts/simPlayer.ts`, fitted once more to the stored matches by the table
above. Targets, in points won over at least 48 simulated matches:

| | Easy | Normal | Hard |
|---|---|---|---|
| Usual player | 60 to 68% | 45 to 50% | 10 to 16% |
| Quick, steady player | – | – | 40 to 65% |

For the levels, only the numbers in `B_AI` and `AI_AIM` change. If both Hard targets cannot be met together, the usual player's counts. `levels.test.ts` then
plays the usual player and holds this table, with room for chance.

**Tennis serve.** Targets, for a serve in the middle of its box at 60% and at full power:

- A perfect serve leaves whoever receives it at least 0.65 s, a good one at least 0.75 s, a weak one longer than a good one.
- The computer fails to answer a perfect one at most 60% (Easy), 35% (Normal) and 20% (Hard) of the time, and a good one at most 25%, 10% and 5%.
- It stays the best serve: flattest, quickest, and "POWER SERVE" with its sound and its shake.
- To get there: the speed cap and height over the net of each kind of serve, and how soon the computer sets off for a serve. Nothing else of the rally.
- This makes tennis harder for people, so Tennis Normal is then set to 45 to 50% of points for the usual player. Tennis Easy and Hard may move by at most
  5 points out of 100.

**The record.** The flight joins the settings that are stored with a match, so that `npm run report` keeps matches from before and after apart. Old matches
are never changed.

**Afterwards.** The user presses Measure in the lobby first, because part of the lateness may be the screen, and then plays Normal. After 40 real points on
a level that differ more than 10 out of 100 from the target, that level is set again.

## Part 2: new players

- **Who:** the four of the other sports, with the same bodies, hair and faces. Each has a new outfit for the courts, the same for both sports: a sports shirt
  with their number, shorts or a sports skirt, a headband or a visor, a wristband, court shoes. Four new files, made by the build like the others.
- **Colour:** by team, orange and blue as today, the largest colour on them. Partners are told apart by body, hair and number.
- **Loading:** as in the other sports, with "Getting badminton ready…", and the sport that was on stays if the files do not come. Tennis is the sport a page
  starts with: the title is there at once, and the court behind it, and Start, follow when the files have come. If they do not come, the page says so
  and tries again by itself. Another screen does the same.
- **Rackets:** ours, finer: a frame with depth, strings, a wrapped grip. A tennis racket is heavier in the hand than a badminton racket.

**The moves,** each with a wind-up, a hit and a follow-through, hips first, then chest, arm and wrist:

| | Tennis | Badminton |
|---|---|---|
| Hits | forehand, backhand with two hands, volley, slice, lob, smash, off balance | overhead clear, jump smash, drop, drive on both sides, lift with a lunge, off balance |
| Serve | ball up, knees, reach, down into the court | short with a push of the backhand, long from below |
| Between | split step as the other one hits, side steps, sprint, brake, back to the middle | the same, with a lunge and a push back |

- The kind of hit is only known once somebody has swung, so a person's figure waits in a wind-up that suits the height and side of the ball, as today.
- **Waiting, winning, losing:** the habits, cheers and sorrow of the four from the other sports, with a racket in the hand. A pair taps rackets after a won point.
- Hair, skirt and shirt hem swing along. Feet stand on the ground with soft shade below them. They look at the ball.
- **A known fault goes too:** the racket now and then jumps to the ball for one picture (1 to 4% of hits on Hard badminton). The shuttle waiting in the air for its
  server for 0.3 to 0.5 s goes as well: it stays out of sight until it is in the hand.

**What has to stay exact,** and has tests today: the racket meets the ball in the picture of the hit, for every height, side, slot and stumble; a person's
swing gets there a moment after it arrives; a planned miss is a swing past the ball; a fooled computer stands still first; the server holds the ball in
the free hand. The match never waits for the drawing, and the same match gives the same result.

**How it fits in.** The court figure is a new class in `core/render/person/` that is asked for the same things as `PlayerMesh` now. `core/render/figure/` and
`PlayerMesh` are deleted at the end of the part, once nothing uses them; their tests move to the new figure and keep their limits.

## Part 3: living places

- **Light:** warm from the sun, cool from the sky, from all round, as in the other sports. The lines, the ball and the shuttle are at least as easy to see as today.
- **Tennis:** outdoors by the water. The court stays green, with a fine grain and slight wear at the baselines. Around it a warm floor instead of white, trees and
  hedges that move in a light wind, flags, a proper umpire's chair, towels and bottles on the benches.
- **Badminton:** a bright hall with a wooden floor around the blue mat, daylight through the glass wall, lamps under the roof, and nothing white
  behind the shuttle where it usually flies.
- **Crowd:** the people of the other sports. They clap for a point, jump for a smash or a long rally, go "oh" when a ball just lands out, and hold still while
  somebody serves. Nobody moves right behind the ball in the picture of whoever plays.
- **Cameras** stay as they are, unless the new figures are cut off somewhere.
- `complex.ts` and `stands.ts` lose whatever nothing uses any more. Archery, bowling and sword use parts of them and stay the same to the pixel.

## Part 4: big moments

- **Smash:** a streak behind the racket, a flash and a ring at the hit, a deeper sound, a puff of dust and a mark where a tennis ball lands, two or three
  feathers from the shuttle. The ball itself never stops or slows, because somebody has to answer it.
- **Perfect hits** get a small, clear version of it. Ordinary hits stay quiet, so that the big ones stand out.
- **Replay:** the end of a great point once more, slowly, from low beside the court, with the word "Replay". From 0.5 s before the last hit until 0.2 s after the
  ball first lands, in at most 3 s: slowest at the hit and at the landing, quicker between them when the ball flies long.
  - **Winner:** a last hit that landed in and did not come back, whether the other one missed it, was late or never got there. Not a fault, a net or a ball out.
  - Shown when the last point of a match is a winner. Otherwise after a smash that is a winner, or a winner that ends a rally of 10 hits or more, with at
    least 3 points without a replay in between.
  - It belongs to the match, as in bowling and the sword duel, and makes the pause between points longer. The results wait for it.
  - A swing or a key of anybody who plays ends it for everybody, after its first 0.3 s. No swing made during it, or that arrives late from then, is a serve.
  - In split screen it is one picture over the whole screen. Another screen shows it from what it has seen itself. If it joined too late, it shows the court.
  - Nothing of it is stored or counted. The simulated matches only take longer in match time.
- **Reduced motion:** no shake, no flash, and a replay with a camera that stands still.

## Tests and checks

- All tests of today stay, except those that name the speed of the shuttle or a serve: they get the new numbers, and are listed in the plan.
- Part 1: the same path at 1.195 times the time, for all seven shots; the moment a drive asks for; the serve targets; the level targets with `npm run balance`; two matches from one seed are alike.
- Part 2: what has to stay exact, at 30, 60 and 144 fps; whole matches in both sports, singles and doubles: planted feet slide less than 1 cm, no bone jumps, no
  racket goes further than its swing allows from one picture to the next.
- Part 3: the ball stands out from what is behind it along whole rallies; nothing of the crowd or the trees comes between a camera and the court; the draw calls.
- Part 4: when there is a replay and when not; skipping; a pause, a player who leaves and a new match in the middle of it; a late swing; two views; another screen.
- By eye for each part: both sports, all four players, singles and doubles, one and two views, another screen, and speed at 1920×1080.
- A fresh reviewer after each part. One small test browser at a time, with the guard on the memory of the graphics card.

## Order

Each part is a branch of its own from master and goes to master only when the user says so.

1. **Fairer play.** No new pictures.
2. **New players:** tennis first (the larger swings), then badminton.
3. **Living places:** badminton first (closer to the camera), then tennis.
4. **Big moments:** the hits, then the replay.

## Left to the builder

The exact numbers within the targets, the details of the outfits and of who wears what, the timing of the moves, which existing parts are shared or split, and how the
replay is kept, as long as the limits above hold.
