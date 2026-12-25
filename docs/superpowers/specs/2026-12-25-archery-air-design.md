# Archery: living air, a better shot, new targets

Asked for on 2026-12-25: improve the look, the mechanics and the physics of archery, all three parts of the idea. It builds on
`2026-12-24-archery-design.md`; what is not named here stays as it is.

## Why

A shot is accurate but flat. You aim, let go, and a number appears:

- The thick bow covers the target when it is to the right of the sight.
- Nothing reacts to a hit, and at 15 m the arrow is there after 0.2 s.
- The wind stays the same for the whole shot, so there is nothing to watch or to wait for.
- A full pull is always the best, so how far to pull is no choice.
- The only one who played Normal and answered found it too easy (one game, 74 to 63).

## Goals

1. Every shot feels like something: the bow, the flight, the hit.
2. The wind can be seen in the world, and choosing the moment matters.
3. The arc can be seen, and there is a target where it decides the shot.
4. A game can still be won with the last arrow.
5. Still no random help and no random error for a person: a good aim always hits.
6. App 1.8 works as it is. 60 fps at 1080p, at most 450 draw calls, less than 4 KB for a moment sent to another screen.

## Not now

- Hand shake that is made up, tiredness, or a time limit.
- Marks on the sight that say how far an arrow drops.
- Everyone shooting at once. More places than this one.
- Changes to the other sports.

## Approaches

1. **Three stages on the archery we have (chosen).** Each can be played when it is done. The arrow stays a formula, so a shot
   is settled as it leaves and is the same on every screen.
2. **A full simulation of the arrow,** step by step, with air resistance and gusts in flight. More real, but nobody could see the
   difference in 0.8 s, and matches between two screens would be harder to keep the same.
3. **Only the look.** The quickest, but the wind and the pull would stay without a choice.

## Part 1: a better shot

- **Bow:** thinner, and see-through where it would cover the target. It kicks as the string is let go, and the string swings out.
- **Arrow:** it bends a little to and fro as it leaves, and draws a thin trail. The trail of your last arrow stays, faint, until your
  next one leaves, so that you can learn from it. Others do not lose sight of the target by it: it fades while they aim.
- **Hit:** the target rocks on its stand, the arrow quivers and comes to rest, and a few bits of straw fly. The better the ring, the
  stronger. A miss throws up a little grass.
- **A ten:** the last part of the flight goes in slow motion, for less than half a second, then a burst in gold and a cheer.
- **Each target has its own light:** morning at 15 m, noon at 25 m, sunset at 30 m, and night with paper lanterns at 40 m. The
  face of the target keeps its exact colours, and is as easy to see at night as at noon.
- **Grass** that moves in the wind, and flags beside the range.

## Part 2: living air

**A slower arrow,** 50 m/s at a full pull instead of 70, and gravity 7 instead of 5.9 m/s2. The sight stays true at 15 m. At a full pull:

| Distance | In the air | Lands lower by | Before |
|---|---|---|---|
| 15 m | 0.30 s | 0 | 0 |
| 25 m | 0.50 s | 35 cm | 15 cm |
| 30 m | 0.60 s | 63 cm | 27 cm |
| 40 m | 0.80 s | 1.40 m | 60 cm |

**Gusts.** The wind rises and falls while you aim, always to the same side at one target:

| Distance | In a lull | In a gust | A gust moves an arrow by |
|---|---|---|---|
| 15 m | none | none | 0 |
| 25 m | 0 to 1 m/s | up to 3 m/s | 13 cm |
| 30 m | 1 m/s | up to 4 m/s | 25 cm |
| 40 m | 2 m/s | up to 7 m/s | 78 cm |

- One ring is 8 cm. Wind pushes with 0.35 m/s2 for each m/s.
- A lull comes at least every 8 s and lasts at least 1.5 s. Nobody has to wait longer for a good moment.
- **An arrow flies in the wind that its archer saw as they let go,** all the way. What you see is what you get, also at another screen.
- **Fair:** the pattern comes from the match's seed and begins anew with each player's turn at a target. Everyone gets the same.
- It is seen in the grass, the flags, the pinwheel and leaves that blow past, about half a second before it is at its strongest, and on the
  screen as an arrow with a number, as today.

## Part 3: new targets

A game is 2, 3 or 4 targets, as before. What stands there comes from the match's seed, the same for everyone in it:

| | Distance | What stands there |
|---|---|---|
| 1 | 15 m | The usual target, still and without wind |
| 2 | 25 m | The usual target, or balloons |
| 3 | 30 m | Over the hedge, the swinging target, or the one that slides from side to side as today |
| 4 | 40 m | The usual target at night, in strong wind |

- **Balloons:** five on strings, leaning and bobbing in the wind. Big ones are worth 5, middle ones 8, and a small golden one 10. Each arrow can
  pop one. Everyone gets all five.
- **Over the hedge:** a hedge 2 m high stands half way, and the target low behind it. A pinwheel on a pole shows where its middle is. A half
  pull goes over in an arc and can hit the middle; a full pull is too flat for more than the top rings. Beside the sight a small arc
  shows how far the string is back. An arrow that hits the hedge stays in it.
- **The swinging target:** hangs on two ropes from a frame, 1.2 m to either side. An arrow gives it a small push that can be seen and never
  changes where it is counted.
- **The golden arrow:** everyone's last arrow of the match is golden and counts double. So the most is 70, 100 or 130 points.
- The hidden kites stay.

## The computer

It misjudges the wind and the drop, as before, and now also the pull at the hedge. On Hard it waits up to 2 s for a lull, on Normal
sometimes, on Easy never. Average over 3 targets, by simulation, each within 3 of 100: Easy 50, Normal 70, Hard 82. These are first guesses,
to be set again once real people have played. Its arrows still take about 3 s, and can be skipped.

## Data

The table `arrows` gets the kind of target, the wind in a gust and in a lull, and whether the arrow was golden. Old rows stay. The report keeps
old and new games apart by their settings, and says how often each kind of target is hit and whether people shoot in a lull.

## Tests

- The same match from the same seed at any frame rate, with all kinds of targets.
- Everyone gets the same wind, balloons and targets, in any order of players, and after a pause or a drop-out.
- From every start there is an aim that hits the middle, for every kind of target, wind and distance.
- At the hedge: 10 points can be reached with a half pull, and no more than 3 with a full one.
- A lull at least every 8 s, for many seeds.
- A shot at another screen meets the wind and the target that its archer saw.
- The levels, by simulation. The older games in the database are still read.
- Pictures of each light and target, looked at; speed and draw calls measured.

## Stages

1. **The shot and the light** (part 1). No rule changes.
2. **Living air** (part 2), and the computer's levels.
3. **New targets, the golden arrow and the report** (part 3). Then a check of all of it by a fresh reviewer.

Each ends with all tests passing and something to try. Putting anything into master or on GitHub is asked first, each time.

## My calls, for the user to check

- The wind of an arrow is fixed as it leaves, so a gust never spoils a good shot in the air.
- The golden arrow is the last one of the match, not one at each target.
- What was a fixed list of targets now differs from game to game, apart from the first and the last.
- Night comes only in games of 4 targets. In the usual game of 3 the last target is at sunset.
