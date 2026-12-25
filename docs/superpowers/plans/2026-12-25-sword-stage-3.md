# Sword duel stage 3: two people

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** two people fight each other, at one screen (split) or each at their own; every swing is stored, and `npm run report` has a sword part.

**Architecture:** the renderer already draws several views of one world for tennis; a scene with its own camera may now be asked for one camera for each view. The match gets each player's own `Reach` (how late they see it, how long their news takes), as tennis has. Strikes are told by the match as events and go to the server a round at a time.

**Tech stack:** as before. No new packages, no new app.

**Spec:** `docs/superpowers/specs/2026-12-25-sword-duel-design.md`: "Two people", "Data", "Tests", stage 3.

**Order of work:** built in this session on `feat/sword`, then one fresh reviewer over the whole branch (`1d60ca4..`).

## Global constraints

- `PROTOCOL_VERSION` stays 4 and app 1.8 stays as it is.
- Bowling and archery keep their one full picture. Tennis and badminton look as they did.
- Drawing and recording never change a match. The same inputs give the same match at any frame rate.
- The levels against the computer stay at 75, 50 and 25 of 100, give or take 7.
- 60 fps at 1080p and at most 450 draw calls for both halves together. A moment for another screen stays below 4 KB.
- The database only grows, by the table `strikes`. Real matches are never touched by tests or checks.

## Decisions the design leaves open

- **Two clocks.** Against the computer a person is judged by what they saw: the moment of their swing or guard, less how late they see the picture. Between two people a swing is judged by the moment it was really made, since both hands are real.
- **"In doubt the guard wins":** the guard at the moment of the swing and the guard as the one who swung saw it then are both judged, and the better one for the defender counts. A stab is stopped by either.
- **Both see the fall** from the side, each in their own half and from their own side of the deck.
- **Words** that belong to a side ("HIT!", "BLOCK! HIT NOW") stand over that side's half. On a screen of their own, whoever was blocked reads "BLOCKED".
- **Their own sword** is drawn from the newest news on another screen, the rest of the match a little in the past, as an archer's own aim is.
- **Strikes are sent a round at a time,** so that quick fights do not queue up saves. What a page closed in mid-round had not sent is lost.

## Review focus

1. One player at the laptop, one far away with news 0.3 s old: neither gets a hit past a guard they saw or held, and nothing waits longer than 0.3 s. (Task 2)
2. A phone drops out while its swing, or the swing at it, is not settled yet. (Task 2)
3. Someone moves to another screen, or leaves and the computer takes over, in the middle of a match: the picture keeps its sides. (Task 1)
4. Waving the sword about against a person who guards must not win. (Task 2)
5. A database from before the sword, and the older game on the new database; a match that is cut off; a round with very many swings. (Task 3)

## Tasks

### Task 1: a camera for each side

Files: `src/core/game.ts`, `src/core/render/scene.ts`, `src/games/sword/render/{scene,camera}.ts`, `src/host/style.css`, `src/core/callouts.ts`, `src/host/display.ts`; `tests/games/sword/scene.test.ts`.

Produces: `OwnScene.sides?: true`; `OwnScene.camera(view, dt, at?: View): CameraPose`.

- [x] Tests first: through whole matches of two people, both heads are in each half (8:9) and each full picture; the two sides are mirror images; the fall and the winner are seen in both; a second view does not move time on.
- [x] `GameRenderer`: a scene with `sides` gets the views it is asked for; one without keeps the whole picture.
- [x] Toasts with a team stand over that half in the sword's split picture; `toast.other`: the words for the other side at a screen of its own.

### Task 2: a match between people who are not equally near

Files: `src/games/sword/match.ts`, `src/games/sword/blend.ts`, `src/core/online/{blend,playback}.ts`, `src/host/{friend,screens,main}.ts`; `tests/games/sword/two.test.ts`, `tests/games/sent.test.ts`.

Produces: `SwordMatch.setReach(slot, r)`; `SceneBlend(a, b, k, newest, here?)`.

- [x] Tests first: a swing meets the guard really held then, or the one seen; the same from both sides; a clash by real time; nothing is judged before the news or `transit` is up; a drop-out in between; the computer's cut against someone who sees it 0.3 s late.
- [x] A waving player against one who guards, both pretend, over 100 matches: at most 35 won.
- [x] `strike` events stay on the laptop. The phone log also has the swings of the other person.

### Task 3: stored strikes and the report

Files: `src/shared/matchData.ts`, `src/core/strikeRecorder.ts` (in place of `plainRecorder.ts`), `server/{matches,report,report-sword,report-each}.ts`, `src/host/main.ts`; `tests/shared/matchData*.ts`, `tests/server/{db,relay}.test.ts`, `tests/games/sword/record.test.ts`.

Produces: `STRIKE` columns: `no, slot, by_ai, round, at_s, clock_s, kind, line_deg?, guard_deg?, across_deg?, came, strength, push_m, edge_m, wild, delay_ms?`; `MatchRecord | { strikes: StrikeRow[] }`.

- [x] Tests first: every column as sent and each once; a bad row refuses the message; the report's numbers worked out from the strikes themselves; a match the computer partly fought is not in someone's results.
- [x] Report: results; swings and stabs by what came of them; favourite lines; the computer's cuts and how many were stopped; how long rounds last; delay. The computer's share of wins at each level.

### Task 4: the whole

- [x] README. All tests, also those with the database. Two pretend phones on the real page, split; one of them at a second screen; one drops out. Pictures looked at, speed and draw calls measured.
- [x] A fresh review of the whole branch, and its findings settled.

## What the review found

Fixed, each with a test that fails without it unless noted: a phone that is connected but silent, or steadily late, held the match for ever (now given
up after 2 s more, then the usual 10 s); after a reconnect in mid-fight the directions were guessed (now it has to point first); swings while the page
is not drawn all met one frozen guard (now ignored; no test); the report counted matches against the computer's stand-in as against people; a swing
0.36 to 0.42 s after a hit was dropped; late news ended a stun sooner; the computer's cut could be judged by the way of its next one; a sword's
message had no bounds; an arrow held since before the match did nothing.

Left as it is: the advantage of the one at the laptop online (see the design), and a sensor that says NaN, which would stop the app: no phone is
known to do it, and it needs a new app.
