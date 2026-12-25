# Bowling: the third sport

Date: 2026-12-24. Status: approved 2026-12-24.

## Intent

The user asked for bowling with the concept, model, physics and movement of the bowling in Nintendo Switch
Sports, and picked option A: one lane, players take turns, everyone watches. The aim is the same *feel*: a
real arm swing, a ball that rolls and curves believably, pins that fall differently every time, and a big
moment for a strike. It is also the first sport here that is not played over a net.

Playable mockup: https://claude.ai/artifact/8wWnEjC2e6GvCWADnL2f7r (private). Its source is in
`.superpowers/sdd/2026-12-24-bowling/` (git-ignored, throwaway: port the sizes, numbers and look, not the
structure).

## Goals

1. Hold, swing, and the ball goes by itself: no button to let go at the right moment.
2. Where the ball hits decides what falls. Nothing about the pins is scripted.
3. A wrist twist curves the ball, late, near the pins.
4. One player against the computer, or two to four people with a phone each.
5. The wait for a computer player's turn is short, and can be skipped.
6. Still 60 fps at 1080p, at most 450 draw calls.

## Non-goals

- Copying Nintendo's characters, hall, names, logos, music or screens. The look is our own.
- Everyone bowling at once, lanes with obstacles, 100 pins, online play. Any of these can come later.
- A left-handed bowler on screen. A left-handed player can play; the figure stays right-handed, as now.
- Changes to how tennis and badminton play.

## Approaches

1. **Scripted pins.** Work out the count from where the ball hits and play a matching fall. Cheap, but it
   repeats itself and looks fake up close, where bowling is watched.
2. **Our own physics.** No new library, but pins that lean, spin and knock each other are the hard part of
   a physics engine.
3. **A physics engine for the lane only (chosen).** Rapier, the build that gives the same result on every
   computer (`@dimforge/rapier3d-deterministic-compat`, Apache-2.0). Tried in the mockup: the same throw
   gives the same pins every time. It adds about 4.4 MB, so it is loaded only when bowling is picked.

## Rules

- Ten-pin scoring: 10 frames, two balls each, strike and spare bonuses, up to three balls in the last
  frame. Shorter games of 3 and 5 frames; their last frame also has the bonus balls. Default: 5 frames.
- Players take turns by frame. Highest total wins; equal totals are a draw.
- Pins are counted only when all of them are still (about 2 to 3 s after the hit, 7 s at most). Counting
  sooner scored a falling pin as standing in the mockup.
- Pins still standing are put back on their spots for the second ball.

## Throwing

- **Aim** with four buttons on the phone: move left and right, turn left and right. Arrows on the lane show
  the line. Both keep their setting between turns.
- **Throw:** hold the big button. The bowler gets ready and their arm follows yours. Bring your arm back,
  then swing it forward: the ball goes as your arm passes straight down. Letting go of the button before
  the forward swing puts the ball back; nothing is lost.
- **Speed** comes from how fast the arm swings, 16 to 38 km/h.
- **Direction** comes mostly from the aim buttons. A crooked swing moves it only a little.
- **Curve** comes from how the wrist turns around the moment the ball goes. A small twist does nothing, so
  a normal arm swing rolls straight. The ball slides on the oiled part and grips after about 12 m.
- **The phone buzzes** when the ball goes, when it hits the pins, and strongly for a strike.
- The phone's screen says to hold it tightly each time the button appears in a new game.
- **Keyboard**, for trying it without a phone: arrows, and a key to throw straight or curved.

What a real arm swing measures is not known yet. After the phone part is built, the user makes about 20
practice throws (straight, curved, soft, hard), and the numbers above are fitted to them.

## Physics

Real sizes: lane 18.29 m to the front pin and 1.05 m wide, pins 38 cm and 1.53 kg, ball 6.35 kg.
Steps of 1/120 s. The mockup's settings (`OPT` in `lane.ts`) are the starting point. A pin stands on a flat
round base shape: on a many-sided one it wobbled over by itself.

What the mockup's ball does at 27 km/h, with the front pin at 0:

| Throw | Result |
|---|---|
| Straight, 5 cm beside the middle | strike |
| Straight, dead centre | 9 |
| Straight, 20 to 30 cm off | 5 to 8 |
| Curved into the strike spot | strike |

Strikes must stay earned but not rare. Target for someone who aims well: a strike in about a third of
their first balls. Tune the pins' bounce, not hidden help for the ball.

## The computer player

It picks a line for the pins that stand and throws with some error in place, direction and curve. Average
over 10 frames, measured by simulation: Easy about 95, Normal about 130, Hard about 170, each within 10.
Its turn: a short run-up, then the ball. A tap on **Skip** (phone) or Space shows the result at once. The
result is the same either way.

## Look

- A bright bowling hall in the style of the sports complex: seven lanes, white arches, windows, wood, blue
  wall with the pinwheel and DOLANAN BOWLING, a rack of spare balls.
- The same figures, with a four-step run-up, a slide on the left foot and a follow-through. The players
  who wait stand beside the lane and react. Four player colours: orange, blue, and two new ones.
- Camera: behind the bowler, then after the ball, then over the pins, then on the bowler for a strike or
  spare. A cut, not a flight, back to the bowler.
- Score: a sheet with each player's frames along the top, and a small picture of the pins still standing.
- Calls: STRIKE!, DOUBLE!, TURKEY!, SPARE!, or the number of pins. A short slow-down as the ball hits.
- New sounds, made in code as now: rolling, one hit per falling pin (louder for more), gutter.

