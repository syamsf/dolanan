# Sword duel: the fifth sport

Date: 2026-12-25. Status: approved 2026-12-25.

## Intent

The user: "for the next games is 'Sword duel'. take the concept, models, physics, and probably a better version from
chambara nintendo switch". As with the other sports that means how it plays and feels. The look, names and places are our own.

Two people stand on a deck over the water, each with a foam sword. The phone is the sword. Swing past the other one's guard
and knock them into the water.

A throwaway test (`spikes/sword/`, `android/app/src/sword/`) was played five times by the user on their own phone, once with
Dolanan 1.7 and four times with an app of its own. What it showed decides most of this design:

| Question | Answer from the recordings |
|---|---|
| Can the sword follow the hand? | Yes. Usual delay 6 to 23 ms on good Wi-Fi |
| Are swings seen? | Yes. 270 deg/s and 55 degrees of way catches them; lifting the sword is told apart |
| Can a stab be told from a swing? | Yes. Stabs push 1.0 to 1.7 m/s along the blade, swings stay below 0.6 |
| Must a finger stay on the screen? | No, and it should not: with a thumb the grip was lost 9 times in one game |
| Is the fight balanced? | In the last game: of 7 attacks 3 blocked, 1 clash, 1 half blocked, 2 hits; 8 of 20 swings were clean hits |
| What spoils it? | Bad Wi-Fi: on another network the delay went up to 3 s and the fight could not be judged |

Not yet tried by anyone: two people against each other, the stab rule below, rounds, and the shrinking deck.

## What the Switch game does, and what we take

From guides and fan pages, not from official instructions; they do not agree on everything.

| There | Here |
|---|---|
| Hold the sword across a swing to block it; a swing along the guard gets through | The same |
| Being blocked leaves you stunned | The same |
| A stab pushes hard, but any guard stops it | The same |
| Knock the other one off the platform; two rounds win | The same |
| A button must be held to guard | No button: a sword that is held still guards |
| A round of 45 s, then a draw, and a small platform to decide | No draws: after 45 s the deck itself gets smaller |
| Three kinds of sword | One. Others later, if wanted |

## Goals

1. The sword on the screen follows the hand: at most 80 ms behind it at home, on good Wi-Fi.
2. A clear swing always counts, and moving the sword to guard or lifting it never does harm.
3. A player can always see why something happened: what to swing at, what to block, and what went wrong.
4. One player against the computer, or two people against each other, at one screen or online.
5. No single trick wins: not only stabbing, not only guarding, not only swinging left and right.
6. It says so when the Wi-Fi is too slow, instead of feeling unfair.
7. 60 fps at 1080p, at most 450 draw calls, also when the screen is split.

## Non-goals

- Copying Nintendo's characters, places, names, music or screens.
- Two swords, a sword that is charged up, fights against many opponents, walking around. Later, if wanted.
- Three or four players in one match. Later: the winner stays and the next one comes.
- A phone without a gyroscope.
- Changes to how the other four sports play.

## Approaches

**Who decides what was a swing**

| Approach | For | Against |
|---|---|---|
| **A. The phone sends what it measures, the laptop decides** (chosen) | Every tuning so far needed no new app; games can be replayed from recordings | 100 small messages a second |
| B. The phone finds the swings itself, as in tennis | Little to send | Each change needs a new app, and the sword on the screen needs the data anyway |

**How two people see it**

| Approach | For | Against |
|---|---|---|
| **A. Split screen, each from behind their own fighter** (chosen) | Left and right are right for both; the same view as alone and online | Half the picture each |
| B. One picture from the side | Everyone sees all of it | It is hard to read the slope of a guard, and one player's swings go the wrong way |

**What keeps stabs in check**

