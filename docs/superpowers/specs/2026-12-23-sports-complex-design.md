# Sports complex: set-up-and-smash rules, a drop button and a new place to play

Date: 2026-12-23. Status: approved 2026-12-23.

## Intent

The user asked for the style and mechanics of Nintendo Switch Sports, and picked option C: the new
mechanics, a lighter update of the look, a drop-shot button on the phone and stronger smash vibration.
The aim is the same *feel*: easy to pick up, readable, with rallies that build to a finish.

Playable mockup source: `.superpowers/sdd/2026-12-23-switch-style/` (git-ignored, throwaway: port the
rules and the look, not the structure).

## Goals

1. A rally can be won by setting the rival up: make them run, get a weak shot back, smash it.
2. A drop shot is a deliberate choice, made with a thumb on the phone.
3. You can tell what kind of shot it was from its trail, label and vibration.
4. Both games are played in a bright, modern sports complex.
5. Normal badminton stays an even match for an average player.
6. Still 60 fps at 1080p, at most 450 draw calls.

## Non-goals

- Copying Nintendo's characters, courts, names, logos, music or screens. The look is our own.
- Changes to swing detection or timing windows.
- Online play, unlockable outfits, other sports, the hot streak.

## Approaches

1. **Mechanics only.** Smallest, but looks the same.
2. **Mechanics, then the look.** No phone change; a gentle overhead swing is the only drop shot.
3. **Both, plus the phone button and vibration (chosen).** The button is more reliable than judging how
   gentle a swing was. Players need the new app to get the button.

## Rules

### Off balance (both games)

- A player is off balance when they had to run more than **2.9 m** to the shuttle and their timing was
  not perfect. Returning a smash counts as 1.1 m extra. Perfect timing always saves you.
- Their reply is a high shot that is easy to smash. The AI's lands 2.7 to 3.5 m past the net. A human's
  lands 5.2 to 6.0 m past it: from any closer, the smash was back in 0.25 s, too fast to react to.
- They stumble for 0.8 s, and an AI player runs at 45% speed during it.
- An AI stretched again on its very next shot is beaten, even with perfect timing. That is how a set-up
  wins the rally. Without this rule, two Hard AIs played rallies of 130 hits.
- The other side sees "Chance! Smash it". An AI smashes such a shot (Easy 50%, Normal 85%, Hard 95%).
- A stumble never slows a human. They can't steer, so they must always get a fair swing at the next shot.
- Tennis uses the same rule with a short lob. Measured 2026-12-23 (`npm run balance -- tennis`):
  - The run limit is **6.0 m**, a smash counts 3.5 m extra, and a lob never counts: it leaves time to run.
  - A firm swing at a weak lob is a smash towards one side (your learned aim, or either). Before, tennis had no smash.
  - A person set up twice running still gets a swing, but only perfect timing saves it; otherwise it goes
    into the net. Without this, a sharp player and the Hard AI played rallies of 40 hits.
  - Normal was far too easy (40 wins of 40 for an average player), so it is tuned to an even match.

### Drop shot (badminton)

- Hold the button while swinging: the shot is a drop, at any height and power.
- A gentle overhead swing (power below 0.35) is also a drop. It is a clear today.
- From above 2 m it is a fake smash: the AI may be fooled and start 0.35 s late (Easy 80%, Normal 55%,
  Hard 25%).
- **It must not win every time.** In the mockup, a perfectly timed player who only dropped beat Normal
  11-0. So the AI is never fooled twice in a row, and after two drops in a rally it waits closer to the net.
- Close to the net and low, the AI lifts or drops the shuttle instead of hitting it flat into the net.

### Balance (badminton, first to 11, `npm run balance`)

| Rival | Player's timing error | Drops | Player wins |
|---|---|---|---|
| Normal | 0.09 s (average) | 0% / 20% / 100% | 52% / 50% / 40% |
| Normal | 0.06 s / 0.12 s | 20% | 75% / 8% |
| Easy | 0.09 s / 0.12 s | 20% | 85% / 33% |
| Hard | 0.06 s | 20% | 0% |

### Trails and labels (badminton)

| Shot | Trail | Label |
|---|---|---|
| Smash | orange | Smash! |
| Drop | dotted blue | Drop shot |
| Perfect return of a smash | pink | Great save! |
| Off balance | pale | Off balance |

Labels sit beside the player, never in the shuttle's path.

### Modes

- **Tennis, solo 2v2:** you swing for both orange players; whoever the ball goes to hits it. An extra
  choice in the lobby. 1v1 stays the default. The ball goes to the player that leaves you 0.75 s to react
  if either does: half the balls to the one at the net came within 0.48 s.
- **Badminton, 5 points:** a quick match beside 11, 15 and 21, with the same win-by-two rule.

## Phone app

- The lower half of the match screen becomes a large "Hold for drop shot" button, in badminton only.
  It is big enough to find without looking.
- The `swing` message gets an optional `drop`, and `hit` an optional `kind`. **The message version stays
  4**, so an older app still connects and plays, without the button.
- Vibration by kind: smash is the longest and strongest; a great save is a double pulse; off balance is
  a weak flutter. Perfect, good and weak stay as they are.
- Already fixed (2026-12-23): no buzz was ever felt on the user's phone, because Android treated them as
  touch feedback, which is off there. They are now marked as media.

## Look

- Badminton: blue court on a pale floor, a glass wall with trees and a skyline, white arches.
- Tennis: teal court, open air, the same white arches, trees and water.
- Score in rounded pills at the top centre. Labels are rounded tags.
- The score fades while the ball is behind it. Measured in solo badminton: without this it hid the shuttle in 7% of
  the last 0.6 s before a hit (tennis: never).
- Characters get a smile, brows, ears and a slightly bigger head. They stumble, cheer when they win a point and droop
  when they lose one.
- It replaces the Sunny club look; there is no switch between them.

## Balance

A simulated player with 0.09 s timing error, 30 badminton matches to 11 on Normal, with the mockup's rules:

| Rules | Player wins | Hits per point | Points ending in a smash |
|---|---|---|---|
| Without off balance | 19 of 30 | 20.0 | 29% |
| With off balance | 4 of 30 | 18.0 | 51% |
| With off balance, 35% drops when overhead | 23 of 30 | 12.6 | 34% |

So Normal must be tuned again. Target: 40 to 60% wins for that player when it drops now and then, and no
more than 65% for one that only drops. These samples are small; the final check uses 96 matches.

## Build order

Each step is playable, tested, and shown before the next.

1. **Badminton rules, drop button, vibration, trails and labels**, with Normal tuned again. New app.
2. **Tennis off balance, solo 2v2 and the 5-point match.**
3. **The new look** for both games, the scoreboard and the characters.

## Open questions

- Does the thumb rest on the button by accident while gripping the phone? Try it in step 1. If it does,
  use a volume key instead.
- Is 2.9 m right in real play? Tune it after the step 1 playtest.
