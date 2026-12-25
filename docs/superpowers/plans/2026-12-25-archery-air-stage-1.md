# Archery "air" stage 1: the shot and the light

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** every shot feels like something, and each target has its own light. No rule changes.

**Architecture:** all of it is drawn from what the match already tells (`phase`, `t`, `result`, `wind`), so it is the same on another screen. Only the slow motion of a ten is in the match itself, counted in steps, so it is the same at any frame rate.

**Tech stack:** as before. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-25-archery-air-design.md`, "Part 1".

**Order of work:** built in this session on `feat/archery-air`; one fresh reviewer after stage 3.

## Global constraints

- No rule changes: the same aim and pull give the same points as before.
- The same inputs give the same match at any frame rate.
- `core` never imports `games`. The other sports look as they did.
- 60 fps at 1080p, at most 450 draw calls (200 meshes in the archery test). The number of lights never changes, as that stops the picture for a moment.
- The face of the target keeps its exact colours in every light.
- Nothing new stands between the archer and a target: further out than 12 degrees to the side, or lower than the target.

## Review focus

- A ten that is skipped (the computer's turn), paused, or meets a change of player in its slow motion.
- A cut to another match while bits fly or a trail is shown: nothing of the old one stays.
- A slow computer: with few frames the trail still ends where the arrow is.
- A target that moves: the arrow in it moves and rocks with it.
- A picture that comes late to another screen does not repeat a burst.

## Tasks

### 1. A ten in slow motion

`src/games/archery/match.ts`, `tests/games/archery/match.test.ts`

- [ ] Tests: a ten takes 0.3 to 0.5 s longer than its flight, a nine does not; the same points, stuck arrows and events at 24, 60 and 144 fps; `t` in the view never goes back and never jumps; skipping the computer's turn is not slowed; a pause in the slow part goes on where it was.
- [ ] `TEN = { last: 0.06, rate: 7 }`: the last 0.06 s of the flight of a ten in the face, one step in seven. The match's clock slows with it, so a moving target is hit where it was settled.

### 2. The bow and the arrow

`src/games/archery/render/bow.ts`, `archer.ts`, `camera.ts`, `scene.ts`

- [ ] Tests: the string swings past its rest and is still again within 0.6 s; the bow is back in its place after the kick; the eye stays with the bow for 0.12 s after a person's arrow left, then goes after it.
- [ ] `Bow.draw(pull, since = null)`: `since` is how long ago the arrow left, s. Tube 0.009 m thick (was 0.015).
- [ ] `Bow` takes an optional `Clearing { way: Vector3; cos: number }`: what is closer than that to the way to the target is drawn see-through, with a soft edge.
- [ ] `ArrowMesh.bend(k)`: to and fro by a morph shape, only on the one in the air.

### 3. The trail

`src/games/archery/render/trail.ts` (new), `scene.ts`

- [ ] Tests: it ends at the point of the arrow, also in the target; faint in one's own next aim; gone while another aims, at the next target and after a cut.
- [ ] `ArrowTrail`: `add(at)`, `clear()`, `update(want, dt)`, `face(eye, fov)`: one ribbon, turned to the camera and never thinner than about two pixels.

### 4. The hit

`src/core/render/sparks.ts` (moved from the sword), `target.ts`, `scene.ts`

- [ ] Tests: the target rocks more for a ten than for a two, and is upright again before the next arrow; the arrow in it comes to rest; one burst for each arrow, none for a picture that comes late; grass for a miss that lands where it can be seen.
- [ ] `Sparks(size = 0.1)`. Straw for a hit, more for a better ring; gold for a ten; grass for a miss.

### 5. The light

`src/games/archery/render/light.ts` (new), `range.ts`, `src/core/render/complex.ts`, `src/core/render/scene.ts`, `target.ts`

- [ ] Tests: each distance has its own light; the lanterns are there only at night; the number of lights stays the same; the face has no tone mapping in any of them.
- [ ] `addView` returns `{ dome, towers, water }`, so that a scene can paint them again.
- [ ] An `OwnScene` may give another `sky` later: the renderer follows it.

### 6. Grass and flags

`src/games/archery/render/grass.ts`, `flags.ts` (new), `range.ts`

- [ ] Tests: flags hang without wind and stand out to the side it blows to; no tuft or pole in the way of any target.
- [ ] Grass is one draw call, bent in the shader. Flags are two, bent on the processor.

### 7. Look at it

- [ ] All tests, `tsc`; the real page at all four targets by keyboard, each light, a hit, a ten, a miss; frame rate and draw calls at 1080p.
