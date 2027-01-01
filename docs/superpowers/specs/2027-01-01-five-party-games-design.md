# Five party games: tarik tambang, kelereng, balap kelereng, penalty shoot-out, batting

Date: 2027-01-01. Status: **all five are built (2027-01-01) and were changed after the user's first matches (2027-01-02), on `feat/party-games`, not merged**. What is different from the mockup is under "As built" below. Asked for by the user after the ten games of v1.26: "design the new tarik tambang, kelereng, baseball
batting, penalty shoot out, and kelereng in a spoon". Numbers marked `[A]` are my first guesses, to be changed by playing.

**Why these five belong together:** each is one thing that everybody has done or seen, a round lasts a minute or two, and four of them are best with friends in the room.
Three of them make the Traditional filter four games strong (with gasing).

## What the first ten games taught, and what follows from it here

1. **A timed swing works. Aiming by the phone works where it is done as in archery** (the user, 2027-01-01: "aiming by phone is possible, look at archery ... but should be tested
   carefully"): only while something is held, and counted from where the phone was when the hold began, so that nothing drifts. What failed in golf and billiards was a phone that
   aimed all the time. Kelereng is aimed the archery way, with the sliding thumb kept as the other way until a real hand has tried both. Hitting is a swing or a push at a ring that
   closes on another one (green is perfect, yellow is good).
2. **Nobody reads rules.** Each game says its goal in one sentence before the first match (three pictures, as now), a word stands beside every arrow, and the phone says what to
   do at this moment.
3. **No slow motion before a moment that has to be timed**, only after it.
4. **A wind-up is no swing**: `StageMatch.meant` is used wherever a ring is swung at.
5. **The computer is set by a pretend player with the timing of real stored moves** (`played` in the balance scripts), at about one win in two on Normal.
6. **Every move is stored** in the table `moves`; the new words go into `MOVE_WORDS`.

No new app: all of it is played with app 1.26 (swings, the thumb pad, buttons).

## The games

| Game | id, filter | Who | One match | The phone |
|---|---|---|---|---|
| **Tarik tambang** | `tambang`, Traditional | 2 against 2, or 1 against 1 | Best of 3 pulls | Swing back to pull; hold **Brace** to dig in |
| **Kelereng** | `kelereng`, Traditional | 1 to 4, by turns | 3 rounds of a row of 12 | Hold and turn to aim, pull back, let go |
| **Balap kelereng** | `sendok`, Traditional | 1 to 4 at once, or a relay 2 against 2 | 3 heats, about a minute | The phone is the spoon: keep it level; thumb to walk |
| **Penalty shoot-out** | `penalty`, Sports | 1 against 1 | 5 kicks each, then one by one | Aim anywhere, hold for power, let go; the keeper swings to the ball |
| **Baseball** (Indonesian: Bisbol) | `batting`, Sports | 1 against 1 with a team; or a contest of ten pitches | 2 innings, about 3 minutes | Swing when the ring is green; pitch: choose one, then throw |

### 1. Tarik tambang

**The goal:** "Nobody moves until somebody slips. Dig in, wait, and pull when they are open."

The drum is gone: pulling on a beat was the same thing over and over, and the other side did not matter. Now one plays against the other people.

- **Hold, pull, dig in.** A pull is short and strong, and whoever has pulled is open for a moment after it. A pull at somebody who is open makes them slide. A pull at somebody who digs in does
  nothing, and leaves the one who pulled open for longer. A ring over the others turns green while they are open.
- **One sees it coming:** the computer leans before it pulls, and on Normal and Hard sometimes only pretends.
- **Breath:** pulling and digging in cost it, standing gives it back. Out of breath, both are weak.
- **Sliding:** dig in to stop it. Near the line the losing side stands better: a last chance.
- **A partner** pulls when the person does, and mostly holds when the others come.
- 1.5 m to either line, 40 s a pull, best of three.
- **The rope** is a simulated string with waves and a sag; feet leave marks and dust; the losers fall into the mud and get up with brown shirts.

### 2. Kelereng: the row with the steal

Changed 2027-01-01 after the first mockup ("nothing exciting happens") and research into the regional rules. Chosen by the user: the row game they grew up with (written down as
*ulu-ulu* in Pangkep and *banjur* in Saparua) with the steal from Jakarta (hit a player, take all they have won). **Built on 2027-01-01** (`src/games/kelereng`), after the user's word on the mockup: "yes it's exciting".

**The goal:** "Hit the row: take that marble and all down to the tail. Get hit, and they steal them all!"

- **The row** has 12 marbles and points away from the players; the head is the nearest, 3.6 m from the line (the user's word: facing the head, from quite far).
- **Who throws first:** suit, with the Indonesian signs (gajah beats orang, orang beats semut, semut beats gajah), all at the same moment. Later rounds: whoever has the fewest.
- **The first throw** flies, standing, from the line. How hard it is decides where it lands, and so how much it wins. On the head it does not count, and one throws again (the user's rule); after
  three times the turn is over `[A]`.
- **Later shots** are flicked from where one's marble lies. The head counts then, and wins all that is left.
- **One shot a turn.** What one wins is at risk until one's next turn; then it is safe in the pocket `[A]`. Without this, every round ended 12 to 0 and aiming well did not pay.
- **Steal** (Indonesian: **Sikat!**; the user did not want the old Jakarta word): whoever has won something from the row in this round may hit a player's marble: all that player has at risk is theirs, and the player is out until the next round.
- **The hunt:** when the row is empty everybody has one last shot, at players only. If only one player is left, the rest of the row is theirs.
- Three rounds, about two and a half minutes. Most marbles wins.
- **The phone:** in one's turn it shows the string of archery (app 1.26 has it): a finger on the dot, turn to aim, slide down for strength, lift. The aim counts from where the phone was as the
  pull began, and stays when the pull is put back. A circle shows where it lands. From app 1.27 the words on it are those of this game. Not yet felt by a real hand: `HAND` in `rules.ts`.
- **The yard:** grass is round it, which stops a marble soon, so that none rolls away among the people.
- **Pretend players** (`scripts/kelerengBalance.ts`), on Normal among three computers: a good hand is first in 73 %, a usual one in 38 %, a new one in 17 %, a careless one in 10 %.

### 3. Balap kelereng (the marble in a spoon)

**The goal:** "Carry your marble ten metres. If it falls, back to the start!"

- As at a real 17 August: the spoon is bitten, the arms are out, and a marble that falls is fetched, carried back and put on again at the start.
- **Three heats,** 10 m each: a plain one, one round cones (the curve pushes the marble outwards), and one over a plank (too fast, and it hops) with a gust after it. 3, 2, 1 and 0 points; the last
  heat counts double.
- **Walk or run.** Every step jolts the spoon, and running much more. That is the whole gamble, because a fall costs more the further one has come.
- **The relay,** two against two: 7 m each; at the partner one tilts gently ahead and the marble rolls onto their spoon; they turn round with it and go on. First to two.
- **The phone is the spoon, held flat,** measured against gravity, which never drifts. The first second sets what is level. The thumb walks and runs.
- **Still to be found out:** whether a real hand can do this. `HAND.tilt` in `rules.ts` says how many degrees are a full tilt (45: some 8 degrees and it falls).
- **The host** works out how far the right side and the top of the phone are lower than level (`lies` in `src/core/swordHand.ts`), so app 1.26 is enough.

### 4. Penalty shoot-out

**The goal:** "Five kicks each. The keeper sees where you look: fool them!"

- **Shooting:** aim anywhere in the goal, hold for power, let go. The aim may still change until the foot meets the ball. More power is faster, and wilder.
- **The keeper reads the eyes:** the computer goes where one looked a moment ago, or sometimes guesses. So: look left, and at the last moment go right. Whoever waits long may make the keeper
  jump too soon, but the leg begins to shake.
- **A real ball:** it hits the posts, the bar, the ground, fingertips and the net; a soft shot can be held.
- **Keeping:** seen from behind the goal. A step to a side before the kick, then a swing towards the ring. The computer also shows where it looks, and sometimes lies.
- After five each: one by one.
- Two people at one screen can see each other's aim. That is part of the game (one can lie with it), but it has to be tried.

### 5. Baseball (Bisbol; the id stays `batting`)

**The goal:** "Hit it where nobody is, and run. Three outs, and it is their turn."

Ten pitches at rings was target practice, so this is now a small match; the ten pitches are its second mode.

- **Two innings.** Three strikes are an out, three bad pitches a walk, three outs and the sides change. The person pitches first and bats last.
- **At bat:** swing up for a high ball (far, but it can be caught), sideways for a flat one, down for one along the ground. Early goes left, late goes right, hard goes far. A bad pitch is left alone.
- **The field plays by itself:** six fielders run, catch and throw; runners take as many bases as they can; OUT! or SAFE! at the base. Nobody has to steer the running.
- **Pitching:** fast, slow, curve or bad, then a throw when the ring is green. The computer remembers the last one: mixing them pays. The pitcher's arm shows which it is.
- **Ten pitches, how far?** 1, 2 and 3 points by distance, 5 over the fence.

### As built: what the mockup did not have

- **All of it is played with app 1.26.** Tarik tambang and baseball use buttons and swings, the penalty the string of archery and then swings, balap kelereng the thumb pad and how the phone lies.
- **Two people:** tarik tambang shows each their own side on the left; against a person who stands, a pull is seen coming for 0.42 s, or nobody could dig in in time. The penalty gives each half of the
  screen, one behind the ball and one behind the goal. In baseball only the pitcher's phone shows what there is to choose. In balap kelereng everyone has a small spoon at the foot of the picture.
- **Solo 2 against 2** in tarik tambang, and the relay with a computer as partner: the partner pulls with you; in the relay you carry it all the way.
- **Level:** the penalty goes on one by one; baseball plays another inning with a runner on second; ten pitches go to the longest hit; the race to whoever was ahead in the last heat.
- **A kick begins as the finger goes down** and may be taken back by sliding up to the dot.

### After the first real hand (2027-01-02)

The user played each game once on 2027-01-01: "kelereng is kinda easy", "balap kelereng is difficult", bisbol "the hand goes to bat, bat goes to body, no running animation, no such effort", penalty "i can't catch". What the
stored moves said, and what was changed:

- **Penalty.** None of four dives was ever heard: the ball is there after 0.6 s, and seeing it and swinging takes 0.7 s. And from behind the goal the keeper hid the ball and the shooter. Now time slows down from the kick on for a
  person who keeps, their own dive is quicker, a guess counts up to half a second before the kick, and the camera looks over the keeper's head. New: whoever shot can **bend** the ball in the air, once. Gloves, a longer run-up.
- **Balap kelereng.** 14 of 20 marbles fell within the first 60 cm, many while standing still: level had to be held to 8 degrees. A pretend hand that wanders 5 degrees, as hands do, came last every time too. Now a degree does less than half as
  much, the first 2 do nothing, what is level follows the hand and is taken anew with each marble, the marble **hangs at the rim** for 0.6 s and can be saved, and one goes on near where it fell (on Hard from the start).
- **Kelereng.** The same soft throw just behind the head won 11, 10 and 11 of 12. Now the arm swings (the circle crosses the marble, one has to time it), the head ends the turn at the second hit, the row lies askew and there are
  stones from the second round on, in the last round one does not see where it lands, and the computers aim better.
- **Baseball.** Nearly every swing that was met just right was caught: it went straight to whoever stood in the middle. Now it goes between them, faster. The play is no longer worked out as the ball is hit: everybody runs, catches,
  drops, throws and tags for real (`field.ts`). The phone is **pumped to run**, and whoever pitched **swings to catch and to throw**. Five runs change the sides. A swing that goes round the body, a slide into the base.
- **For all:** people really run now (`render/person/sprint.ts`): before, nobody went faster than a walk of 1.5 m/s, whatever their speed.

### Pretend players, on Normal

Wins in 20 to 60 matches each (`scripts/{kelereng,tambang,penalty,batting,sendok}Balance.ts`). They have a phone's delay; in balap kelereng a hand that wanders, in penalty they see and swing as a clock on the wall says.

| | Good | So-so | Careless |
|---|---|---|---|
| Kelereng (first of four) | 50 to 60 % | 20 to 30 % | 0 % |
| Tarik tambang 2 v 2 | 100 % | 87 % | 0 % |
| Tarik tambang 1 v 1 | 100 % | 40 % | 0 % |
| Penalty | 100 % | 88 % | 40 % |
| Baseball, 2 innings | 100 % | 80 % | 37 % |
| Balap kelereng, 3 heats (first of four) | 73 % | 43 % | 27 % |

## What each needs that is not there yet

| Game | Can be built from | New |
|---|---|---|
| Tarik tambang | The ring, `StageMatch`, the village field and people of kelereng | The rope as a string; four bodies on one rope; the mud |
| Penalty | The aim and the string of kelereng, swings by direction | The keeper, the ball against posts and net |
| Baseball | The ring, the shoot-out's turns and scoreboard | The bat, the pitches, the ball's flight, fielders, runners and bases |
| Kelereng | Billiards: the ball physics, the thumb aim, push or hold to shoot, turns | Ground with bumps, a ring in place of pockets, a low camera |
| Balap kelereng | The thumb pad to walk, four at once as in the shoot-out | The phone's tilt to both sides; a marble on a spoon; the field |

The scoreboard, the three pictures before the first match, the words beside the arrows, what the phone says, the stored moves and the report are the shared parts that exist.

## The order

Kelereng, tarik tambang, penalty, baseball, balap kelereng: all built on 2027-01-01. Next: the user's own hand on each, then their levels from the stored moves.

## Not in it

- Items and charms, in any of the five: first they have to be fun without.
- Playing with a friend at another screen works as in every game, but nothing is made for it specially.
- No steering of runners or fielders in baseball; no free kicks, no passing in the shoot-out.

## Decided by the user (2027-01-01)

- A mockup of all five to play first.
- In batting a second person can pitch.
- In Indonesian: "Bisbol" for batting. ("Adu penalti" for the shoot-out is mine, not answered.)
