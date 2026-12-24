# Split Screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In tennis and badminton, each side played by people is seen from behind, in its own half when both are.

**Architecture:** The renderer draws a list of views, each `{ side, camera }`. Everything about a view is worked out as
if its side were the near one (`turn`), and turned back for drawing. The surroundings turn half round for side 1.
Time moves once per frame; only what faces the camera is redone per view.

**Tech Stack:** TypeScript, three 0.187, Vitest. Nothing new.

**Spec:** docs/superpowers/specs/2026-12-24-split-screen-design.md

## Global Constraints

- `core` never imports `games`; games never import each other; all of it loads in Node without a canvas.
- At most 450 draw calls for both halves; 60 pictures a second at 1920 x 1080.
- One full picture looks as today, except doubles with people only on blue's side.
- No change to matches, records, protocol or phone app. No commit until the user asks.

## Review Focus

- A player leaves mid-match and the computer takes over: the layout stays, that half just shows no aids.
- A window that is resized, narrow or tall while split: the court's width stays in view.
- A hit word near the dividing line stays inside its own half.
- From a split match back to the lobby or to bowling: one full picture, surroundings the right way round.
- A shuttle behind the score in the blue half only: the score still fades.

---

### Task 1: Which views, and looking from a side

**Files:** `src/core/follow.ts`, `src/core/helpers.ts`, `src/core/aids.ts`, `src/core/labels.ts`; tests `tests/core/{follow,helpers,aids,labels}.test.ts`

**Interfaces, produced:**
- `follow.ts`: `type Side = 0 | 1`; `interface View { side: Side; camera: 'solo' | 'broadcast' | 'half' }`;
  `sideOf(slot): Side`; `turn(p: Vec3, side): Vec3` (side 1: `x` and `z` negated); `turnPose(c: CameraPose, side): CameraPose`;
  `focusOn(view: GameView, side): Vec3`, in turned places, replacing `soloFocus`: the middle `x` of the side's players, the deepest
  `z` of them and of that side's next contact unless swung; `widen(fov, aspect, least): number`: `fov`, or on a narrower
  picture than `least` the one that shows as much from side to side
- `helpers.ts`: `viewsFor(mode: Mode, controllers): readonly View[]`, replacing `cameraFor`
- `aids.ts`: `aidsFor(view, isHuman, side): Aids`
- `labels.ts`: `labelSide(slot, x, from: Side)`, `labelPlace(slot, pos, side, from)`: `side` is as seen from `from`

- [x] Failing tests: `viewsFor`: solo -> `[{0, solo}]`; solo2, friends, doubles with people on side 0 only -> `[{0, broadcast}]`;
  doubles on side 1 only -> `[{1, broadcast}]`; versus and doubles on both -> `[{0, half}, {1, half}]`. A turned view gives the same
  `focusOn`. A pair's focus is their middle and deepest. `aidsFor` gives the ring, landing and warning to their own side only.
  A label at the mirrored place has the same side and the mirrored place. `widen` keeps the width.
- [x] Implement; tests pass.

### Task 2: Cameras for a half

**Files:** `src/core/game.ts`, `src/games/{tennis,badminton}/render/scene.ts`, `tests/games/framing.ts`, both `scene.test.ts`

**Interfaces, produced:** in `CourtScene`: `surroundings: Object3D`; `cameras.half: { one: (at) => CameraPose; two: (at) => CameraPose }`
(a player alone, a pair), made for `HALF_ASPECT = 8 / 9` (exported by `follow.ts`).

- [x] Failing tests: `halfFraming(scene, matches, seconds, side)` with a person in every slot: for both sides, singles and doubles, in
  every frame the side's players' feet and head and, from 0.9 s before it, their next contact are inside an 8:9 picture.
- [x] Implement; fit distances and lenses; tests pass, the one-player ones unchanged.

### Task 3: Drawing several views

**Files:** `src/core/render/{effects,scene}.ts`, `tests/core/render-effects.test.ts`

**Interfaces, produced:**
- `Effects.update(ball, dt)` moves time; `Effects.face(eye: Vector3)` turns the trail and starburst, any number of times
- `GameRenderer.setViews(views)` replaces `setCamera`; `render(view, dt, aids: readonly (Aids | null)[])`, by view;
  `worldToScreen(p, view = 0)`, in page px

- [x] Failing tests: `face` twice leaves the same picture as once and `update` alone ages it; from two eyes the trail has the same length.
- [x] Implement: per view its own camera, eased pose, `AidsMesh` and rectangle; scissor and viewport per view; one shake per frame.
  A scene with its own camera always gets one full view.

### Task 4: The page

**Files:** `src/host/main.ts`, `src/core/ui.ts`, `src/host/style.css`, `README.md`

**Interfaces, produced:** `Hud.setSplit(on)`; `Hud.setChance(side: Side | null)`; `Hud.seeThrough(ps: {x, y}[])`;
`placeLabel(l, p, side, room: { left: number; right: number })` keeps the label between the two.

- [x] Implement: hit words in the hitter's view; chance in its half; dividing line; score fades for either ball.
- [x] README: how the screen splits.
- [x] `npx tsc --noEmit`, `npx vitest run`, both green.
- [x] By eye and measured on the running game: versus and doubles in both sports with two keyboard players, blue-only doubles,
  back to the lobby, then bowling; draw calls; frame time.

### Task 5: Fresh review

- [x] One reviewer on the whole branch; fix what it finds; run everything again.
