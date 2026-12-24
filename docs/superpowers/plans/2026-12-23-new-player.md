# New player figure and lighter shuttle: design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** replace the stiff player with the one from the approved mockup in both games, and give badminton the lighter shuttle flight.

**Architecture:** the match keeps deciding everything (positions, hits, points). The figure only draws: it turns the match's positions and next contact into planned runs, footsteps and swings that meet the ball. The flight is a change of the shuttle's numbers.

**Tech stack:** TypeScript, three 0.187 (`SkinnedMesh`, `Skeleton`), Vitest. No new packages.

**Approved look:** the mockup in `.superpowers/sdd/2026-12-23-figure/` (git-ignored: `body.ts`, `figure.ts`, `main.ts`). It is throwaway code: take its shapes, poses and numbers, not its structure.

## Decisions

The user's: rebuild our own figure (not an imported model); the look and movement of the mockup; the lighter flight.

Mine, to correct if wrong:

- **Lighter flight is for badminton only.** The user tried it there. Tennis keeps its ball.
- **It replaces the normal flight; there is no setting.** Levels stay as they are, see "Measured first".
- **Every figure is new:** both sports, singles and doubles, people and computer.
- **The match's own positions do not change.** The drawn player may stand up to 1.6 m from them near a hit, because the match puts a player right under the shuttle.
- The phone app does not change.

## Measured first (simulated badminton to 11, 30 matches each)

| Player | Level | Points won, today's flight | Points won, lighter | Hits per point, today's / lighter |
|---|---|---|---|---|
| like the user's recorded matches | Easy | 57% | 57% | 4.2 / 4.5 |
| same | Normal | 46% | 46% | 4.4 / 5.1 |
| same | Hard | 4% | 6% | 4.2 / 5.7 |

The computer gets the extra time as well, so the levels hold. The simulated player may gain less from the time than a person does; only real matches can show that.

## Global constraints

- Original characters only: no Nintendo characters, names, logos or music.
- At most 450 draw calls and 60 fps at 1920x1080. The mockup used 132 calls for badminton singles; today's figures use 238.
- `core` never imports `games`; the games never import each other.
- Matches stay deterministic. Nothing drawn may reach back into a match. Blinking uses the figure's own `createRng`, not `Math.random`.
- Everything in `core/render` still loads in Node, without a canvas.
- Commits have no Claude attribution, and are made only when the user asks.

## Review focus

1. A computer player that swings and misses, or whose plan is dropped mid wind-up: it finishes a swing and returns to ready, and never freezes with the arm up. (Task 3)
2. A phone swing that arrives late, after the shuttle has moved on: the racket meets the place it was hit, then follows through. (Task 3)
3. A person who never swings: the wind-up is let go soon after the shuttle has passed. (Task 3)
4. A hit further away than arm, racket and lunge can reach: the player stretches towards it with every number finite. (Task 3)
5. A pause, a new match, a slot hidden and shown again, or a long frame: no run across the court and no leftover pose. (Task 2)

## Stage 1: movement, hits and body

The three arrive together: footsteps and reaching need knees and elbows, so the old body cannot show them.

### Task 1: the match says where a player is going and when the computer will swing

**Files:** `src/core/game.ts`, `src/games/{badminton,tennis}/match.ts`; tests in each game's `match.test.ts`.

**Produces:**
- `CorePlayerView.goal?: Vec3`: where the player is running to.
- `ContactView.planned?: { inSec: number; pos: Vec3 } | null`: when and where the computer's swing will really meet the ball. Null for a person.

- [ ] Failing tests, in each game: an AI's `planned.inSec` runs down to 0 at its `hit` event, within one step (1/120 s); `planned.pos` is within 0.05 m of that event's `pos`; it is null for a person, and gone after a takeover.
- [ ] Failing test: a match with the same seed gives exactly the same events as before.
- [ ] Implement from the existing `aiSwing` and its `aiSwingPoint` result, stored when the swing is planned and again if it is put off.
- [ ] Run both games' tests: all pass.

### Task 2: running and footsteps

**Files:** create `src/core/render/figure/stride.ts`; test `tests/core/figure-stride.test.ts`. No three.js scene objects, numbers only.

**Produces:** `class Stride { update(at: Vec3, goal: Vec3, arriveIn: number | null, home: (foot: 0 | 1) => Vec3, dt: number): void; readonly root, velocity, lean, run: number, feet: [Foot, Foot]; reset(): void }` with `Foot { at: Vec3; lift: number; yaw: number; planted: boolean }`.

**Values from the mockup:** acceleration at most 42 m/s², speed at most 7.2 m/s, a new place rather than a run beyond 3.5 m.

