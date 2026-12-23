# Effects, Scoreboard and Sound Implementation Plan (step 3 of Sunny club)

> **For agentic workers:** execute inline, in the main session (superpowers:executing-plans).

**Goal:** Hits feel like hits, the score reads like a TV broadcast, and the menus match the new look.

**Architecture:** Each game says which hits were hard, where the ball is, and the score per team. Core does the rest: `Effects` (trail, starburst, sparks) and `Shake` in the renderer, `Callouts` (rally count and point messages) as plain logic, and the `Hud`. The font ships in `public/fonts` and is loaded before the first scene, because the boards and shirt numbers are drawn with it.

**Tech Stack:** TypeScript, three.js 0.187, Web Audio, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-23-sunny-club-look-design.md`. Values come from the mockup, `.superpowers/sdd/2026-12-23-sunny-club/` (`main.ts`, `page.html`).

## Global Constraints

- `src/core` never imports a game; games never import each other. No new dependencies.
- No change to swing detection, timing, scoring, AI, the phone app or the phone protocol.
- Seeded AI matches play out as before (new event fields left out of the comparison).
- Everything still builds in Node with no `document`. At 1080p: at most 8 ms a frame (median), 450 draw calls.
- Nothing is fetched from the internet at run time. The font's licence file ships next to it, also in a build.
- Reduced motion: no camera shake, no moving callouts.
- Not in this step: badminton balance (step 4), hot streak, a delay setting.

## Review Focus

1. A swing that arrives late from the phone moves the shuttle ahead: the trail must start at the racket, not jump. (Task 2)
2. A faulted or let serve starts the rally count over; the count must not leak into the next point. (Task 3)
3. A long player name must not stretch the scoreboard across the court. (Task 4)
4. Leaving a match mid-effect must not leave a trail or a shaking camera behind the lobby. (Task 2)
5. A missing or slow font file must delay the game by at most 1.5 s, then play with the fallback. (Task 5)

---

### Task 1: What the games report

**Files:** Modify `src/core/game.ts`, `src/games/tennis/{match,index}.ts`, `src/games/tennis/scoring.ts`, `src/games/badminton/match.ts`. Tests: both games' adapter/match/scoring tests, plus the `GameView` literals in `tests/core`.

**Interfaces (produces):**
```ts
// GameEvent 'hit' gains:  hard: boolean; pos: Vec3   (where the ball left the racket)
// GameView gains:         ball: Vec3 | null          (the ball or shuttle, while it is on court)
export interface HudScore { games: [number, number] | null; points: [string, string]; serving: 0 | 1 }
// GameView.hudScore: HudScore
// tennis/match.ts 'hit' event gains: speed: number   (m/s off the racket)
// tennis/scoring.ts: export function teamPoints(s: Score): [string, string]   // '0' '15' '30' '40' 'AD'
```

- [ ] Tests: tennis `hard` is true for a POWER SERVE and for rally hits at 30 m/s or more, false for the rest; badminton `hard` equals "the shot was a smash"; `pos` is where the shuttle or ball was; `teamPoints` at 0-0, 15-40, deuce (`40`,`40`) and advantage (`AD`,`40`); badminton `hudScore.games` is null and `serving` follows the rally winner.
- [ ] Implement. Remove the `powerServe` fx event and `BallMesh.powerServe` (Task 2 replaces them).

### Task 2: Trail, starburst, sparks and shake

**Files:** Create `src/core/render/effects.ts`, `src/core/shake.ts`, `src/core/motion.ts`. Modify `src/core/render/scene.ts`, `src/core/demo/view.ts` (shared `reducedMotion`), both `render/scene.ts` (`trail` colour). Tests: `tests/core/render-effects.test.ts`, `tests/core/shake.test.ts`.

**Interfaces (produces):**
```ts
export const reducedMotion: () => boolean;                       // motion.ts
export class Shake { hit(): void; stop(): void; step(dt: number): { x: number; y: number } }
export class Effects {
  readonly group: Group;
  setTrail(color: string): void;
  onEvent(e: GameEvent): void;
  update(ball: Vec3 | null, eye: Vector3, dt: number): void;
  clear(): void;
}
// GameScene gains: readonly trail: string    tennis '#f2ff9a', badminton '#ffffff'
```
Trail: starts at the hit's `pos`, points live 0.42 s, half-width 0.07 m (hard 0.13), peak opacity 0.5 (hard 0.9); hard runs `#ff5a1f` to `#ffd23f`. It stops growing at a point, fault or let. By age, not frame count, so it is the same length at any frame rate. Starburst and sparks (20, `#ffb02e`, 0.45 s, gravity 9) only on hard hits. Shake: at most 9 cm, gone in about 0.3 s.

