# Soft serves leave the racket at once

**An idea, not built.** Written down 2026-12-29. Play a real match on the public site first, and do this only if serving still feels late.

## Now

Many people move the phone back before they swing forward. The phone can send both as swings: first a soft one (the wind-up), then the real one.
When a soft swing comes in for a serve, the game cannot know yet which it is. So it waits 0.15 s (`WINDUP_HOLD_S` in `src/core/windup.ts`):

- a harder swing comes: that one is the serve;
- none comes: the soft one is.

A full swing goes at once. In the last three badminton matches of two people on the public site, 37 of 43 serves were soft, so most serves waited,
on top of the time the swing needs to come over the internet.

## The idea

    now:   soft swing -> wait 0.15 s -> the shuttle leaves
    idea:  soft swing -> the shuttle leaves
                         a harder swing within 0.15 s? -> it becomes the real serve

It would make about 0.15 s of difference for soft serves, in badminton and tennis.

## What to look out for

- After a real wind-up the shuttle starts gently and then changes to the harder serve. It has barely moved by then, but the jump may be seen,
  and more so at another screen.
- The sound, the buzz of the phone and the record of the match must say one serve, not two.
- The other player must not be able to answer the soft serve that is taken back.
- Leave soft hits in a rally alone at first. They wait in the same way (`strikeTime`), but a change to a shuttle that is already in play is easier to see.

## First step

Play the recorded serves again through the match code and count how often a soft swing was followed by a harder one within 0.15 s, and how far the shuttle would jump.
The code: `pendingServe` in `src/games/badminton/match.ts` and `src/games/tennis/match.ts`.
