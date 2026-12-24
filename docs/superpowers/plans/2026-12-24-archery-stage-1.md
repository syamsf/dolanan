# Archery stage 1: playable on the big screen

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a full archery game against the computer on the big screen, played with the keyboard.

**Architecture:** a new game in `src/games/archery/`. An arrow's flight is a formula, so a shot is settled the moment it leaves, the same at any frame rate. The match decides everything; the scene only draws. Core gains a sport shot with a bow, and takes over the player colours and the standing and cheering figure from bowling.

**Tech stack:** TypeScript, three 0.187, Vitest. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-24-archery-design.md`. Feel to port from the test: `spikes/archery/main.ts` (zoom, sight, bow in view).

**Order of work:** as for bowling: built in this session, one fresh reviewer at the end of the feature. Stage 2 (phone) and stage 3 (friends, kites, stored arrows, report) get their own plans.

## Global constraints

- Original look only: nothing from Nintendo. The boards say DOLANAN ARCHERY.
- At most 450 draw calls and 60 fps at 1920x1080.
- `core` never imports `games`; games never import each other. The other three sports play and look as before.
- Same seed and inputs give the same result at any frame rate. Drawing never reaches back into a match.
- Everything still loads in Node without a canvas. `PROTOCOL_VERSION` stays 4.
- Targets at 15, 25, 30 (moving 1.2 m to either side, 12 s there and back) and 40 m; games of 2, 3 (usual) and 4 targets, three arrows each.
- Wind in m/s: none; 0 to 2; 1 to 3; 2 to 5. From the seed, per target and arrow.
- Face 1.6 m across, ring 8 cm, an arrow on a line counts as the higher ring. Full pull 70 m/s, 35% of it at none; gravity 5.9 m/s2; wind pushes 0.5 m/s2 per m/s; sight true at 15 m. Least pull 0.2.
- No random error for a person. Computer averages over 9 arrows: Easy 45, Normal 60, Hard 75, each within 3.
- Commits are made only when the user asks. So tasks end with green tests, not a commit.

## Review focus

1. Space held from the computer's turn (to skip) into your own: it must not start a pull; a new press does. (Task 4)
2. A pause, or a phone lost, with the string pulled: the arrow goes back, and none is lost. (Task 4)
3. Skip pressed at any moment of the computer's turn, also as its last arrow lands: the same points as without, and the next player's turn is untouched. (Task 4)
4. A shot straight up, into the ground at the archer's feet, or far to the side: it lands or flies off, scores 0, and the game goes on. (Task 2)
5. A phone with an older app in the lobby: the lobby says who must update, instead of a match nobody can shoot in. (Task 1)

## Tasks

### Task 1: core

**Files:** modify `src/core/game.ts`, `keyboard.ts`, `helpers.ts`, `audio.ts`, `render/player.ts`, `render/complex.ts` (export `addView`, `addTrees`), `src/host/main.ts`; create `src/core/render/figure/idle.ts`; delete `src/games/bowling/colors.ts`. Tests: `tests/core/keyboard.test.ts`, `helpers.test.ts`, `tests/core/figure-idle.test.ts`.

**Produces:**
```ts
// game.ts
export type BowInput =
  /** Keys held: aim right and up, and the string. */
  | { kind: 'keys'; x: -1 | 0 | 1; y: -1 | 0 | 1; pull: boolean }
  /** As a phone has it: how far the string is back, 0..1, null = let down, and degrees from where the pull began. */
  | { kind: 'draw'; pull: number | null; yaw: number; pitch: number }
  | { kind: 'loose'; pull: number; yaw: number; pitch: number };
