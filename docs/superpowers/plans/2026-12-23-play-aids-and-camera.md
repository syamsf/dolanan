# Play Aids and Camera Implementation Plan (Sunny club, step 1 of 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On today's look, show human players when to swing, where the ball will land and when a
badminton smash is coming, and keep the solo player on screen.

**Architecture:** Each match exposes facts it already knows (next contact, landing, planned smash) on
`GameView`. A pure function in `src/core/aids.ts` turns them into what to show for the human players.
`src/core/render/aids.ts` draws that. Solo cameras become functions of the player's position.

**Tech Stack:** TypeScript strict, three 0.187, Vitest. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-23-sunny-club-look-design.md`

**Later steps** (new look; effects and scoreboard; balance) get their own plans after the user's playtest.

## Global Constraints

- `src/core` never imports a game; games never import each other.
- The simulation's behaviour doesn't change: the same seed gives the same match as before.
- No change to timing windows, scoring, the phone app or the protocol.
- Scenes and meshes build in Node with no `document`.
- Aids show only in a live match, for human players: not in demo mode, behind the lobby, in
  calibration, or while the match is paused.
- Ring: up to 1.0 s before contact; steady shrink; meets the inner ring at 0; white, yellow within
  0.15 s, green within the game's perfect window; gone when the swing is made or 0.1 s after contact.
- Warning: badminton only, at most 0.55 s before the AI's swing.
- Commit messages carry no Claude attribution. Commit only when the user asks.

## Review Focus

1. A swing made early must remove the ring at once, not leave it closing on a spent ball. (Tasks 1, 2)
2. A ball that hits the net and drops on the hitter's side must not show a landing spot. (Tasks 1, 2)
3. An AI that takes over a disconnected player's slot must not get aids. (Task 3)
4. A player reset for the next serve must stay on screen while the camera catches up. (Task 5)
5. Swapping games in the lobby must free nothing the aids still use. (Task 4)

---

### Task 1: Badminton facts on the view

**Files:** Modify `src/core/game.ts`, `src/games/badminton/match.ts`. Test `tests/games/badminton/match.test.ts`.

**Interfaces — produces**, in `src/core/game.ts`:

```ts
/** The next hit: who, how long until the ideal moment (negative once past), and where. */
export interface ContactView { slot: number; inSec: number; pos: Vec3; perfectSec: number; swung: boolean }
// on GameView:
contact: ContactView | null;
/** Where the shot in flight comes down on the other side; null if it won't get there. */
landing: { team: 0 | 1; pos: Vec3 } | null;
/** An AI is about to smash. */
threat: { slot: number; inSec: number } | null;
```

- [x] Failing tests:
  - a human who swings when `contact.inSec` reaches 0 gets `quality: 'perfect'`, on serve returns and rally shots, over several seeds;
  - `contact.swung` is true right after an early in-window swing;
  - `landing.pos` equals the `floor` event's position within 1 cm when nobody returns the shot;
  - a shot into the net gives `landing: null`;
  - every AI `SMASH!`-type hit had `threat` for that slot on the step before, and `threat` is null whenever no smash is planned.
- [x] Run `npx vitest run tests/games/badminton`; expect the new tests to fail.
- [x] Implement: the latch stores the contact position; the landing is simulated once in `startFlight`; `view` fills the three fields.
- [x] Rerun; expect a pass.

### Task 2: Tennis facts on the view

**Files:** Modify `src/games/tennis/match.ts`, `src/games/tennis/shot.ts` (export `SERVE`), `src/games/tennis/index.ts`. Test `tests/games/tennis/adapter.test.ts`.

**Interfaces — consumes** Task 1's types. `threat` is always null.

- [x] Failing tests through `tennisMatch`:
  - a swing at `contact.inSec` 0 is `NICE!` in a rally;
  - during a human's toss `contact` is the server's, closes at the apex with `perfectSec` 0.08, and a swing there is `POWER SERVE`;
  - `landing.pos` equals the first `bounce` within 1 cm, and `landing` is null after that bounce;
  - `threat` is null throughout an AI match.
- [x] Run `npx vitest run tests/games/tennis`; expect failures. Implement. Rerun; expect a pass.
- [x] Check that seeded AI matches in both games give the same events as commit `b2560e0`.

### Task 3: What to show

**Files:** Create `src/core/aids.ts`, `tests/core/aids.test.ts`.

**Interfaces — produces:**

```ts
export interface Aids {
  /** `scale` is the outer ring's size relative to the inner one: 1 at the ideal moment. */
  ring: { pos: Vec3; scale: number; tone: 'far' | 'near' | 'now' } | null;
  landing: Vec3 | null;
  warn: number | null; // slot
}
export function aidsFor(view: GameView, isHuman: (slot: number) => boolean): Aids;
```

- [x] Failing tests for every rule in Global Constraints, plus: no ring, landing or warning when no human is involved; nothing while `view.paused`.
- [x] Implement; expect `npx vitest run tests/core/aids.test.ts` to pass.

### Task 4: Draw the aids

**Files:** Create `src/core/render/aids.ts`, `tests/core/render-aids.test.ts`. Modify `src/core/render/scene.ts`, `src/host/main.ts`.

**Interfaces — produces:** `class AidsMesh { readonly group: Group; update(aids: Aids | null, players: CorePlayerView[], camera: Object3D, dt: number): void }`; `GameRenderer.render(view, dt, aids: Aids | null)`.

- [x] Failing test: builds in Node; `update(null)` hides everything; a ring at scale 1 has equal radii; the warning sits above its player.
- [x] Implement with plain geometry (no canvas), rings drawn over everything and facing the camera.
- [x] `main.ts` passes `aidsFor(...)` only while `live`, `screen === 'match'` and not `DEMO`.

### Task 5: Solo cameras follow the player

**Files:** Modify `src/core/game.ts` (`cameras.solo: (me: Vec3) => CameraPose`), `src/core/render/scene.ts`, both games' `render/scene.ts`. Create `src/core/follow.ts` and `tests/games/tennis/scene.test.ts`. Update `tests/games/badminton/scene.test.ts`.

**Interfaces — produces:** `easePose(from: CameraPose, to: CameraPose, dt: number): CameraPose` in `src/core/follow.ts`, used by the renderer.

- [x] Failing tests: over seeded solo matches at 60 fps and 16:9, with the eased camera, the player's feet and head are on screen in every frame, for both games.
- [x] Implement. Tennis: position `(0.45x, 4.7, max(20.4, z + 9))`, look `(0.25x, 0.2, 0.5 + 1.2·max(0, z − 11.4))`, fov 38, where `z` is the deeper of the player and their next contact (`soloFocus`). The first numbers, following the player alone, lost the feet in 16% of frames and the ring in 20% with a human-like player.

### Task 6: Check it in the browser

- [x] Add the aids to `README.md`.
- [x] `npm test`, `npm run typecheck` and `npm run build` pass.
- [x] In a real browser with a keyboard player: both games show the ring, landing spot and (badminton) warning, with no console errors. Demo mode shows none.
