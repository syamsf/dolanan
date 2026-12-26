# Last Shell: a table, a shotgun, and hands that do things

Date: 2026-12-26, third version. Status: waits for the user's approval. The second version followed the first mockup; this one takes in what the user approved in the second: models, look, movements, twelve more items and the new dice.
"Last Shell" is a working name; whether another game has it is not checked.

## Intent

First: "keep the buckshot roulette using shotgun, take the concept, itemization, mechanic, physics, challenge, and others". Then, after the mockup: "that's not
interactive enough, less animation. could you adjust the models, visual, animation, and physic, and anything that i overlook? can you make the game to be billingual
indonesian and english? and other reference for make the roguelike feels much more satifying: balatro".

So the rules and the fear of the original stay. What changes is that the player's hands do things, everything on the table answers, and winning feels as good as in Balatro.
Nothing is copied from either game: look, names, texts, music and code are our own.

**What was wrong in the first mockup:** an item made a small sound and was gone. Shells vanished instead of being loaded. Only spent shells bounced. The figures were the old ones, with
blank faces, and the player had no hands. Apart from the pump everything was a flat button.

**Success:** a player holds their breath before a shot, tells someone what their charms did, and wants one more run. Somebody who only watches the TV can follow what the hands do.

## Decided by the user

1. A shotgun, as in the original.
2. The feel of Balatro everywhere; a run with charms that combine, in the challenge, and against friends only when they choose "With the stall". The normal match keeps the original's rules.
3. Real movements for the items, with a touch version as a backup.
4. The picture follows the hand while it moves, instead of a finished animation after it.
5. One complete turn is built and played first; the rest only once that feels right.
6. Indonesian and English.
7. Twelve more items, at most 20 before each player, and a message when a side is full.
8. Own shells (salt, honey, echo) and a bad bargain.
9. The models, the look and the movements of the second mockup are the ones to build. The dice show a shell and never change the damage.
10. Left out for now: contests of speed or strength, and joining two items into one.
11. The story, gold shells, dares and masks are in. They were proposed for this document and the user took none of them out.

All other choices here are proposals; the ones worth a look are under "My calls".

## Goals

1. Every item is used with the hands, and can be told from across the room by its movement.
2. Every action gets an answer at once: from the thing itself, the table, the dealer's face, the sound and the phone.
3. Every shot is a decision: what is known is on the screen or the phone, or can be worked out.
4. The computer never cheats. A secret stays on its owner's phone.
5. In the challenge no two runs are alike, because charms work on each other.
6. Everything can be read and played in both languages.
7. 60 fps at 1080p, at most 450 draw calls. A normal match takes 5 to 10 minutes.

## Non-goals

- Blood, wounds or bodies. A live shell is a bang, smoke, a figure thrown back over its stool, and the dark. They get up again.
- Money, or anything like a bet with it. There are only points.
- Points to spend, charms, or the twelve later items in the normal match. Against friends only in "With the stall".
- Walking about, a choice of guns, or things unlocked from run to run.
- The other five sports in Indonesian: a separate job, after this one, on the same base.

**It has failed if:** the movements become a chore, so that people switch to touch; the counting makes a turn slow; charms matter more than daring; or a movement ever fires the gun.

## Approaches

**How much of Balatro**

| Approach | For | Against |
|---|---|---|
| Only the feel | Least work | Every run plays much the same |
| **The feel, and charms in the challenge** (picked) | Every run is different; the normal match keeps the rules that were asked for | Charms have to be balanced |
| Its scoring everywhere | The most depth | Weakens the fear of the next shell |

**What the hands do**

| Approach | For | Against |
|---|---|---|
| Touch gestures | Reliable | You look at the phone, not at the TV |
| **Real movements** (picked) | Suits Dolanan; a misread one only costs another try | Each has to be tuned on a real phone |
| The phone as a pointer at the TV | The most free | Slow and fiddly with eight items a side |

**How a movement becomes a picture**

| Approach | For | Against |
|---|---|---|
| Recognise it, then play an animation | Always polished, least work | A delay; you watch instead of doing |
| **The picture follows the hand** (picked) | Feels like your own hand | More tuning; bad Wi-Fi shows |
| Everything by physics | Surprises | Clumsy hands, lost items, hard to keep fast |

The dealer, who has no phone, uses the same items by animations made by hand. Loose things are real physics.

## Rules of the normal match

