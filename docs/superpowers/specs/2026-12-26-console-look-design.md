# A polished look for archery, bowling and the sword duel

Asked for on 2026-12-26: characters, places, smoothness, models and animation that feel like a polished console sports game.
The user chose option A (our own characters, built in code), for archery, bowling and the sword duel only, and on 2026-12-26
said yes to the mockup (`.superpowers/sdd/2026-12-26-console-look/`, not in git). The mockup is what this has to look like.

## Why

- Today's players are simple shapes put together: joints show, clothes are paint on the body, hands are balls, all four have
  one build, and the face hardly changes.
- They go from pose to pose. Little gets ready before a move or settles after it, and nothing on them swings along.
- The light is even and a little cold, feet seem to float, and nobody in the stands moves.

## Goals

1. Four people one can tell apart from behind: build, hair, clothes.
2. Every main action has a wind-up, a hit or a release, and a follow-through, with the weight on the feet.
3. The players look alive between turns, and are happy or sad when it matters.
4. Feet stand on the ground, and the light feels warm.
5. 60 fps at 1080p with all four in view, at most 450 draw calls.
6. Nothing else changes: rules, scores, how hard the computer plays, recorded data, phone controls, app 1.8, what is sent to
   another screen. The same match gives the same result.

## Not now

- Tennis and badminton: they keep today's figure and today's light.
- Choosing or making your own character. New clothes per match.
- New rules, new sounds, new places.
- Any character, costume, name or logo that belongs to somebody else. The feel and the quality are the example, the look is ours.

## Approaches

1. **Our own characters, built in code (chosen).** One soft body per player, melted together from round shapes, moved by a
   skeleton. All ours, all alike in style, and it fits the bow, the ball and the sword to the centimetre. The most work.
2. **Ready-made models and animations.** Quicker, but they look like everybody else's, the styles do not match, and the moves
   have to follow a live phone, which bought animations do not.
3. **Only better light on today's players.** The quickest. The joints, hands and stiff moves would stay.

## What has been measured

On this laptop (RTX 2050), in the mockup's archery scene, with today's figure standing beside them:

| | A picture takes | Of that, moving the bodies |
|---|---|---|
| 1 new player | 2.3 ms | 0.2 ms |
| 4 new players | 3.4 ms | 0.4 ms |

There is 16.7 ms for a picture at 60 fps, so four at once are no problem here. A weaker computer has not been measured. A
player has 65 to 87 thousand points, and **making one takes 2 to 3 s**, so it must never happen during a match.

## Part 1: characters

**The four.** By place, in the colours they have today:

| Place | Colour | Hair | No. |
|---|---|---|---|
| 1 | orange | brown, swept to one side | 7 |
| 2 | purple | dark ponytail | 12 |
| 3 | blue | ginger curls | 9 |
| 4 | teal | bob | 21 |

Each has their own height, shoulders and hips. They wear the clothes of the sport: a shirt, shorts, arm guard and quiver for
archery; a two-tone bowling shirt and long trousers; a padded vest, helmet and knee pads for the sword. The sword duel has
two people, orange and blue as today: places 1 and 3. The team or player colour is the largest colour on them, so that far away it still says who is who.

**The body.** One surface with real sleeves, hems, fingers, shoes and hair, and soft shade baked into the corners. Clothes,
skin and face are painted by the graphics card. The face can blink, look at something, focus, smile, be surprised and be sad.

**How they are made.** By the build, not by the game:

- `npm start` and `npm run dev` make one file for each player and sport (10 files) if they are missing or their source has
  changed, and keep them outside git. The first time should take about half a minute (a guess from the 2 to 3 s each takes in
  the browser); later starts take no extra time.
- Goal: at most 30 thousand points a player and 1 MB a file, with no difference one can see at playing distance. If fewer
  points show in a close-up, the close-up wins and the file may be up to 2 MB.
- A sport fetches only its own files when it is picked, with the "Getting archery ready…" line that bowling already has. If
  they cannot be fetched, the lobby says so and the sport that was on stays. Another screen, also online, gets them the same way.
- The skeleton does not depend on the files. Tests in Node use it without any surface, so they stay quick.

**One figure for three sports.** A new folder `src/core/render/person/` holds the skeleton, the surface, the paint and the
moves. `Archer`, `Bowler` and `Fighter` keep their names and what the scenes ask of them, and use it inside. Today's
`figure/` folder stays for tennis and badminton. `core` still knows nothing of the sports.

**What has to stay exact,** and has tests today:

