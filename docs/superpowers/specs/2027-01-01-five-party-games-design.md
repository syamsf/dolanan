# Five party games: tarik tambang, kelereng, balap kelereng, penalty shoot-out, batting

Date: 2027-01-01. Status: **a proposal, not approved yet; no game code**. Asked for by the user after the ten games of v1.26: "design the new tarik tambang, kelereng, baseball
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
| **Tarik tambang** | `tambang`, Traditional | 1 against 1, or 2 against 2 | Best of 3 pulls | Swing back on the beat; hold **Brace** |
| **Kelereng** | `kelereng`, Traditional | 1 to 4, by turns | 3 rounds of a row of 12 | Hold and turn to aim, pull back, let go |
| **Balap kelereng** | `sendok`, Traditional | 1 to 4, all at once | One race of about 40 s | The phone is the spoon: keep it level; thumb to walk |
| **Penalty shoot-out** | `penalty`, Sports | 1 against 1 | 5 kicks each, then one by one | Swing left, right or up at the ring; the keeper dives the same way |
| **Batting** (Indonesian: Bisbol) | `batting`, Sports | 1 to 4, by turns; or one pitches | 10 pitches each | Swing when the ring is green |

### 1. Tarik tambang

**The goal, as the game says it:** "Pull the red flag over your line. Pull together, on the drum."

- Two sides on a rope over a mud pit. A drum beats every 0.9 s `[A]`, and a ring closes with it. A swing back towards yourself on the beat is a heave: perfect (within 65 ms) pulls
  the rope 22 cm, good (within 160 ms) 12 cm, off the beat nothing, and a swing in the gap between two beats slips 6 cm `[A]`.
- **Together:** two partners whose heaves are within 120 ms of each other pull half as much again, and the screen says "Together!". That is the whole point of playing it as four.
- **Breath:** every heave costs breath, and it comes back on beats that are left out. Out of breath, a heave is worth half. So nobody wins by swinging as fast as they can.
- **Brace:** a held button. Whoever braces cannot pull, but the other side's heaves move them only 40 % `[A]`. It is the answer to their big heave.
- **Big heave:** three perfect beats in a row fill it; the next perfect one pulls double, with a shout, dust, and a short stop of the picture after it.
- The flag has 1.5 m to go to either line. After 40 s the side it is nearer to wins the pull. The drum is quicker in each pull: 0.9, 0.8, 0.7 s.
- Solo is against one computer; Solo 2v2 gives a computer partner that pulls on the beat, a little unsteadily.
- **The computer:** how near to the beat it is, how often it leaves one out, and whether it braces against a big heave (Hard does, Easy never).
- **Feel:** the rope sags and snaps tight, feet dig in and slide, the losers go into the mud head first. The phone buzzes on the beat, stronger on a perfect heave.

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

**The goal:** "Carry your marble to the line. Keep your phone level: it is the spoon."

- Four lanes of 25 m on a village field with bunting. Everyone walks at once; the computer has the lanes where nobody is.
- **The phone is the spoon, held flat, screen up.** The marble rolls on the spoon as the phone really tilts. This is not the steering that failed in basketball and golf: that went by
  where the phone points on the compass, which drifts. Level is measured against gravity, which never drifts.
- **Walking:** the thumb on the pad, pushed forward: the further, the faster, up to a run. Every step jolts the spoon, more the faster one goes, so a runner needs a steady hand.
- **On the way:** a plank over a ditch (slow down, or it bounces), a gust from the side (tilt against it a little), and ducks that cross `[A]`. They are in the same places for all.
- **A dropped marble** rolls away: stand still for 1.5 s `[A]` while your player picks it up, then go on from there. No going back to the start.
- **The start:** everybody holds their phone still for a second; that is "level" for them, so nobody has to hold it perfectly flat.
- The phone buzzes softly when the marble is near the rim.
- **The computer:** how fast it dares to go, and how often it drops.
- **What has to be found out first:** whether a real hand can do this at all. This one gets a trial with the real phone before anything else is built around it (see the order below).
- **For the host:** the phone already says how it is turned 100 times a second; the game has to be given its tilt to both sides, which today only the sword's direction is taken from.

### 4. Penalty shoot-out

**The goal:** "Five kicks each. Shoot where the keeper is not; as keeper, guess where it goes."

- One against one, or against the computer; they take turns to shoot and to keep.
- **The kick:** the player runs up by themselves, and a ring closes on the ball. Swing **left**, **right**, or **up** (the middle) when it is green.
  - Timing is how well it is placed: perfect goes just inside the post, good a metre inside it, early or late near the middle or, badly timed, wide.
  - How hard the swing is, is how high: gentle along the ground, firm into the top corner, and with all one's strength it may go over the bar `[A: above 0.92 of the strongest swing]`.
- **The keeper** stands still until the ball is struck, then has 0.5 s on Easy, 0.4 on Normal, 0.32 on Hard `[A]` to swing left or right, or to stand for the middle. The right side saves
  it, unless it was a perfect kick into a corner: those only one in three `[A]`.
- Both sides' swings are made in the same second, so two people at one screen cannot read each other.
- After 5 each: one by one until one scores and the other does not.
- **The computer as keeper** guesses, and on Hard looks at which way the last three went. **As shooter** it places better on each level.
- **Feel:** the crowd holds its breath on the run-up and the picture is at full speed until both have moved; only then the ball's flight is shown slowly for a moment, then the net
  or the gloves. The scoreboard is five lamps each.

### 5. Batting

**The goal:** "Ten pitches. Hit them as far as you can."

- A batter at the plate, seen from behind; the field has rings for 1, 2 and 3 points, and over the fence is a home run for 5 `[A]`.
- **The pitch:** a ring closes as the ball comes. Swing when it is green.
  - Timing is where it goes: on time straight, early to the left, late to the right, far off a miss or a foul.
  - The swing's strength is how far: a home run needs good timing and a firm swing.
- **Pitches:** fast, slow (the ring closes later than one thinks), a curve (it comes from the side), and a **bad one** well beside the plate: let it go by, and it costs nothing; a swing at
  it is a miss. The pitcher's arm shows which is coming to whoever looks.
- **Who plays:** 1 to 4 by turns against the computer's pitcher, most points wins. Or **Versus**: the other person pitches, and picks Fast, Slow, Curve or Bad with buttons on their
  phone that the batter does not see; then they change over. A pitcher has each kind only three times in ten `[A]`.
- **The computer's pitcher:** how often it changes the speed, and how often it throws a bad one.
- **Feel:** a crack and a short stop of the picture on a good hit; the camera follows a long one over the fence, fireworks for a home run; a swing and a miss spins the batter round.

## What each needs that is not there yet

| Game | Can be built from | New |
|---|---|---|
| Tarik tambang | The ring, `StageMatch`, people from volleyball | A rope that sags and tightens; four bodies on one rope |
| Penalty | The ring, swings by direction and strength, the people | A keeper's dives; the net |
| Batting | The ring, the shoot-out's turns and scoreboard | A bat swing, a pitcher, the ball's flight over a field |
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
- No running, fielding or bases in batting; no free kicks, no passing in the shoot-out.

## Decided by the user (2027-01-01)

- A mockup of all five to play first.
- In batting a second person can pitch.
- In Indonesian: "Bisbol" for batting. ("Adu penalti" for the shoot-out is mine, not answered.)
