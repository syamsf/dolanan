# Archery: the fourth sport

Date: 2026-12-24. Status: approved 2026-12-24.

## Intent

The user wants archery like on the Nintendo Switch, with one phone for each player instead of two Joy-Cons, and
asked to take the concept, models and physics from there. As with bowling, that means how it plays and feels:
the look is our own. The aim is the calm, exact feeling of drawing a bow, reading the wind and letting go.

A throwaway test (`spikes/archery/`, `android/app/src/archery/`) was tried by the user on their phone, who
liked it. Their four shots were all held upright, all hit, and used the test's settings as they came:

| Measured | Value |
|---|---|
| Hand shake in the last half second | 0.07 to 0.25 degrees |
| Extra movement from lifting the finger | 0.1 to 0.3 degrees at full pull, 1.3 in the one half pull |
| Time to aim | 4 to 8 s |
| Longest wait between readings | 16 ms |

Four shots at 15 and 25 m are few. 40 m was not reached, so the far target is still to be judged by the user.

## What the Switch game does, and what we take

From reviews and guides, not from official instructions:

| There | Here |
|---|---|
| One hand aims, the other pulls; tension is felt; letting go shoots | The same with one phone |
| Three arrows at each target, 1 to 10 points by ring | The same |
| Further off and windier as the game goes on | The same |
| Wind changes between shots; aim against it | The same |
| Arrows drop: aim slightly above | The same |
| Pulling further brings the view closer and adds power | The same |
| Hidden targets worth 10 points | Hidden kites, our own idea of it |
| Four places; a mode with one shared moving target | Not now (see Non-goals) |

## Goals

1. Aiming feels as steady as in the test.
2. A full pull with a good aim always goes where it should: no random help and no random error for a person.
3. Wind and drop can be read from the screen and learned, not guessed.
4. One player against the computer, or two to four people with a phone each.
5. The wait for a computer player's turn is short, and can be skipped.
6. 60 fps at 1080p, at most 450 draw calls.

## Non-goals

- Copying Nintendo's characters, places, names, music or screens.
- Several places to choose from, a shared moving target, everyone shooting at once, online play. Later, if wanted.
- Two phones for one player.
- Changes to how tennis, badminton and bowling play.

## Approaches

1. **Taking turns, through the archer's eyes (chosen).** Whoever shoots has the whole screen, so a far target
   is big enough to aim at. It uses what bowling added: turns, a score for each player, skipping the computer.
2. **Everyone at once on a split screen.** No waiting, but each picture is a quarter of the screen, just where
   exact aiming needs size, and the renderer has one camera.
3. **One shared target.** Lively, but it needs four sights on one picture and rewards speed over care. A good
   party mode to add later on top of 1.

## Rules

- A game is 2, 3 or 4 targets with three arrows each. Usual: 3 targets, 9 arrows, 90 points at most.
- Points: 10 in the middle down to 1 at the edge, 0 for a miss. An arrow on a line counts as the higher ring.
- Everyone shoots three arrows at a target, then the next player does. Then all go on to the next target.
- Who goes later can learn from the arrows before theirs, so another player starts at each target: the first
  player at the first, the second at the second, and so on around. The score keeps its order.
- The highest total wins. Equal totals are a draw.
- Wind comes from the match's seed for each target and arrow: everyone gets the same, and it stays the same
  from before the pull until the arrow lands.

| Target | Distance | Wind | |
|---|---|---|---|
| 1 | 15 m | none | to get the feel |
| 2 | 25 m | 0 to 2 m/s | |
| 3 | 30 m | 1 to 3 m/s | goes slowly from side to side |
| 4 | 40 m | 2 to 5 m/s | |

The third target swings smoothly 1.2 m to either side of its place, 12 s for there and back, and does not stop
while the arrow flies: aim ahead of it, by 27 cm at its fastest. It is slow so that a TV's late picture (3 cm for
50 ms) hardly matters, and nothing is corrected for that.

The target face is 1.6 m across. It stands 3 to 9 degrees to one side and a little up from where the sight
starts, the same for everyone, so every arrow has to be aimed.

## Shooting with the phone

- **Hold:** upright like a bow, its back to the TV, in the front hand. Lying flat with the top edge to the TV
  works too; the game tells them apart when the pull begins.
- **Pull:** a finger on the dot slides down 5 cm. The phone ticks harder as the string tightens and is still
  while it is held still, because a steady buzz would shake the aim.
- **Aim:** the sight starts in the middle at each pull, so slow drift of the sensor never adds up. It then
  moves as the hand turns, one degree for one degree.
- **Let go:** lift the finger. The arrow leaves then, with the aim from 80 ms earlier, before the finger's movement
  shakes the phone.
- **A pull of less than a fifth** puts the arrow back. Nothing is lost.
- **Buzzes:** letting go; a hit, stronger for a better ring; a special one for 10.
- No time limit. A phone that drops out is handled as in bowling.
- **Keyboard**, for trying it without a phone: arrow keys aim, hold Space to pull, let go to shoot. As in
  bowling, Space skips the computer's turn.

