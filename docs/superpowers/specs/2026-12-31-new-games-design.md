# Nine new games: pickleball, padel, golf, volleyball, table tennis, boxing, basketball, gasing, billiards

Date: 2026-12-31. Status: **a proposal, not approved yet; no game code**. Mockup to play, all nine in one page: https://claude.ai/artifact/CSARZLhqXj9HN1KDDDkeo9 (private).
Its source: `.superpowers/sdd/2026-12-31-new-sports-2/` in the worktree `.worktrees/new-sports`, branch `feat/new-sports` (not in git; the first mockup is beside it, without `-2`): `node build.mjs`; `OUT=folder ./shots.sh a b ... m` takes pictures; `OUT=folder ./strips.sh swing side putt serve dink back fore smash tray` takes movements frame by frame; `node run.mjs rally.check.ts`, `golf.check.ts`, `golfplay.check.ts` and `cue.check.ts` measure pickleball and padel, golf and the hands at billiards; `node run.mjs sim.check.ts [games] [matches]` plays with pretend players; `PART=one|two|three GPU=1 node --experimental-transform-types input.check.ts` tries real mouse and key events; `strip.ts` takes a movement frame by frame.

**Decided by the user:** the first six games, and a mockup and a plan first; then, after seeing the second mockup and the new hands at billiards ("it's already okay"), pickleball, "paddle" and golf, made the same way. "Paddle" is read here as **padel**, the one in a glass court. After the first mockup (2026-12-31): volleyball, table tennis and boxing were odd in their movement and should play, move and look like the Switch sports games; basketball was better, and should go the same way; gasing and billiards were good, and should get better play, movement and physics, with charms. All else here is a proposal. As always: the feel of those games, with our own players, places, names and sounds.

**Why these six belong together:** each is about one movement of the hand that everybody knows, and none of them needs explaining. The first four and billiards are Sports; gasing opens Traditional.

## What was wrong, and what the second mockup does

Seen frame by frame, the first mockup's players slid into poses with their arms only, and their feet did not follow. Now every movement is a clip of whole-body poses timed to the hit, as the strokes of tennis are: wind-up, hit with the hand really on the ball, follow-through, and feet that run and plant (`athlete.ts`, on top of the game's own `Stride`, `Mover`, `Flow` and `Gaze`). A hard hit stops the picture for a blink.

