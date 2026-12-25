# Polished look part 3: places and light

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** warm light, people who watch and cheer, and places that are alive: trees in the wind, water with waves, guests at the tables.

**Architecture:** the sky of a scene may carry a `SkyLight`; the renderer turns it into light from all round when the sport is picked. One `Crowd` in `core/render`,
moved by the graphics card, sits on `Tribune`s (archery, sword) and at tables (bowling). `Grove` is trees and bushes that the wind moves. All else is in the sports' own folders.

**Tech stack:** as before; new to us from three.js r187: `PMREMGenerator.fromScene`, `Scene.environment`.

**Spec:** `docs/superpowers/specs/2026-12-26-console-look-design.md`, "Part 3", "Weaker computers" and "Tests and checks".

**Order of work:** built in this session on `feat/console-places`; then one fresh reviewer over the branch.

## Global constraints

- Only `render/` folders, `core/game.ts` (the scene's sky) and tests change. Matches, records, phones and what is sent to another screen do not.
- Tennis and badminton look the same as before, to the pixel: `complex.ts`, `stands.ts` and `sun.ts` do not change.
- 60 fps at 1080p, at most 450 draw calls, at most 200 meshes; the crowd in at most three draw calls. The number of lights never changes in a match.
- Nothing that moves is near the target, the pins or the swords. No colour of a target changes.
- Everything also works in Node, without a canvas.
- Another session has a warm hall, a clearer shine on the lane, people on the next lanes, and a splash at a fall on `feat/bowling-feel`. They are not built a second time:
  they come when both are merged. Few lines in bowling's and sword's `scene.ts`, none in `hall.ts` and `camera.ts`.

## Tasks

### 1. Light from the sky
Files: create `src/core/render/skyLight.ts`; change `core/game.ts`, `core/render/scene.ts`, `person/paint.ts`; test `tests/core/render-sky.test.ts`.
- `interface SkyLight { up; horizon; down: string; strong: number; glows: { way: [x, y, z]; color: string; wide: number; power: number }[] }`, in `sky.light?`; a scene with several skies names them in `skies?`.
- `skyScene(l: SkyLight): Scene`; `class SkyLights { make(ls: readonly SkyLight[]): void; of(l: SkyLight | undefined): Texture | null }`: made on picking the sport, thrown away with the next one.
- The players take their light from it too, with their thin bright edge coming from whatever sky is behind them.
- [ ] Tests: a court has no light of its own; every sky the archery scene ever gives is in `skies`; each is made once.

### 2. Crowd
Files: create `src/core/render/crowd.ts`, `src/core/render/tribune.ts`; test `tests/core/render-crowd.test.ts`.
- `interface Seat { x; y; z; turn }`; `class Crowd { mesh; constructor(seats: readonly Seat[], rng: Rng); clap(); cheer(); sigh(); calm(); update(dt: number) }`. One draw call. Everyone has a way of their own to be glad: clap, wave or jump.
- `tribune(o: { long; rows; rise; deep }): { group: Group; seats: Seat[] }`, facing +z.
- [ ] Tests: a cheer rises and ends by itself; a sigh stops a cheer; no motion: nobody leaves the seat; the seats are on the steps.

### 3. Archery
Files: create `src/core/render/grove.ts`, `archery/render/butterflies.ts`; change `range.ts`, `light.ts`, `scene.ts`.
- `class Grove { group; constructor(o: { trees: Place[]; bushes: Place[] }, rng); update(wind, dt) }`, in the match's wind like the grass.
- Low stands on both sides, and one behind the archers for the last picture. A ten: cheer; 7 to 9: clap; a miss: "oh".
- The trees and bushes on the bank stand behind the kites: where a kite hides is part of the rules, so the kites stay where they are.
- [ ] Tests: nothing covers a kite, and those in the trees have leaves behind them; no seat, tree or butterfly in front of a target in 200 courses; butterflies by day only; the target's colours are not lit.

### 4. Bowling
Files: create `bowling/render/guests.ts`; change `scene.ts` (a few lines).
- Tables with guests at the back of the hall, seen in the close-up after a strike or a spare. The last picture looks down the lane, so they are not in it.
- [ ] Tests: a clear makes them cheer, a poor ball sigh; none is before the lane or in the way of a camera.

### 5. Sword duel
Files: create `sword/render/sea.ts`, `sword/render/faraway.ts`; change `deck.ts`, one line of `scene.ts`.
- `class Sea { mesh; update(dt) }`: small waves and glints, foam round the posts. Boats and birds far off. Stands on the three quays: a won round: cheer; a hit that leaves someone close to the water: "oh". No clap for each strong hit: there are about 30 in a match.
- [ ] Tests: the boats stay off the pool; the crowd cheers once a round.

### 6. Whole
- [ ] Weaker computers: measure, on a screen of 2560x1440 and the like, what fewer pixels, half the shadow detail and a still crowd each save; build only what helps.
  Measured: fewer pixels saves about 37 %, half the shadow detail 3 to 8 %, no crowd about 3 %. So only fewer pixels was built (`core/render/pace.ts`): a step at a time down to what a 1080p screen has, and taken back when it does not help.
- [ ] tsc, all tests, pictures of each time of day, two views, another screen, speed at 1080p with one and two views, picking a sport under 1 s, no motion, tennis and badminton to the pixel, fresh reviewer, memory, ask the user to play.

## Review focus

- The sport is changed in the middle of a cheer, again and again: nothing of the old sky's light is left on the graphics card.
- From archery to tennis: its light is gone.
- The graphics card is lost and comes back: the light from the sky is made again.
- Another screen joins late or skips moments: no cheer for a hit or a win long ago, none missing for good.
- A new match while they cheer for the last one.
