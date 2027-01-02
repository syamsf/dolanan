# Boxing, rebuilt: a proposal

Date: 2027-01-01. Status: **B with the evening ring, chosen by the user on 2027-01-01. Step 1 (rules, phone) was played that day: ducking is great; soft and hard were not felt, the hands looked odd, Normal was too hard. Step 2 (boxers, movement, camera) is built, and the falls of step 3 with it, as the old fall does not fit the new bodies; both are in master. The rest of step 3 (ropes, the evening ring, sounds, the menu's picture) was built the same evening and awaits the user's word. Step 4, two people, and step 5, the three opponents, were built on 2027-01-02.** The user asked for better control, play, movement, models and physics, a revamp if needed, and the plan and a mockup first.

Mockup and plan in one page: https://claude.ai/artifact/3S1drDif7cczX1H5ZFSDbe (private). Source: `.superpowers/sdd/2027-01-01-boxing/` in the worktree `.worktrees/boxing`, branch `feat/boxing` (not in git). The new outfit (`boxer`: gloves, vest, trunks, boots) is a change in `src/core/render/person/{cast,model,paint,people}.ts`.

## What is wrong today (five stored matches, all Normal)

- 289 punches: 160 hooks, 5 to the stomach, 111 blocked, none while out of breath (breath was 86 on average).
- Strength is stored and never used: a hook took 1.96, 1.88, 1.97 for soft, medium, full (`match.ts`, `lands`).
- All 59 blocked hooks were the hidden rule `READ` (the same kind three times running; left and right count as the same).
- A clean hook takes about 2 of 100, so some 50 for a knockdown. One knockdown by the user in five matches.
- Of 137 punches at the user: 70 of the 121 they did not guard went past; they guarded 16. Clinch: twice.
- Seen frame by frame: they stand 1.3 m apart, so the gloves touch the other's face at rest; the one who is hit hardly moves; the see-through player covers the other; one stiff fall.

## Approaches

| | For | Against |
|---|---|---|
| A. Polish what is there | Quickest: strength counts, more distance, stronger reactions | The hidden rule and the stiff falls stay |
| **B. Rebuild as in the mockup (recommended)** | Rules one can see, movement from the feet, falls and ropes by physics | The most work of its own |
| C. A physics engine for punches and balance too | Funny accidents | Punches stop going where one aims; hard to keep the same on a friend's screen |

The user chose B, with the evening ring.

## The rules (`sim.ts`)

- Three guards, each to be seen: before the face (stops straight, uppercut), beside the ears (stops hooks), before the belly (stops stomach, uppercut). The computer covers what was used most of late.
- Strength: 0.3 to 0.66 of a punch's damage (1.7 times), and 0.8 to 1.85 of its breath. Out of breath: weak until 45.
- Doing nothing is the guard; it stops light punches and never heavy ones. Heavy ones are wound up in view with a ring and an arrow: slip aside, or duck (not under an uppercut or a stomach punch).
- Dodged: the other one is open for 1 s (1.5 s when dodged late), damage 1.6 times. Clean hits make dizzy; a hard punch then knocks down. Off the ropes: 1.35 times.
- Three knockdowns end it. Down: punch to get up, 13 times, then 18.
- Two rounds of 60 s. Three opponents: Sari (quick), Bima (strong), Rani (feints, learns).
- Pretend players, 60 matches each: one who reads and dodges about half the time won 62 to 80 %, hooks only 13 to 37 %, wild swinging 7 to 40 %. A match lasts 70 to 120 s.

## The phone

The glove follows the hand (the `blade` stream), so the wind-up is one's own; a punch too soon waits 0.28 s; tilt slips as today; a held thumb ducks, and every punch then goes to the stomach (`Thumb.holds` exists, so probably no new app); guard and clinch need no button. **Not tried by hand yet.** If ducking by thumb is awkward: lowering the phone.

## Movement and physics

- `fighter.ts`: layers. Stance and guard through `Flow`, a punch as keys (`-2` on guard, `-1` wound up, `0` lands, `1` back) with hips, chest and glove in that order, the glove put where it lands, then springs for what blows do, then `Feet`.
- `ragdoll.ts`: a falling body of fourteen solid parts in Rapier, which bowling loads already (fetch it for boxing only). Hinges for knees and elbows, limits for every other joint, muscles that pull towards a shape per punch and let go in time; damping is done by the engine's own joint motors, as torques of ours shook small parts (130 turns/s, now about 20). Limits and motors for each axis of a ball joint are only in the engine's raw set.
- `drape.ts`: the bones are put where the parts are, and `Rise` gets them up from the back, a side or the belly. Needs a few private parts of `Mover`: give it a public way for this in the real game.
- `fall.check.ts` (`./falls.sh`): 508 of 512 falls good; the other four stay on their knees up to 2 s and then lie down.
- The boxer outfit has stronger arms and legs; the other four outfits are unchanged, measured point by point.
- `ring.ts`: ropes as lines of points on springs; lamps, evening.
- A friend's screen: the match stays with the host; send the blow and the pose and work the fall out on both (the engine is the deterministic build; still to be tried), or send the parts.

## Steps, each after the user's word on the one before

1. Rules and the phone, with today's looks. The user plays it first.
2. Boxers, movement, camera.
3. Falls, ropes, the evening ring, sounds.
4. Two people: side by side, a friend's screen.
5. Three opponents, how-to, stored moves and report, levels from real matches.

## My calls, not the user's words

The evening ring, the three names and styles, two rounds of 60 s, no clinch, damage numbers on the screen.

## Risks

The glove may lag or shake; ducking by thumb in one hand; slower computers (on the user's laptop: a steady 60 pictures a second at 1920x1080).

## What the first two matches by phone showed (2027-01-01, Normal, both lost by knockout)

- 18 of 34 punches were the strongest the scale had, 11 of 18 pushes among them: a push counted no further than 1.6 m/s. Now 3 m/s (`Game.moves.push`), and each punch is measured against that person's own strongest (`strength.ts`).
- A hard hook took 3.3 and a soft one 2.0; a hard uppercut of the computer's took 15, and 20 from whoever ducked. Now a hard one takes three times a soft one (`hurtOf`), and ducking costs nothing extra.
- The picture stands still for 15 to 115 ms as a punch lands, and number, sparks, shake, sound and the phone's buzz (`cut`: weak, good, perfect) grow with it.
- Two of three falls ended the match: now shaking the phone counts for getting up too, and `moves` stores each fall (`rise`).
- The pretend player `usual` punches on while a hard one comes and ducks everything, as the user did: 5% on the Normal of then. See `scripts/boxBalance.ts` for the levels now.

## The evening ring, ropes and sounds as built (2027-01-01)

- `render/place.ts`: what stands around turns about for the other side, as in every game; the corners and the ropes (`Arena.still`) do not, so each corner has the colour of whoever rests there, and a rope gives where the boxer is.
- `render/ropes.ts`: each rope is a line of points on springs, pushed out by balls at the boxers' bones (`Fighter.balls`). `RING.rope` went from 95 to 60, so that it is seen; pretend players win as often as before (20 matches: Normal 20 for 19, Hard 6 for 6).
- Whoever falls may lean into the ropes while they are still up, and slides down inside them (`inRing`).
- `render/sounds.ts`: all made in code. The scene makes the sound of its hits itself (`OwnScene.ownHits`): the core's crack is a racket's. What only the picture knows, a body on the boards and boots, comes by `noises()`. Levels measured with the game's own sound code, and above 220 Hz for small speakers: soft, medium, hard -35, -26, -19 dB.
- No bell at a knockdown any more: one stroke starts and ends a round, three end the match.
- Between the rounds the camera shows the whole ring.

## What the first two matches on the rebuilt game showed (2027-01-01 evening, Normal, both won 3-1, both "right")

- Out of breath for up to 20 s: whoever punches once a second got nothing back, and 13 swings of 0.4 or more were no more than a tap. Both falls came at the end of that. Now (`BREATH`) some of it comes back while they punch (about 8 s), and a hard swing is still harder than a soft one then.
- Slow swings of 290 to 370 deg/s, 0.16 to 0.34 s before a quick one the other way, were wind-ups and each a punch. Now a slow swing of a hand lands after 0.38 s, and the quick one takes its place and gives its breath back (`SLOW`, `Bout.undo`). On the saved movements: 5 taken for wind-ups, the other 63 swings all punches.
- Uppercuts did 44% of the damage, and all six that were ducked hit. Now "Don't duck!" stands over the other one and "Lean aside!" beside the arrow, and a line says so after a hit. In Indonesian the arrow said "Hindari", which is as much ducking; now "Miring".
- 86 of 89 punches were hooks or to the stomach. Not the reading of the phone: the old and the new one agree on every saved movement. The computer covers a punch more often the more of the last ones it was (`covering`), and after two stopped in a row by the same guard a line says what goes there.
- Pretend players, before (60 matches) and after (150): with these habits (`syams`) Normal 90% and 98%, Hard 48% and 72%; `usual` Normal 97% and 92%, Hard 32% and 34%.

## Two people, as built (2027-01-02)

- Words: on a split screen each half has its own (`each` of a `toast`, `halvesFor`, `Hud.toastIn`): whoever lies there reads that they have to punch, the other one the count. Before, one message in the middle was for both, and that one was lost. A friend's screen shows what is theirs, in their colour. Other games' messages are as they were.
- A late screen: whatever comes at someone comes as much later as they see it late, and whoever missed them stands open for as much longer (`Bout.late`, from `setReach`, at most 0.35 s). Their own punches are as quick as ever.
- Fairer and longer (`DUEL`): at first someone fell every 15 s and flailing beat thinking in 87 of 100 matches. Now punches take 1.2 and not 1.5 times what they take from the computer, 0.2 of it from someone out of breath, and dizziness comes later; of a hard one 0.85 and not 0.6 goes through a guard, or whoever only stood there fell once in 40 s. Whoever is out of breath cannot guard, and the other one sees "Now!". Pretend people, 30 matches each: about two minutes; flailing wins 3% against hard ones at a steady pace and 3% against whoever waits and hits back.
- The cameras of the halves stand further to the side, as one's own head hid the other one; at a fall both are in the picture.
- Seen on the real page with two pretend phones that send movements recorded from a real hand: split screen, and a friend's screen some 230 ms away, both at 60 pictures a second on the user's graphics card.

## Three opponents and the report, as built (2027-01-02)

- In the lobby, alone: **Rival**: Basic (the computer of before), Sari, Bima, Rani, All 3. Below the name it says what beats whoever is chosen, and they say it again as they come in. New in the core: `Game.special.foes` and `runLine`, `GameConfig.foe`; the run is `GameConfig.challenge`, as in Last Shell, and how far one got is kept for each level.
- `foes.ts`: what each makes of a level. Sari: flurries of light punches that are guarded by standing still and sting whoever punches meanwhile (`stings`), then out of puff and open for 1 s (`spent`). Bima: only hard ones, seen from far, and open 1.5 times as long after a miss (`reels`). Rani: hard ones that are not meant, slips more, covers what is used most more often than anyone.
- Who they are: three of the four people, with their own size, colour and liveliness (`Fighter`).
- The run: three whole bouts; one defeat ends it. The next one comes 4 s after the last one lies there. Rounds are counted on in what is stored.
- Pretend players, 60 matches, Normal: with the user's habits 93% against Sari, 97% Bima, 87% Rani; `usual` 100, 65 and 80%; the whole run is won by the former in 67, and by `usual` in 62 of 100. Whoever stands still while anything comes beats Sari in 100 of 100 on Hard, whoever punches on in 77.
- `server/report-boxing.ts`: each punch and how often it hit, was blocked or landed soft for want of breath; what helped against each kind; wins against each opponent. Matches before the rebuild are left out of it.
- The levels: still those fitted to the habits of the matches of 2027-01-01. Two real matches on the new game are too few to set them by.