- The arrow points where the player aims, within 0.5 degrees, with a hand on the bow and one on the string, at every pull.
- The ball leaves the hand where the lane has it, within 6 cm.
- The sword is where the phone says, in the same picture: no smoothing or delay on it is added. The arm follows the sword, not
  the other way round. Hits are settled by the rules, as today, never by the drawing.
- The archer is hidden when the camera is too close, and the bow stays see-through over the target.

In part 1 the moves stay as simple as today's. It is playable and is looked at before part 2 begins.

## Part 2: movement

**Rules for every move.** The hips start, then chest, arm, hand. It goes a little too far and settles. Feet on the ground do not
slide, and the heel lifts when the leg needs it. Hair, ponytail, shirt hem and quiver swing after the body. A new move starts
from the pose they are in, so nothing jumps.

| | Main action | Also |
|---|---|---|
| Archery | step in, raise, pull with the back, focus, let go, hold, lower | shiver at a full pull held long; look at the hit; wait and watch the shooter; golden arrow |
| Bowling | four steps, swing, slide, release, hold the end, watch the ball | the short run of a quick throw; walk back; lean along with the ball |
| Sword | guard, cut and stab from the phone, block | step in and back; stunned; hurt; about to fall at the edge; falling; wet |

- **Waiting:** shift weight, look around, roll a shoulder, look at whoever plays. Each of the four has a habit of their own.
- **Winning and losing:** each of the four has their own cheer and their own way to be sad, from the mockup. The end of a match gets
  a longer one. Never mean to the other player.
- **Timing of the match does not wait for the drawing.** If a player throws or shoots early, the move is cut short or catches up,
  and the ball or arrow leaves on time.
- **Reduced motion** (the system setting the game already reads): no swinging extras, no leaning with the ball, short cheers.
- The moves use the time in the match and the picture time only, and never the match's own dice.

## Part 3: places and light

- **Light:** warm from the sun, cool from the sky, a thin bright edge from behind. Light from the sky all round, made once when
  the sport is picked. It belongs to the scene, so tennis and badminton stay exactly as they are.
- **Ground:** a soft dark patch under each foot, which gets smaller and fades as the foot lifts.
- **Crowd:** rounder people in the stands who sit, clap, wave and jump for a ten, a strike or a won round, and go "oh" for a miss.
  All of them in at most three draw calls, moved by the graphics card.
- **Archery:** fuller trees and bushes that move in the match's wind, butterflies by day. The four times of day stay, with a
  matching sky light each, and the target is as easy to see at night as at noon.
- **Bowling:** a warm hall, a clearer shine on the lane, a few people at the tables and the next lanes, softly lit.
- **Sword:** water with small waves and glints round the deck, boats and birds far off, a splash at a fall.
- Nothing that moves is near the target, the pins or the swords, so it does not pull the eye from the play.
- The number of lights stays the same during a match, and one light throws shadows, as today.

## Weaker computers

If most pictures of the last 3 s of a match took longer than 20 ms, on a screen that has shown it can do 60 a second, the game
steps down, one step at a time, and does not go back up until the sport is picked again: first fewer pixels on very fine screens, then half the shadow detail, then the crowd
sits still. Faces, hands and the play itself never change. Part 1 measures this with the graphics card slowed down in a test,
and builds only the steps that turn out to help.

*Changed while building part 3:* only fewer pixels helped, so that is the only step. It no longer waits until the screen has shown 60 a second, because a slow computer
never does. It tries, and gives the pixels back when the pictures do not get quicker by it.

## Tests and checks

- All tests of today stay, and the ones named under "What has to stay exact" run against the new players at 30 and 144 fps.
- New: each file has sound numbers (no holes in the surface, weights that add up to 1); no bone jumps between two pictures in
  any move or change of move; planted feet slide less than 1 cm; both hands stay on what they hold; the whole matches between
  computers give the same result as before this change.
- By eye, for each sport and each of the four: front, back, side and close, at the start, middle and end of each move, each
  time of day, two views side by side, and another screen.
- Speed at 1920×1080: four in archery and bowling, two in the sword duel, with one view and with two side by side. Picking a
  sport takes under 1 s on this laptop once the files are made.

## Order

Each part is a branch of its own, is played before the next one starts, and goes to master only when the user says so.

1. **Characters:** files made by the build, archery first, then bowling and sword. Includes the soft patches under the feet,
   because the new players look wrong without them, and the new light on the players alone.
2. **Movement:** bowling first (it has the largest move), then archery, then sword.
3. **Places and light:** the light of each place, crowd, trees and water.

## Left to the builder

The number of points within the limits above, how a file is laid out, how the build remembers what it made, which habit belongs
to whom, and the exact timing of moves, as long as they look like the mockup.
