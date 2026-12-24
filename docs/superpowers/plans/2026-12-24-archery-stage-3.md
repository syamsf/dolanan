# Archery stage 3: friends, kites, stored arrows, the report

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** two to four people shoot with a phone each, a kite hides at each target, every arrow is stored, and `npm run report` has an archery part.

**Architecture:** turns, seats, scores and the phone's text for friends came with bowling and are used as they are. A kite is a place in the match, picked from its seed; the scene only draws it. An arrow that counts is told by the match as an `arrow` event, which a recorder turns into a row that goes to the server the way a throw does.

**Tech stack:** as before. No new packages, no new app.

**Spec:** `docs/superpowers/specs/2026-12-24-archery-design.md`: "Hidden kites", "Data", stage 3.

**Order of work:** built in this session on `feat/archery-friends`, then one fresh reviewer over all of archery (`81c0406..`).

## Global constraints

- `PROTOCOL_VERSION` stays 4, and app 1.6 stays as it is.
- Drawing and recording never change a match. Targets and winds of a seed stay as they were.
- The database only grows, by the table `arrows`. No new view on top of `player_matches`. Real matches are never touched by tests or checks.
- At most 450 draw calls. Commits only when the user asks, with no Claude attribution.

## Decisions

- **Where kites hide:** in a tree, over the edge of the bank, on an arch, on the blue boards. Not on a roof as the design says: the houses are out of an arrow's reach.
- Another place at each target of a match, and never behind the target or its pinwheel.
- A kite is hit within 0.3 m of its middle: at 66 m as wide as the 10 at 15 m, but with an unknown drop of about 2 m.
- An arrow in a kite counts as a ten: also for THREE IN A ROW!, the buzz and the cheer.
- The camera goes to the kite with an arrow that will hit it.
- Stored for each arrow is where it crossed the target's plane, also past the target; nothing for one in a kite or one that never got there.

## Review focus

1. A kite that cannot be seen from the line, or stands behind something: every place is visible and can be hit. (Task 1)
2. The kite is hit twice, or by the next player at the same target. (Task 1)
3. A phone drops out in the middle of a pull with three playing, and never comes back. (Task 3)
4. A game the computer partly shot for someone: not in that person's averages. (Task 2)
5. A database from before archery, and the older game on the new database. (Task 2)

## Tasks

### Task 1: kites

- [x] `flight.ts`: `reach(arrow, yaw, dist): { t, pos } | null`, taken out of `crossing`. `kites.ts`: `KITE_RADIUS`, `PLACES`, `kitesOf(seed, targets): Vec3[]`, `hitsKite(arrow, kite): number | null` (s).
- [x] Match: `view.kite: { pos, hit: number | null } | null`, `flying.kite`, `result.kite`; toast `KITE! 10 points`.
- [x] `render/kite.ts`; the camera; it falls with the arrow in it.

### Task 2: stored arrows and the report

- [x] `ArrowFacts`, the `arrow` event, `BowInput.loose.phone`; `ARROW` columns; `core/arrowRecorder.ts` in place of `PlainRecorder`; `server/matches.ts`; the host.
- [x] `server/report-each.ts` (results and connection of a sport played each for themselves, out of `report-bowling.ts`), `server/report-archery.ts`.

### Task 3: the whole

- [x] README. All tests, also those with the database. A game of three pretend phones on the real page, one of which drops out. The kites looked at.
- [x] A fresh review of all of archery, and its findings settled.

## What the review found, all fixed

Nothing serious; eight small things. A skip could play the turn of someone who had just come back (`session.ts`, bowling too). A resting
thumb blocked the string, and the last tick could repeat (app 1.6.1). High misses hung in the air behind the bank. The skip
message counted a person's arrows. The bow stayed drawn after a quick reconnect. Pulls that shot nothing were logged. Leaving the
window with a key held shot the arrow.