- [ ] Failing tests: it arrives within 0.05 m by `arriveIn` for a 3 m run in 0.8 s; speed changes by at most 42 m/s² x dt; a planted foot does not move at all; both feet are planted within 0.4 s of stopping; the result at 30 and 120 fps differs by less than 0.1 m; a jump beyond 3.5 m and `reset()` leave zero speed.
- [ ] Implement, run, pass.

### Task 3: swings that meet the ball

**Files:** create `src/core/render/figure/{pose,swings}.ts`; test `tests/core/figure-swings.test.ts`.

**Produces:** `type SwingKind = 'over' | 'fore' | 'back' | 'under' | 'serve' | 'toss'`; `class SwingTrack { follow(next: NextHit | null, swinging: number, dt: number): void; hit(pos: Vec3): void; pose(local: (p: Vec3) => Vec3, racket: number): Pose }`. `racket` is the length from the hand to the middle of the racket's head.

- [ ] Failing tests: at the hit the middle of the racket is within 2 cm of the ball for each kind within reach, on both sides of the net, and for a tennis racket as well as a badminton one; that exact frame is always shown, at 30, 60 and 120 fps.
- [ ] Failing tests for Review Focus 1 to 4.
- [ ] Implement with the mockup's key poses. Tennis adds an overhead serve with a toss; its overhead starts from the same poses.
- [ ] Run, pass.

### Task 4: the body, and the switch to it

**Files:** create `src/core/render/figure/body.ts`; rewrite `src/core/render/player.ts`; change `src/core/render/scene.ts`; update `tests/core/render-player.test.ts`.

**Consumes:** `Stride`, `SwingTrack`, `CorePlayerView.goal`, `ContactView.planned`.
**Keeps:** `PlayerMesh(slot, racket)`, `setMood`, `reset`, `group`, `TEAM_COLORS`, `moodAfter`, and the part names `head`, `mouth`, `hand`. `leg-0/1` become `foot-0/1`.
**Adds:** `PlayerMesh.hit(pos)`, called by `GameRenderer.onEvent` for a `hit`.

- [ ] Change the leg-swing test to footsteps. Keep every other behaviour test: ready until the hit is close, stumble towards the net, cheer, droop, neutral after hiding, partners look different. Shirt colours are read from the vertex colours.
- [ ] Failing tests: `new PlayerMesh` works in Node; one player is at most 12 meshes including the badminton racket; `disposeTree` frees the skeleton and geometry.
- [ ] Implement. Skin, hair, bun and number per slot as today. Shared geometry where slots allow.
- [ ] All `tests/core` pass; type check passes.

### Task 5: tennis and doubles in the browser

**Files:** pose values in `swings.ts`, and `src/games/*/render/*` only if a camera cuts a jump off.

- [ ] In headless Chrome at 1920x1080, take pictures of each swing at the hit in badminton singles, tennis singles, 1v1 and 2v2; read them for crossed limbs, a cut-off racket and a hidden timing ring.
- [ ] Measure frame time and draw calls in all of them: within the constraints above.
- [ ] Fix what the pictures show, then stop: **the user looks at it in the game before Stage 2.**

## Stage 2: lighter shuttle

### Task 6: the flight

**Files:** `src/games/badminton/{shuttle,shots}.ts`; tests `shuttle.test.ts`, `shots.test.ts`, `levels.test.ts`.

**Values:** gravity 9.81 x 0.7, terminal speed 6.8 x √0.7, and every `CAP` x √0.7. The drag constant is unchanged, so a shuttle flies the same path in 1/√0.7 (about 1.2) times the time.

- [ ] Failing test: a clear, a drive, a drop and a smash land within 0.05 m of where they do today, 1.18 to 1.21 times later.
- [ ] Implement. Correct any test that has a flight time written in it, never by loosening what it checks.
- [ ] `levels.test.ts` passes unchanged. Run `npm run balance` for each level with `recorded`: Normal stays between 40% and 52% of points, else adjust `B_AI`.
- [ ] A person's timing windows (`BHIT`) and the warning before a smash stay as they are.

### Task 7: finish

- [ ] Full tests (`tests/core tests/host tests/shared`, tennis, badminton, `DB_TESTS=1` server), type check and build, in parallel.
- [ ] Independent review of the branch; fix what it finds.
- [ ] README: the lighter flight, if it describes the shuttle.
- [ ] Records from before and after are not alike: note the date of the change with the match data, so that reports are not read across it.

## Before Stage 2

The reminder still stands: a few Normal badminton matches on today's flight, with Measure done first, would give a real "before" to compare with. It helps, but does not block.
