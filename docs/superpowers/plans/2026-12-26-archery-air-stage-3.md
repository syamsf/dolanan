# Archery "air" stage 3: new targets and the golden arrow

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** balloons, a target behind a hedge, a swinging one, and a last arrow that counts double; what is stored and reported of them.

**Architecture:** a target has a `kind`. `outcome.ts` settles an arrow as it leaves, whatever stands there: the first of hedge, target or balloon, kite and ground. The match only counts and tells; the scene draws from the view.

**Tech stack:** as before. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-25-archery-air-design.md`, "Part 3", "The computer", "Data", "Tests".

**Order of work:** built in this session on `feat/archery-air`; then one fresh reviewer over the whole branch.

## Global constraints

- Target 1: 15 m, still. Target 2: 25 m, the usual one or balloons. Target 3: 30 m, hedge, swinging or sliding. Target 4: 40 m, still, night. From the match's seed, the same for everyone in it.
- Balloons: five; 5, 8 or 10 points, one for each arrow; everyone gets all five.
- Hedge: 2 m high, half way; the target's middle at 1.1 m. Half a pull can score 10, a full one at most 3.
- Swinging: 1.2 m to either side; the push of an arrow never changes where it is counted.
- Everyone's last arrow of a match counts double. The most is 70, 100 or 130.
- The computer, 3 targets, of 100: Easy 50, Normal 70, Hard 82, each within 3.
- Old rows and matches are still read. App 1.8 works as it is. Less than 4 KB a moment, at most 200 meshes, 60 fps.

## Decisions the design leaves open

- **The swing takes 6 s** there and back, slower than real ropes, and so must be led by at most 75 cm.
- **A balloon does not stop an arrow:** it flies on and comes down behind.
- **Sizes of the balloons:** 42, 30 and 19 cm from the middle to the edge; two, two and one of them. Their worth is written on them.
- **`points` of a golden arrow** are stored as shot, with `golden` beside them; totals have them doubled.
- **Keys at the hedge:** Space lets the string go back and forth slowly, as a key cannot hold it half way.
- **A few words** as a player's turn begins at the balloons and the hedge, and before the golden arrow.
- **The pinwheel over the hedge** stands straight, as it marks the middle.

## Review focus

- An arrow that only just clears the hedge, goes in from above, or passes beside it.
- Every balloon popped but two, the last arrow, a computer that takes over in the middle of the balloons.
- A golden kite, a golden miss, three tens of which one is golden.
- A player at another screen who shoots at a swinging target or a balloon that has moved on.
- A database and a report with games from before and after.

## Tasks

### 1. What stands there, and what an arrow does

`course.ts`, `outcome.ts` (new), `kites.ts`

- [x] Tests: kinds by seed; the hedge table (pull 0.45: 10 points; pull 1: at most 3); from every start there is an aim for the middle, for each kind, wind and distance; balloons never touch each other; kites are never hidden.
- [x] `Target { kind, dist, yaw, y, sway, balloons? }`, `balloonAt(t, i, clock, wind)`, `HEDGE`, `outcome(arrow, target, moment, popped, kite): Outcome`.

### 2. The match

`match.ts`, `blend.ts`, `board.ts`, `core/game.ts`

- [x] Tests: the same at any frame rate with all kinds; balloons come back for the next player; golden points and words; the string by key at the hedge; another screen.

### 3. The computer

`ai.ts`, `scripts/archerySim.ts`

- [x] Tests: the levels; it goes over the hedge; it aims at a balloon that is still there.

### 4. Data and report

`matchData.ts`, `arrowRecorder.ts`, `server/matches.ts`, `server/report-archery.ts`

- [x] `arrows` gets `kind`, `lull_ms`, `gust_ms`, `golden`, which may be null. Tests against the test database.

### 5. The drawing

`render/target.ts`, `render/balloons.ts`, `render/hedge.ts` (new), `render/scene.ts`, `render/camera.ts`, `render/bow.ts`

- [x] Tests: what is drawn for each kind; a popped balloon is gone; the camera goes over the hedge; the arc beside the sight only at the hedge.

### 6. Look at it, then the reviewer

- [x] All tests, `tsc`, the database tests; each kind on the real page; speed. Then a fresh reviewer over the branch.