- [ ] Tests: no trail before a hit; it starts at the hit's position; same length at 30 and 144 fps; it fades out after the point; only hard hits show the starburst and sparks; all of it is gone after `clear()`; shake returns to exactly 0 within 0.35 s and never passes 9 cm; two hits in a row don't add up past 9 cm.
- [ ] Implement. The renderer adds the shake after easing, so it never feeds back into the camera's position. `setCamera` and `setGame` clear everything.

### Task 3: Rally count and callouts

**Files:** Create `src/core/callouts.ts`, `tests/core/callouts.test.ts`. Modify `src/core/helpers.ts` (`teamNames`), `tests/core/helpers.test.ts`.

**Interfaces (produces):**
```ts
export const LONG_RALLY = 8;
export class Callouts {
  readonly rally: number;                                        // hits since the serve
  take(events: GameEvent[], atServe: boolean, solo: boolean): string | null;  // the message to show, if any
}
export function teamNames(lobby: Lobby): [string, string];
```

- [ ] Tests: "Your point!" / "Rival scores" / "Point, Team B"; 8 hits give "8-shot rally!" and 7 don't; a toast in the same batch wins in either order; the count restarts after a fault; names in solo, versus and doubles.
- [ ] Implement.

### Task 4: Scoreboard and callouts on screen

**Files:** Modify `src/core/ui.ts` (`Hud.setScore(names, score)`, `Hud.setRally(n)`), `src/host/main.ts`, `src/host/style.css`.

- [ ] Scoreboard top left: colour, name, serving dot, games (tennis), points; then "Rally N" from 2 (its line keeps its height); then the latency chips. Names cut with an ellipsis at 9em. Sizes scale with the window's width.
- [ ] `SMASH!` and other perfect hard hits get the big orange label; the rest keep theirs.

### Task 5: Font and menu colours

**Files:** Create `public/fonts/` (Barlow Condensed 600, 700, 800, 900 `woff2` and `OFL.txt`), `src/host/font.ts` (`loadFont(): Promise<void>`). Modify `src/host/style.css`, `src/host/main.ts`, `src/core/demo/view.ts` colours.

- [ ] Cream panels with navy text, yellow for the chosen option, orange for the main button. Same layout and wording. Text at 4.5:1 contrast or better.
- [ ] `loadFont` resolves when the faces are ready, on any error, or after 1.5 s; the first scene is created after it.

### Task 6: Sound

**Files:** Modify `src/core/audio.ts`, `src/host/main.ts`. Test: `tests/core/audio.test.ts`.

**Interfaces (produces):** `Sfx.hit(q, hard)`, `Sfx.setRally(n)`, `export function crowdGain(rally: number): number` (0.035 at rest, rising from the third hit to 0.09 at 12).

- [ ] Tests: `crowdGain` at 0, 2, 12 and 40.
- [ ] Implement.

### Task 7: Check it all

- [ ] Full tests, typecheck, build (the font and its licence are in `dist`), seeded matches against the baseline.
- [ ] In Chrome at 1080p: both games in solo, versus and doubles; title, lobby, results and calibration; a hard hit; no console errors; no outside requests; frame time and draw calls in budget; memory flat over game swaps; with reduced motion the camera doesn't shake; a small window still fits the lobby.
- [ ] An independent review of the diff.