| Approach | For | Against |
|---|---|---|
| **A. Any guard stops a stab** (chosen) | One simple rule, the same for people and the computer, as on the Switch | Not yet played |
| B. As in the test: through any guard, but weaker | Played and liked | Nothing ever punishes it; stabbing alone wins |
| C. A second stab soon after the first is sidestepped | Keeps B's feel | A hidden rule to learn |

C is what was first suggested to the user. A replaces it since the rules of the Switch game were looked up.

## Rules

- A match is won by whoever first wins 2 rounds (usual) or 3. A round ends when someone falls off the deck.
- Nobody walks. Each hit pushes the one who was hit back, and the other one follows. So the fight moves along the deck,
  and drifts slowly back to the middle.
- **Guard:** a sword that is held still, or moves slowly, guards. Pointing it straight at the other one is no guard.
- **Swing:** judged by the angle between its line and the guard, the same for both players:

| Angle to the guard | | What happens |
|---|---|---|
| Along it (to 35 degrees) | **Hit** | Pushed 0.45 to 1.2 m, more for a faster swing |
| Between | **Glance** | 0.45 of that |
| Across it (its nearest of the four lines is square to the guard) | **Blocked** | No push; whoever swung is stunned for 0.9 s |

- **Stunned:** no guard and no swing. A hit on someone stunned is a **counter** and pushes 1.5 times as far.
- **Stab:** pushes as far as a counter, stops an attack that has begun, and cannot be aimed wrong. But any guard stops it, and
  then whoever stabbed is stunned. It is for the moment when the other one has no guard.
- **Clash:** both swing at the same time (within 0.15 s) along crossing lines: nobody is pushed. If they do not cross, both are hit.
- **After a hit** the one who was hit can guard again after 0.2 s, before the next swing can come.
- **45 s into a round** the outer boards of the deck start to fall away, a ring every 8 s, after a warning. The smallest deck is as
  wide as two hits, so no round lasts long. If both fall at once, the round is played again.

**Added in stage 2, measured with a pretend phone:**

- **Too wild:** from the 4th swing within 1.6 s on, hits push only 0.4 times as far, and the computer cuts at once. Without this,
  whoever slashes about without a pause wins 75 of 100 matches, also on Hard; with it 17 to 30.
- **Parry:** a sword on the move stops the computer's cut (a clash) when it crosses it by 45 degrees and was at rest for 0.15 s shortly before.
- **Against the computer's cut** a person's guard blocks from 46 degrees across on, not only at the nearest square line: the five real guards
  meant to stop one stood 30 to 43 degrees off the yellow line.

The guard angles, pushes, stun, counter and the 0.2 s are as the user played them in the test. New and to be tuned: the stab, the clash's 0.15 s, and the
shrinking deck.

## Playing with the phone

- **Hold:** like the handle of a sword, the top edge is the blade. Nothing to press.
- **Each round begins with a salute:** "Point your sword at the other one". Once it has been held still for half a second the game knows
  where the TV is, and the round begins. After 5 s it begins anyway. This replaces the volume button, which the user forgot in
  one game. The button still works, at any time.
- **It buzzes** for a hit given, a hit taken, a block, being blocked, and falling. Each feels different.
- **The phone's screen** shows the score, in dark colours, and ignores touches, since a hand is around it. Back twice leaves.
- **Before the first match** it says: "Hold on tight. Keep two big steps away from each other."
- **Slow Wi-Fi:** when the sword is more than 0.6 s late the fight stands still: "Waiting for Ann's phone". When it is usually more
  than 0.15 s late over 5 s, a small sign says "Slow Wi-Fi: move closer to the router".
- A phone that drops out is handled as in tennis: wait, then the computer takes over.
- **Keyboard**, for trying it without a phone: arrow keys hold the sword (two together for a slant), Space swings along it, S stabs.

## The computer player

It lives by the same rules and sees only what a person could see. It guards, changes its guard, looks at how the player holds the
sword, winds up, and cuts. A stunned player gets a quick cut.

