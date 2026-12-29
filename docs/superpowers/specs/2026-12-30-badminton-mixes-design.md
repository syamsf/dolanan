# Badminton with items, step 2: four items, mixes, and when to use them

Goes on from 2026-12-30-badminton-items-design.md, by the mockup the user approved. On 2026-12-30 they said to go on with the remaining steps.
Everything here is only there with Items on. Every text in English and Indonesian. The computer plays by the same rules.

## Two places, and when

- A side holds up to **two** items. With both places full the box gives nothing more and stays for the other side.
- An item no longer goes off by itself. **Pressing** makes the side's next hit (not a serve) use all it holds: one item, or two as a mix. Until that hit
  it can be taken back by pressing again. The place beside the points pulses while it is set.
- Press on: the **upper half of the phone** or a volume key (app 1.21); **E** for the player with Space, **P** for the one with Enter.
- **An older app has no button:** for that player the item is set as soon as it is won, as in step 1. In doubles either partner may press.
- The phone shows what is held, its name, and "Press for your next hit"; it buzzes when something is won.

## The items (what it does to a person, what it does to the computer)

| Item | The shuttle | A person | The computer |
|---|---|---|---|
| Fire | up to 1.6 times as fast, down in no less than 0.5 s | less time | less time, timing twice as far off |
| Wind | swerves to both sides, and still lands where it was sent | cannot see where it will be; no mark on the floor | timing 1.6 times as far off |
| Twin | a second one flies beside it and comes 0.2 s sooner, until 1 m past the net (until the net it was hardly seen) | no ring and no mark until then | is taken in as often as by a drop (`fooled`), and sets off late |
| Glue | as ever | counts as 1.6 m more of a run: off balance unless the timing is perfect; green at the feet | the same, and runs at 0.8 of its speed |

**Mixes.** Fire and Fire: **Meteor**, up to 1.9 times as fast, down in no less than 0.46 s, and a smash if it is met high enough. Twin and Wind: **Storm**, three that
swerve, one real. Glue and Fire: **Trap**, both. Twin and Twin: **Mirage**, two false ones, until 2.5 m past the net (all false ones are gone 0.25 s before the real one has to be hit: a drop is met sooner than that). Any other pair does both; two of
the same (Wind, Glue) do it 1.5 times as much.

## What the box gives

Each a quarter. A side that is 3 or more points behind gets Fire or Twin three times out of four.

## The computer

It uses one item at once in half of the cases, else it waits for a second; with two it uses them on its next hit. With Fire in the mix it smashes when
it can. It aims at the box while it has a place free.

## How it is checked

- With the switch off a match stays the same to the digit. A moment stays below one packet.
- `npm run balance -- items normal usual`: Normal stays within 5 points of a match without items; each item and mix ends a point about as often for
  either side (measured one at a time).
- In a real browser: every item and mix in a picture, both languages; the phone's screen on the user's phone.

## Order of work

1. Two places, setting them, the box's gifts, Wind, Twin, Glue, the mixes, the computer (rules and tests).
2. The look and the sounds, labels, the places on the board.
3. Phone (app 1.21), volume key, older apps, keyboard.
4. Balance, review, pictures.
