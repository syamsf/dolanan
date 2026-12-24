# Bowling stage 1: playable on the big screen

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a full bowling game against the computer on the big screen, played with the keyboard.

**Architecture:** a new game in `src/games/bowling/` whose match runs the lane in a physics engine and decides everything; its scene only draws. Core gains optional parts for a game that loads something first, is played each for themselves, draws its own players, steers its own camera and has its own scoreboard.

**Tech stack:** TypeScript, three 0.187, Vitest. New package: `@dimforge/rapier3d-deterministic-compat` 0.21.0, exact version.

**Spec:** `docs/superpowers/specs/2026-12-24-bowling-design.md`. Mockup to port from: `.superpowers/sdd/2026-12-24-bowling/` (sizes, numbers and look, not structure).

**Order of work:** chosen by the user before: built in this session, one fresh reviewer at the end of the feature. Stage 2 (phone) and stage 3 (friends, stored throws, report) get their own plans.

## Global constraints

- Original look only: nothing from Nintendo. The wall says DOLANAN BOWLING.
- At most 450 draw calls and 60 fps at 1920x1080.
- `core` never imports `games`; games never import each other. Tennis and badminton play and look as before.
- Same seed and inputs give the same result at any frame rate. Drawing never reaches back into a match.
- Everything still loads in Node without a canvas. `PROTOCOL_VERSION` stays 4.
- Bowling's physics loads only when bowling is picked.
- Games of 3, 5 (usual) and 10 frames. Speeds 4.5 to 10.5 m/s. Computer averages over 10 frames: Easy 95, Normal 130, Hard 170, each within 10.
- Commits have no Claude attribution, and are made only when the user asks. So tasks end with green tests, not a commit.

## Review focus