The user has not yet tried drop, wind, 30 and 40 m, or the flat hold on a phone. Stage 2 checks each of them.

The test's settings are kept: medium smoothing (1.5 Hz at rest, quicker when moving), 1 to 1, the view turns
with the aim. They are not offered as choices in the game.

## Physics

An arrow flies as one point with its own speed, gravity and wind. Speeds and gravity are gentler than real
ones, so the flight can be seen and the drop is learnable:

- Full pull 70 m/s; less pull is slower, 35% of that at none. Gravity 5.9 m/s2.
- Wind pushes the arrow sideways, 0.5 m/s2 for each m/s of wind.
- The sight is true at 15 m with a full pull in calm air. So, at a full pull:

| Distance | Lands lower by | Wind of 3 m/s moves it by |
|---|---|---|
| 15 m | 0 | 3 cm |
| 25 m | 15 cm | 10 cm |
| 30 m | 27 cm | 14 cm |
| 40 m | 60 cm | 24 cm |

One ring is 8 cm. These numbers are a first guess to be tuned with the user; the shape of it is not.
An arrow that misses flies on and sticks in the ground or the bank behind the target.

## The computer player

It knows the right aim and shoots with errors: a hand that shakes, and a misjudged wind and drop that grow with
distance. Average of 9 arrows, measured by simulation: Easy about 45, Normal about 60, Hard about 75 of 90, each
within 3. Its arrows take about 3 s each. Skip shows the results of its remaining arrows at this target at once,
and they are the same either way.

## Look

- An outdoor range in the sports complex: grass, white arches, trees, the sunny sky, blue boards with DOLANAN
  ARCHERY. Target in white, black, blue, red and gold, on a straw pad with a wooden stand.
- **Pinwheels show the wind.** Our logo stands beside the target, turning faster and leaning more in more wind. The
  same is on the screen as an arrow with a number, big enough to read from the sofa.
- The same figures and player colours as bowling, with a bow: standing ready, drawing as the player's finger
  pulls, letting go, a cheer or a droop. Those who wait stand behind the line.
- Camera: behind the archer; into their eyes as the pull begins, closer as it goes on; after the arrow; close on
  the target with the score; then a cut back. Arrows stay in the target until everyone has shot at it, each in its
  player's colour.
- Score: each player's arrows for this target and their total, along the top.
- Calls: BULLSEYE!, THREE IN A ROW! for three tens, or the points.
- Sounds, made in code: the string tightening, the release, the flight, the hit, a cheer for a 10.

## Hidden kites

One small kite hides in each target's scenery, in one of several places picked by the match's seed: in a tree, above
the edge of the bank, on a roof. Hitting it is worth 10 points, as much as the middle, for a much harder shot. It is
then gone for the rest of the match, so nobody can collect 10 points with every arrow. The game does not mention
kites until one is hit.

## How it fits the code

- `src/games/archery/`: flight, scoring, wind, aim, computer player, match, scene. It imports only core and shared.
- The match owns everything that decides the result, from its seed and inputs. Drawing never changes it.
- **The phone sends what it measures** (how it is turned, how far the finger is, about 65 times a second) and the
  laptop turns that into an aim, so tuning does not need a new app.
- The protocol stays at version 4, with new optional fields and messages only. App 1.6. An older app can still
  join; the lobby then says that player must update before archery can start.
- Core changes, each optional so the other sports stay as they are: a sport may be shot with a bow (its own phone
  screen and inputs); a sport may bring its own recorder. The four player colours and what the bowlers do while they
  wait and cheer move from bowling to core, where both sports use them. Bowling's trace sending is not used here.
- The test is only a guide. Its code is removed once the real app screen works (end of stage 2).

## Data

Matches and players are stored as now. Each arrow is stored in a new table: match, player, target, arrow, distance,
wind, aim, pull, where it landed, points, kite, how the phone was held, hand shake, movement while letting go, time to
aim, and the delay. `npm run report` gets an archery part: average for each target, tens, misses, and whether misses
go mostly one way.

## Stages

1. **Playable on the big screen**, by keyboard, against the computer: flight, wind, scoring, range, archer, camera,
   score, sounds.
2. **The phone:** app 1.6 with the bow screen. The user plays a full game, and drop and wind are tuned.
3. **Two to four players, kites, stored arrows and the report.** Then a check of the whole branch by a fresh
   reviewer.

Each stage ends with all tests passing and something the user can try.

## My calls, for the user to check

- Players take turns, three arrows each.
- 9 arrows as the usual game. With two people that is about four minutes.
- One range with growing distance and wind, instead of several places.
- The sight is exact only at 15 m; beyond that you aim higher.
- The computer's averages: 45, 60 and 75 of 90 (since the first real games: 45, 70 and 80).
- Kites as the hidden targets, each to be hit once in a match.
- Another player starts at each target.
- The usual game includes the moving target; the 40 m one comes only in a game of 4.
