# Badminton with items, step 3: the great shot

Goes on from the two designs of the same day, by the approved mockup ("The ultimate is ready", "The one chance to answer"). Only with Items on, in both languages,
and the computer has it too.

## The meter

Each side has one, a yellow bar under its name, from 0 to 100, kept from point to point:

| | |
|---|---|
| a hit with perfect timing | 6 |
| any other hit in a rally | 2 |
| the box | 5 |
| a point lost | 8 |

Aim: about once a match to 11 for each side, a little sooner for whoever is behind. Measured and changed if it is not.

## Using it

- **Full:** the bar glows, "Full power!" is said once, the phone buzzes long and says "Hold it straight up".
- **Phone (app 1.21):** hold it upright (its top edge at least 70 degrees up, steeper than a racket is held between shots) and still for half a second. It buzzes: the next hit of that player's side, but not a
  serve, is the great shot. Lowering it afterwards changes nothing. **Keyboard:** R for the player with Space, O for the one with Enter.
- **An older app:** it is set as soon as the meter is full.
- Items that are set stay for the hit after it.

## The shot

- The hardest shot that lands in the court from there (a smash if it can be), at the place it was aimed at. It is slowed until it is **1.9 s in the air**, but to no less than 0.4 of its speed, and is met no sooner than 1.1 s after it was hit, so that everybody sees it coming: the hall goes darker, the shuttle glows gold
  with a long trail. That is the "slow motion": only the shuttle is slower, not the match's clock, so late swings and other screens stay right by themselves.
- **One chance:** whoever answers needs perfect timing, for this shot within 0.1 s instead of 0.06 s. Anything else, or no swing, loses the point. A run too long does not matter:
  they stand in the right place.
- **Answered,** it goes back as a Meteor: "Reflected!" ("Terpantul!").
- The computer's timing decides for it in the same way: about 32, 39 and 68% (Easy, Normal, Hard).
- Its winner is always shown in the replay.

## How it is checked

As step 2: off stays the same to the digit; one packet; `npm run balance -- items`; a real browser, both languages; the phone in an emulator.