1. A pin still falling, or leaning on the side wall, when the count is made: counted only once all are still, or after 7 s. (Task 2)
2. A key pressed at the wrong time (during a run-up, a roll, the sweep, someone else's turn): nothing breaks, and no throw is lost or doubled. (Task 4)
3. Picking another sport while the physics is still loading, or loading that fails: the lobby stays usable and says so. (Task 5)
4. A ball too slow or stuck in the gutter that never reaches the pins: the throw still ends. (Task 2)
5. A pause, a hidden tab or a long frame in the middle of a roll: the same pins fall. (Task 4)

## Tasks

### Task 1: scoring

**Files:** create `src/games/bowling/scoring.ts`, `tests/games/bowling/scoring.test.ts`.

**Produces:**
```ts
export interface Frame { balls: number[]; total: number | null } // total: running, null while a bonus is still to come
export function frames(rolls: readonly number[], count: number): Frame[];
export function frameDone(f: Frame, last: boolean): boolean;
export function marks(f: Frame): string[];                       // 'X', '/', '–' or the number
export function totalOf(rolls: readonly number[], count: number): number; // counts what is certain so far
```

- [ ] Failing tests: twelve strikes give 300 over 10 frames, and seven give 150 over 5; all 9 and a miss give 90; all spares of 5 give 150; `[10, 3, 4]` gives totals 17 and 24; `[10]` has total null; the last frame `[10, 10, 10]` is done and marks X X X; `[3, 7, 10]` marks 3 / X; `[10, 3, 7]` marks X 3 /; `[0, 10]` marks – /; a last frame of `[3, 4]` is done with two balls.
- [ ] Implement, run `npx vitest run tests/games/bowling`: pass.

### Task 2: the lane

**Files:** add the package; create `src/games/bowling/lane.ts`, `tests/games/bowling/lane.test.ts`.

**Produces:**
```ts
export const LANE: { head: 18.288; half: 0.527; gutter: 0.235; ball: 0.1085; end: number };
export const SPOTS: readonly { x: number; z: number }[];   // pins 1 to 10, bowler at +z, foul line z = 0
export interface Throw { x: number; angle: number; speed: number; spin: number } // angle + to the right, spin + curls left
export interface Body { pos: Vec3; turn: readonly [number, number, number, number] }
export function loadPhysics(): Promise<void>;
export const STEP: number;                                 // 1/120 s
export class Lane {
  constructor(up: readonly boolean[]);
  bowl(t: Throw): void;
  step(): void;                       // one STEP
  readonly ball: Body | null;
  pin(i: number): Body | null;        // null: not on the lane this time
  down(i: number): boolean;
  readonly hitAt: number | null;      // steps until the ball first touched the pins' area
  readonly settled: boolean;          // the count may be made
  free(): void;
}
export function playOut(up: readonly boolean[], t: Throw): boolean[]; // which pins still stand
```

- [ ] Failing tests: ten pins stand still for 8 s; the same throw twice gives the same pins; straight 5 cm beside the middle is a strike and dead centre is not; a throw from x 0.25 with spin 8 ends left of where it began and strikes; a throw into the gutter fells none and settles; a very slow throw settles within 15 s; after `settled`, 3 more seconds change no pin, over 24 throws; pins not in `up` are neither standing nor counted; a second ball at a lone 10 pin can fell it.
- [ ] Implement from the mockup's `lane.ts` (round base shape under each pin). Run: pass.

### Task 3: the computer player

**Files:** create `src/games/bowling/ai.ts`, `tests/games/bowling/ai.test.ts`, `scripts/bowlBalance.ts`.

**Produces:** `export const BOWL_AI: Record<Difficulty, { place: number; angle: number; spin: number; curve: number }>`; `export function aimAt(up: readonly boolean[], d: Difficulty, rng: Rng): Throw`.

- [ ] Failing tests: with no error it strikes a full rack and fells each single pin of the ten; the same rng gives the same throw; every throw lies within the player's limits.
- [ ] Implement: a full rack is aimed at the strike spot, on Hard with a curve; else at the nearest standing pin, a little towards the others. Errors are drawn from the rng.
- [ ] `npm run balance:bowling -- [level] [games]` prints average, strikes and spares. Tune `BOWL_AI` to 95 / 130 / 170, each within 10, over at least 100 games a level, levels run side by side.

### Task 4: the match

**Files:** create `src/games/bowling/match.ts`, `src/games/bowling/index.ts` (rules), `tests/games/bowling/match.test.ts`; modify `src/core/game.ts`, both games' adapters.

**Core types:**
```ts
export type CourtInput = /* today's PlayerInput: swing, serveReady */;
export type LaneInput =
  | { kind: 'aim'; move: -1 | 0 | 1; turn: -1 | 0 | 1 }     // held until the next one
  | { kind: 'throw'; power: number; curve: number };        // 0..1, and -1 (right) .. 1 (left)
export type PlayerInput = CourtInput | LaneInput;            // a sport ignores what it has no use for
interface GameView { winners?: number[] }                    // each for themselves: the best, several for a draw; `winner` is then only "it is over"
interface GameMatch { dispose?(): void }
interface Game { load?: () => Promise<void>; each?: true; keys?: string; createBoard?: () => GameBoard }
export interface GameBoard { root: HTMLElement; update(scene: unknown, names: ReadonlyMap<number, string>): void }
```

**Produces:** `BowlingMatch` with the view
```ts
export type Phase = 'aim' | 'run' | 'roll' | 'show' | 'over';
export interface BowlingView {
  phase: Phase; t: number; slot: number; slots: readonly number[]; frame: number; ball: 0 | 1 | 2; frameCount: number;
  aim: { x: number; angle: number }; rolling: Body | null; pins: readonly (Body | null)[]; standing: readonly boolean[];
  sheets: ReadonlyMap<number, Frame[]>; result: { felled: number; left: number; call: string; clear: boolean; speed: number } | null;
  quick: boolean; hit: boolean;
}
```
Times, s: run-up 1.12 (computer 0.8), ball gone at its end, show 2.9 (computer 1.7). As the ball hits, the lane runs at 0.45 speed for 0.55 s.

- [ ] Failing tests: a player's throw goes run, roll, show, then the next ball; a strike ends the frame at once; players alternate by frame; the last frame gives its bonus balls; the winner has the highest total and equal totals give two winners; Space during the computer's turn ends it at once with the same pins as waiting; a throw outside `aim`, or by another slot, does nothing; aim stays within its limits and is kept for the player's next turn; steps of 1/30 and 1/144 s give the same pins; paused, nothing moves; the computer finishes a whole game by itself; a player taken over by the computer goes on; `dispose` twice is harmless; tennis and badminton ignore lane inputs.
- [ ] Implement. Events: `toast` with the call; `fx` named `release`, `pins` (with how many fell so far), `gutter`, `clear`; `match` at the end. Run: pass.

### Task 5: core learns the new kind of game

**Files:** modify `src/core/{game,session,lobby,helpers,ui,keyboard,audio}.ts`, `src/core/render/{scene,player}.ts`, `src/host/{main.ts,style.css}`, `vite.config.ts`; tests beside the existing ones, plus `tests/core/keyboard.test.ts`.

- [ ] `GameScene` becomes `CourtScene | OwnScene`; `OwnScene` has `camera(view: unknown, dt: number): CameraPose` and `cut(): void`, and core then draws no figures, trail or aids.
- [ ] Failing tests, then code: `modeForGame` falls back to Solo for a game played each for themselves; `resultTitle(winners, nameOf)` says "Ana wins!", "The computer wins!" or "It's a draw!"; the keyboard sends held arrows and A/D as `aim` once per change, Z and X as curved throws, and lets go on blur; sounds for roll, pins and gutter stay silent before `unlock`; `MatchSession.dispose` reaches the match.
- [ ] Lobby: Versus, Doubles and the screen delay are hidden for such a game; its own key hint; while it loads "Getting the lane ready…" and Start is off; if loading fails, a plain message and the old sport stays.
- [ ] Run all of `tests/core tests/host tests/games`, and `npx tsc --noEmit`: pass.

### Task 6: the hall, the bowler and the score sheet

**Files:** create `src/games/bowling/board.ts`, `src/games/bowling/render/{scene,hall,pins,bowler,camera}.ts`, `tests/games/bowling/{scene,bowler}.test.ts`; modify `src/games/index.ts`, `src/host/style.css`.

- [ ] Failing tests: at the moment the ball goes, the drawn ball in the hand is within 6 cm of the lane's ball; feet never go below the floor and every bone is finite through a whole throw, at 30 and 144 fps; the ball in the hand never jumps more than 12 cm in a 60 fps frame; the camera always has the ball in view while it rolls, and the pins when it hits; the scene builds, updates through a whole computer turn and disposes in Node.
- [ ] Port the hall, pins with their reflection, bowler, guide arrows, sweeping bar and camera moves. Others stand beside the lane and cheer.
- [ ] Score sheet: a row per player with frames and total, the player's colour, the one whose turn it is marked, and the standing pins beside it.
- [ ] Add `bowling` to `GAMES`.

### Task 7: check it as a player would

- [ ] Drive the real page in headless Chrome with the keyboard: pick bowling, start, throw straight and curved, let the computer play, finish a 3-frame game, see the result, go back and play tennis. No page errors.
- [ ] Look at pictures of the lobby, aim, release, roll, hit, strike and result, at 1920x1080. Draw calls at most 450.
- [ ] All tests, types and a build. README: bowling and its keys.
