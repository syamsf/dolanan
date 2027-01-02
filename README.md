# Dolanan

![The title screen: a tennis match with the name and Start in a band below it](docs/screenshots/title.jpg)

Seventeen games that run in the browser on your laptop: tennis, badminton, pickleball, padel, table tennis, volleyball, basketball, boxing, bowling, golf, archery,
a sword duel, gasing, kelereng (marbles), tarik tambang (tug of war), billiards and more. Phones are the rackets:
swing your phone and the player on screen swings. In bowling you swing
your arm and the ball goes. In archery your finger pulls the string and the phone
is the bow. Up to four people can play, and the AI fills any empty spot (in bowling and archery you play either against the computer or against each other).
In the sword duel, one against one, the phone is your sword. In Last Shell you sit at a table with a gun that may be loaded,
and use the things before you, shoot and pump with the phone.

| | | |
| :---: | :---: | :---: |
| [![A tennis rally, two against two](docs/screenshots/tennis.jpg)](#tennis)<br>**Tennis** | [![A badminton rally, two against two](docs/screenshots/badminton.jpg)](#badminton)<br>**Badminton** | [![A bowler lets go of the ball](docs/screenshots/bowling.jpg)](#bowling)<br>**Bowling** |
| [![Four archers in front of the target](docs/screenshots/archery.jpg)](#archery)<br>**Archery** | [![Two fencers on a round platform in the water](docs/screenshots/sword-duel.jpg)](#sword-duel)<br>**Sword duel** | [![A table with a gun, and Dalang behind it](docs/screenshots/last-shell.jpg)](#last-shell)<br>**Last Shell** |
| [![A spike over the net, by the sea](src/games/volley/tile.jpg)](#the-newer-games)<br>**Volleyball** | [![Two against two on half a court](src/games/basket/tile.jpg)](#the-newer-games)<br>**Basketball** | [![Four shoot at one hoop](src/games/hoops/tile.jpg)](#the-newer-games)<br>**Hoop shoot-out** |
| [![Two boxers in soft gloves](src/games/boxing/tile.jpg)](#the-newer-games)<br>**Boxing** | [![A golfer on the tee](src/games/golf/tile.jpg)](#the-newer-games)<br>**Golf** | [![Four tops in a bowl](src/games/gasing/tile.jpg)](#the-newer-games)<br>**Gasing** |
| [![A player bends over the table](src/games/pool/tile.jpg)](#the-newer-games)<br>**Billiards** | [![A rally at table tennis](src/games/ping/tile.jpg)](#the-newer-games)<br>**Table tennis** | [![A court of glass](src/games/padel/tile.jpg)](#the-newer-games)<br>**Padel** |
| [![Four at the net of a small court](src/games/pickle/tile.jpg)](#the-newer-games)<br>**Pickleball** | [![A player bends down to flick a marble at a row of them](src/games/kelereng/tile.jpg)](#the-newer-games)<br>**Kelereng** | [![Two against two on a rope over a pit of mud](src/games/tambang/tile.jpg)](#the-newer-games)<br>**Tarik tambang** |
| [![A kick from the spot, and a keeper who dives](src/games/penalty/tile.jpg)](#the-newer-games)<br>**Penalty shoot-out** | [![A batter waits for the pitch](src/games/batting/tile.jpg)](#the-newer-games)<br>**Baseball** | [![Four carry a marble in a spoon round the cones](src/games/sendok/tile.jpg)](#the-newer-games)<br>**Balap kelereng** |

## Requirements

- Node 24
- The laptop and the phones on the same Wi-Fi network (friends elsewhere: see Playing online)

## Run it

```
npm install
npm start
```

This builds the game, which takes some seconds, and starts it. Ctrl+C stops it. While you change the code, use
`npm run dev` instead: it shows changes at once, but cannot be played online.

The terminal prints a `Network` URL such as `http://192.168.1.20:5173/`. Open that URL in a
browser on the laptop. It is plain http, so there is no certificate warning.

## The lobby

Behind the title plays the game you played last. Press Start to reach the lobby: a wall of games, the chosen one at the right, and a bar for joining.

![The lobby: six games as pictures, bowling chosen, and a yellow bar with a QR code and two players](docs/screenshots/lobby.jpg)

**The wall.** Click a game, or go from one to the next with the arrow keys and press Enter. Above it you can show only those **played lately**, the **sports**, the **traditional** ones or the games for the
**table**. Going past a game changes nothing for good: back at one that has your mode, everybody sits where they sat.

**The chosen game:**

- **Mode.** Solo (you against the AI), Solo 2v2 (tennis, pickleball, padel and volleyball: you swing for both of your players,
  whichever one the ball goes to), Versus (one player per side) or Doubles (up to four). Bowling, archery and Last Shell have
  Solo and Friends: two to four people, everyone for themselves. The sword duel, boxing, table tennis, the penalty shoot-out, baseball and billiards have Solo and Versus. In golf, gasing, kelereng, balap kelereng and the hoop
  shoot-out there are always four: the computer has the places where nobody is.
- **AI.** Easy, Normal or Hard. It plays any side without a human.
- **Length.** Tennis: 1, 3 or 5 games (first to win 1, 2 or 3). Badminton: 5, 11, 15 or 21
  points (rally scoring, win by two). Bowling: 3, 5 or 10 frames. Archery: 2, 3 or 4 targets, three arrows at each.
  Sword duel: the first to win 2 or 3 rounds.
- **Lane** (bowling only). Normal; Obstacles: blocks on the lane, others in each frame; or Items (app 1.23 or later).
- **Items** (badminton and archery). Off, or On. The guide to them is below Start.
- **Play.** Sword duel, Solo only: one duel, or the Challenge: six opponents in a row (see "In the sword duel" below).
  Last Shell, Solo: three rounds, only the last one, or the Challenge: night after night (see "The Challenge" under Last Shell below).
  Last Shell, Friends: three rounds, or with the stall (see "With the stall" there).
- **How to hold your phone.** Moving pictures, also while somebody sets up their phone and before a game is started for the first time in this browser.

  ![How to hold the phone in tennis, with a button to go on](docs/screenshots/how-to-hold.jpg)

**The bar** has the QR code and the room code for joining (see Phones below), and who is here, each with a dot: green is good, red is laggy.

**More** has what is needed rarely:

![More: calibrate, screen delay, how to hold the phone, the keyboard and another screen](docs/screenshots/more.jpg)

- **Calibrate**, a guided swing check (see Calibrate below).
- **Screen delay.** How late your screen shows the picture. Many TVs are 20 to 100 ms late, so you swing late too.
  Press **Measure** and swing in time with the closing ring ten times, or set it with − and +. Swings are
  then judged by what you saw. It is kept in this browser. Turning on the TV's game mode helps as well.

  ![Measuring the screen delay: swing each time the rings meet](docs/screenshots/screen-delay.jpg)

- **Stand still for swings**, for tennis and badminton against someone, on the public site or with another screen. A swing needs a moment to
  come over the internet. **Off** (as it is at first): the ball never stops for it, but may jump a little after a late swing, and the other player then has less time.
  **On**: the ball stops until the swing is here. It is kept in this browser.
- **Show fps and ping**, on at first: small labels in the corner of every match. **Fps** is how many pictures a second this screen draws: 50 or more
  is smooth (green), under 30 is not (red). **Ping** is how long a message takes to a player's phone and back, `direct` when it need not go by the server: under 60 ms is good, 150 and more is laggy.
  Look at the fps first: a computer that draws only a few pictures a second also answers its phones late, so the pings go up with it.
  It is kept in this browser; a friend at another screen has their own switch in their lobby.
- **Direct line to friends**, on at first, on the public site: see [The public site](#the-public-site).
- The keys for playing without a phone, the address for another screen, and **Play online**.

**In a match** two people on opposite sides of the net, or with swords, each see it from their own side:

![A tennis match on a split screen, each half from behind its player](docs/screenshots/split-screen.jpg)

At the end stands who won. **Play again** leads back to the lobby.

**On a slow computer** the lobby says so, beside the filters, with a button to what helps:

- **The browser does not use the graphics card.** Then every game runs in slow motion. The card shows step by step how to turn it on. It opens by
  itself once, at the first **Start match**; **Play anyway** goes on to the match.
- **The last match ran below 25 pictures a second**, though the graphics card is used. Then it says what helps, also by itself once.

In a match that is slow the picture gets simpler by itself: first fewer pixels, then no shadows. If that does not help, it is taken back.

![The results of a bowling match, with Play again](docs/screenshots/results.jpg)

**ID or EN.** The title, the lobby and Last Shell are in Indonesian or English, at first in the language of your browser. Every
screen and every phone has its own switch. The other games are in English, apart from their names and what the phone says.

## Keyboard fallback

No phone handy? Press **K** in the lobby to add a keyboard player. Press it again for a second
one.

| Key | Action |
| --- | --- |
| Space | Swing (first keyboard player) |
| Enter | Swing (second keyboard player) |
| ArrowUp + swing | Lob (tennis only) |
| ArrowDown + swing | Slice (tennis only) |
| Shift + swing | Topspin (tennis only) |
| D + swing | Drop shot (badminton only) |
| E, P | Use your items (badminton with items; first and second player) |
| R, O | The great shot, when the bar is full (the same) |

- **Tennis serve.** The same key tosses the ball and then hits it.
- **Badminton.** One press serves, and it is always a long serve (the keyboard swing has a fixed
  power). Later presses return the shuttle. The shot comes from the contact height, and the
  lob, slice and topspin keys do nothing.

In the newer games (pickleball to billiards) the arrows are the quick moves, and so are W, A, S and D; with two players the first has W, A, S, D and Space, the second the
arrows and Enter:

| Game | Keys |
| --- | --- |
| Pickleball, padel, table tennis, volleyball | an arrow swings that way |
| Boxing | hold an arrow for a hook, uppercut or stomach punch, Space for a straight, and let go: the longer, the harder; A and D slip, S ducks. With two players the first slips with Q and E and ducks with F, the second with comma, full stop and slash |
| Basketball | arrows run; hold Space and let go at the top to shoot, Space blocks; A and D cross over or steal, S passes |
| Hoop shoot-out | hold Space, and let go at the top of the jump |
| Golf | left and right aim, up and down change the club, hold Space and let go to hit; S for back spin |
| Gasing | left and right choose a card, down or Space takes it; tap Space to wind; Space throws, rams and lets the special go; the arrows steer |
| Kelereng | left, up or right picks the sign; left and right aim, hold Space and let go to throw; A and D step along the line, or jump to the next target |
| Baseball | at bat the up arrow swings high, left or right flat, down low; to pitch choose with left, up, right or down, then the down arrow on the ring; push an arrow again and again to run, once on the ring to catch, and once more to throw; for two: WASD and the arrows |
| Balap kelereng | the up arrow walks, with Space it runs; left, right and down tilt the spoon; for two: WASD and Space, and the arrows and Enter |
| Penalty shoot-out | the arrows aim, hold Space and let go to shoot, left or right in the air bends it; as keeper an arrow dives, A and D step aside; for two: WASD and Space, and the arrows and Enter |
| Tarik tambang | the down arrow or Space pulls, hold S to dig in; for two: S or Space and F, the down arrow or Enter and / |
| Billiards | left and right aim, up and down set the spin, hold Space for power; A and D spin it sideways, S picks a charm |

With two at one keyboard, what A, D and S do is on Q, E and F for the first, and on the comma, the full stop and the slash for the second.

In bowling:

| Key | Action |
| --- | --- |
| Left and right arrows | Step aside |
| A and D | Turn left and right |
| Space | Throw straight |
| Z and X | Throw a curve, to the left and to the right |

During the computer's turn, Space, Z or X shows its result at once. With two keyboard players in Friends the
second one throws straight with Enter; the other keys work for whoever's turn it is.

In archery:

| Key | Action |
| --- | --- |
| Space, held down | Pull the string; a full pull takes about a second |
| Arrows | Aim, while the string is pulled |
| Space, let go | Shoot (let go at once and the arrow goes back) |

The first target is 15 m away in calm air: put the sight on the gold. From 25 m an arrow drops a little and the
wind pushes it, so aim a little higher and into the wind. The pinwheel and the arrow at the top show the wind.
The third target moves. During the computer's turn, Space shows its result at once. The second keyboard player
pulls with Enter.

In the sword duel:

| Key | Action |
| --- | --- |
| Arrows, held down | Hold the sword: up is upright, left or right is level, two together is a slant |
| Space | Swing along the way the sword is held; without an arrow, straight down |
| S | Stab |

Push the other one off the deck and into the water to win a round. The blow that wins the match is shown again; a swing goes on.

- **Swing along their sword, not across it.** A swing across it is blocked and leaves you stunned for a moment;
  half across only glances off. On Easy and Normal a green line shows where they are open.
- **Hold your sword across the cut that comes.** The other one winds up first, and on Easy and Normal a yellow line shows
  how to hold it. A block stuns them: hit then, it pushes further.
- **Two blocks fill your sword.** It glows, and your next clean hit is a mighty one that sends them flying. The two bars beside
  each name show how full a sword is. Theirs fills too: when it glows, block it. That pushes you back, but never into the water.
- **Turn into the block at the last moment,** while the yellow line is white, for a perfect block: time slows down, and they are stunned for longer.
- **Watch for tricks.** On Normal and Hard a cut may turn into another one on its way, or a second, quick one may follow a hit.
- **Rest your arm.** Each swing that comes soon after the last pushes less. A pause or a block makes you fresh again.
- **A stab** pushes far when they wind up or have no guard, but any guard stops it, and it takes longer to recover from.
- **After 45 seconds** the deck begins to lose its outer rings.

In Versus the second keyboard player swings with Enter, and both share the arrows.

**The Challenge.** Six opponents come onto the deck one after the other. Knock one into the water and the next one comes; the champion has to fall twice.
You have three hearts, and each fall costs one; then you try the same opponent again. The results show how far you got and your best so far at that
level, which is kept in this browser.

| Opponent | How they fight | What helps |
| --- | --- | --- |
| Bekel | Slowly | Swing along the sword |
| Dakon | Mostly guards, and learns the swing you like best | Vary your swings; hit after a block |
| Egrang | Slow cuts that push very far | Block: being stopped stuns this one for longer |
| Gasing | Three quick cuts in a row, then out of breath | Stop one, or wait for the pause and hit |
| Layang | Cuts that turn into others on their way | Turn your sword late |
| Dalang | The champion: some of everything. After the first fall there are no lines any more, but on Easy | Read the sword |

In Last Shell:

| Key | Action |
| --- | --- |
| Left and right arrows | Choose one of your things, or whom to aim at |
| Tab | From your things to the gun, and back |
| Space | Pick up a thing. On the gun: hold it to shoot |
| Space, held or tapped | Do what the thing in your hand asks for, and pump the gun |
| Backspace | Put the thing back |
| Esc, twice within 3 seconds | Back to the lobby |

Two at one keyboard each have a side of it: A and D, W, Space and Q at the left; the arrows, Enter and Backspace at the right. W, up and down
do what Tab does.

At the stall the arrows go through what is for sale, your charms and the two buttons, Tab jumps from one group
to the next, and Space does it: on one of your own charms it opens move and sell, and Backspace closes that again. When Dalang asks
you something, the arrows choose the answer and Space gives it. In the story Space goes on and Backspace skips it.

A key that is held while you leave the window does not shoot.

## Demo mode

Open the page with `?demo` added to the URL (for example `http://192.168.1.20:5173/?demo`), or
`?demo=badminton`, `?demo=bowling`, `?demo=archery`, `?demo=sword` or `?demo=shell`, to watch the AI play a match on its own, restarting
after each one. `?demo=badminton&special` plays it with items. Click once on the page to enable sound.

## Calibrate

Calibrate tunes the swing reads; it is not a match. Pick tennis or badminton, open **More** and press **Start calibration**. It is
with the first player in front of this screen, whom it names. There is no AI and no ball. The laptop shows
one instruction at a time, such as "OVERHEAD · HARD", "SERVE · toss then swing" or "Forehand
aimed LEFT", with the last swing's readout and whether the game read it as asked. Each step moves
on after its swings. Redo, Skip and Finish are buttons on the panel and keys:

![The calibration panel for a forehand: Swing!](docs/screenshots/calibrate.jpg)

| Key | Action |
| --- | --- |
| R | Redo the current step |
| S | Skip the current step |
| F | Finish now and save what was collected |
| Esc | Quit to the lobby without saving |

At the end, or on Finish, the run is saved as JSON with every swing's raw values to
`calibration/<game>-<YYYYMMDD-HHMMSS>.json` in the project folder. That folder is git-ignored, and
the dev server does not serve it over HTTP. Saving needs `npm run dev`: a built or preview page
cannot save.

A keyboard player can run it too (useful for a dry run). The phone app must be reinstalled from the
current build: Calibrate needs protocol v4, and an older app is told it is outdated.

## How shots work

Both games: timing sets quality. A well-timed hit shows NICE! and is cleaner; a mistimed one
shows EARLY, LATE or WRONG SIDE. Swing power sets speed and depth: a harder swing is faster and
deeper, and a soft one is slower and shorter.

While you play, the screen helps with timing (never in demo mode):

- **Timing ring.** A ring closes on the spot where you will meet the ball or shuttle. Swing when it
  meets the inner ring: green is perfect, yellow is good. In tennis it also shows when to hit your
  serve toss.
- **Landing spot.** A yellow mark on your side shows where the shot will come down.
- **Smash warning.** A red triangle shows above an AI opponent about to smash.

**Replay.** In tennis and badminton the end of a great point is shown once more, slowly: a smash nobody got, the end of a rally
of 10 hits or more, or the last point of the match. Swing to go on.

**Split screen.** In tennis and badminton, when people play on both sides, the screen splits: orange on
the left, blue on the right, each seen from behind. The ring, the landing spot, the warnings and the
words for a hit show only in the half they are for. Partners share a half. When everyone is on one
side against the computer, the screen stays whole and shows the court from behind them. The sword duel splits too
in Versus, and a fall is seen from the side in both halves.

### Tennis

- **Point the screen to aim.** Where the phone's screen faces when you hit the ball decides
  whether it goes left, square or right of the TV. Holding the phone still facing the TV keeps
  your aim centred. Keyboard players and older app versions still aim by timing. After the
  phone sleeps or a match ends, hold it still with the screen facing the TV for a moment before
  the first shot.
- **Either side can hit the ball.** With app 1.9 or later the screen or the back may be in front, as on a real racket.
- **Tilt picks the shot type.** Tilt the screen up for a lob, down for a slice. Held level, a
  gentle swing is a flat shot and a hard swing is topspin.
- **Off balance.** A long run without perfect timing gives a short, weak lob. When the rival is off
  balance you see "Chance! Smash it": any firm swing is then a smash towards one side. A lob leaves
  time to run, so it never puts anyone off balance.
- **Set up twice.** If you are stretched again right after a weak lob, only perfect timing saves you.
- **Serve.** Flick the phone up to toss the ball, then swing.

### Badminton

- **Swing height picks the shot.** Overhead: a hard swing is a smash, a soft one a clear.
  Waist height: a drive. Underhand: a hard swing is a lift, a soft one a net drop. Low and close to
  the net, where a drive can't get over, a level swing counts as underhand too.
- **Drop shot.** Hold the button on the lower half of the phone while you swing, or swing gently
  overhead. On the keyboard, hold **D**. From high up it can fool the rival into starting late.
- **Off balance.** A long run without perfect timing gives a weak, high shot. When the rival is
  off balance you see "Chance! Smash it". Perfect timing always saves you.
- **Point the racket to aim** (app 1.9 or later). Where the racket points as you hit decides left or right, also for
  serves, smashes and drops. The first three swings of a match go straight: the game learns where straight ahead is for
  you. From the keyboard or an older app your timing decides: early goes cross-court, late down the line.
- **Serve.** Just swing: there is no toss.
- **Items.** Turn them on under Items in the lobby. **How items work**, below Start, then explains them all; in the match a line at the
  bottom says what something is the first time you meet it, and with app 1.22 the phone says what you hold. A yellow box hangs over the net, low (for smashes, drops and lifts) or
  high (for clears), at another place for each point; it opens once the serve is over the net. Whoever hits the shuttle
  through it gets an item: **Fire** (much faster), **Wind** (it swerves), **Twin** (a false shuttle flies beside it) or
  **Glue** (a weak shot back, unless their timing is perfect). A side holds up to two; they are shown beside its points.
  - **Use them** with a tap on the upper half of the phone or a volume key (app 1.21 or later), or **E** and **P** on the
    keyboard. Your next hit, but not a serve, then uses all you hold; tap again to keep it. With an older app they go off
    by themselves.
  - **Two at once are a mix.** Fire and Fire is a Meteor, Twin and Wind a Storm, Glue and Fire a Trap, Twin and Twin a
    Mirage. Any other two do both.
  - **The great shot.** Good hits, the box and lost points fill the yellow bar under your name. When it is full, hold the
    phone straight up and still until it buzzes (keyboard: **R** and **O**), then swing: the shuttle flies in slow motion, and
    only perfect timing answers it. An answer comes back as a Meteor.
  - Three or more points behind, the box gives you Fire or Twin more often. The computer plays by the same rules.

### Bowling

- **Throw with the phone** (app 1.4 or later). Aim with the Move and Turn buttons; the aim stays for your next
  turn. Then hold the big button, bring your arm back and swing it forward. The ball goes by itself as your arm
  passes straight down. Let go before the forward swing and nothing is thrown. Hold on tight to your phone.
- **Speed** comes from how fast your arm swings, and **a curve** from turning your wrist as the ball goes. A small
  turn of the wrist does nothing.
- **Skip** on the phone shows the result of the computer's turn at once.
- **Ten-pin rules.** Two balls a frame, bonuses for strikes and spares, up to three balls in the last
  frame. Players take turns, frame by frame. The highest total wins, and equal totals share the win.
- **Obstacles.** Pick them under Lane in the lobby. Orange blocks stand still; purple ones slide from side to side, so
  wait for the gap. Everyone gets the same blocks in a frame. Going round one takes a turn to the side or a good moment.
- **Items.** Pick them under Lane (app 1.23 or later). **How items work**, below Start, explains them. A yellow box stands at the edge of
  the lane for the first ball of each frame; a curve gets there, and roll through it you win an item. You hold up to two. Tap them on the
  phone, press a volume key, or **E** and **P**, and your next ball uses them. **Fire** bursts as it hits, **Twin** rolls two balls;
  **Wind** and **Glue** go to whoever is in front, for their next ball: aim against the one and around the other. When the bar under your name is full, hold the phone straight up in your
  turn until it buzzes (**R**, **O**): the next ball is golden, rolls in slow motion, and goes where you tilt the phone (or press the arrow keys).
- **The last frame** is played in the spotlight.
- **Friends.** Your phone says whose turn it is and shows your own total. If a phone drops out, the game waits
  10 seconds, then the computer bowls for that player until the phone is back.
- **Where the ball hits decides what falls.** The pins are real physics. A steady ball at the
  front pin is a strike about two times in three; more than about 10 cm beside it, clearly less often.
- **Curves** turn late, near the pins. Start from the side and let the ball curl back into them.

### Archery

- **Hold the phone up like a bow** (app 1.6 or later), its back to the TV, in your front hand. Lying flat with the
  top edge to the TV works too; the game tells them apart.
- **Shoot.** Put a finger on the dot and slide it down: the phone ticks as the string tightens. Turn the phone to
  move the sight, which starts in the middle at each pull. Lift the finger and the arrow goes. Lift it before a
  fifth of the way and the arrow goes back; nothing is lost.
- **A full pull flies straightest.** With less the arrow is slower and drops more.
- **Wind and drop.** At 15 m neither matters. From 25 m aim a little higher, and into the wind.
- **Friends.** Two to four people, each with a phone. Everyone shoots three arrows at a target, and another player starts
  at each. The highest total wins, and equal totals share the win. If a phone drops out, the game waits 10 seconds,
  then the computer shoots for that player until the phone is back.
- **Items.** Turn them on under Items in the lobby (app 1.23 or later). A yellow box hangs half way to the target: an arrow through it wins an item
  and flies on, but not to the middle. You hold up to two; use them as in bowling. **Fire** counts two rings better and burns through the hedge, **Twin** shoots two arrows; **Wind** and **Glue** go to
  whoever is in front, for their next arrow: a gust that does not calm down, and a string that pulls less far. When the bar under your name is full, pull all the way and
  point up at the sky until it buzzes (**R**, **O**), then aim and let go: six more arrows come down around yours, two points each.
- **Look around.** Not everything worth points is on the target.
- **Skip** on the phone shows the result of the computer's turn at once.

### The newer games

You need app 1.26 or later. For all of them you hold the phone like the thing in your hand, **its top end to the screen, and tight**. The phone says what to do now, and in
some games it also has a place for your thumb and buttons. The game knows quick moves **up, down, sideways** and a **push ahead**. A ring closes on another one when it is time, as in
tennis and badminton: green is perfect, yellow is good. If left and right are mixed up, point the phone at the screen and press a volume button.

Before the first match of each, the screen shows in three pictures how it is played; **How to play** below **Start match** shows them again. In a match a word stands beside
the arrow: **Lift**, **Smash!**, **Block!**.

| Game | Who | What to do |
| --- | --- | --- |
| **Pickleball** | 1 against 1 (Solo, Versus) or 2 against 2 | Lift for a soft ball, sideways to make them run, down to smash one that pops up. A low ball that is hit hard goes wrong. |
| **Padel** | 1 against 1 (Solo, Versus) or 2 against 2 | Lift for a lob, sideways into the corner, down to smash. Two rings: hit it now, or wait until it comes back off the glass. |
| **Table tennis** | 1 against 1 | Brush up, chop down, or swing sideways. The colour of the ball is its spin: orange dives, blue floats and wants a brush up. |
| **Volleyball** | 2 against 2 | Lift to receive and to set. Your player jumps alone for a spike: swing down or to a side when the ring is green. When they spike, lift as the ring over the net is green, to block. A lift while your partner still sets it is a quick spike. |
| **Basketball** | 2 against 2 | Run with your thumb. Your side wears orange, the other one blue. With the ball: hold **Shoot** and let go when the ring is green, or tap it, and tap again on green (near the hoop it is a dunk), or **Pass**. Without it: **Steal** runs to whoever has the ball and tries to take it, **Jump** when they shoot. A swing sideways crosses over. |
| **Hoop shoot-out** | four at once | The ring closes by itself: flick the phone up when it is green. A golden ball counts double, three in a row set you on fire, and a ball still in the air when the time at a place is up counts twice. |
| **Boxing** | 1 against 1 | Push ahead for a straight, downwards for the stomach; sideways for a hook, up for an uppercut. Harder hurts more. A green word shows where the gloves are not. You guard light punches by yourself; for a hard one tilt the phone to slip aside, or hold the button to duck, but never duck an uppercut. Punches take breath, the yellow bar: when it is empty you hit softly for a while. Whoever falls punches to get up; the third fall is the end. Alone, pick a **Rival**: Sari (quick and light: stand still while the punches rain, then hit back), Bima (slow, and hits very hard: dodge, then hit), Rani (feints, and covers what you use most: wait, and vary), or **All 3** one after the other, where one defeat ends it. |
| **Golf** | four at once, or by turns | Slide your thumb to aim. Point at the ball, hold the button, swing back until the bar is at the line, then quickly through; let go before that, and nothing happens. **Club** takes another one. Nearest the pin, or three holes. |
| **Gasing** | four at once | Be the last one spinning: 2 points, and 2 for each top you break or push out through a red gap. Choose a top, and a charm before each round but the first, by a touch. Draw circles with your thumb to wind the string, and press **Throw** when the ring is green: the nearer, the longer it spins. Steer with your thumb. Every hit cracks your top (the blue bar), less while you **Ram**. When the orange bar is full, press **Special**. Along the striped rail you ride, and hit harder. |
| **Kelereng** | four, by turns | A row of twelve marbles with a gold head, three rounds. The Indonesian suit (elephant, person, ant) says who throws first. In your turn the phone is as in archery: a finger on the dot, turn the phone to aim, slide down for a longer throw, and lift; slide back up to the dot to cancel. You win the marble you hit and all behind it, down to the tail. On the first throw the head does not count and you get one more try; after that you shoot from where your marble lies, and the head wins all that is left. Once you have won something you may hit another player: you **steal** what they have just won, and they are out until the next round. What you win is safe at your next turn. **The arm that throws swings to and fro:** let go as the circle crosses the marble you want. Hit the head twice in a turn and the turn is over. In the second round the row lies askew and there are stones in the way; in the third it is further askew, and you no longer see where the throw lands. |
| **Tarik tambang** | 1 against 1 (Solo, Versus) or 2 against 2 | Nobody moves until somebody slips. Hold the button to **dig in** while the others pull: then they are open for a moment. Swing the phone back to your shoulder to **pull** when the ring over them is green, and they slide. Pull at the wrong time, and you are the one who is open. Pulling and digging in cost breath. Whoever is pulled over their line falls into the mud. With a partner, pull together; a computer beside you pulls when you do. |
| **Penalty shoot-out** | 1 against 1 | Three or five kicks each, then one by one. **Shooting,** the phone is as in archery: a finger on the dot, turn the phone to aim anywhere in the goal, slide down for power, and lift. You begin to run as the finger goes down, and until it lifts you can still change your aim. More power is faster and wilder, and a leg that is held back too long shakes. The keeper sees where you look: look one way, and change at the last moment. While the ball flies, swing left or right to **bend** it. **Keeping,** you see it over your keeper's head: after the kick time slows down; swing the phone to the side of the ball, or up, as soon as the ring shows where. Your thumb steps aside before the kick. Two people at one screen have half of it each. |
| **Baseball** | 1 against 1, each with a team | One to three innings; you pitch first and bat last. **At bat,** swing when the ring is green: up for a high ball that goes far but can be caught, sideways for a flat one, down for one along the ground. Early goes to the left, late to the right, and hard goes far. Let a bad pitch go by: three of them are a walk. Then **run: pump the phone** as fast as you can. That is how fast your runner is, and whoever is fast enough goes on to the next base. Three strikes are an out; three outs, or five runs, change the sides. **Pitching,** choose Fast, Slow, Curve or Bad on your phone, where the other one does not see it, and swing down when the ring is green. Do not pitch the same one twice. When it is hit, **swing on the ring to catch it, and swing again to throw** to where they run. Level after the last inning: one more, with a runner on second. **Ten pitches** is the other way to play it: as far as you can, for 1, 2 or 3 points, and 5 over the fence. |
| **Balap kelereng** | four at once, or a relay of two pairs | The marble race of the 17th of August: the spoon is in your mouth. **Hold the phone flat, its screen up:** it is the spoon. While the drum beats keep still, that is level. Push your thumb forward to walk, and further to run, which shakes the spoon a lot more. Tilt to keep the marble in the middle. At the rim it hangs for a moment: tilt back at once and you save it. If it falls you pick it up and go on close to there, on Hard from the start. Three heats: a plain one, one round cones, and one over a plank with a gust of wind after it; 3, 2, 1 and 0 points, and the last heat counts double. **Relay:** the first two players are partners, and so are the other two; at your partner tilt gently ahead, and the marble rolls onto their spoon. With a computer as partner you carry it all the way. |
| **Billiards** | 1 against 1 | Slide your thumb to aim, slowly for a fine aim. Push the phone ahead to strike: the quicker, the harder; or hold **Hit** and let go. **Spin** goes round where the cue meets the white ball, **Charm** plays one. Trick shots win charms. |

### Sword duel

You need app 1.8 or later. **Hold on tight, and keep two big steps away from everyone.**

- **Hold the phone like the handle of a sword.** Its top end is the blade. There is nothing to press.
- **Before each round,** point it at the other one and hold still for a moment. The round begins once the game knows where they
  are, or after 5 seconds. If the sword ever points the wrong way, point it at the TV and press a volume button.
- **Hold still to guard, swing to hit, push forward to stab.** How to get past a guard and stop a cut is under "In the sword duel"
  above; it is the same here. Lifting the sword does nothing.
- **Do not just wave it about.** Each quick swing in a row pushes less than the one before, and after a few the computer cuts at once.
- **Your phone tells you** by feel: one thud for a hit, two heavy ones when you are hit, a double click for a block, a rattle when
  yours is blocked.
- **Two people:** pick Versus. Each sees the fight from behind their own player, in half of the screen or at a screen of their own.
  A swing counts against the guard as it was when you swung, or as you saw it: in doubt the guard wins. With one of you at another
  screen, the one at the laptop with the game has it easier, as the other one sees everything a little later. If a
  phone drops out, the game waits 10 seconds, then the computer fights for that player until the next round after the phone is back.
- **The first match with a phone** begins gently: the computer only guards until you have hit it three times.
- **Leaving:** press Back twice.
- **Wi-Fi matters here.** If the sword comes too late, the fight stands still until it is back, and a small sign at the top left says
  when the Wi-Fi is usually slow. After about 12 seconds the computer fights for you, until the next round after your sword is heard again.
- **Back in mid-fight,** for example after a phone call: the fight waits until you have pointed your sword at the other one, 5 seconds at most.

### Last Shell

You need app 1.11 or later, 1.16 for the Challenge, 1.17 for two players, 1.18 for three or four, and 1.19 for friends with the stall. You sit at a table across from Dalang, and one gun lies between you. A match takes 5 to 10 minutes.

On the public site it says first what kind of game it is:

![The words before Last Shell: a dark game of chance, not for children](docs/screenshots/warning.jpg)

- **Know what is in it.** Before each load you see how many shells are live and how many are blank. Then he shakes them, so nobody
  knows the order. Remember what has been shot; on Easy the screen counts what is left.
- **Lamps are lives.** You both have two in the first round and four after that. A live shell puts one out.
- **Shoot at Dalang or at yourself.** Hold the button for a moment; a short touch does nothing. A blank at yourself keeps
  your turn, and anything else ends it.
- **After a shot, pump:** pull the phone back, then push it forward.
- **Three rounds.** The first has only the gun. In the second you both get two things with each load, in the third four. **The third one
  decides** who wins the match. Whoever loses their last lamp there sits in the dark: no lamp lights any more, and the next live shell ends it.
- **Points.** You begin with 1,000. Losing the first or second round costs 60, each iced tea 7 and each box of matches 3. If you win the match you keep the
  rest, else nothing.
- **At most 20 things** fit on your side of the table. What comes on top of that is lost, so use them.

| Thing | From round | What it does | With the phone |
| --- | --- | --- | --- |
| Magnifier | 2 | Shows you the shell in the chamber | Lift it to your eye and hold it |
| Iced tea | 2 | Tips that shell out, without a shot | Lift it and drink |
| Matches | 2 | Light one of your lamps again | One quick stroke sideways, then lower the flame gently |
| Saw | 2 | The next live shot takes one lamp more | Saw to and fro |
| Cuffs | 2 | The other one misses the next turn | Snap it down, twice |
| Coin | 3 | Turns the shell in the chamber: live becomes blank, blank becomes live | Flick it up |
| Fortune card | 3 | Tells you what one later shell is | Turn the phone over, and back |
| Sticky glove | 3 | Takes something of the other one's, which you use at once | Reach out, then snatch it back |
| Old remedy | 3 | Two lamps more, or one less: nobody knows which | Shake it four times |

- **Pick a thing up first,** by a tap on the phone; only then does its movement count. **Put it back** returns it unused. A grey thing cannot be
  used now, and a tap on it says why.
- **What you have seen is yours.** Your phone keeps the shells you know about.
- **No movement ever shoots.** Only the button does.
- **Rather not move, or no room?** Turn on **Touch only** on the phone and slide a finger instead. If a movement
  does not get on, that is offered by itself.
- **Three levels.** On Easy Dalang forgets a lot; on Hard he remembers every shell and thinks ahead.
- **English or Indonesian:** the switch is on the big screen, and the phone has one of its own.
- **If your phone drops out** the game waits 10 seconds, then the computer plays for you until the phone is back.

#### With friends

Choose **Friends** in the lobby: two to four people, everyone for themselves. Dalang sits among you, does not play, and only loads the gun.

With **two**:

- **First to two rounds wins.** You sit at the ends of the table. Rounds one and two are as above; at one each the third decides, with the dark.
- **Who begins** the first round is drawn by lot, and after that whoever lost the last one. An empty gun does not give the turn back: it goes on with
  whoever is next.

With **three or four**:

- **Three rounds, and the most rounds won wins.** If three of you have won one each, those three play one more, and a fourth watches.
- **A larger table.** From left to right you sit in the order in which you joined, with Dalang in the middle. The turns go round the same way; the arrow at the top shows it.
- **Whom?** Your phone has a trigger for each of the others, and one for yourself. Handcuffs ask whom they are for, and the sticky glove takes from anyone.
- **The bell,** from round three on, turns the order of turns round. Swing the phone to the left and right, twice.
- **Whoever is out** watches until the next round. Their things stay where they are, and nobody can take them. Whoever was out first begins the next round.
- **At most 12 things** fit before each. A match takes about a quarter of an hour with three, and longer with four.

Always:

- **No points,** unless you play with the stall. The screen shows the rounds each has won.
- **What you have seen is on your phone only.** The screen says that you looked, never what it was, so you can bluff. A player without a phone has nothing
  but the screen to look at, so there everybody sees it.
- **At one screen** you all see the whole table. **On two screens** (see "A second screen" and "Playing online") each sees it from their own seat.
- **Two at one keyboard:** the left one has A and D, W, Space and Q, the right one the arrows, Enter and Backspace.
- **If a phone drops out,** the game waits 10 seconds, then the computer plays for them until they are back. If all are gone, it stands still.

**With the stall** (choose it under **Play** in the lobby):

- **All 22 things,** the twelve of the Challenge too, already in the first round. You begin with two lamps, then four; at each load you get two, three and then four things.
  What you have not used stays with you.
- **Points for daring shots,** as in the Challenge, and 200 for a round won, 150 for one that is lost. They do not decide the match, they are for spending. Only your own phone
  shows how many you have.
- **The stall opens after each round,** for everyone at once, for 45 seconds. Your phone shows what is for sale to you: four things, and two charms that stay until the end of the match: the basket
  (one thing more at each load) and the lighter (matches light two lamps).
  What you buy lies before you when the next round begins. Press **Ready** when you are done; the lanterns on the screen show who is, and once all are, it goes on.
- **At a keyboard** you choose at the screen, one after the other, so there the others can see it.
- **Traps lie under a cloth.** The others see that something is there, not what. A firecracker goes off under the first of them who picks something up, a doll does the same as
  whoever uses something next, and a mirror strikes whoever fired. Chili asks whom it is for; until the next load the screen then only says how many shells there are, and the
  phones of those who may know say how many are live.

#### The Challenge

Last night you sat down at Dalang's table and lost, and this morning you had no shadow. It hangs on his cloth now, in pieces, and you have come
to get it back. One long run: nights of three rounds each, and every night Dalang plays a little better.

| Night | What it brings |
| --- | --- |
| 1 | A piece of your shadow for each round you win |
| 2 | One mask, one rule, as in every night before the sixth |
| 3 to 5 | Dalang goes for the thing you used most: one of his at each load is that. It stands beside his name |
| 6 and 7 | Two masks at once, and both rules hold |
| Dawn | One last round with four lamps each and no mask. He remembers everything. It doubles your points too |

After the dawn you go home, or take his seat and play on: always with two masks, and without an end.

The story is told on the cloth, a few lines at a time. The button on the phone or Space goes on, "Skip the story" or Backspace leaves all of it out for this run.
The opening is told until you have heard or skipped it once in this browser.


- **One lost round ends it,** and all your points are gone. After each night you win you choose: take your points home, or go on. Win the
  next night too, and all you then have is doubled.
- **Points for daring.** Only shots that go well count: a live one at Dalang, a blank at yourself. The less likely that was, the more
  it is worth. A round won brings 200, and 100 more for each of your lamps that still burns. On Easy the screen shows the multiplier before you shoot.
- **Lamps and things** differ from round to round: 2 to 4 lamps, and 1 to 5 things with each load, the same number for you both. What you have
  not used stays with you.
- **The stall** opens between rounds. Buy charms, a thing or an extra lamp for the next round, a shell of your own, or ask for other things. What you spend you cannot take home.
- **Charms** hang on the rail at your left, five at most, and work from left to right. At the stall you can move them, or sell one for half its price.
- **In the third round Dalang wears a mask,** and with it comes a rule. You see at the start of the night which one it will be, and who was behind it once it is beaten.
- **Nobody plays for you here.** If your phone drops out, the table waits until it is back.
- **Your best** on each level, points and nights, is kept in this browser, for each phone.

**Shells that are different.** From the second round of the first night on, one live shell of each load is gold, and the screen says so. Up to three shells
of your own you can buy at the stall. They stay with you: one of them, by chance, goes into every load on top of the others. Dalang sees it too, but neither of you
knows where it is.

| Shell | Counts as | What it does |
| --- | --- | --- |
| Gold | live | Puts out two lamps. At Dalang a good shot counts three times |
| Salt | live | Takes a thing instead of a lamp. Whoever was not hit gets it |
| Honey | blank | Lights a lamp of whoever it hits |
| Echo | blank | If you fire the next shell too, it counts twice, and a good shot scores double. If Dalang fires it, the echo is gone |

The coin makes any of them an ordinary one.

**Dares.** From the second load of a round on, Dalang sometimes dares you before your turn. A no costs nothing.

- **Your first shot goes at yourself:** if it is blank, it counts three times.
- **No things until the gun is empty:** every good shot counts twice.
- **If you back out,** he takes one of your things first. The phone and the screen say so before you do it.

**A bad bargain.** After a round you won he may hold out a black charm. It is strong and costs no points, but you play every round of the run
with one lamp less. It cannot be sold, and he offers no other.

| Black charm | What it does |
| --- | --- |
| Gerhana (eclipse) | Multiplies every good shot by three |
| Sumur (well) | Four things more at every load |
| Lintah (leech) | A live shot at Dalang lights two of your lamps, also more than you began with, up to five |

Besides the nine things of the match there are twelve more:

| Thing | What it does | With the phone |
| --- | --- | --- |
| Wing mirror | A trap: if a live shot of Dalang's hits you, he loses a lamp too | Lay the phone down flat |
| Firecracker | A trap: the next thing Dalang picks up is blown to bits | Lay the phone down flat |
| Screwdriver | The shell in the chamber goes to the back of the row | Turn it to the right, again and again |
| Shaker | Mixes the shells that are left: whatever anyone knew is worth nothing now | Shake it |
| Spare shell | One shell more, live or blank as you choose, somewhere in the row | Push it in |
| Lamp oil | Costs you one lamp, and you see every shell that is left | Tip it and pour |
| Dice | You see the shell at that place in the row. If there is none, Dalang sees the one in the chamber | Shake it, then throw it |
| Black bag | One of your things goes in, two others come out | Pull it open sideways |
| Carbon | Does the same as the last thing anyone used | Rub from side to side |
| Chili | Dalang knows nothing about the shells until the next load | Throw it in his face |
| Rag doll | The next thing Dalang uses for himself works for you too | Press the screen and hold |
| Chalk | Write live or blank on the gun. If the next shell is that, you get two things | Write |

- **Dalang has them too.** He lays his traps under a cloth: you see that something lies there, but not what. One trap and one doll each wait at a time.
- **A trap waits** until it has something to do, or the round ends. A mirror throws nothing back once your last lamp is out, and a firecracker never goes off under its owner's things.

| Mask | Rule |
| --- | --- |
| Long fingers | He takes one of your things at each load |
| Fog | Nobody is told how many shells are live |
| Wind | No lamp can be lit again |
| Haste | 20 seconds a turn, then the gun goes off at yourself |
| Thunder | The first live shell of each load takes one lamp more |
| First word | He begins every load |
| Quiet | One thing a turn |

| Charm | What it does |
| --- | --- |
| Kendang, a drum | A blank at yourself: multiplier +2 |
| Kentongan, a watchman's drum | A live shell at Dalang: multiplier +2 |
| Kelereng, marbles | +10 for every spent shell on the table |
| Kerupuk, a cracker | +25 for every thing used this turn |
| Angklung, bamboo chimes | Multiplier +1 for each good shot in a row in this round |
| Kunang-kunang, a firefly | On your last lamp: multiplier x2 |
| Payon, a roof beam | The first shot of a load: multiplier x2 |
| Gong | The shot that wins a round: multiplier x3 |
| Celengan, a piggy bank | For each thing left at the end of a round, +5 on every shot from then on |
| Batik | Multiplier +1 for every mask beaten since you have it |
| Keranjang, a basket | One more thing at each load |
| Payung, an umbrella | The first lamp you would lose each night stays lit |
| Korek, a lighter | Matches light two lamps |
| Sisa teh, the last sip | A live shell you tip out counts like a good shot at Dalang |
| Cermin, a mirror | Works like the charm at its right |

## A second screen

Two rooms, or two people who each want their own picture: open the address that stands in the lobby
under **More** (`http://192.168.1.20:5173/?room=ABCD`) on another computer or TV in the same Wi-Fi network, and press Start.
Up to three more screens can join.

- **Each screen has its own code.** Scan the one on the screen you look at. The game then knows where you
  sit, and shows your side of the court there. All games work.
- **One laptop runs the match.** Pick the game and press Start match there. The other screens show the
  match 0.1 to 0.3 s later, and their players are judged by what they saw.
- **The ball can wait.** With **Stand still for swings** on (under **More**), the ball stands still for a moment on the
  laptop when someone at another screen has to hit, until their swing has had time to arrive.
- **Lost a screen?** It comes back by itself, also after a reload. After 3 s without it the match waits for its players,
  and then the AI takes over, as with a lost phone.

To feel what a friend over the internet will feel, add `&line=slow` to the address on the other screen. It
makes that screen and its phones as late as a real internet line.

## Playing online

A friend can play from their own home, on their own computer or TV, with their own Android phone.

1. Start the game with `npm start` and open the lobby **on the laptop itself**.
2. Open **More** and press **Play online**. After about 20 seconds there is a link. Send it to your friend.
3. Your friend opens the link in a browser and presses Start. Their screen shows a code of its own.
4. They scan that code with their phone (the app can also be downloaded from the big screen's page) and tap **Open Dolanan**, then **Join** in the app. The page also offers the app to
   download; it must be version 1.7 or newer.
5. You choose the sport and press Start match.

This needs the free program `cloudflared` on the laptop, and no account:
[how to get it](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/). Your friend installs only the app.

- **The link is new each time.** It ends when you press **Stop**, when you stop the game, or when the lobby's page has been closed for a minute.
- **Whoever has the link can join**, so send it only to the people you play with. Up to three screens and four phones in all.
- **What the internet can reach:** the game's page, the app, and a seat in this one game. Not your files, not the database, and not
  other games. Cloudflare carries the traffic and could read it: names, swings and positions.
- **What is kept:** the match goes into your own database as always, with your friend's name and phone model.
- **A slow line:** the ball may jump a little when your friend's swing comes late, and their picture is up to 0.3 s late. If you would rather have the
  ball stop until the swing is here, turn on **Stand still for swings** under **More**.
  A cable or a place near the Wi-Fi helps, on both ends.

### Your own address

If you have a Cloudflare tunnel of your own on this laptop, the game can use it instead. The link then always starts with the
same address, is ready in a few seconds, and still ends with a new key each time.

1. In the Cloudflare dashboard, under **Networking** > **Tunnels**, select your tunnel and add a route of the kind **Published application**.
   Choose the address, for example `play.example.com`, and as **Service URL** enter `http://localhost:5180`. Not 5173: that is the
   game at home. Port 5180 only answers while you play online.
2. Write the address into a file named `.env` in this folder: `ONLINE_URL=https://play.example.com`
3. Press **Play online**.

Without that line the game makes a new address each time, as above.

### The public site

`npm run site` starts the public site: every phone comes over the internet, yours too, so there is no Wi-Fi to share and no port to open on the laptop. It listens on
port 5180, where the tunnel of [your own address](#your-own-address) leads. While it runs, **Play online** in `npm start` cannot use that address.

1. Start it, and open the address it prints. As long as the site is closed, that one ends with a secret of yours (`SITE_PASS`, kept in `.env`): without it nobody can start a
   game there.
2. Scan the code with your phone, wherever it is. The link below it is for a friend elsewhere.

**The direct line.** With app 1.20 or later, a phone on the same Wi-Fi as the screen of the match also talks to it directly, and its swings need not go to the server and back. It happens by itself: the ping
in the corner of the match then says `direct`. The server stays: a swing goes both ways and counts once, and when the direct line is gone the server does it all. A phone at a friend's screen goes over that screen (see below). There is none on a guest network that keeps devices apart, or at home with `npm start`, where the laptop is the server. Chrome may ask one day whether the site may reach devices on your
network: that is for this. `scripts/direct-check.ts` tries it with a pretend phone.

**The direct line to a friend's screen.** The match comes to another screen by the server, and beside that directly from the computer it runs on, where the two can reach each other. On the direct line each picture is made small enough for one packet. Whichever is first counts, so nothing
stops when the direct line does, but the picture comes sooner: it need not wait for what was lost on the way. The fps in the corner of the friend's screen then say `direct`. The two computers learn each other's internet
address by it, as in many video calls. A friend's own phone, with app 1.20 or later, goes the same way: to their screen by their Wi-Fi, and on from there. **Direct line to friends** under **More**, or **Direct line** in the friend's lobby, turns it off. A friend whose page closed in the middle of a match opens the link again: in the same browser they have their seat back at the next serve, and in another one the page shows a code to scan (`scripts/seat-check.ts` tries both). Two homes find each other by a small helper in the game's server, on the UDP port
`SITE_STUN`; without that line only screens on one network do. Some networks do not let it through: then all goes by the server, as before. `scripts/friend-check.ts` measures it.

**Whose line is slow.** On the public site the page also measures its own way to the server, once a second, and shows it beside the fps: `60 fps · 31 ms`. When that is unsteady for a while the lobby says so, with what helps; a laptop's Wi-Fi that dozes between
two messages makes every phone feel late. A seat, and the label in a match, say it of a phone: **Old app** (before 1.24), **Other Wi-Fi?** (it has no direct line), **Unsteady Wi-Fi**. A page that is busy drawing says nothing of its line. Each match keeps these numbers,
and `npm run report -- --site` sums them up. `scripts/line-check.ts` tries it with a line that wobbles.

**Keeping the Wi-Fi awake.** When the way to the server wobbles, the page sends 50 small messages a second, which the server answers: a laptop's Wi-Fi then has no time to doze. It goes on only where that helps, and **Keep the Wi-Fi awake** under **More** turns it off.
Measured on a laptop with its power saving on: usually 134 ms without, 57 with it; with the power saving off, which is better still, 43. `scripts/awake-check.ts` measures it.

**The relay.** Where no direct line comes about, as for a phone on mobile data or between two homes that cannot reach each other, the same line goes by a small relay on the public server (coturn), if there is one. It is no shorter way than the game's
server, but one lost packet does not hold up all that come after it. The label then says `relay`. A friend's screen needs nothing for it, a phone needs app 1.24 or later. A phone and the page only see the server's address there, and what they say is encrypted
from end to end. It passes on to the server's own address and to nobody else (where a program that listens there for UDP can be reached too, past the firewall), with a password that everyone in a room gets and that ends after two hours. When it is down, all goes as before. `scripts/relay-check.ts` tries it.

How it is run stands in `.env`; without a line, what is said here holds:

| Line | What it does |
|---|---|
| `SITE_OPEN=yes` | Anyone who opens the site can start a game. Without it, only who has your link |
| `SITE_DB=site` | Matches are kept in this database, in the same container as your own (`npm run db:up`), and never in yours. Without it nothing is kept |
| `SITE_ROOMS=200`, `SITE_ROOMS_EACH=5` | Games at once, in all and from one internet address |
| `SITE_CONNECTIONS=2000`, `SITE_CONNECTIONS_EACH=40` | Phones and screens at once, in the same way |
| `SITE_IDLE_MINUTES=30` | A game ends when nobody is there but its page, and no match is on |
| `SITE_MATCHES=50000` | So many matches are kept; the oldest go first |
| `SITE_STUN=3478` | Screens in two homes find each other by this UDP port, which has to be open to the internet: also in the firewall of whoever rents you the server. Without it there is no helper |
| `SITE_RELAY=3479`, `SITE_RELAY_PORTS=49160-50159` | The relay, on a server only: the UDP port at which it is asked, and one for each end that it holds. All of them have to be open to the internet, at the provider and in the server's own firewall; `npm run deploy -- relay-rules` says how |
| `SITE_RELAY_IP=203.0.113.7` | Only needed when the site's name leads to another address than the server's |
| `SITE_DB_MB=5000` | Once the database is this large, no new match is taken |
| `SITE_ADDRESS_HEADER=cf-connecting-ip` | The header in which whoever stands in front of the site says where a visitor comes from; this one is Cloudflare's, `none` is for nobody in front. It has to be one that is always written over there: every limit goes by it. `SITE_OPEN` does not work without this line |

- **What is kept of a match** says nothing of who played it: no names, no phone IDs, no learned aim, no recordings. Every shot still stands with its match, the player's seat and the phone's
  model. The page `/kept` says so to visitors. `npm run report -- --site` reports on everyone together.
- **When the connection is gone** the match stands still, and goes on three seconds after it is back. After a minute it has ended.
- **After tennis or badminton** the results say how long the swings were on their way, and how many came too late.
- **How much it can take:** `node --experimental-transform-types --no-warnings scripts/site-load.ts` plays 200 games at once.

### Your own public server

The public site can run on a small rented server, so that people can play while your laptop is off. All of it is done from the laptop, with these commands.

**What to rent:** Debian 13 or Ubuntu 24.04, 2 cores, 2 GB of memory and 40 GB of disk, near the people who play. Give the provider your public SSH key when you order; if you have
none yet, `ssh-keygen -t ed25519` makes one. The firewall of the provider, where there is one, has to let in TCP 22, 80 and 443, and with `SITE_STUN` and `SITE_RELAY` those UDP ports.

1. `npm run deploy -- setup root@<address>` makes the server ready, in some minutes. When it stops on the way, the same command goes on from there. (Some providers give another name than
   `root`, such as `ubuntu`; then use that one.) From then on one gets in as `dolanan`, with your key only, and never as root: **keep that key safe, and a copy of it. Without it nobody gets
   in.** If the key has a passphrase, `ssh-add` it first. A port other than 22 has to stand in `~/.ssh/config`.
2. Let the name of the site lead to the server: an **A** record with its address. At Cloudflare choose **DNS only**, the grey cloud: the server gets its own HTTPS certificate,
   and has to see where visitors come from, as all limits go by that. Do this before step 4, and wait until `ping <name>` shows the server's address: a certificate that was asked for too early
   can take an hour.
3. Write into `.env` here:
   ```
   DEPLOY_TO=dolanan@<address>
   SITE_NAMES=play.example.com
   ```
   `SITE_ROOMS` and the other limits [above](#the-public-site) can stand there too.
   So can `FRONT=10.99.5`: the first three numbers of the network inside the server through which Caddy reaches the game. It is `10.213.77`, and only a server whose own network uses
   those needs another. It has to be a private one (`10.…`, `172.16` to `172.31`, `192.168.…`); one that is taken on the server is refused before anything is stopped.
4. `npm run deploy` builds what is committed, sends it and starts it. The app has to be built first (`npm run apk`).
5. `npm run deploy -- link` says your own link, with which you can play there while it is closed. `npm run deploy -- open` opens it to everyone.

| Command | |
|---|---|
| `npm run deploy` | The newest version. No new game begins from then on, and those that are on may finish, for 10 minutes at most. When the new version does not come up, the one before is put back by itself |
| `npm run deploy -- now` | The same without waiting |
| `npm run deploy -- back` | The version before |
| `npm run deploy -- status` | Which version runs, how many play, the last hours, the disk and the last copy |
| `npm run deploy -- open`, `-- close` | Whether anyone may start a game |
| `npm run deploy -- relay-rules` | What to type on the server so that its firewall lets the relay in. A deploy never changes a firewall itself |
| `npm run deploy -- copy` | A copy of the matches now, brought to `copies/` here |
| `npm run deploy -- restore <file>` | Puts such a copy back |
| `npm run site:check` | Looks at the site from outside: open ports, HTTPS, what must not be seen, the limits, SSH |

- **By itself** the server makes a copy of the matches each night and keeps the last 7, gets its security updates, and starts all of it again after a crash or a restart of the server. When an update asks for
  a restart, that happens at 4:30 in the morning in Jakarta.
- **What is open to the internet:** 80 and 443 for visitors, and 22 for you, with your key only. With `SITE_STUN` also that UDP port, for the helper of the direct lines: Docker opens it, past the server's own firewall. With `SITE_RELAY` also the ports of the relay, which you open yourself. The database has no door to the outside.
- **Secrets** are made on the server and stay there. Nothing of a visitor's address is written down, by the relay neither.
- **To try all of this without a server:** `npm run practice -- up` starts a virtual machine on this computer that is like a rented one (it needs Docker and KVM), and says how to use it.

**On a server that has other things on it**, with a web server in front that has HTTPS, such as Nginx Proxy Manager: write the Docker network of that one into `.env`, before step 1.

```
BEHIND=nginx-proxy-manager_default
```

`npm run deploy -- setup <you>@<address>` then only makes the folder `/srv/dolanan`, the secrets and the nightly copy. It installs nothing, and leaves the firewall, SSH and everything else as they are. The game and its
database get no port, but for the UDP port `SITE_STUN` if you set it. (The relay has its own, and you have to let them in: `npm run deploy -- relay-rules`.) Let the web server lead the name of the site to `http://dolanan:5180`, with **websockets**; it has to write the visitor's address into `X-Real-IP` itself, as Nginx Proxy Manager does. All other
commands are the same. `DEPLOY_TO` is then `<you>@<address>`.

Do not put `npm start` or `npm run dev` on the internet yourself, for example with a tunnel of your own to port 5173. They are for
your home: whoever reaches them has the rights of the host, and `npm run dev` can show the files of this folder.

## Match data

With the database running (`npm run db:up`), every match someone plays is stored on this laptop: the
score, how each point ended, and each chance to hit with its timing, delay and result. It is for tuning
the AI and the controls. In bowling it is every throw: where the ball started, its direction, speed and curve,
what the phone measured, and the pins before and after. In archery it is every arrow: the aim, the pull, the wind, where
it landed, and how steady the hand was. In the sword duel it is every swing and stab: its line, the guard it met, what came of it and
how far it pushed, stored after each round. Demo matches are not stored. For now the full motion of a finished game's
throws, arrows or sword moves is kept too, in the database and in `calibration/`, to fit how a swing becomes a ball and how a hand
becomes an aim. In the eleven newer games it is every move: which ball came, the arrow that was shown, which way the hand went and how strongly, how early or late, and what came
of it, stored after each point, round, hole or shot. In Last Shell it is every shot and every thing used: who, at whom, what the shell was, how likely that was by all they
could know, and how the hand did it, stored after each round, so that the order of the shells is never kept before they are out; and, where there is a stall, the points, what was bought and how far a run got. If the database is off, the match plays as normal
and the results screen says it was not saved.

Players are told apart by the random ID the phone app makes for itself, not by name, so two phones both
called Sam stay two players. The app also sends the phone's model, Android version and app version.
Uninstalling the app makes a new ID. The newest 5,000 matches are kept.

| Command | What it does |
| --- | --- |
| `npm run report` | In the newer games what went well, the timing, which way the hand went against what was asked, and what points were lost by. Win rate, timing, misses, controls and luck for each player and AI level; in bowling averages, strikes, spares and the spread of the throws; in archery averages, tens, misses and which way the arrows go at each distance; in the sword duel rounds, what became of the swings and stabs, and how many cuts were stopped; in Last Shell rounds and runs, how good the shots were, and what was used |
| `npm run data:forget` | Lists the phones with stored data |
| `npm run data:forget -- <ID>` | Shows what is stored for one phone; add `--yes` to delete it all |
| `npm run db:psql` | Your own questions; the `player_shots` view has one row for each shot, the `throws` table one for each ball in bowling, the `arrows` table one for each arrow, the `strikes` table one for each swing of a sword, the `moves` table one for each move in the newer games, the `shells` table one for each shot and thing in Last Shell, and `shell_runs` one for each player with a stall |

After a match against the AI, the phone asks if it was too easy, about right or too hard.

## Phones

Phones are the rackets, through a native Android app. Play is motion only, apart from badminton's one
drop-shot button. The phone needs a gyroscope, and a phone without one can't play.

### Build the app (once, on the laptop)

You need a JDK 17 or newer and the Android SDK.

```
npm run apk:keygen   # once: creates the signing key
npm run apk          # builds dist-apk/dolanan.apk
```

`npm run apk:keygen` creates `~/.config/phone-tennis/release.jks`. **Back that file up.**
Without it you can't sign updates, and friends would have to uninstall the app before they
could install a new version. Never commit it; its passwords live in the git-ignored
`android/keystore.properties`.

`npm run apk` finds a JDK by itself, builds the signed APK and runs the Android unit tests.

### Release the app

GitHub tests and builds the app on every change to it. To put a new version on the Releases page:

1. Raise `versionCode` and `versionName` in `android/app/build.gradle.kts`, commit and push.
2. Push a tag with the same version:

```
git tag v1.8
git push origin v1.8
```

Or make the release with its tag on GitHub's own page. GitHub builds `dolanan.apk`, signs it and publishes it. It stops if the tag is not the app's version, a test
fails, or the key is not the one on the players' phones.

The key and its passwords are secrets of the `release` environment on GitHub (`KEYSTORE_BASE64`,
`KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`), which only `v*` tags can use. Keep your own backup: GitHub never
shows a secret again.

### Install it on a phone

Scan the lobby QR code with the camera. It opens the `/join` page on the laptop: tap
**Download the app**, or send the `dist-apk/dolanan.apk` file to your friends another
way. The first time, Android asks you to allow installing unknown apps for the browser (or
file manager) you used. Allow it once and install.

### Join a game

Pick one:

- Scan the lobby QR code with the phone camera, then tap **Open Dolanan** on the page.
- Open the app and tap **Scan code** to use its built-in scanner.
- Type the laptop address (for example `192.168.1.5:5173`) and the room code into the app,
  add your name and tap **Join**.

### Play

1. **Calibrate.** The first time, the Setup screen shows three steps, each with a moving picture.
   Hold the phone upright with the screen facing the TV and the camera facing you, and keep still until it buzzes. Take your grip,
   the bottom end as the handle and the top edge as the racket's head, and keep still until it buzzes
   again. Then swing a forehand. If it says "Didn't catch that", swing a bit harder.
   While waiting for a match you can tap **Recalibrate**.
2. **Pick a team** with the Team A and Team B buttons on the waiting screen.
3. **Swing** to hit the ball. Each ball gets one judged swing.
4. **Tennis serve.** The screen says "Flick up to toss, then swing". Flick the phone up to toss the
   ball, then swing. Swinging at the top of the toss gives a POWER SERVE.
5. **Badminton shots.** Your swing height picks the shot. Overhead: a hard swing is a smash,
   a soft one a clear. Waist height: a drive. Underhand: a hard swing is a lift, a soft one a
   net drop. Direction comes from your timing.
6. **Badminton serve.** Just swing: there is no toss.
7. **Left-handed.** The **Left-handed** switch is on the join screen and the waiting screen.

## Troubleshooting

- **The page won't load, or the QR code is missing.** The terminal must show a `Network` URL.
  Check that the laptop is on Wi-Fi and that a firewall isn't blocking port 5173.
- **The wrong address is printed or shown.** A laptop with several networks (VPN, Docker) can
  pick the wrong one. Disconnect the extra network, or type the right address into the browser.
- **No sound.** Browsers start muted until you click: press Start (or click the page in demo
  mode).
- **Choppy graphics.** See "On a slow computer" above, and the fps in the corner of the match. Close other heavy tabs. Make sure the browser has hardware acceleration
  turned on.
- **"Lost the connection to the server."** The dev server stopped. Restart `npm run dev` and
  reload the page.
- **The phone can't find the game.** The phone and the laptop must be on the same Wi-Fi.
  Guest networks often stop devices from seeing each other, so use the main network.
- **The scanner doesn't work.** Phones without Google Play services may not offer scanning.
  Type the address and room code into the app instead.
- **"This phone has no gyroscope".** The phone can't be used as a racket.
- **"Update the app" or "Update the laptop game".** The app and the laptop game are different
  versions. For "Update the app", build a new APK (`npm run apk`) and reinstall it from the
  `/join` page. For "Update the laptop game", pull the latest code and restart `npm run dev`.
- **A phone shows a red latency dot.** Move closer to the router or switch the phone to the 5 GHz
  band. Swings are timestamped, so moderate lag is corrected, but a very laggy phone will feel
  late.
- **Serves feel delayed, or "Wi-Fi lag" appears over your player.** Your swing was on time but
  reached the laptop too late to count. The usual cause is Wi-Fi power saving on the laptop,
  which holds incoming packets back for hundreds of milliseconds. On Linux, check it with
  `iw dev <wifi-device> get power_save` and turn it off until the next reboot with
  `sudo iw dev <wifi-device> set power_save off` (find the device name with `iw dev`). To make
  that permanent with NetworkManager, set `wifi.powersave = 2` under `[connection]` in a file in
  `/etc/NetworkManager/conf.d/`. The app already keeps the phone's own Wi-Fi out of power save
  while it is on screen.
- **The ball goes past without you hitting it.** Movement is automatic: your player runs to any
  ball they can reach. A swing up to a quarter of a second early or late still hits (just a
  weaker shot). Outside that, your player shows why: "Too early", "Too late", or "Wi-Fi lag" (see
  the entry above).

## Development

```
npm test           # unit tests
npm run typecheck  # TypeScript
npm run wall:check # looks at the lobby in a real browser, with few games and many, in windows of all sizes
npm run balance    # how often a simulated player beats the AI, in badminton or tennis (options in the script);
                   # `npm run balance -- normal usual` plays like the people whose matches were stored
npm run balance:bowling -- normal 100   # the computer's average in bowling, over 100 games
                   # add '{}' obstacles for the lane with obstacles
npm run balance:archery -- normal       # the computer's average in archery, over 1000 games
npm run balance:sword -- normal 600     # how often a player like the first one recorded beats the computer with a sword
                   # add '{}' 'like the user' challenge for how far they get in the Challenge
npm run build      # bundle check only: the relay runs in the dev server (npm run dev), so a build alone does not serve the game
```

The levels of a newer game are measured with pretend players: `node --experimental-transform-types scripts/<game>Balance.ts 40` (`rally`, `ping`, `volley`, `basket`, `hoops`, `box`, `golf`, `gasing`, `kelereng`, `tambang`, `penalty`, `batting`, `sendok`, `pool`).

**A new game** stands in `src/games/<id>/` and in the list in `src/games/index.ts`. For the wall it brings its `kind` (`sports`, `traditional` or `table`: a filter shows up once there is a game for it),
a `line` about it in both languages, and two pictures of itself, `tile.jpg` and `panel.jpg`:

```
npm run build
npm run pictures -- <id>                                     # 8 pictures of it playing by itself, into .pictures/<id>/
npm run pictures -- <id> .pictures/<id>/3.png .5 .5 2 .5 .5 1   # cuts both out of the third: the middle and the zoom of the tile, then of the panel
```

Its `index.ts` has only what the wall says of it, and `play.ts` beside it all that plays it, which is fetched once it is picked (`onDemand` in `src/core/lazy.ts`). With `howTo` it has three pictures on how it is played (`src/core/howTo.ts`).

The pictures of this README are in `docs/screenshots/`, 1280 by 720. When a panel changes, take a new one.