## How it fits the code

- `src/games/bowling/`: physics, scoring, computer player, match, scene. It imports only core and shared.
- Core changes, each one optional so tennis and badminton stay as they are:
  - a game may load something first (`load`), with a "Getting the lane ready" note in the lobby;
  - a game may be played **each for themselves**: its winner is a player, not a team, and the lobby offers
    Solo and Friends (2 to 4) instead of Versus and Doubles;
  - a game's scene may draw its own players, steer the camera and supply its own scoreboard.
- The match owns everything that decides the result, from its seed and inputs. Drawing never changes it.
- The phone protocol stays at version 4: only new optional fields and messages. An app older than 1.4 can
  still join; the lobby then says that player must update the app before bowling can start.
- If a phone drops out, the wait and the computer standing in work as they do now, at the next turn.

## Data

Matches and players are stored as now. Each throw is stored in a new table: match, player, frame, ball,
place, direction, speed, curve, the phone's own measurements, pins standing before and after, and the
delay. `npm run report` gets a bowling part: average, strikes, spares, gutters and spread of the throws.

## Stages

1. **Playable on the big screen**, by keyboard, against the computer: physics, scoring, hall, bowler,
   camera, score sheet, sounds.
2. **The phone:** new app 1.4 with the bowling screen and the throw. Then the practice throws and fitting.
3. **Two to four players, stored throws and the report.** Then a check of the whole branch by a fresh
   reviewer.

Each stage ends with all tests passing and something the user can try.

## My calls, for the user to check

- 5 frames as the usual game, because 10 frames against the computer takes a while.
- Turns go frame by frame, as in a real bowling alley.
- Direction comes from the buttons much more than from the swing.
- Nothing is lost when the button is let go too soon. The Switch game is stricter there.
- The computer's averages: 95, 130 and 170.

## Changed 2026-12-26: the throw

The user asked for better mechanics and physics, and said to go ahead. Measured first, with a pretend player whose arm and wrist vary as in the
21 real throws of 2026-12-24 (300 first balls each):

| First ball | Strikes before | Strikes now |
|---|---|---|
| Never aimed | 24% | 20% |
| Aimed, straight | 23% | 70% |
| Aimed, curved | 15% | 58% |

- **Aim counts.** The random wobble is a third of what it was, and the direction of the swing, which phones tell badly, counts for a ninth.
- **A curve is worth throwing.** It turns in late, in the last two metres (`GRIP`), so that a small difference in the arm's speed no longer takes
  it somewhere else. A firm twist, from 55 degrees, is always the full curve. The pins tumble a little more easily.
- **Speed** is now 20 to 38 km/h.
- **What to do better:** below the call stands a short note ("Too far left", "So close"), and the way a player's ball went stays on the lane while
  they aim the next one.
- The computer is tuned again to the same averages: 95, 130 and 169 over 80 games each.
- A strike in about a third of the first balls, the target above, is now about two in three for someone who aims well.

## Changed 2026-12-26: the hit

- **Camera:** it goes down to the pins with the ball, shakes a little as the ball hits, harder for a faster one, and rises to show what is left.
- **Shown again:** a player's strike, or a split they cleared, is shown again from behind the pins for 2.1 s (`REPLAY`). Space or another throwing
  key ends it. The phone's Skip button is not offered, as the app calls it "The computer's turn". Never for the computer's balls.
- **Suspense:** when one of the last two pins is about to fall, everything slows down for it, with a drum (`TENSE`). About one first ball in five.
- **Splits** are called, and "SPLIT SPARE!" when one is cleared.
- **Great moments** have a big yellow call, paper in the air, lights that change colour along the lanes and a fanfare: a spare a little, a strike
  more, two or more in a row the most. Someone who asked their system for less motion gets no paper, shaking or changing lights.
- **Sound:** the ball crashes into the pins, and pins ring like wood.

## Changed 2026-12-26: the hall, and a lane with obstacles

- **Polished lanes:** the hall is drawn a second time, upside down below the lanes, and they are seen through a little from above and a lot from
  low down (`GLOSS`). Sign, lamps, windows, pins, balls and blocks are all reflected. At most about 130 draw calls, of the 450 allowed.
- **Light:** warmer, with sun in the windows. `render/lights.ts` has all of it.
- **The last frame:** "Last frame" is called, the hall goes dark and spotlights come on over the bowler and the pins. Not in a game of one frame.
- **The other lanes:** those of the four figures who do not play bowl there; the balls and pins there are drawn, not worked out by the physics,
  and have nothing to do with the match. With four players only the balls and pins are seen. They stand still for someone who asked for less motion.
- **Obstacles** (`course.ts`), a choice in the lobby under "Lane", off by default. Ten arrangements from easy to hard, one for each frame and the
  same for everyone in it; a game of 3 or 5 frames has some of each. Orange blocks stand, purple ones slide. They start anew with each turn and
  are part of the physics, so that the same throw at the same moment is always the same. A ball that gets nowhere for 0.8 s is counted.
- The camera is higher with obstacles, to see over the bowler.
- **The computer** looks for the straight ball with the most room, for the moment its ball will get there. Its averages with obstacles, over 22
  games each: 61, 97 and 153. No target was set for them.
- **The record:** such a match is stored with `-special` after its mode and `special` in its rules, and the report shows it apart.
- No new app: the phone needs to know nothing about it.