| | Easy | Normal | Hard |
|---|---|---|---|
| Warning before a cut | 1.2 s | 0.9 s | 0.65 s |
| Cuts where the guard is open | 1 in 2 | 3 in 4 | 9 in 10 |
| Holds one guard for | 1.6 to 2.8 s | 1.1 to 2.2 s | 0.7 to 1.5 s |
| Guards against the player's favourite swing | never | 3 in 10 | 5 in 10 |
| Help lines | green and yellow | green and yellow | none |

Normal is the test's last version. The first match on a phone begins gently: it only guards until it has been hit 3 times.

Once its cut has begun, a swing only glances off it and the cut still comes: a quick turn to guard looks just like a swing in
the recordings. A stab does stop it. This is only for the computer, because a person gives no warning.

A pretend player who plays like the user's recordings should win about 75, 50 and 25 of 100 matches. To be measured by simulation,
then checked against real games.

**Help lines.** Green, on the other one's guard: swing along this. Yellow, in front of you: hold your sword like this. They are not shown
between two people: there you read the other one's sword. That sword is drawn exactly as it is judged.

## Two people

- **At one screen:** split, orange left and blue right, each seen from behind.
- **Online:** each screen shows its own view, as in tennis. The laptop runs the fight.
- **Fair timing:** a swing is judged by the guard at the moment it was made. The laptop waits until the other phone has told what it did
  then, at most 0.15 s at home and 0.3 s online.
- Online, a player sees the other sword a little late. So a guard counts if it was right either then, or as the one who swung saw it.
  In doubt the guard wins. Both sides have the same rule.
- **Found while building:** between two people the time someone is without a guard after a hit counts from when the swing was made, not from
  when the laptop had heard both phones. Otherwise the wait for the other phone adds to it, and whoever waves the sword about wins 98 of 100
  against someone who guards; now at most 35.
- **Found by the review:** with one player far away, the one at the laptop wins more often: with pretend players of equal skill who swing at what
  they see, about 3 to 1 at 0.25 s late. Most of it is the delay itself; the rule that a far player's swing meets two guards adds some, and
  most when both swing at random (209 to 88 at 0.3 s, against 148 to 135 with only the real guard). To be judged again once real friends have played.

## Look

- A round wooden deck on posts in the water, in front of the sports complex: its white arches, trees and towers, the sunny sky.
  Floats and blue boards with DOLANAN SWORD, pinwheels at the edge.
- The same figures and player colours as in the other sports, with a soft helmet and vest. Foam swords in the player's colour with a
  white tip. Nobody gets hurt: they stagger, wave their arms at the edge, fall with a splash, and climb out laughing.
- The figure follows the hand: both hands on the sword, the body turns with it.
- **Camera:** over the player's right shoulder, so that both swords can be seen. A short slow-motion on a hit, longer on a fall, and
  the fall seen from the side. In a split screen no camera leaves its half.
- **Score:** rounds won, as dots beside each name, and the round's time.
- **Words:** HIT!, GLANCED, BLOCKED, BLOCK! HIT NOW, COUNTER!, STAB!, CLASH!, SPLASH!
- **Sounds**, made in code: the whoosh of a swing by its speed, the thump of foam, a clack for a block, creaking boards, the splash, a cheer.

## How it fits the code

- `src/games/sword/`: rules, match, computer player, scene. It imports only core and shared.
- `src/core/swordHand.ts`: turns what a phone measures into a sword, swings and stabs, as `bowHand.ts` does for the bow. It is
  the test's `sword.ts`, cleaned up.
- The match owns everything that decides the result, from its seed and inputs, and gives the same result again from the same inputs.
- **Core changes,** each optional, so the other sports stay as they are: a sport may be played with a sword (own phone screen and
  inputs); a sport with its own scene may give a camera for each side, for split screen and online; a sport may be for two only,
  so the lobby offers just "Solo" and "Versus".