As in the first version, learned from the [players' wiki](https://buckshot-roulette.fandom.com/wiki/Buckshot_Roulette_Wiki).

**The gun.** Each load has 2 to 8 shells, at least one live and one blank, half and half (an odd one is either). They lie on the table for 4 s, then go in one by one, in an order nobody
knows. How many of each there were stays readable; what has been fired since is for the player to remember (on Easy the count goes along). Live ones are red with a brass band,
blank ones blue and plain, so nobody needs to see the colour. Spent ones stay on the table.

**A turn.** Use as many items as you like, then shoot.

| You shoot | Live | Blank |
|---|---|---|
| Someone else | They lose a lamp; your turn is over | Your turn is over |
| Yourself | You lose a lamp; your turn is over | You go on |

When the gun is empty there is a new load, and everyone gets new items; old ones stay. **Against the dealer the player begins every load.** The last one with a lamp wins the round.

| Round | Lamps each | New items each load | Loads |
|---|---|---|---|
| 1 | 2 | none | 1 live 2 blank, then 3 and 2, then by chance |
| 2 | 4 | 2 | 1 and 1, then by chance |
| 3 | 4, then the dark | 4 | by chance |

**The dark** (round 3): when your last lamp goes out you are not out yet. Your side goes black, nothing lights a lamp again, and the next live shell ends it. One shot never takes the
last lamp and the dark together, even with the saw.

**Round 3 decides.** Whoever loses round 1 or 2 gets up and goes on, but it costs points. The lobby also offers "Last round only".

**Points.** 1000, less 60 for a round lost, 7 for every iced tea and 3 for every box of matches. Losing round 3 gives none.

## Items and their movements

They lie open, and at most 2 of a kind come in one hand-out. There are 22, in two groups: the ten here, and twelve later ones below. In the normal match the first five are there from round 2, the next four from round 3.

**At most 20 before each player,** in every way of playing. What does not fit is not given. A call says "Your side is full: 20" and how many did not fit, with a long buzz; the phone always shows how many you have, such as 14/20.
A thing that is stolen or won when there is no room is gone. From nine on, the pictures get smaller, on the table and on the phone.

You tap an item on the phone; on the TV your hand picks it up and holds it, and the phone shows a small moving picture of what to do. Then:

| Item | What it does | Movement, and what the TV shows meanwhile | Touch |
|---|---|---|---|
| Magnifier | Shows you the shell in the chamber | Hold the phone up before your eyes for 0.8 s: its screen is the lens, and the shell comes into focus in it. On the TV you lean over the gun | Hold |
| Iced tea | Tips that shell out; all see what it was | Tip it to drink: the glass empties as far as you tip. Then pump | Slide up |
| Matches | Light one of your lamps again. With all lit it does nothing, but then nobody can steal it | One quick stroke along the box lights it. Then lower the flame to the wick until it takes; too fast and it goes out, and you strike again | Swipe sideways, then down |
| Saw | The next shot, if live, takes two lamps. Gone after that shot either way; two saws are no more than one | Back and forth, about six strokes. A hacksaw; the gun lies pointing away and to the right, so the strokes go the way the hand goes. The blade sinks into a cut that deepens, dust falls, the tone climbs, the end of the barrel drops and rolls | Slide back and forth |
| Handcuffs | Someone misses their next turn. Not for someone who is cuffed, or has just missed one | Snap down twice: the first throws them on one wrist, the second shuts the other | Swipe down twice |
| Coin | Turns the shell in the chamber: live to blank, blank to live. The numbers told at the load do not change | A flick upwards. The harder, the higher it goes | Flick up |
| Fortune card | Tells you what one later shell is, and which one. Never one you know; not with one shell left | Turn the phone over and back: the card turns with it, and its face is on the phone | Tap to turn |
| Sticky glove | Take an item from someone and use it at once: not another glove, nor handcuffs when they are cuffed. 10 s to choose, then it is wasted | Choose on the phone, then reach forward and snatch it back. The 10 s end with the choice | Pull towards you |
| Old remedy | Half the time two lamps, half the time you lose one | Shake it four times; it fizzes more each time, then down it goes | Shake by sliding |
| Bell | The order goes the other way round; only with three or more | Ring it | Tap |

### Twelve more items

In the challenge, and against friends "With the stall". "The other" is Dalang, or with three or four whoever you choose.

| Item | What it does | Cannot be used when | Movement | Touch |
|---|---|---|---|---|
| Wing mirror (*spion*) | A trap, under a cloth. The next live shot from someone else that hits you, and leaves you a lamp, takes one lamp from the shooter too | You have a trap lying there | Lay the phone down flat | Slide down, hold |
| Firecracker (*petasan*) | A trap, under a cloth. The next item someone else picks up is blown to bits before it does anything. Their turn goes on | You have a trap lying there | Lay the phone down flat | Slide down, hold |
| Screwdriver (*obeng*) | The shell in the chamber goes to the back of the row, unseen | One shell is left | Turn to the right, again and again | Slide right, repeatedly |
| Arisan shaker (*kocokan*) | Mixes the shells that are left. What anyone knew about them is gone | One shell is left | Shake it | Slide up and down |
| Spare shell (*peluru cadangan*) | You choose live or blank; it goes in at a place nobody knows, perhaps the chamber. All see that you did, only you know the kind | The gun holds 9 | Push it in | Slide up, hold |
| Lamp oil (*minyak*) | Costs one of your lamps. You see every shell that is left, in order | You are on your last lamp | Tip it and pour | Slide up, hold |
| Dice (*dadu*) | The number is a place in the row, 1 is the chamber. Only you see that shell. No shell at that place: the other sees the one in the chamber instead | Never | Shake, then throw | Flick up |
| Black bag (*kresek*) | Destroy one of your other items; two by chance come out, never a bag | You have nothing else | Pull it open sideways | Slide sideways |
| Carbon paper (*karbon*) | Does what the last item anyone used does. Never carbon itself | Nothing was used yet, or that item cannot be used now | Rub from side to side | Slide back and forth |
| Chili powder (*cabai*) | The other loses count until the next load | They already have | Throw it forward | Flick up |
| Rag doll (*boneka kain*) | Waits beside you. The next item someone else uses for themselves works for you too | Yours is waiting | Squeeze | Press and hold |
| Chalk (*kapur*) | Write live or blank on the gun. If the next shell to come out is that, you get two items | Something is written there | Write | Scribble |

**How they work on each other**

- **Knowledge sticks to a shell,** not to its place. The screwdriver takes it along, the shaker wipes it. What you saw stays on your phone, in its place in the row, until that shell is out or mixed.
- **A shell turned with the coin** stays turned when it is moved or mixed. The numbers told at the load never change, but a spare shell is added to them: its kind for its owner, a grey one for the others.
- **Traps:** one at a time. The others see a cloth, never what is under it. A trap or a doll waits until it is set off or the round ends. The mirror always takes one lamp, whatever the shot took. It does not answer a salt shell.
- **The doll** copies the magnifier, matches, handcuffs, oil (without the cost), bag (without giving anything up), chili, fortune card (a shell you do not know), and a trap if you have none. After any other item it goes on waiting; the old remedy is left out because it might kill you unasked. Handcuffs and chili then strike whoever used them.
- **Carbon** asks what the copied item asks (which shell, which item goes) and counts as that item: a copied saw is no more than one saw, and a copied glove steals once more.
- **Chili** takes away what you know: the numbers of the load and every shell you saw or see, until the next load. To points your chance then counts as 1 in 2. When people share a TV the numbers leave it and are on the phones of those who may see them.
- **A firecracker** goes off as soon as the item is picked up to be used; "Put it back" does not save it.
- **Chalk** looks at any shell that comes out, also by iced tea, and is wiped by a new load.
- **With three or four:** when the dice show no shell, the one whose turn comes next looks. The screwdriver, shaker and chalk are for the whole table.

**The movements** of these twelve, and of the magnifier, tea, matches, saw, handcuffs and coin, were made and approved in the mockup. The fortune card, sticky glove, old remedy and bell have none yet;
they are made the same way, and the user sees them before they are called done.

**Every movement has four steps:** reach (0.3 s), pick up (0.24 s), use, put away. Nothing appears in a hand, flies by itself or comes from nowhere. The shaker takes the shells out of the gun into the jar, gets a paper lid, is shaken with both hands, and the shells
go back one by one from below. The spare shell goes in from below as well.

### The gun, and all movements

**Holding the gun:** its butt rests against the shoulder and moves with the chest, and the trigger hand goes round a real pistol grip. The gun is short behind the grip, because the arms are short. On its stand it turns to whoever's
turn it is, so nobody's arm goes through it. A test counts the points of the body inside the gun: none of the head, at most a brush of the shirt.

**Pump** after every shot: pull the phone back, then push it forward. The slide goes with your hand, and the shell flies out at the back of the stroke, faster if you were. After 3 s it pumps by itself.

**The trigger** is held on the phone for 0.6 s. No movement ever shoots, and nobody points the phone at themselves: at yourself the gun turns round on the table until it points at you.

**Rules for all movements**

- Movement counts only after an item was picked, and only for that item. Until it is done, "Put it back" returns the item unused.
- What the item does happens at the end of the movement, once, and is decided by the match. How well it was done changes how it looks and sounds, never what it does.
- After 4 s without progress the touch version appears below the picture. A switch on the phone, "Touch only", has it always; the phone remembers it.
- **When readings stop** for 300 ms the thing in the hand keeps still; when they come back it goes on from there. Nothing is lost.
- The keyboard gets the same pictures: Space, held or tapped, moves the item along.
- The movements are fitted to recordings of the user's own hands, about ten of each, as was done for the sword and the throw.

## The challenge

Alone, chosen in the lobby ("Play: Three rounds / Challenge").

### The story

Every night, when the puppets are packed away, Dalang leaves one lamp burning. Last night you sat down at his table and lost. This morning the sun was out, and you had no shadow. It hangs on his cloth now, in pieces, and you have come to get it back.

- **The first night gives it back,** a piece for each round won: the legs, then arms and body, then all of it. From then on your figure throws a shadow on the table.
- **Every mask was a player** who lost and never got up. Beat it, and that shadow runs free, says in one line who it was, and leaves you a charm.
- **Lose,** and points and shadow stay with him.
- It is told on the cloth, in a few lines with shadows, never more than four at a time. Any button goes on, and "Skip the story" leaves all of it out. It never holds up a turn.

| Night | What it brings |
|---|---|
| 1 and 2 | Your shadow back. One mask, one rule |
| 3 to 5 | Dalang goes for the item you used most in this run: one of his new items each load is that one. It is said at the start of the night |
| 6 and 7 | Two masks, one worn over the other: both rules |
| Dawn | One last round, four lamps each, no mask and no slips of memory. Dalang plays for the one thing he lacks: a shadow of his own |

After dawn you choose: go home with your points, or take his seat. Then the nights go on without end, always with two masks, and each one won doubles your points, as before.

### A night

A night is three rounds. Each has 2 to 4 lamps, the same for both, and 1 to 5 items a load, by chance, of all kinds but the bell. No dark. One round lost ends the run, and all points are gone.
**Items you did not use stay with you,** from round to round and night to night, and so do his; that is what the 20 are for. Traps, dolls and a sawn-off barrel do not.
After each night won: **take your points home, or go on; if you win the next night too, all you then have is doubled,** what you earned that night included. So whatever is spent at a stall, before or during that night, is not doubled. Dawn doubles too, and you may go home after night 7 instead. The first night doubles nothing.

### Points

**Points for a shot** are 50 times how daring it was: 1 divided by the chance that it would go well, rounded up. The chance is what a player who counts and remembers could know.

| Shot | Goes well when | 3 of 5 live | You looked |
|---|---|---|---|
| At yourself | it is blank | x3 | x1 |
| At the dealer | it is live | x2 | x1 |

A shot that does not go well scores nothing. So looking first is safe but cheap: that is the choice in every turn. The multiplier is shown after the shot, not before, since
it would give the odds away; on Easy it is shown before. A round won gives 200, and 100 for each lamp still lit.

### The stall

A *warung*. After each round won a night cart lights up beside the cloth; the one who sells is only a shadow. This is what points are for: **spend them to get stronger, or keep them to take home.**
What is kept is also what doubles after the next night.

| For sale | Price in night 1 | |
|---|---|---|
| Three charms | 150 to 400, the strong ones more | |
| One item, by chance | 100 | Yours from the start of the next round, if there is room among the 20 |
| One shell of your own | salt 200, honey 250, echo 200 | See below; at most three |
| A lamp | 300 | One more than Dalang, in the next round only; one a visit |
| Other things | 50, then 100, 150 ... | New charms and a new item; back to 50 at the next visit |

- Each night makes everything half as dear again. All prices are first guesses, set by the simulation below.
- The boss of the night is shown at the stall, so that you can buy for that mask.
- After a boss is beaten, the shadow that was freed leaves one charm there for nothing. It stays when the other things change.
- You tap a thing on the phone, it lifts on the TV and the seller points at it, and you read what it does before you buy. What is bought flies to you; its hook keeps a "Sold" tag.
- Your own charms can be moved, and sold for half their price.

### Shells that are different

**Gold.** From the second round of the first night, one live shell in each load is gold; the load says so. It takes two lamps, and a good shot with it at Dalang counts three times. Turned to a blank it is an ordinary blank.

**Your own** are bought at the stall and stay for the run. One of them, by chance, goes into every load on top of the others, and both sides see it in the row on the table. So a gun holds at most 9.

| Shell | Counts as | What it does |
|---|---|---|
| Salt | live | Takes an item instead of a lamp. At someone else: the shooter gets it. At yourself: the other one does |
| Honey | blank | Lights a lamp of whoever it hits |
| Echo | blank | The next shell that is fired counts twice |

- "Counts as" goes for the turn, the chance and the points. The coin makes salt an ordinary blank, and honey or echo an ordinary live shell.
- **How many lamps a live shell takes:** one, and one more each for gold, the saw and Thunder; all of that twice after an echo. After an echo salt takes two items and honey lights two lamps; an ordinary blank just uses the echo up. A shell tipped out does not.

### Dares

From the second load of a round, about every other time, Dalang dares you before your turn. You may always say no.

| Dare | Good | Backing out |
|---|---|---|
| Your first shot goes at yourself | If it is blank it counts three times | Shooting at him: he takes one of your items by chance |
| No items until the gun is empty | Every good shot counts double | Picking up an item to use it: the same |

### A bad bargain

After a round won, but not after the boss, 4 times in 10, he offers a black charm before the stall opens. Only while you have a free hook, and once you took one he offers no more. **Take it, and you play every round of the run with one lamp less,** though never with none.
It hangs with your other charms and cannot be sold.

| Black charm | What it does |
|---|---|
| Gerhana (eclipse) | Every good shot: multiplier x3 |
| Sumur (well) | Three items more at the start of every round |
| Lintah (leech) | A live shot at Dalang lights one of your lamps |

### Charms

You carry up to five; with five, sell one first. They work **from left to right**, so their order matters, and you may change it at the stall. First version:

| Charm | What it does |
|---|---|
| Kendang (drum) | Blank at yourself: multiplier +2 |
| Kentongan (night watch's drum) | Live at the dealer: multiplier +2 |
| Kelereng (marbles) | +10 points for every spent shell on the table |
| Kerupuk (cracker) | +25 points for every item used this turn |
| Angklung | Multiplier +1 for every shot in a row that went well; back to none when you lose a lamp |
| Kunang-kunang (firefly) | On your last lamp: multiplier x2 |
| Payon (first roof beam) | The first shot of a load: multiplier x2 |
| Gong | The shot that wins a round: multiplier x3 |
| Celengan (piggy bank) | At the end of a round, +5 points on every shot from now on for each item you still have |
| Batik | Multiplier +1 for every boss beaten since you have it |
| Keranjang (basket) | One more item each load |
| Payung (umbrella) | The first lamp you would lose in each night stays lit, whatever would put it out except lamp oil |
| Korek (lighter) | Matches light two lamps |
| Sisa teh (last sip) | A live shell tipped out scores like a shot at the dealer that went well |
| Cermin (mirror) | Does what the charm to its right does, if that one changes points |

No charm tells anything about a shell, or changes one.

A gold shell and a dare are counted before the charms.

### The masks

**The boss** is the third round. Dalang puts on a mask, and each mask is one rule for both sides, or against you where it says so. Which one it will be is shown at the start of the night, so charms can be chosen for it. None comes twice before all seven were there.

| Mask | Rule |
|---|---|
| Fog | You are told how many shells, not how many are live |
| Wind | No lamp can be lit again |
| Long fingers | He takes one of your items at each load |
| Haste | 20 s for a turn, then the gun goes off at yourself. The clock stands still while a movement gets on, and during pump, shot and counting; just holding an item does not stop it |
| Thunder | The first live shell fired in a load takes one lamp more |
| First word | He begins every load |
| Quiet | One item a turn |

In fog the chance for the points is counted from how loads are made.

### How hard

Easy, Normal and Hard are chosen as in the normal match and set where he begins; from there he gets sharper with each night. On Normal, a pretend player who counts and picks sensible charms should win the first night in 60 of 100 runs, reach a second win in 35, a third
in 15, and see the dawn in 1 or 2. The levers, in this order: how well he remembers, which items he uses, then how many items each gets. Never what he knows. A night takes about 8 minutes, all seven about an hour.

The best that was taken home and the furthest night are kept in the browser, for each level. A run lives as long as the page is open.

## How it feels

**Counting**, wherever points are won:

1. The points of the shot land beside the gun: 50, then its multiplier.
2. Each charm that has something to say hops, one after the other, and changes the number. Each has a higher note, on a gamelan scale (slendro).
3. The two numbers meet, and the total goes to the pot. The more it was against your usual shot, the bigger: from a tap to embers and a gong.

The first step takes 0.35 s, each next one is quicker, all of it never more than 2.5 s. Any button skips it. In the normal match only the end of a round is counted.

**The shot.** The lamp's hum stops. A second of nothing. Then a click, or a bang: the picture stands still for 80 ms, white, smoke, the lamp blown out; the glasses jump,
the lamp over the table swings and every shadow with it. The phone gives one long heavy buzz.

**Things have weight.** What you pick on the phone lifts and tilts under the finger, on the TV too. Things snap into place with a small overshoot. Nothing appears or vanishes: items are dealt,
shells pushed in, used things thrown over the shoulder.

**The dealer lives.** He breathes, looks at what you do, drums his fingers when you are slow. He is glad, startled, afraid when the gun turns to him. **He can be read:** the less sure
he is, the longer he waits and the more it shows. On Easy that is always honest, on Normal 8 times in 10, on Hard 6 times in 10, and otherwise he acts the opposite. It comes only from what
he knows himself. When he looks at a shell he says so in the same way for both kinds.

**Your hands** are in the picture when you play alone: sleeves and hands of your own figure, doing what your phone does.

**Physics** by rapier, as in bowling: shells, glasses, coins, the sawn-off barrel, the hanging lamp. After a jump, items slide back to their places. It never decides anything.

**The shadows on the cloth** behind him play along: they duck at a bang, dance when a round is won, and wear the boss's mask before he does.

**Sound,** made in code: the pump, wood, brass, glass, sawing that climbs, the click, the bang, and a low gamelan pulse that gets quicker as lamps go out.

**Reduced motion:** no shaking, no flash, no standing still; the counting stays.

## Look

- **The second mockup is the reference.** Its models, figures, light, camera places and movements were approved item by item. It is kept as `docs/mockups/last-shell/` on the user's computer: sources, a page that opens by itself, pictures of every item in use, and a README that says which file to
  take over and which to write again. By the user's wish it is not in git, so a worktree does not have it: read it in the main folder. What it is not: tested, split into sensible files, or safe with secrets.
- **The table is nearly black,** dark wood without shine, so that lamps, shells and items stand out.
- **Loading is done by hand:** the dealer takes his cup and catches the shells in it, covers it and shakes while he looks at you, puts it down, turns the gun belly up and pushes the shells in one by one, a little faster and a note higher each time. In his hand they are black with a brass end: you can count them, but nobody learns the order.
- **Lamps must read at a glance,** from the other side of the table: lit is a warm clay bowl with a clear flame and little glow, out is a dull dark bowl with a bare wick. In a row, nothing in front of them. Every phone shows everyone's lamps too.
- **Hands hold things for real:** how far a hand closes and how far a thing sits out of the palm are measured on the figure for each thickness, and the thing follows the hand of the same picture. A test counts points of the hand inside it: none.
- **Place:** a shadow theatre at night: a wooden table, one oil lamp over it, the lit cloth behind the dealer. Dark edges, warm yellow and deep blue.
- **Figures:** the new ones from the other games (`core/render/person`), with fingers and faces, in a new sitting pose. Dalang gets clothes of his own: a blangkon, a dark jacket, batik.
- **Charms** are small cut leather figures, as in a shadow play, on a rail at your edge of the table. They swing, and hop when they work.
- **Camera:** alone, from your seat; it leans in as you use something and closer while the gun points at you. Several at one TV: the whole table.
- **Words** are readable from 3 m. Everything told by colour is also told by shape.

## Two languages

- **Where:** Last Shell, the lobby and pause screens, and the app's screens that Last Shell uses. The five sports' own words stay English for now; their names in the lobby are translated.
- **Which:** a switch in the lobby, ID / EN, kept in the browser, at first the browser's language. The phone has its own switch, at first the phone's language, so two people may play in two
  languages. Another screen online has its own too. A switch works at once, also in a match.
- **How it is built:** matches and messages carry which sentence and its parts, never the finished words. Each screen and phone puts them into its own language. A
  test fails when a sentence is missing in one of them, or its parts differ.
- **Tone:** Indonesian as people talk ("kamu"), written on its own, not word for word. Live is *peluru tajam*, blank *peluru hampa*. Charms keep their Indonesian names in both, with a
  line on what they are and do. The user reads all Indonesian before it is called done.
- Every box fits both languages. Numbers are written the way of the language: 1,250 and 1.250.

## Against other people

Two to four, each for themselves; the computer fills no seats. Normal rules, no charms, unless "With the stall" is chosen in the lobby.

- **Who wins:** two people play first to two rounds. Three or four play three rounds, and the most rounds won wins; after a draw, one more round 3 between those.
- **Who begins:** drawn by lot; after that, whoever was out first in the last round. The turn goes on over a new load.
- **Dalang does not play, but he is there:** he sits before the cloth, loads the gun as always and looks from one to the other. The players sit round the other sides: two face each other at the left and right end, the third sits with their back to the camera, the fourth beside them. The user sees pictures of
  this before stage 5 is built, because the approved movements were only looked at with two people facing each other.
- **On one TV** everyone sees the whole table. **Online** each sees it from their own seat, with the others' hands moving as they do, a little later.
- **Secrets** are only on your phone. The screen says that you looked, never what it was, so you can bluff.
- **You feel the gun:** your phone beats like a heart while it points at you, then clicks or buzzes long.
- **With three or four** you choose who is shot, cuffed or stolen from, and the bell is in the game. Whoever is out watches until the next round.

**With the stall** (a choice in the lobby, off at first):

- **Items:** all 22, the bell only with three or more. What is not used stays for the next round. No dark in round 3: the last lamp is the last.
- **Rounds:** lamps 2, 4 and 4; new items each load 2, 3 and 4, of all kinds from round 1; loads by chance. Who wins is as above.
- **Not here:** the story, masks, gold shells, own shells, dares and the bad bargain.
- **Earning:** everyone has points of their own, for daring shots, counted as in the challenge. A round won gives 200, a round lost 150, so that whoever leads does not run away.
- **Buying:** after each round but the last, everyone at the same time, each on their own phone, with things of their own. Nobody sees what another looks at. It closes when all are ready, or after 45 s. What each bought is shown on the table when the next round begins.
- **For sale:** four items that you can see and choose from, the two charms that change the table (Keranjang and Korek), and other things. No charms that only make points: with one to three visits and no points to take home they would do nothing.
  No lamp and no Payung, because everyone begins a round with the same lives. Prices do not rise.
- **Winning** is by rounds won, as always. Points only buy things, there is no doubling, and nothing is lost with a round.
- A charm that is fair against the computer may not be against a friend: each is tried in simulated matches between equal players, and with real people, before it is sold here.

## The dealer

He counts what has been fired, keeps what he looked at, and picks the shot with the better odds. At even odds he tosses a coin.

| | Easy | Normal | Hard |
|---|---|---|---|
| Remembers what was fired | 6 in 10 | 9 in 10 | always |
| Uses items | at random, when they are not useless | the clear ones | weighs every item and shot by what the next two moves may bring |

The clear ones: matches when a lamp is out; the handcuffs with two or more shells left; a look before a doubtful shot; a live shell gets the saw and goes to the other one; one known to be blank is
turned with the coin if he has it, else he shoots himself and goes on.

**The later items** are used by the same rule: only on what he knows. The clear ones: a trap when you have more than one lamp; the shaker when you looked at the chamber and he did not; oil in doubt with three lamps or more and four shells left; the screwdriver to
pass a blank on; chalk when he is fairly sure; the bag with more than three items. With chili in his eyes he truly forgets, and every shot is a coin toss to him. When he adds a spare shell he shows that he did, never which.

A pretend player who counts and uses the clear items should win about 70, 50 and 35 of 100 normal matches. The dealer's choice, waiting and face may not change when shells he does not know are
put in another order: a test holds him to it.

## Phone

- **Your turn:** your items as things you can lift, and a trigger for each one you can shoot, yourself too.
- **An item in the hand:** its moving picture, how far you are, "Put it back", and the touch version when it is needed.
- **Secrets:** on your phone only. Alone they are also on the screen.
- **At the stall:** your points, what is for sale with prices, what the chosen thing does, and your own charms, to move or sell.
- **Questions an item asks** (which shell, which word, which item goes into the bag) come before the movement, with "Back".
- **What lies there for you:** your trap and your doll are named on your phone only.
- **Dares and the bargain** are two buttons with what each costs. Alone they are on the screen too.
- **Someone who does nothing** for 45 s is asked, and after 15 s more the computer plays that turn. Sawing slowly is not doing nothing.
- **Keyboard:** left and right choose, Space does, Tab changes between items and the gun, Backspace puts back. Two at one keyboard see each other's secrets; the lobby says so.
- Needs app 1.10. The movement is the live stream the sword already sends (`blade`); new are a message for what was chosen or touched, and what the phone shows for a table.
  The protocol stays at version 4, and an app that does not know a movement shows its touch version.

## First time

The rounds teach the rules, as in the original. The first time an item is dealt, one line says what it does; the first time it is picked, the TV shows its movement too. A first run of the
challenge explains the pot, the multiplier and the first charm, one line each. All of it once, kept in the browser.

## How it fits the code

- `src/games/shell/`: `rules.ts` (loads, items, turns: no picture, no time), `score.ts` (points and charms, as plain data), `match.ts`, `ai.ts`, `challenge.ts`, `hands.ts` (readings to how
  far a movement is), `words/`, `board.ts`, `blend.ts`, `render/`. A sport of its own kind, each for themselves, with its own scene.
- **The order of the shells never leaves the match:** not in the view, an event, a log line or a message. Each player's secrets go to their phone, or to the screen of someone alone.
- **How far a movement is** goes into the match as input and out in the view, so that other screens see it too. The match alone says when it is done.
- **Core changes,** each optional: input for choosing and for movements; `state` for a phone at a table; the words of a language.
- **It starts from master,** which has the new figures, in a worktree and branch of its own.
- **Stored,** from stage 5: a table `shells` with a row for every shot and item, and one for each run: its charms, nights and points. The report gets shots with the odds against you, items used well,
  the dealer's share of wins, and which charms win.

## Tests

- Rules and points as tables: every shot, every item with a live and a blank shell, every charm alone, and the order of charms.
- Items on each other, each pair of the list under "How they work on each other"; carbon and the doll with every item; own and gold shells with the coin, saw, Thunder and echo; 20 items and one more, however it comes.
- Nobody but its owner is told what lies under a cloth, or which kind a spare shell is.
- The same seed and input give the same match at any frame rate. Lamps, shells, turns and points always add up, over thousands of random matches and runs.
- The dealer's test above; views and messages never hold the order of the shells or somebody else's secret.
- Each movement against its recordings: its own are recognised at least 9 times in 10, and walking about, putting the phone down or another item's movement never complete it.
- Balance by simulation: the levels, the nights, the prices, how often each item, dare and black charm is worth taking, and that no charm is in more than twice as many good runs as the middle one. No plain rule wins; neither always spending all nor never spending is the best way to take points home.
- Points at the stall always add up and are never below nothing; with friends no message says what another looks at.
- By eye and measured: 60 fps; pictures of every item, a blank, a live shot, the dark, a long count, four at the table, both languages.

## Stages

1. **One turn that feels right.** Opened by an address of its own, not yet in the lobby: five shells loaded one by one, the saw, both shots, the pump, three charms counting, Dalang and your
   hands, both languages, phone (app 1.10) and keyboard. Dalang loads, watches and reacts; when the turn passes to him he shoots back, by the better odds, and pumps, but uses no items. Lamps go out. When the gun is empty or somebody has no lamp left it starts again. The scene keeps its seats as a list from the start, so that
   more than two can be added later. It can be repeated at once. **The user plays it. Nothing more is built until they say it feels right.**
2. **The normal match:** all rules, nine items with their movements, three levels, the lobby in two languages.
3. **The challenge:** nights, masks, points, the stall and charms, and the twelve later items.
4. **The rest of the challenge:** the story, gold and own shells, dares, the bad bargain, nights 3 to 7 and dawn.
5. **Friends:** two to four at one TV and online, then "With the stall", stored matches, the report. Then a check of it all by a fresh reviewer.

Each stage gets its own plan and ends with all tests passing and something to play. Commits, the app on the phone, master and GitHub are asked for each time. **From the user, in stages 1 to 3:** ten
recordings of each movement, a few minutes each time.

## My calls, for the user to check

- Points in the challenge come from how daring a shot was, and no longer from speed, so nobody is pushed to hurry a tense moment.
- One round lost ends a run, as in the original, but Dalang is mild in the first night so that charms get time to work.
- The boss is always Dalang in another mask.
- Charms are things from Indonesia and are called the same in both languages.
- The dealer sometimes shows how sure he is, and bluffs more on Hard.
- The phone and the TV each have their own language switch.
- No blood; lamps for lives; a shadow theatre; items lie open.
- The normal match keeps the points of the original (1000 and less).
- The twelve later items are for the challenge and "With the stall"; the normal match keeps the original's items. The limit of 20 holds everywhere.
- Unused items stay between rounds in the challenge and "With the stall", and only there.
- One trap at a time, the exact rules in the list of twelve, and how they work on each other.
- What nights 3 to 7 and dawn do; in the mockup only the first nights could be played.
- Gold shells from the first night, and dares in every round, as in the mockup.
- All your points double after a night won, as in the mockup; the second version of this document doubled only what you had before that night.
- Dalang loads for friends without playing; how a match with the stall is built; what is sold there.
- Friends do not get gold or own shells, dares or the bargain, to keep a match between people fair and quick to explain.

## Left to the builder

Exact shapes, sounds, easing and camera moves; the numbers of `hands.ts`; how the dealer's animations are written; the shape of messages; the wording of texts, apart from the terms above.
