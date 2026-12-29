# Badminton with items: the box and Fire

The user picked the idea on 2026-12-29 (items as in Mario Kart, mixes, one great move), saw the mockup, and asked for three things: the
computer plays by the same rules, a switch turns it on and off, and every new text is in English and Indonesian. This is step 1 of 3.

## What is played

- **Switch.** Items: Off (as ever) or On, a row in the setup of badminton (`Game.special`). With Off nothing of the match changes, not even its random numbers.
- **The box.** A yellow box hangs over the net, low (its middle at 2.15 m, for smashes, drops, drives, lifts and serves) or high (4.7 m, for clears), at a new
  place for each point. It is shut until the serve is over the net: measured, whoever serves would otherwise have up to 40% of them, and that is
  who won the last point. Whoever sends the shuttle through it gets the item. After that a new one comes in 4 s, or with the next point.
- **Fire.** The next hit of that side, but not a serve, burns: the shuttle flies the same way, up to 1.6 times as fast, but is never down in less than
  0.5 s (measured: a plain smash takes about 0.65 s, a clear 2.1 s). A side holds one item, shown beside its points, and keeps it from point to point. In doubles it belongs to both partners.
- **The computer** aims at the box (Easy 15%, Normal 20%, Hard 50%, as measured with everything in place, of the times it could) when its side holds nothing, by the same shots people have, and
  its own weak timing still sends it astray. With Fire in hand it smashes a high shuttle more often. It gets nothing a person does not get.
  Against Fire its timing is off twice as much: people swing worse with less time, and without this a burning hit of the computer ended the point 45% of
  the time, one of a person 16% (now 48% and 37%). With this a simulated player who aims at the box half the time wins 47% on Normal, as without items.
- The phone needs no new app: the item goes off by itself.

## Approaches for the speed

1. Faster launch, same physics: the shuttle would fly far out of the court; each shot would need a new solution. No.
2. **The same path, run at a higher pace** (`Shuttle.pace`, inside `stepShuttle`): every look ahead (where it lands, who plays it, when) is right by itself. Chosen.

## Left for later

Step 2: Wind, Twin, Glue, two places for items, mixes, better items for whoever is behind. Step 3: the great move, which needs a new app.