- **The protocol stays at version 4,** with a new phone message `blade` (time, turn, and two readings of six numbers), and a new field in
  `state` that says that this phone is a sword now. About 100 messages a second, half of what the online door allows.
- **App 1.8.** An older app can still join; the lobby then says that this player must update before a sword match can start.
- The test, its build type and its app's code are removed once the real screen works (end of stage 2). The user can then uninstall "Sword test".

## Data

Matches and players are stored as now. Each swing, stab and computer's cut goes to a new table `strikes`: match, round, player, time, kind, line, real
angle, the other one's guard, result, strength, push, distance to the edge, and the delay. `npm run report` gets a sword part: results by
kind, favourite lines, how many cuts were blocked, how long rounds last, and the computer's share of wins at each level.

The motion itself is not stored in the database.

## Tests

- The rules as a table: every pair of line and guard, stabs against a guard and without, counter, clash, both falling, the shrinking deck.
- **The user's real moves:** short pieces of the recordings (numbers of motion only, no name) go into the tests: the same swings and stabs
  must be found, and lifts must not count. They would be in the public repository.
- Seen from the other side everything is the mirror image: the same fight with sides swapped gives the same result.
- Following the yellow line blocks every cut. Three quick swings never end a round. Only stabbing, only guarding and only swinging
  from side to side each lose against Normal, over many simulated matches.
- Late, uneven and missing phone data: nothing counts twice, nothing is judged before the other phone has told.
- Online: a moment survives being sent and stays below 4 KB; views as in the table of the online design.
- App: the `blade` message as in the shared examples; sensors stop when the match does.
- By eye and measured: 60 fps, alone and split.

## Stages

1. **Playable on the big screen,** by keyboard, against the computer: rules, rounds, deck, figures, camera, score, sounds, three levels.
2. **The phone:** app 1.8 with the sword screen and the salute. The user plays it; the stab rule, the levels and the shrinking deck are tuned.
   Then the test is removed.
3. **Two people:** split screen, online, stored strikes and the report. Then a check of the whole branch by a fresh reviewer.

Each stage ends with all tests passing and something the user can try. Installing the app and putting anything into master or on GitHub is asked
first, each time.

## My calls, for the user to check

- Any guard stops a stab.
- The salute in place of the volume button.
- The deck gets smaller after 45 s, instead of a draw.
- Two players only, no doubles and no "Friends" for now.
- Help lines at Easy and Normal, none at Hard and between two people.
- Between two people there is no warning before a swing; only the computer gives one.
- Short pieces of the user's motion recordings as tests in the public repository.

## Changed 2026-12-26: the charged sword

Rounds were short (half of them under 7.4 s) and mostly a matter of swinging: of 175 swings in 8 matches the user made, few followed a block.
Blocking now leads to the big moments.

- **Charge.** Each block fills the sword by one of two bars, for the computer too. The next clean hit of a full sword pushes 0.85 m further and
  empties it; a glance or a clash does not. Blocked, it is empty as well, and whoever blocked slides back 0.5 m, but stays at least 0.3 m from
  the edge. One hit from the middle never ends a round on the whole deck, even after a perfect block. A new round begins with empty swords.
- **Perfect block.** A guard that was not in the way 0.42 s before the swing lands, but is when it does: stunned for 1.4 s in place of 0.9 s,
  pushed back 0.35 m, and time slows down. The yellow line is white from 0.35 s before. The computer makes none.
- **A tired arm** takes the place of "too wild from the fourth swing": each swing tires by 1, up to 3, and 0.9 s of rest takes 1 away. For each 1
  a hit pushes 30% less, but never less than 35% of it all. A block rests the arm.
- **Pushes** are 0.3 to 0.8 m (before: 0.45 to 1.2), so that a round takes several exchanges.
- **The computer** may turn a cut into another one on its way (Normal 1 in 5, Hard 3 in 10), always with its quick warning left to follow it, and
  may add a second quick cut to one that got through (Normal 1 in 4, Hard 2 in 5). It holds its guards less long with every clean hit it takes.
  After three stabs in someone's last four moves it mostly keeps its guard, which stops them all: else only stabbing won 4 in 10 on Hard.
  A sword that has just filled up is shown first: it does not cut at once at someone it has just stunned.
