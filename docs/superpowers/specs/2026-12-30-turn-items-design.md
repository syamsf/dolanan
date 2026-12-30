# Bowling and archery with items

The user asked for items and a special move in bowling, archery and the sword duel, then only wanted the first two. They saw a mockup on 2026-12-30, asked for a
smaller burst for Fire, agreed that Wind and Glue go to whoever is in front, and said to build it. It takes the names, colours and switch of badminton with items.

## Both sports

- **Off by default.** Bowling: a third way in the row "Lane": Normal, Obstacles, Items (so never items and obstacles together). Archery: a row "Items": Off, On. Without it a match stays the same to the digit.
- **A player holds two items** and says when to use them, before they throw or shoot: a button on the phone or a volume key (app 1.23), E and P on the keyboard. Pressed again, they are kept.
- **Fire and Twin are for one's own** next ball or arrow. **Wind and Glue go to the best placed of the others**: whoever is in front, or if that is oneself the next one. They meet it with their next ball or arrow, and see it before.
- Two of the same do more (Meteor, Mirage, and more Wind or Glue). Any other two both work.
- **The box**: the same place for everyone in that frame or at that target. Nobody else can take one's own. Whoever is well behind gets Fire or Twin more often. Once nobody has a turn left after them, only those.
- **The bar** fills with every frame or target, a little more after a bad one, and is full about once in a match.
- **The computer** lives by the same rules. How often it sees Wind and Glue, and goes for the box, depends on the level.
- All of it needs app 1.23: an older one is told so in the lobby, as for other sports.

## Bowling

Measured in the real physics, 100 throws or more each, someone who aims a straight ball well (46% strikes):

| Item | What it does | Strikes |
|---|---|---|
| Fire | bursts as it touches the first pin: pins within 0.65 m fly off, up to 1.4 m/s (`BURSTS`) | 67% (the mockup's: 85%, too strong for the user) |
| Meteor | within 0.7 m, 2 m/s | about 80% |
| Twin | a second ball 0.4 m beside it, on the side of the middle | 67% |
| Mirage | one on each side | 94% |
| Wind | pushes the ball aside by 0.1 m/s², about 27 cm at the pins; flags show it | 0% if ignored, 48% if aimed against |
| Glue | a patch 40 cm wide, 9 m down: a quarter of the speed is left (half did nothing) | 19%, around it 48% |

- **The box** is at the edge of the lane, 12 m down, only for the first ball of a frame. A ball whose middle passes within 21 cm of its middle has it. A straight ball to the strike spot does not; a curve can have both, seldom.
- **The steered ball**: with the bar full the phone is held straight up (R, O), it buzzes, and the next ball is golden. It rolls in slow motion and goes where the phone is tilted, or the arrow keys say; never into the gutter.
- *Its risk*: the hand and the way to a friend's screen. The phone sends how it is turned, and the page decides what that means, so that it can be tuned without a new app.

## Archery

| Item | What it does |
|---|---|
| Fire | counts two rings better (10 at most), also with a balloon, and burns through the hedge; Meteor: four |
| Twin | a second arrow 60 cm beside it, on the target's side of the middle; both count. Mirage: one on each side |
| Wind | their next arrow meets a strong gust from the start, with no lull; twice: stronger |
| Glue | their next pull stops at three quarters; twice: at 60% |

- **The box** hangs half way, so that an arrow through its middle comes down about 40 cm from the target's middle (6 or 7 points). The arrow flies on.
- **The rain of arrows**: with the bar full, a full pull and then up to the sky (38 degrees or more) for 0.4 s; the bow glows and it buzzes. Then one aims and shoots as ever. (Not first up and then the pull, as in the mockup: a phone's aim is counted from where the pull began.) Six more fall close around that arrow; each that hits the target counts 2.

## Approaches

- *One module of items for all three sports*: badminton's are held by sides, go off in a rally and change a shuttle. Little is the same but names and looks. No.
- *All in each sport's match*: the bags, the bar, the box's gifts and who is hit would be written twice. No.
- **`src/core/bags.ts` for what turn sports share, and what an item does in each sport's own physics.** Chosen.

## How it is checked

Tests first. Without items the same match to the digit; a moment within one packet; levels by simulation; every item and tip seen in a real browser in both languages, 60 fps; the phone's screens in an emulator, small ones too; one independent review at the end.
