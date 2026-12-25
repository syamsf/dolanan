# Sword duel stage 2: the phone

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the phone is the sword: it guards when held still, swings and stabs. App 1.8.

**Architecture:** the phone sends how it is turned and moved, 200 readings a second, two in a message. `src/core/swordHand.ts` (the test's `sword.ts`, cleaned up) makes a sword, swings and stabs of that. The match judges each of them by the moment it was made, from its seed and inputs alone.

**Tech stack:** as before. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-25-sword-duel-design.md`, "Rules", "Playing with the phone", "How it fits the code", "Tests".

**Order of work:** built in this session on `feat/sword`; one fresh reviewer after stage 3.

## Global constraints

- `PROTOCOL_VERSION` stays 4: new optional fields and messages only. An app before 1.8 can join, but not start a sword match.
- A swing: from 270 deg/s, 55 degrees of way, 350 ms after the last. A stab: 0.75 m/s along the blade, 800 ms after the last. Lifting is neither.
- A guard: slower than 200 deg/s and at least 0.35 of the sword across. The sword on the screen is at most 80 ms behind; it guesses ahead (140 ms at most, slowing down after 60), and glides to where the hand is when late news comes.
- Salute: held still for 0.5 s, begins after 5 s anyway. The volume buttons say "the TV is there" at any time.
- More than 0.6 s late: the fight stands still. Usually more than 0.15 s late over 5 s: a sign.
- `core` never imports `games`. The other sports and older apps stay as they are. No names in the recorded pieces.
- The same inputs give the same match at any frame rate.

## Decisions the design leaves open

- **How well a person must guard against the computer's cut.** Five real guards stood 30 to 43 degrees off the yellow line and were meant as blocks. So against the computer's cut a person's guard blocks from 46 degrees across; along the cut (to 35) it does not help; between is a glance. A diagonal key against a straight cut is 45, and still a glance. Between two people the design's table stays.
- **Waving the sword about** (found while measuring): see "Too wild" and "Parry" in the design.
- **When the guard counts:** on Easy and Normal, the best guard in the 0.13 s before the cut; on Hard, at the cut.
- **A phone pointing at the floor does not salute:** only between 35 degrees down and upright. So nobody sets the direction by resting an arm.
- **Rest between swings:** with a phone the hand decides (its 350 ms, by its own clock). The match's rest is for keys; else a swing could be lost to Wi-Fi jitter.
- **What is logged:** every swing, stab, move that did not count and computer's cut, with the last 0.7 s of motion, to `calibration/` at the end of a match, as in archery. Not the whole match.
- **First match on a phone:** kept in this browser, by phone.

## Review focus

1. Messages that come late, twice or out of order: no swing counts twice, no old guard replaces a newer one. (Tasks 2, 3)
2. The phone drops out in the middle of a swing and comes back: no swing from the gap. (Task 2)
3. The computer's cut lands while the phone's news of that moment is still on its way: judged once it is there, or after 0.15 s without. (Task 3)
4. An arm that hangs down between rounds, or a phone put on the table: the round begins after 5 s with the direction from before. (Tasks 2, 3)
5. Slow motion: time slows in the match and not in the hand; swings are judged by real time. (Task 3)

## Tasks

### Task 1: messages

Files: `src/shared/protocol.ts`, `protocol-fixtures/*.json`, `Protocol.kt`, `src/core/session.ts`, their tests.

- [x] `{ type: 'blade'; t; q: [w, x, y, z]; step; g: number[] }`: `g` has six numbers a reading (turning x y z in deg/s, push x y z in cm/s2), 1 to 10 readings, the last at `t`; `step` in 1..50 ms. Anything else is refused.
- [x] `state.sword?: 'fight' | 'watch'`; hit kinds `cut`, `struck`, `block`, `blocked`, `splash`.
- [x] Fixtures valid and invalid for both sides; the session sends `sword` in a sport with one, and the banner of the salute.

### Task 2: the hand (`src/core/swordHand.ts`)

Produces `class SwordHand { feed(msg): SwordInput[]; aimHere(): void; saluting(on: boolean): void; last: MoveFacts | null }`, where the inputs are `blade`, `cut` and `stab` with `at`, ms on the phone's clock.

- [x] Tests first, with made-up motion: a level, upright and slanted swing with their line and way; a lift is none; a stab; a turn about the blade is none; two within 350 ms are one; old, double and missing messages; the direction from the salute, and not from an arm that hangs down.
- [x] Short pieces of the recordings in `tests/core/sword-moves.json` (motion only, times from 0): the swings, stabs and lifts found in the test are found again.

### Task 3: the match with a phone

- [x] `SwordInput` gets `blade` and an optional `ageSec`; `FighterView.live` says that the sword follows a hand.
- [x] Guards of the last 0.5 s are kept by real time; a swing meets the guard of the moment it was made, a computer's cut the guard of its own moment (review focus 3).
- [x] The salute waits; buzzes; `gentle` (the computer only guards until it was hit 3 times); the wider block.
- [x] Levels measured again: 75, 50 and 25, give or take 7.

### Task 4: the laptop

- [x] `main.ts`: a hand for each phone; `src/host/bladeWatch.ts` for late phones; the log; `gentle` for a phone's first match.
- [x] The figure follows the hand without smoothing; hints of the salute on the board.

### Task 5: the app (1.8)

- [x] `sensors/BladeSensors.kt`, `ui/SwordScreen.kt`: dark, no buttons, back twice, bars hidden, volume buttons; five buzzes. The other sensors rest meanwhile.

### Task 6: the whole

- [x] README. All tests of both sides. A match with a pretend phone against the real page, and with the real app in the emulator. Then ask to install it.
- [x] After the user has played: tune, then remove `spikes/sword`, `android/app/src/sword` and the build type. (They found it as expected but for a stutter: late news now glides.)
