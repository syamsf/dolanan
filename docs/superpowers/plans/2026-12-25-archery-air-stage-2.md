# Archery "air" stage 2: living air

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a slower arrow that can be seen to drop, wind that rises and falls while you aim, and a computer that is as strong as the design says.

**Architecture:** the wind at a target is a formula of the time since the turn there began, made from the match's seed (`wind.ts`). The match asks for it once, as the arrow leaves; the arrow stays a formula. The view tells the wind now (the number, and what an arrow would fly in) and the wind half a second on (what the world shows).

**Tech stack:** as before. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-25-archery-air-design.md`, "Part 2", "The computer", "Tests".

**Order of work:** built in this session on `feat/archery-air`; one fresh reviewer after stage 3.

## Global constraints

- Arrow: 50 m/s at a full pull, gravity 7 m/s2, wind 0.35 m/s2 for each m/s. The sight is true at 15 m.
- Wind: 15 m none; 25 m lull 0 to 1, gust up to 3; 30 m lull 1, gust up to 4; 40 m lull 2, gust up to 7 m/s. Always to the same side at one target.
- A lull begins at least every 8 s and lasts at least 1.5 s.
- An arrow flies in the wind its archer saw as they let go, all the way, also at another screen.
- The pattern begins anew with each player's turn at a target; the same for everyone.
- The same inputs give the same match at any frame rate. No random help or error for a person.

## Decisions the design leaves open

- **Levels before the golden arrow.** The design's 50, 70 and 82 are of 100, and the last arrow counts double only from stage 3. Until then the same parts of 90: Easy 45, Normal 63, Hard 74. Set again in stage 3.
- **The number while an arrow flies** and until the next one is the wind that arrow flew in, so that its archer can learn from it. The world goes on blowing.
- **A pause, or a change of player,** does not start the pattern again: only a new turn does.
- **What the computer knows:** when it has pulled, it waits for the calmest moment in the time its level allows. Its arrows are led for the wind and the target of that moment.

## Review focus

- A turn that lasts for minutes: the pattern goes on without a jump.
- An archer at another screen who lets go in the first moment of the turn.
- A skipped computer turn gives the same arrows as a watched one.
- The scoreboard is not built anew in every picture because the wind changed.

## Tasks

### 1. The wind

`src/games/archery/wind.ts` (new), `course.ts`, `tests/games/archery/wind.test.ts` (new)

- [ ] Tests: for 300 seeds, the limits above, the lulls, one side, no jump of more than 0.1 m/s in 1/60 s, also where the pattern begins again; the same seed gives the same wind.
- [ ] `airOf(seed, targets): Air[]`; `windAt(air, t): number`, m/s, + = to the right. `Target.winds` goes.

### 2. The arrow and the match

`flight.ts`, `match.ts`, `blend.ts`, `index.ts`, `board.ts`

- [ ] Tests: the design's table of drops and pushes; an arrow at another screen meets the wind its archer saw; the same wind for every player; the frame-rate test as before.
- [ ] `ArcheryView`: `wind` (now), `coming` (0.5 s on), `flew: number | null` (of the arrow in the air or just landed). Settings of a match: `{ ai, arrow: { speed, gravity, push } }`.

### 3. The computer

`ai.ts`, `match.ts`, `scripts/archeryBalance.ts`

- [ ] Tests: Easy, Normal and Hard within 3 points of their averages; Easy never waits, Hard at most 2 s and its arrows meet less wind than Easy's.
- [ ] `Skill` gets `waits: { most: number; often: number }`; `waitFor(air, from, skill, rng): number`, s.

### 4. The world

`render/range.ts`, `render/leaves.ts` (new), `render/target.ts`

- [ ] Tests: leaves fly to the side the wind blows to, more in a gust, none in a lull at 25 m and none at 15 m.
- [ ] Grass, flags, pinwheel and leaves follow `coming`.

### 5. Look at it

- [ ] All tests, `tsc`; the real page in a lull and in a gust; frame rate; a game by keyboard.
