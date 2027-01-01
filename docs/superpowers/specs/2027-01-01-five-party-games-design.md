# Five party games: tarik tambang, kelereng, balap kelereng, penalty shoot-out, batting

Date: 2027-01-01. Status: **kelereng is built; the other four were rebuilt in the playable mockup the same day (sections 1, 3, 4, 5 below describe that mockup) and have no game code yet**. Asked for by the user after the ten games of v1.26: "design the new tarik tambang, kelereng, baseball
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
- **What has to be found out first:** whether a real hand can do this. A trial with the real phone comes before anything else is built around it.
- **For the host:** it has to be given the phone's tilt to both sides, of which today only the sword's direction is taken.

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

### Pretend players in the mockup, on Normal

Wins in 30 to 40 matches each (a draw is no win). Real hands will differ.

| | Good | So-so | Careless | Does nothing |
|---|---|---|---|---|
| Tarik tambang 2 v 2 | 100 % | 75 % | 0 % | 0 % |
| Tarik tambang 1 v 1 | 100 % | 63 % | 0 % | 0 % |
| Balap kelereng, 3 heats (first of four) | 70 % | 53 % | 3 % | 0 % |
| Balap kelereng, relay | 81 % | 39 % | 39 % | 0 % |
| Penalty | 100 % | 70 % | 37 % | 13 % |
| Baseball, 2 innings | 83 % | 47 % | 25 % | 0 % |
| Baseball, ten pitches | 83 % | 78 % | 50 % | 0 % |

Known to be weak: in the relay care does not pay more than carelessness yet.

## What each needs that is not there yet

| Game | Can be built from | New |
|---|---|---|
| Tarik tambang | The ring, `StageMatch`, the village field and people of kelereng | The rope as a string; four bodies on one rope; the mud |
| Penalty | The aim and the string of kelereng, swings by direction | The keeper, the ball against posts and net |
| Baseball | The ring, the shoot-out's turns and scoreboard | The bat, the pitches, the ball's flight, fielders, runners and bases |
| Kelereng | Billiards: the ball physics, the thumb aim, push or hold to shoot, turns | Ground with bumps, a ring in place of pockets, a low camera |
| Balap kelereng | The thumb pad to walk, four at once as in the shoot-out | The phone's tilt to both sides; a marble on a spoon; the field |

The scoreboard, the three pictures before the first match, the words beside the arrows, what the phone says, the stored moves and the report are the shared parts that exist.

## The order, and where it stops

Easiest first, as with the ten, and the doubtful one tried early:

1. **A trial of the spoon** with the real phone: only a marble on a spoon on the screen, nothing else, an hour's work. If a hand cannot keep it there, the game changes before it is built.
2. Tarik tambang. 3. Penalty shoot-out. 4. Batting. 5. Kelereng (the row). 6. Balap kelereng.

After each: the pretend players for its levels, the real app in the emulator, then the user's own hand; the next one only begins when the last can be played.

## Not in it

- Items and charms, in any of the five: first they have to be fun without.
- Playing with a friend at another screen works as in every game, but nothing is made for it specially.
- No steering of runners or fielders in baseball; no free kicks, no passing in the shoot-out.

## Decided by the user (2027-01-01)

- A mockup of all five to play first.
- In batting a second person can pitch.
- In Indonesian: "Bisbol" for batting. ("Adu penalti" for the shoot-out is mine, not answered.)