What was learnt from the Switch games (Nintendo's own pages, reviews): volleyball is toss, hit, bump, set, spike, block, with a "quick" when one jumps before the set; table tennis is about corners, spin and a power shot at the end; boxing has face and body punches, a guard, dodging, a stamina gauge, knockdowns, and shows your own player see-through from behind; basketball has two against two on half a court (dribble, pass, steal, block, dunk) and a three-point contest for four.

## The games

| Game | Who | One match | The phone | What makes it more than timing |
|---|---|---|---|---|
| **Pickleball** | 2 against 2 | First to 11 | Lift softly, swing sideways, or swing down | The kitchen: a ball that lands there has to bounce first, so nobody can stand at the net and smash. Soft balls until one pops up, then smash; hitting a low ball hard goes wrong |
| **Padel** | 2 against 2 | First to 7 | Lift for a lob, sideways into the corner, down to smash or at their feet | The ball comes back off the glass, so there are two moments to hit: now, or after the wall. A lob over them wins the net; a perfect smash leaves the court |
| **Golf: three holes** | 1 to 4, by turns | 3 holes, later 9 | Turn to aim, swing back as far as it needs, swing through | Wind, four clubs, grass, sand and water, slopes on the green, back spin; a crooked swing bends the ball, too hard a one goes wild |
| **Golf: nearest the pin** | 1 to 4, all at once | 5 balls each | The same | Everybody swings when they like, at a round target on an island; the wind grows |
| **Volleyball** | 2 against 2 | First to 7 | Up to toss, then swing to serve; lift to receive, set or block; up, then down to spike | A jump during your partner's set is a quick spike; a perfect serve is a rocket |
| **Table tennis** | 1 against 1 | First to 11 | Brush up, chop down, or swing sideways | Corners make the other one run; each spin wants another answer; a high ball is to be smashed |
| **Boxing** | 1 against 1 | 3 rounds of 40 s | Punch ahead, sideways, up or down; tilt to lean; upright to guard | Guard up: hit the body, guard down: hit the face; the same punch three times is read; leaning away opens a counter; two knockdowns win |
| **Basketball: shoot-out** | 1 to 4, all at once | 4 times 15 s | Lower it, flick at the top of the jump | One hoop for all, so balls bump; the last ball in the air counts double |
| **Basketball: two against two** | 2 against 2 | First to 11, or 90 s | The same, and sideways to cross over or steal | Dunks near the hoop, passes, steals, blocks, 14 s to shoot |
| **Gasing** | 1 to 4, all at once | 5 rounds | Small circles to wind, flick down to throw, tilt and flick, lift for the special move | A bowl with a rail to ride and three gaps; tops crack and burst; a special move for each of the three tops; a charm before every round |
| **Billiards** | 1 against 1, taking turns | 4 balls each, then the black | Turn to aim, pull back, push ahead | Real spin, chosen on the white ball; trick shots earn charms; or classic, without them |

The mockup's matches are shorter: pickleball, padel and volleyball to 5, table tennis to 7, gasing 3 rounds.

### Rules worth knowing

- **Pickleball:** the serve and the return both have to bounce, as in the real game; after that both pairs come up to the kitchen's line by themselves. A serve is under the hand.
- **Padel:** the ball has to touch the floor before the glass. The ends and the corners are glass (2.6 m), above them and along the sides is a fence, which gives less back. The pair at the net has the better place; a lob changes that.
- **Golf:** the club that fits is chosen already, and a flag on the power bar shows how hard it takes without wind; the rest is up to the player. Who is furthest from the pin goes first. Water costs a stroke. A swing that stops at the ball gives back spin, as on the Switch.
- **Gasing, points:** out through a gap 2, straight after a ride on the rail 3, burst 2, last one spinning 2. Specials: heavy shakes the bowl, wide pulls all others in and takes their spin, light strikes three times. Eight charms: iron tip, rubber rim, thorns, feather, magnet, second wind, anchor, ember. Lights in the bowl give spin or fury.
- **Billiards, hands:** the cue leads. The feet stand beside its line, the left hand makes a bridge on the cloth or the rail, the right one has the butt. A white ball too far away gets a rest stick. When aiming, one sees one's own left hand on the table. Who waits holds their own cue upright.
- **Billiards, charms** (one to begin with, three at most, one a shot): long sight, wide pockets, magnet, ghost ball, bomb, heavy ball, one more go, shaky hands. A bank, a combination, a kick shot, two balls at once, or the other one's foul earns one.
- **Boxing.** With one phone, the way it goes says which glove hits; straights take turns. Soft gloves, stars, no blood, as in the sword duel.

## Approaches

**The hand: how the page learns what it did**

| | For | Against |
|---|---|---|
| **A. The stream of the sword duel** (recommended) | The app of today (1.24) already sends turn and push about 100 times a second, so every movement can be tried with no new app; one place to read them all | The page has to tell the movements apart |
| B. The `swing` message of tennis | Known and quick | It says neither up nor down (that is only measured while calibrating), so no spin, set or uppercut |

**Pickleball and padel**

| | For | Against |
|---|---|---|
| **A. One way of playing under both, courts and shots their own** (recommended, so in the mockup) | One ball, one way to move four players, one set of strokes; the second game costs about half | They have to be kept apart by their rules, not by paint |
| B. Two more courts for tennis | Least work | They would be tennis with another floor: no kitchen, no glass |

**Golf**

| | For | Against |
|---|---|---|
| **A. Both ways, nearest the pin first** (recommended, both in the mockup) | Nearest the pin is one island and 70 s, everybody at once, and proves the swing; the holes come after | Two things to build |
| B. Only the holes | The golf people know | Three out of four wait while one plays |

**Basketball**

| | For | Against |
|---|---|---|
| **A. Both ways, the shoot-out first** (recommended, both in the mockup) | The shoot-out is ready soon, and delay hardly matters there; two against two is the real match | Two against two is as much work as another game |
| B. Only the shoot-out | Least work | No defending |

**Moving about in two against two, with a phone**

| | For | Against |
|---|---|---|
| **A. Tilt to run, flick for the rest** (recommended) | One hand, no looking down | Running and flicking may disturb each other: part of the trial |
| B. A thumb on the phone's screen | Exact | Eyes leave the screen; the phone cannot be flicked freely |

**Order of building**

| | For | Against |
|---|---|---|
| **A. One game after the other, each finished and played before the next** (recommended) | What one teaches goes into the next, as with the six games there are | The last ones come late |
| B. All nine to a first version, then all nine better | Something of everything soon | Nine unfinished games at once, and no word on how any of them feels |

## How it fits in today's code

- Nine new folders in `src/games/`, each with `index.ts`, its rules, its scene, `tile.jpg` and `panel.jpg`, and one line in `src/games/index.ts`. The wall of the selector was made for more than 30.
- **All games' code is one file today** (1.45 MB for six). With fifteen it would more than double before anybody has played, so each game gets its own file first.
- **Everybody at once is new.** `each` takes turns today, and alone there are only two places (`activeSlots` in `src/core/lobby.ts`). Basketball, gasing and golf's nearest the pin all need four, filled with the computer.
- **Pickleball, padel** and **volleyball** have the four places of doubles, and the first two can read the phone much as tennis does, with up and down on top. **Table tennis** and **boxing** can use `two`, split screen and a friend's screen as the sword duel does. **Billiards** and **golf's holes** take turns as bowling does.
- **Golf's land** is one set of rules (where grass, sand and water are, and how high) that the ball, the picture and the map all use, so what one sees is what the ball meets.
- The phone gets a screen for each game (what to do now, and buzzes), so one new app version for each game or for a few together. The movements themselves need none.
- Stored matches, the report and the pictures of how to hold the phone (`guide`) come with each game, as for the others.

## What could go wrong

1. **Movements that look alike.** A straight and a lean, a set and a block, a lunge and a tilt. Tried with the user's own hand before any game is built (stage 0). If two cannot be told apart, the game changes, not the reader.
2. **Delay in table tennis.** The ball is slowed down, and hits are judged by the phone's own time, as in tennis. A smash gives least time, about half a second.
3. **Boxing in a small room.** People stand next to each other and punch ahead. The lobby has to say so, and short punches must count as much as long ones.
4. **Pushing a phone ahead** (billiards, a straight) must not let it fly: only a short, quick push is asked for.
5. **Levels.** Pretend players still win every match of volleyball, table tennis and boxing; two against two they win about 5 in 6, billiards about half, and gasing, against three at once, about 1 in 5. The levels are set when each game is built, from stored matches.
6. **Many games with a racket.** With tennis, badminton, table tennis, pickleball and padel there are five. Each needs its own reason to be picked: the kitchen, the glass. If a friend cannot say after one match what is different, it is not ready.
7. **A golf swing in a small room.** A phone is swung wide, near other people and lamps. Half a swing has to be enough for full power, and the lobby says to make room.
8. **Power by the hand.** How far back is easier to repeat than how fast; which of the two the phone can tell better is part of stage 0.
9. **Nine ways of moving a player.** Clips for each game are the biggest part of the work now, more than the rules.

## Stages

Each stage only after the user's word on the one before.

- **0. A trial with the phone.** One throwaway page that asks for each movement a few times and records it: about 25 short takes, one sitting. No new app. It decides which movements stand.
- **1. Room for more games.** Each game's code in its own file; alone against three computers for games where everybody plays at once. The new way to move a player (`athlete.ts`) goes into the core here, with tests. Nothing to see for players, but the first page gets lighter.
- **2. Boxing.** Closest to what is there (the sword duel), so it proves the reader of movements with the least new around it.
- **3. Basketball, the shoot-out.** The first where everybody plays at once, with the simplest movement.
- **4. Gasing.** The same, with more to do.
- **5. Table tennis.** By then the spin has been read in many hands.
- **6. Volleyball.** The most movements and the most players: last of the quick ones.
- **7. Billiards.** Slow, alone in needing a calm hand, and it waits for nothing.
- **8. Basketball, two against two.**
- **9. Pickleball.** Its phone movements are nearest to tennis, which is there and works, so it could also come much earlier: right after 1, as the quickest new game to have.
- **10. Padel.** On top of 9: the glass, the fence, the lob.
- **11. Golf, nearest the pin,** then **12. the holes.**

Within each game: keyboard and computer first; then the phone; then friends, a friend's screen, stored matches and the report.
**Proposal for the order with the three new ones:** 1, pickleball, padel, golf nearest the pin, boxing, shoot-out, gasing, table tennis, golf's holes, volleyball, billiards, two against two. The user has not chosen an order yet.
**Any of 2 to 12 can change places,** except that padel comes after pickleball, and that basketball, gasing or nearest the pin, whichever comes first, brings the four places with it.

**Measured, the three new ones** (pretend players, median): pickleball 93 to 106 s with about 10 hits a point, padel 80 to 112 s with about 12, three holes 158 to 166 s, nearest the pin 70 s. They win every match of pickleball and padel, 10 of 12 rounds of three holes, 6 of 12 at nearest the pin: the first two are still too easy.

**Measured in the second mockup** (pretend players, median): volleyball 71 to 78 s, table tennis 71 to 96 s, boxing 43 to 49 s, shoot-out 71 s, two against two 83 to 90 s, gasing 67 s, billiards 101 to 121 s, without the time a person takes to aim. On the user's laptop all of it ran at 60 pictures a second in full size.

## Not in this proposal

Items in the ball games, tournaments, more than one hoop, doubles in table tennis, and any other game that waits for a word (Warung, Kelereng).
