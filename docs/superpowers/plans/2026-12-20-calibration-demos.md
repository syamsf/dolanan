# Calibration Swing Demos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every calibration step in tennis and badminton shows a looping animation of the swing it
asks for.

**Architecture:**
- Each `CalStep` carries a game-neutral `CalDemo` descriptor.
- A pure pose function in `src/core/demo/pose.ts` turns a descriptor and a loop time into 2D joint
  positions.
- A small SVG view in `src/core/demo/view.ts` animates those poses inside the calibration panel.
- Games only label their steps.

**Tech Stack:** TypeScript strict with `.ts` imports, DOM/SVG with `requestAnimationFrame`, Vitest.
No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-20-calibration-demos-design.md`

## Global Constraints

- `src/core` never imports `src/games`, and no game imports another. `tests/core/boundary.test.ts`
  enforces this.
- The art is original and drawn in code. No downloaded images or clips.
- No change to reads, thresholds or the protocol.
- Commands: `npm test && npm run typecheck && npm run build`.
- Commit messages carry no Co-Authored-By and no Claude attribution.
- **Figure space:**
  - figure height 1, with the origin between the feet;
  - x to the player's right, as seen from behind; y up;
  - hip y = 0.5, shoulder y = 0.8, top of head y = 1.0;
  - the racket is held in the right hand.

## Review Focus

1. **t outside [0, 1)**, from a long frame gap or a float wrap: the pose must still be finite. The
   function wraps t. Tested in Task 2.
2. **Step change mid-loop:** the new demo starts from its wind-up, and the old trail is cleared.
   The view resets on `set()`. Covered by Task 3's `set` contract, and checked visually.
3. **Summary screen or no step:** the demo is hidden and its animation stops, so no frame loop
   runs. Tested in Task 3 through `calibrationModel(...).demo === null`.
4. **Reduced motion:** a still contact pose and no animation loop. Checked visually.
5. **Leaving calibration:** the animation frame loop stops (`dispose()`), so nothing keeps running
   in the lobby. Checked in review.

---

### Task 1: Demo descriptors on every step

**Files:**
- Modify: `src/core/calibration.ts`, `src/games/badminton/calibration.ts`,
  `src/games/tennis/calibration.ts`.
- Test: `tests/games/badminton/calibration.test.ts`, `tests/games/tennis/calibration.test.ts`.

**Interfaces:**
- Produces, in `src/core/calibration.ts`:
  ```ts
  export type DemoMotion = 'overhead' | 'sidearm' | 'underhand' | 'toss-serve' | 'chop' | 'brush';
  export interface CalDemo { motion: DemoMotion; side: 'fore' | 'back'; pace: 'hard' | 'soft' | 'normal'; aim?: 'left' | 'middle' | 'right' }
  ```
  `CalStep` gains a required `demo: CalDemo`.
- Fix any core test fakes that build `CalStep`s.

- [ ] **Step 1: Write failing tests.** In each game's test file, add
  `it('labels every step with its demo')`. It asserts the full id → demo map from the spec table:
  - **Badminton:**
    - `serve-short` → `{motion:'underhand', side:'fore', pace:'soft'}`
    - `serve-long` → underhand, fore, hard
    - `overhead-hard` → overhead, fore, hard
    - `overhead-soft` → overhead, fore, soft
    - `waist` → sidearm, fore, normal
    - `underhand-hard` → underhand, fore, hard
    - `underhand-soft` → underhand, fore, soft
    - `aim-left`, `aim-middle`, `aim-right` → sidearm, fore, hard, with aim `left`, `middle`,
      `right` respectively
  - **Tennis:**
    - `forehand` → sidearm, fore, normal
    - `backhand` → sidearm, back, normal
    - `lob` → underhand, fore, normal
    - `slice` → chop, fore, normal
    - `topspin` → brush, fore, normal
    - `serve` → toss-serve, fore, normal
    - the three aim steps → sidearm, fore, hard, with aim `left`, `middle`, `right` respectively

  Use `toEqual` on each step's `demo`. Steps without an aim must have no `aim` key.
- [ ] **Step 2: Run** `npx vitest run tests/games` → FAIL.
- [ ] **Step 3: Implement** the types and the labels.
- [ ] **Step 4: Run** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat(calibrate): demo descriptor on every step`.

### Task 2: Pose function

**Files:**
- Create: `src/core/demo/pose.ts`.
- Test: `tests/core/demo-pose.test.ts`.

