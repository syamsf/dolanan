# Polished look part 2: movement

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the four players move with weight: feet that stand and step, moves that settle, heads that look, and each their own cheer, sorrow and habit.

**Architecture:** four small parts in `src/core/render/person/`, each turning one pose into a better one: `Flow` (springs instead of a fade), `Feet`
(planted in the world), `Gaze` (the head), `acts.ts` (who does what when waiting, glad and sad). `Archer`, `Bowler`, `Fighter` run a pose
through them in that order, then `Mover` as before.

**Tech stack:** as before, nothing new.

**Spec:** `docs/superpowers/specs/2026-12-26-console-look-design.md`, "Part 2" and "Tests and checks".

**Order of work:** built in this session on `feat/console-movement`; then one fresh reviewer over the branch.

## Global constraints

- Only `render/` folders and tests change. Matches, records, phones and what is sent to another screen do not. No dice of the match.
- Tennis, badminton and `core/render/figure/` do not change. `core` never imports `games`.
- What part 1 kept exact stays: the arrow within 0.5 degrees, both hands within 3 cm, the ball within 6 cm, the sword where the phone says in the same picture.
- A planted foot slides less than 1 cm, but for the slide that ends a throw. No bone goes further than 0.22 m in a picture (0.25 m in a stab).
- The ball and the arrow leave on time, whatever the player was doing.
- Reduced motion: hair and shirt keep still, no leaning after the ball, a cheer without jumps that ends in a still pose.
- Another session changes bowling's scene and camera in its own worktree: few lines there, and none in `camera.ts`.

## Tasks

### 1. `Flow` and `Feet`
Files: create `flow.ts`, `feet.ts`; test `tests/core/person-moves.test.ts`.
- `class Flow { now: Channels; step(to: Channels, dt: number): Channels; follow(p: Channels, dt: number): void; put(p: Channels): void }`. Hips first, then chest,
  then arms, which go a little too far. `follow` takes over a pose that something else made, with its speed.
- `class Feet { step(p: Channels, place: { x: number; z: number; turn: number; tall: number }, dt: number): void; follow(...same): void; reset(): void }`: changes the feet of `p`, and its hips while
  stepping. A foot more than 7 cm or 0.35 rad off takes a step, one at a time. `follow`: the pose says where the feet go.
- [ ] Tests at 30, 60, 144 fps: a flow gets there within 0.6 s, overshoots less than 6%, never jumps; hips before hands. Walking 3 m: feet alternate, no slide,
  never both in the air; standing with a shifting body: no step; a place far away: there at once.

### 2. `Gaze` and `acts.ts`
Files: create `gaze.ts`, `acts.ts`; delete `moods.ts`; test the same file.
- `class Gaze { step(p: Channels, at: Vector3 | null, dt: number): void }`: `at` in the person's space; eyes first, then the head, at most 1.15 rad.
- `habit(slot, t): Part`, `glad(slot, age, long): Part`, `sad(slot, age): Part`; `hands(part, { left?: Part; right?: Part })` for a hand that holds something.
- [ ] Tests: the four differ; a cheer goes on for 20 s without a jump; without motion nobody leaves the floor.

### 3. Bowler · 4. Archer · 5. Fighter
- Bowler: walks up with the ball; the throw as it is; watches the ball, leans along with it, walks back looking at the lane; the others look at whoever plays, then at the ball.
- Archer: steps to the line; breathes in and lifts; shivers after 3 s at a full pull; the bow tips over after the shot; the others look at the archer, then at the target.
- Fighter: steps when moved or pushed and into a hard cut; the body gives way when a cut is blocked or lands; knees soft when stunned.
- [ ] Today's tests stay. New: no slide in a whole turn of each; a throw 0.1 s after the turn began leaves the ball where the lane has it.

### 6. Whole
- [ ] tsc, all tests, film strips of each move in the game's own cameras, speed at 1080p, no motion, fresh reviewer, memory, ask the user to play.

## Review focus

- A throw or a pull right after a turn begins, also while they walk; a player who leaves in the middle of a move.
- A cheer that is cut off in the air by the next turn. A new match while the end is shown.
- 30 fps, and one long picture of 0.1 s: no foot left behind, no spring that blows up.
- A push to the edge and a fall: feet let go of the deck.
- Another screen, which gets 30 moments a second: `throwing` and `loosed` in uneven steps.
