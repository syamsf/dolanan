# Archery stage 2: the phone

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** shoot with the phone: a finger pulls the string, the hand aims, lifting the finger shoots. App 1.6.

**Architecture:** while a finger is on the string the phone sends how far it is and how the phone is turned, about 65 times a second. The laptop finds the hold, smooths the aim and takes the aim of 80 ms before the finger lifted. The match gets the `draw` and `loose` inputs it already knows.

**Tech stack:** as before. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-24-archery-design.md`, "Shooting with the phone" and "How it fits the code".

**Order of work:** built in this session on `feat/archery-phone`; one fresh reviewer after stage 3.

## Global constraints

- `PROTOCOL_VERSION` stays 4: new optional fields and messages only. An app before 1.6 can join, but not start archery.
- Smoothing 1.5 Hz at rest + 0.12 Hz for each degree/s; 1 to 1; the sight starts in the middle at each pull.
- Under a fifth of a pull nothing is shot. A pull that is broken off (pause, a call, the turn ends) shoots nothing.
- The other sports and app 1.5 stay as they are.

## Review focus

1. A reading made before the finger lifted that arrives after the shot: must not begin a new pull. (Task 2)
2. The phone drops out in a pull and comes back: the next pull starts in the middle. (Task 2)
3. The turn ends, the game pauses or Android takes the touch away in a pull: no shot. (Task 3)
4. A finger already down when the turn begins: nothing until it is lifted. (Task 3)
5. Turning past the compass's 180 degrees while aiming: no jump. (Task 2)

## Tasks

### Task 1: messages and what the phone shows

- [x] `{ type: 'draw'; t; pull: 0..1; q: [w, x, y, z] }`, `{ type: 'loose'; t; pull }` from the phone; `state.bow?: 'shoot' | 'skip' | 'watch'`; hit kinds `arrow` and `ten`. Fixtures for both sides.
- [x] The session sends `bow` for a sport with a bow. The match buzzes the shooter: `ten`, or `arrow` with the quality of the ring (8+, 5+, less).

### Task 2: the aim (`src/core/bowHand.ts`)

- [x] `BowHand.draw(msg)` and `.loose(msg)` give the match's inputs; `.last` tells hold, shake and jerk for the log. Wired in `main.ts`, one for each phone; each arrow is logged to `calibration/` at the end of a game, for fitting.

### Task 3: the app (1.6)

- [x] `session/BowString.kt`: pull, ticks, let go or broken off; `ui/BowScreen.kt`; haptics; the view model sends.

### Task 4: the whole

- [x] README. All tests of both sides. A round in the emulator against the real page. Install on the user's phone.
- [x] The user played a whole game (upright, 15, 25 and 30 m, wind) and is content; nothing tuned. The test is removed. 40 m and the flat hold are still to be tried.