**Interfaces:**
- Consumes: Task 1's `CalDemo` and `DemoMotion`.
- Produces:
  ```ts
  export interface P2 { x: number; y: number }
  export interface DemoPose { shoulder: P2; elbow: P2; hand: P2; head: P2 /* racket head */; phase: 'windup' | 'swing' | 'pause' }
  export const LOOP_MS: Record<CalDemo['pace'], number>;   // hard 1400, normal 1800, soft 2400
  export function contactT(motion: DemoMotion): number;     // loop fraction of contact, inside the swing phase
  export function demoPose(demo: CalDemo, t: number): DemoPose; // t = loop fraction; wrapped into [0,1)
  export function aimAngleDeg(aim: 'left' | 'middle' | 'right'): number; // top view: 0 = straight ahead, negative = left; left −30, middle 0, right +30
  ```
- **Approach:** a fixed shoulder, with keyframed racket-head paths per motion, interpolated with
  ease-in-out. Elbow and hand follow from a two-segment arm reaching toward the racket head. `back`
  mirrors the path start to the body's left (x < 0), crossing to the right. `pace` changes only
  `LOOP_MS` and the ease sharpness, never the path.

- [ ] **Step 1: Write failing tests:**
  - `finite for every motion, side and pace over t in [−0.5, 1.5]`: sample 50 values of t and
    assert every coordinate is finite.
  - `contact heights`, comparing `head.y` at `t = contactT(m)` with the figure-space constants:
    - `overhead` and `toss-serve` > 1.0;
    - `sidearm` between 0.5 and 0.8;
    - `underhand` < 0.5.
  - `chop goes high to low and brush low to high`: compare `head.y` at the start of the swing phase
    with its value at the end.
  - `backhand sidearm starts on the left`: `head.x < 0` at the first swing-phase sample, and `> 0`
    at the end.
  - `pace changes timing not path`: `LOOP_MS.hard < LOOP_MS.normal < LOOP_MS.soft`.
    `demoPose({...d, pace:'hard'}, contactT)` and `demoPose({...d, pace:'soft'}, contactT)` have
    the same `head` within 1e-9.
  - `aim angles`: left is −30, middle is 0, right is +30.
- [ ] **Step 2: Run** `npx vitest run tests/core/demo-pose.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat(calibrate): swing demo poses`.

### Task 3: Animated demo in the calibration panel

**Files:**
- Create: `src/core/demo/view.ts`.
- Modify: `src/core/ui.ts` (`CalibrationModel`, `calibrationView`), `src/core/helpers.ts`
  (`calibrationModel`), `src/host/main.ts` (dispose on leaving calibration, if the view needs
  it), `src/host/style.css`.
- Test: `tests/core/helpers.test.ts`.

**Interfaces:**
- Consumes: Task 1's `CalDemo`, and Task 2's `demoPose`, `LOOP_MS`, `contactT` and `aimAngleDeg`.
- Produces:
  - `export function demoView(): { root: HTMLElement; set(demo: CalDemo | null): void; dispose(): void }`
    in `src/core/demo/view.ts`.
  - `CalibrationModel` gains `demo: CalDemo | null`.
  - `calibrationModel(...)` sets it to `run.step?.demo ?? null`, which is null while saving, done
    or summarising.

- [ ] **Step 1: Write failing helper tests:**
  - `calibrationModel carries the current step demo`: for a run on a fake step with a demo, `demo`
    equals that step's demo.
  - `calibrationModel demo is null after finish`: after `run.finish()`, `demo` is null.
- [ ] **Step 2: Run** `npx vitest run tests/core/helpers.test.ts` → FAIL.
- [ ] **Step 3: Implement the view and the panel.**
  - **The SVG figure**, about 160×200 px, seen from behind:
    - head circle, torso, legs, and the left arm at rest;
    - the right arm as two segments, plus the racket from hand to head with a small racket face;
    - a ground line.
  - **Each frame:** compute the loop fraction from `performance.now()` and `LOOP_MS[pace]`, then
    draw `demoPose`.
  - **The trail:** the racket head's last ~12 positions during the swing phase, fading.
  - **At contact:** a dot at the contact height. For `hard`, add 3 short speed lines.
  - **Aim:** when `demo.aim` is set, draw a 60×80 top-view court inset beside the figure, with an
    arrow at `aimAngleDeg(aim)`.
  - **`set(demo)`:** if the demo is the same, keep running. If it changed, restart the loop at its
    wind-up and clear the trail. If it is null, hide the view and cancel the animation frame.
  - **Reduced motion:** `matchMedia('(prefers-reduced-motion: reduce)')` gives a still pose at
    `contactT`, with no animation frame loop.
  - **`dispose()`:** cancels the frame loop.
  - **In `calibrationView`:** put the demo beside the instruction text, add a small note "Mirror it
    if you're left-handed" under the demo, call `set(m.demo)` in `update`, and expose a way for
    `main.ts` to dispose the demo when calibration ends.
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run build` → PASS.
- [ ] **Step 5: Commit** `feat(calibrate): animated swing demo in the panel`.
- [ ] **Step 6: Visual check with the user,** as part of the next device calibration run.