Game.bow?: true;
SoundCue += 'creak' | 'loose' | 'thud';
// render/player.ts
export const PLAYER_COLORS: readonly [string, string, string, string];
// render/figure/idle.ts
export function idle(time: number, mood: Mood | null, moodAge: number): { want: Pose; bob: number };
// keyboard.ts
bindKeyboard(onInput, onAddPlayer?, bow?: () => boolean)
// tally.ts
export class PlainRecorder extends Tally { frame(...): null }   // a match kept as a whole, without its shots
```

- [x] Failing tests: with `bow` true, ArrowUp sends `keys` with y 1 to both players, Space sends `pull: true` only to player 0 and `pull: false` on release, also on blur; with it false the old tests are unchanged. `mayStart` for `{ each, bow }` refuses app 1.5 with "Ann needs the new app (1.6 or later) for this one", takes 1.6 and a keyboard. `idle` cheers off the floor and is finite for every mood.
- [x] Implement; bowling uses the moved colours and `idle`. Run `npx vitest run tests/core tests/games/bowling`: pass.

### Task 2: flight, targets, points

**Files:** create `src/games/archery/flight.ts`, `course.ts`; tests beside them in `tests/games/archery/`.

**Produces:**
```ts
// flight.ts: the archer's eye is (0, EYE, 0), the targets are at -z; angles in degrees, + = right and up
export const EYE = 1.6, LEAST_PULL = 0.2, FULL_SPEED = 70;
export interface Aim { yaw: number; pitch: number }
export interface Arrow { aim: Aim; pull: number; wind: number }
export function placeAt(a: Arrow, t: number): Vec3;
export function wayAt(a: Arrow, t: number): Vec3;             // its velocity
export function landing(a: Arrow): { t: number; pos: Vec3 };  // on the grass or the bank; at most FLY_MOST s
export function ground(z: number): number;                    // the bank behind rises from BANK.from
// course.ts
export const RADIUS = 0.8, ARROWS = 3;
export interface Target { dist: number; yaw: number; y: number; sway: number; winds: readonly number[] }
export function course(seed: number, count: number): Target[];
export function centreAt(t: Target, clock: number): Vec3;
export interface Hit { t: number; dx: number; dy: number; points: number }  // dx, dy: from the middle, as the archer sees it, m
export function shoot(a: Arrow, t: Target, clock: number): Hit | null;      // null: past it; points 1 to 10
export function pointsAt(miss: number): number;
```

- [x] Failing tests: aimed level with the middle at a full pull in calm air, an arrow is lower by 0, 15, 27 and 60 cm at 15, 25, 30 and 40 m (within 1 cm), and 3 m/s of wind moves it 3, 10, 14 and 24 cm; a half pull lands lower than a full one; `pointsAt` gives 10 at 0 and 0.08, 9 at 0.081, 1 at 0.8 and 0 at 0.801; `course` gives the same for the same seed, winds and places inside the ranges of the constraints and the spec (3 to 9 degrees), and the first targets of a longer game are those of a shorter; the third target is at its place, 1.2 m aside a quarter of 12 s later, and must be led by about 27 cm at its fastest; shots straight up, at the feet and at 80 degrees to the side end in finite time and miss.
- [x] Implement. Run `npx vitest run tests/games/archery`: pass.

### Task 3: the computer player

**Files:** create `src/games/archery/ai.ts`, `scripts/archeryBalance.ts`; `package.json` script `balance:archery`; test `ai.test.ts`.

**Produces:**
```ts
export interface Skill { hand: number; judge: number }  // degrees; and the share by which it misjudges wind, drop and lead
export const ARCHERY_AI: Record<Difficulty, Skill>;
export function rightAim(t: Target, wind: number, clock: number): Aim;       // a 10, at a full pull
export function aimFor(t: Target, wind: number, clock: number, skill: Skill, rng: Rng): Aim;
```

- [x] Failing tests: `rightAim` scores 10 on every target, wind and moment over 200 seeds; the averages of 400 games of 9 arrows are within 3 of 45, 60 and 75.
- [x] Implement, fit `ARCHERY_AI` with the script. Run: pass.

### Task 4: the match

**Files:** create `src/games/archery/match.ts`, `index.ts`; register in `src/games/index.ts`; tests `match.test.ts`.

**Produces:**
```ts
export type Phase = 'aim' | 'fly' | 'show' | 'over';
export interface Stuck { slot: number; dx: number; dy: number }
export interface Result { points: number; call: string; missCm: number; stuck: boolean }
export interface ArcheryView {
  phase: Phase; t: number; slot: number; slots: readonly number[]; target: number; arrow: number; targetCount: number;
  spec: Target; centre: Vec3; wind: number; aim: Aim; pull: number | null; human: boolean;
  flying: { pos: Vec3; way: Vec3 } | null; stuck: readonly Stuck[]; lost: readonly { slot: number; pos: Vec3; way: Vec3 }[];
  scores: ReadonlyMap<number, readonly (readonly number[])[]>;   // by slot, by target
  result: Result | null; winners: readonly number[] | null;
}
export const TIMES = { show: [2.2, 1.1], draw: 1.4, think: 0.3 };
export class ArcheryMatch implements GameMatch
export const archeryRules: GameRules   // id 'archery', each, bow, lengths 2/3/4 targets, usual 3
```

Rules the tests pin: order at target `k` starts with player `k % n`; keys turn the aim from 1.2 to 7 degrees a second over 0.5 s of holding and fill the pull in 0.9 s; a pull under 0.2 let go puts the arrow back; the target moves on through every phase except a pause; skipping plays the rest of the computer's arrows at this target at once, step for step, telling only their sum.

- [x] Failing tests: a turn goes aim, fly, show, aim; three arrows, then the next player; who starts at each target; everyone gets the same winds; a short pull costs nothing; the review focus lines 1 to 3; the same game at 30, 60 and 144 fps and in uneven steps; `rightAim` through `loose` scores 10 and says BULLSEYE!, three of them THREE IN A ROW!; a draw has two winners; the computer taking over in the middle of a pull starts afresh; a game of computers ends; a session tells phones nothing of a bowling lane.
- [x] Implement. Run: pass.

### Task 5: the scene

**Files:** create in `src/games/archery/render/`: `range.ts` (grass, bank, arches, boards, trees), `target.ts` (face, stand, arrows, pinwheel), `archer.ts`, `camera.ts`, `scene.ts`; tests `scene.test.ts`, `archer.test.ts`.

- `Archer`: stands sideways, left hand holds the bow towards the aim, right hand draws to the chin with `pull`; `update(dt, { aim, pull, loosed, mood })`; `bow: Group`.
- Camera: behind the archer; into the eyes as a person pulls, from 50 degrees to 24 at 15 m and 13 at 40 m; after the arrow; close on the target in the show; a cut back. The computer is watched from behind, without its sight, so that it does not give the wind away.
- The sight is drawn in the scene along the aim. The bow in view keeps its size as the picture gets closer.
- Pinwheel beside the target: turns with the wind's strength, its pole leans the way it blows.

- [x] Failing tests: in a person's pull the camera looks along the aim within 0.05 degrees once there, at 30 and 60 fps; the target's middle and the landed arrow are in the picture during the show, for every target; the next match begins behind the archer; every bone is finite and above the floor from 0 to full pull at every aim up to 20 degrees; the hand meets the bow within 3 cm; a whole game of computers draws and is taken down; at most 200 meshes are drawn; there is a sound for the pull, the release, the hit and a ten.
- [x] Implement. Run: pass.

### Task 6: scoreboard, words and the whole

**Files:** create `src/games/archery/board.ts`; modify `src/host/style.css`, `README.md`; test `board.test.ts`.

**Produces:** `boardRows(v, names): { slot; name; up; arrows: string[]; total }[]` and `windText(w): string` ('No wind', '2.4 m/s'); `createArcheryBoard(): GameBoard` with a row per player, the distance, and the wind as a number with an arrow that grows with it.

- [x] Failing tests: a row shows this target's arrows and the total of all; nobody is up once it is over; the wind's words.
- [x] Implement. README: archery's keys, `?demo=archery`, `balance:archery`.
- [x] Look at it in the browser: a person's pull at each target, a hit, a miss, the computer's turn, the results, a demo of four; draw calls under 450; frame time; the other three sports once each. Fix what looks wrong.
- [x] All tests, both type checks: pass. Tell the user how to try it.