- **Levels.** The pretend player was fitted again to all 8 matches (it blocks less than before) and beats Easy, Normal and Hard in about 76, 55 and
  25 of 100 matches, with rounds of 21 to 24 s. No single trick wins. A pretend player who follows both lines well wins nearly always at every
  level, as before this change: that is for the later challenge mode.
- **Stored:** `full_sword` and `timely` for each strike, null for older ones; the new numbers are in the settings of a match, so the report keeps
  old and new matches apart.

## Changed 2026-12-26: the hit

- **Soft swords.** The foam bends behind a quick swing and swings to and fro after a knock. A sword that is blocked springs back the way it came: only
  that one is drawn away from where the phone says, for a third of a second, while its owner is stunned and it counts for nothing.
- **The flight.** Whoever is hit off the deck flies the way the cut went: to that side, higher from a cut upwards, further from a strong one,
  and once head over heels from a mighty one. This is part of the match, so it is the same on every screen; the turning is only drawn.
- **The blow.** A star along the cut, a ring for a block, and the camera goes closer and shakes, by how hard it was. None of the camera's part with
  reduced motion, and no turning over either.
- **The replay.** The blow that wins the match is shown again from the side, 2.4 s after it, for 3 s, slowest through the blow. The match gives the clock
  (`replay` in the view, `REPLAY` in the rules); each screen keeps the last seconds it has seen (`Tape`). A swing ends it after 1 s. Not between two computers.
- **The splash.** A crown of water, drops and rings that run out. The water itself, the place and how a body on the deck gives way are left to the
  "polished look" work; what is here is kept out of `fighter.ts` and was tried with its new characters.

## Changed 2026-12-26: the challenge

For one player: `special` of the sport, in the lobby "Play: One duel / Challenge". One match holds the whole row, so it is stored, sent to other screens and
played at any frame rate like every other. The numbers are in `challenge.ts`.

- **Hearts and falls.** Six opponents, each to be knocked off once, the champion twice. The player has 3 hearts for all of them; after a fall the same
  opponent goes on. No heart comes back. In the view `won` and `need` are then the falls of each, and `ladder` says who it is.
- **Styles.** Each opponent is a set of the computer's numbers, with four new ones: `reads` (turns its guard into a swing it sees coming), `series` and
  `breath` (so many cuts in a row, then stunned by itself), `heavy` (its hits push further) and `dazed` (a block stuns it for longer). The ordinary duel uses none.
  Without `reads` a pretend player who follows both lines well beat everyone, always.
- **Fair.** No warning is shorter than 0.42 s. The champion's lines go away once it is serious, on Normal; on Easy they stay, on Hard there are none at all.
- **The level** makes them slower or quicker, and on Easy they feint, read and push less.
- **Measured** with 150 runs each: a player like the user in the recordings beats 5.9, 4.6 and 1.9 of 6 on Easy, Normal and Hard, and all of them in 91%, 7% and 0%.
  On Normal they win 90, 75, 74, 82, 55 and 28% of the rounds against each. The one who follows both lines well still gets through nearly always (Hard: 87%); no
  person has been seen to play like that. No single trick beats more than one opponent on average.
- **Look.** Each has a colour, a size and the toy they are named after on the helmet (`dress.ts`); they hop onto the deck from the far edge while a card tells how
  they fight. `dress.ts` recolours what has the team's colour; the new characters of the "polished look" are painted another way, so there it needs a
  way to say the colour (`cTeam` in `paint.ts`) when both are merged.
- **Best so far** is kept in the browser by phone and level (`best.ts`). The report has how far someone got and who stopped them.
