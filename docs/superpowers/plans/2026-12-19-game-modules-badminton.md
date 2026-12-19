# Game Modules and Badminton Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the host into a game-module structure (core plus `src/games/<id>/`), move tennis into it with no change in play, add badminton as the second game, and teach the phone app the swing-height reading, the swing-to-serve prompt and aim-signal logging.

**Architecture:**
- `src/core` holds everything game-neutral: lobby, session, takeover, clocks, net, HUD, audio, and the Three.js renderer shell.
- Each game implements the `Game` interface in `src/core/game.ts` and is listed in `src/games/index.ts`.
- The phone stays one generic controller that sends raw swing facts; each game turns them into its own shots.
- Protocol bumps to v3.

**Tech Stack:**
- Host: TypeScript 7 (strict, `.ts` imports), Vite 8, Three.js 0.187, Vitest 5, Node 24.
- Phone: Android Kotlin, kotlinx.serialization, JUnit.

**Spec:** `docs/superpowers/specs/2026-12-19-game-modules-badminton-design.md`

## Global Constraints

**Commands:**
- `npm test`, `npm run typecheck` and `npm run build` stay green after every task.
- Android: `cd android && JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ./gradlew test lint` stays green after every Android task.
- A filtered Android run is `./gradlew :app:testDebugUnitTest --tests '<pattern>'`. Plain `./gradlew test --tests` fails.

**Architecture rules:**
- Nothing under `src/core` imports from `src/games`. Only `src/games/index.ts` and `src/host/main.ts` import games.
- Tennis behaviour must not change. Tennis sim tests (today's `tests/sim/*` apart from `clock.test.ts`) move to `tests/games/tennis/` and pass **unmodified apart from import paths**.
- Core tests (session, takeover, lobby, helpers) may change in substance only where they touch the new interface, and must keep checking the same behaviour.
- The sim stays host-authoritative and deterministic for a given seed, with a fixed physics step (reuse `PHYS.dt` from tennis `ball.ts` for badminton's step: 1/240 s).

**Protocol v3:**
- `PROTOCOL_VERSION = 3` on the host (`src/shared/protocol.ts`) and on Android (`protocol/Protocol.kt`).
- Swing gets an optional `tip` in degrees within [−90, 90]. It's lenient: a bad `tip` is dropped and the swing kept.
- `state.prompt` is `null | 'serve' | 'serveSwing'`.

**Badminton numbers (metres, net along z = 0, team 0 at z > 0):**
- Court:
  - Half length 6.70.
  - Half width: doubles 3.05, singles 2.59.
  - Short service line 1.98 from the net.
  - Long service line: doubles 5.94 from the net; singles uses the back line.
  - Net 1.524 at the centre, 1.55 at the posts.
  - Lines count as in.
- Shuttle:
  - `a = −g·ŷ − k·|v|·v`, with `g = 9.81`, terminal speed `vₜ = 6.8`, `k = g / vₜ²`.
  - No bounce. The rally ends on the first floor contact.
- Shot from `tip` and power:
  - `tip ≥ +35`: smash if power ≥ 0.6, else clear.
  - `−20 ≤ tip < +35`: drive.
  - `tip < −20`: lift if power ≥ 0.5, else drop.
  - No `tip`: contact height > 2.2 reads overhead, < 1.0 underhand, otherwise waist.
  - An overhead hard swing below 2.0 m contact plays a clear.
- Launch speed caps: smash 45, drive 30, clear/lift 28, drop 12 m/s.
- Timing:
  - Window ±0.25 s, perfect ±0.06 s, good ±0.15 s.
  - Direction comes from timing as in tennis: early goes cross-court, late goes down the line.
  - Fore/back is ignored.
- Scoring:
  - Rally point to 11, 15 or 21 (default 21), win by 2.
  - Caps: 11→15, 15→21, 21→30.
  - The rally winner serves next.
- Serving:
  - Right court when the serving side's score is even, left when odd.
  - Doubles partners swap only when their side wins a point while serving.
  - No second serve.
  - Human serve power < 0.6 is short, ≥ 0.6 is long. Serve quality is always "good".
  - Stray-swing guard: swings made less than 0.3 s after the serve wait began are ignored.
  - Only the diagonal receiver may return a doubles serve.

**Phone and title:**
- The phone serve prompt text is "Swing to serve" for `serveSwing`. The `serve` toss wording is unchanged.
- The TV title is "Phone Games", tagline "Your phone is the racket. Up to four players on one big screen."

**Standing project rules:**
- No AI attribution or `Co-Authored-By` trailer in commits.
- Never print, cat or commit the keystore or `android/keystore.properties`.
- No home network name in any file.
- Everything stays original: no names, art or look from an existing game.

## Review Focus

1. **Switching the game in the lobby, then starting.** The match, the phones' serve prompt (`serve` vs `serveSwing`) and the length choices must follow the game picked last.
   - Test: Task 4 session test with a badminton-like stub game; Task 14 lobby test.
2. **A phone drops out and rejoins mid-rally in badminton.** It must take its slot back only at a serve boundary, as in tennis.
   - Test: Task 12 asserts `atServeBoundary` is true only in serve wait.
3. **A serve into the net or out of the service court.** The point goes to the receivers at once (no second serve) and the next serve comes from the correct court.
   - Test: Task 12.
4. **Long deuce runs in short games.** 14–14 in a game to 11 ends at 15; 20–20 in a game to 15 ends at 21.
   - Test: Task 10.
5. **An old v2 phone joins after the bump.** It must get the `outdated` error, not a half-working match.
   - Test: Task 3 relay test with `v: 2`.

---

## File map

```
src/core/            game.ts (new), rng.ts, vec.ts, clock.ts, types.ts        <- from src/sim
                     audio.ts, clocks.ts, helpers.ts, keyboard.ts, lobby.ts,
                     net.ts, session.ts, takeover.ts, ui.ts                   <- from src/host
src/core/render/     scene.ts, player.ts                                      <- from src/host/render
src/games/index.ts   GAMES (new)
src/games/tennis/    ai.ts ball.ts court.ts flight.ts match.ts players.ts
                     scoring.ts serve.ts shot.ts                              <- from src/sim
                     index.ts (new: `tennis: Game`, adapter)
src/games/tennis/render/  court.ts ball.ts (moved), racket.ts, scene.ts (new)
src/games/badminton/ court.ts shuttle.ts shots.ts scoring.ts players.ts ai.ts match.ts index.ts
src/games/badminton/render/ court.ts shuttle.ts racket.ts scene.ts
src/host/            main.ts, style.css (stay)
tests/core/          from tests/host plus clock.test.ts; boundary.test.ts (new)
tests/games/tennis/  from tests/sim (minus clock.test.ts); adapter.test.ts (new)
tests/games/badminton/  new
```

---

### Task 1: Move files into core and games/tennis (no logic change)

**Files:**
- Move with `git mv`, exactly as in the file map above.
  - Tests: `tests/sim/clock.test.ts` → `tests/core/clock.test.ts`; other `tests/sim/*` → `tests/games/tennis/`; `tests/host/*` → `tests/core/`.
- Modify: import paths only, in every moved file, `src/host/main.ts`, `server/*.ts` if they import moved files, and `index.html` only if it references a moved path.

**Interfaces:**
- Produces: the layout every later task uses. Core files may still import tennis files after this task; Tasks 2 to 5 remove that.

- [ ] **Step 1: Move the files** with `git mv`, so history follows them.
- [ ] **Step 2: Fix the import paths.** Use `grep -rn "sim/\|host/" src tests server` to find them. Change nothing but paths.
- [ ] **Step 3: Verify.** Run `npm run typecheck && npm test && npm run build`. Expected: typecheck clean, 196 tests pass, build succeeds.
- [ ] **Step 4: Check that the moved tennis tests are unmodified apart from imports.** Run `git diff -M --stat HEAD -- tests` and `git diff -M HEAD -- tests/games/tennis | grep '^[-+]' | grep -v "^[-+]import\|^[-+][-+]"`. Expected: no output from the second command, except multi-line import continuation lines (`} from '...'`).
- [ ] **Step 5: Commit.**

```bash
git add -A src tests server index.html
git commit -m "refactor: move shared code to src/core and tennis to src/games/tennis"
```

---

### Task 2: Game interface and the tennis adapter

**Files:**
- Create: `src/core/game.ts`, `src/games/tennis/index.ts`.
- Modify: `src/core/helpers.ts`. Move `timingText` out to `src/games/tennis/index.ts`; keep its test by moving that test case to the adapter test.
- Test: `tests/games/tennis/adapter.test.ts`.

**Interfaces:**
- Produces, in `src/core/game.ts`, all exported:

```ts
export type Quality = 'perfect' | 'good' | 'weak';
export type Difficulty = 'easy' | 'normal' | 'hard';   // re-export from ./types.ts
export const TEAM_NAME = ['Team A', 'Team B'] as const; // moved here from session.ts; session re-exports it
export interface CameraPose { pos: Vec3; look: Vec3; fov: number }
export interface GameConfig { mode: 'singles' | 'doubles'; length: number; controllers: Record<number, 'human' | 'ai'>; difficulty: Difficulty; seed: number }
export type PlayerInput =
  | { kind: 'swing'; ageSec: number; arrivedMs?: number; power: number; side: 'fore' | 'back' | 'auto'; shot?: string; aim?: number; tip?: number }
  | { kind: 'serveReady'; ageSec?: number; arrivedMs?: number };
export interface CorePlayerView { slot: number; team: 0 | 1; pos: Vec3; swinging: number; owner: boolean }
export interface GameView {
  phase: string;
  serveWaitSlot: number | null;   // slot asked to serve now, else null
  atServeBoundary: boolean;       // safe moment for a rejoining human to take a slot back
  paused: boolean;
  players: CorePlayerView[];
  scoreLabel: string;             // phone score line
  hudScore: [string, string];     // the HUD's two score boxes
  resultLabel: string;            // results screen score
  winner: 0 | 1 | null;
  scene: unknown;                 // the game's own view, for its GameScene
}
export type GameEvent =
  | { type: 'hit'; slot: number; quality: Quality; label: string }
  | { type: 'swingMissed'; slot: number; why: 'early' | 'late' | 'lag' }
  | { type: 'toast'; text: string }
  | { type: 'point'; team: 0 | 1 }
  | { type: 'match'; team: 0 | 1 }
  | { type: 'fx'; name: string; pos?: Vec3; data?: unknown };
export interface GameMatch { readonly view: GameView; input(slot: number, i: PlayerInput): void; step(dt: number, nowMs?: number): GameEvent[]; setPaused(p: boolean): void; setController(slot: number, c: 'human' | 'ai'): void }
export type SoundCue = 'bounce' | 'net';
export interface GameScene { readonly root: Object3D; racket(): Object3D; cameras: { solo: CameraPose; broadcast: CameraPose }; update(view: unknown, dt: number): void; onEvent(e: GameEvent): void; sound(e: GameEvent): SoundCue | null }
export interface Game { id: string; name: string; lengths: { value: number; label: string }[]; defaultLength: number; lengthTitle?: string; serve: 'toss' | 'swing'; createMatch(cfg: GameConfig): GameMatch; createScene(): GameScene }
/** A game without its scene: what the session needs (and what exists before a game's scene is written). */
export type GameRules = Omit<Game, 'createScene'>;
```

- Ruling (refines the spec):
  - The core plays the hit sound for `hit` (by quality) and the cheer for `point` itself.
  - `GameScene.sound` maps only `fx` events, to `'bounce' | 'net'`.
  - The spec allows refinement as long as the core stays game-neutral.
- Produces, in `src/games/tennis/index.ts`:
  - `export function tennisMatch(cfg: GameConfig): GameMatch`, wrapping tennis `Match` (tennis `MatchConfig.gamesToWin = cfg.length`).
  - `export function timingText(q, timing): string`, unchanged.
  - `tennis` is completed in Task 5 (it needs `createScene`). Until then export `tennisRules: GameRules = { id: 'tennis', name: 'Tennis', lengths: [{value:1,label:'1 game'},{value:2,label:'3 games'},{value:3,label:'5 games'}], defaultLength: 2, lengthTitle: 'Games', serve: 'toss', createMatch: tennisMatch }`.
- Event mapping in the adapter:

| Tennis event | GameEvent |
|---|---|
| `hit` | `hit` with label `'POWER SERVE'` when serve and perfect, else `timingText(quality, timing)`; a power serve also emits `{type:'fx', name:'powerServe'}` |
| `swingMissed` | the same event |
| `bounce` | `fx` `'bounce'` with `pos` and `data: { inside }` |
| `net` | `fx` `'net'` |
| `fault` | `toast` `'Fault'` / `'Double fault'` |
| `let` | `toast` `'Let'` |
| `game` | `toast` `` `Game ${TEAM_NAME[team]}` `` |
| `point` | `point` |
| `match` | `match` |

- View mapping:
  - `serveWaitSlot` = `phase === 'serveWait' ? serverSlot : null`.
  - `atServeBoundary` = `phase === 'serveWait'`.
  - `scoreLabel` = `` `${gamesLabel}  ${pointLabel}` ``.
  - `hudScore` = `[gamesLabel, pointLabel]`.
  - `resultLabel` = `gamesLabel`.
  - `winner` = `score.winner`.
  - `scene` = the full tennis `MatchView`.

- [ ] **Step 1: Write the failing tests** in `tests/games/tennis/adapter.test.ts`:

```ts
it('maps a human serve wait to serveWaitSlot and the toss style', () => {
  const m = tennisMatch({ mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 });
  expect(tennisRules.serve).toBe('toss');
  expect(m.view.serveWaitSlot).toBe(0);
  expect(m.view.atServeBoundary).toBe(true);
  expect(m.view.hudScore).toEqual([expect.any(String), expect.any(String)]);
});
it('an AI-only match emits labelled hits, bounce fx and finishes with a winner', () => {
  const m = tennisMatch({ mode: 'doubles', length: 1, controllers: {}, difficulty: 'hard', seed: 7 });
  const seen = new Set<string>(); let hitLabel = '';
  for (let i = 0; i < 240 * 600 && m.view.winner === null; i++) for (const e of m.step(1 / 240)) {
    seen.add(e.type === 'fx' ? `fx:${e.name}` : e.type);
    if (e.type === 'hit' && !hitLabel) hitLabel = e.label;
  }
  expect(seen).toContain('fx:bounce'); expect(seen).toContain('point'); expect(seen).toContain('match');
  expect(hitLabel.length).toBeGreaterThan(0);
  expect(m.view.winner).not.toBeNull();
});
```

  Move the existing `timingText` cases from `tests/core/helpers.test.ts` into this file.
- [ ] **Step 2: Run** `npx vitest run tests/games/tennis/adapter.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `src/core/game.ts` and the adapter in `src/games/tennis/index.ts`.
- [ ] **Step 4: Run** `npx vitest run tests/games/tennis && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(core): Game interface; tennis adapter"`

---

### Task 3: Protocol v3 on the host

**Files:**
- Modify: `src/shared/protocol.ts`, `protocol-fixtures/phone-to-server.json`, `protocol-fixtures/server-to-phone.json`.
- Test: `tests/shared/protocol.test.ts`, `tests/shared/fixtures.test.ts` (runs the fixtures), `tests/server/relay.test.ts`.

**Interfaces:**
- Produces:
  - `PROTOCOL_VERSION = 3`.
  - The `swing` PhoneMsg gains `tip?: number`.
  - `HostToPhone` state `prompt: 'serve' | 'serveSwing' | null`.
  - `parsePhoneMsg` keeps `tip` only when it's a finite number in [−90, 90].
  - `hostToPhone` accepts `'serveSwing'`.

- [ ] **Step 1: Update the fixtures.**
  - Every `"v": 2` becomes `"v": 3`, including the invalid `room AB1` raw string.
  - Add valid `swing tip up` (`"tip": 60`) and `swing tip down` (`"tip": -45.5`).
  - Add lenient `swing tip out of range` (`"tip": 95`, json without tip) and `swing tip not a number` (`"tip": "60"`).
  - Add a server-to-phone valid `state serveSwing` (copy of `state values` with `"prompt": "serveSwing"`) and an invalid state with `"prompt": "toss"`. Follow the file's existing invalid-entry shape.
- [ ] **Step 2: Add tests.**
  - In `tests/server/relay.test.ts`, a `join` with `v: 2` gets `{ type: 'error', reason: 'outdated', v: 3 }`. Mirror the existing outdated test if there is one, updating its numbers.
  - In `tests/shared/protocol.test.ts`, `parsePhoneMsg` keeps `tip: -90` and `tip: 90`, and drops `tip: 90.5`.
- [ ] **Step 3: Run** `npx vitest run tests/shared tests/server`. Expected: FAIL on the new cases.
- [ ] **Step 4: Implement** the protocol changes. Keep `shot` required on the wire.
- [ ] **Step 5: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 6: Commit.** `git commit -m "feat(protocol): v3 with swing tip and swing-to-serve prompt"`

The Android fixture test reads the same files, so `./gradlew test` fails from here until Task 6, the next Android task. This is expected; don't run the Android suite in Tasks 4 and 5.

---

### Task 4: Game-neutral session, takeover, lobby, helpers, keyboard and audio

**Files:**
- Modify: `src/core/session.ts`, `src/core/takeover.ts`, `src/core/lobby.ts`, `src/core/helpers.ts`, `src/core/keyboard.ts`, `src/core/audio.ts`, `src/core/ui.ts` (types only).
- Test: `tests/core/session.test.ts`, `tests/core/takeover.test.ts`, `tests/core/lobby.test.ts`, `tests/core/helpers.test.ts`.

**Interfaces:**
- Consumes: `GameRules`, `GameConfig`, `GameMatch`, `GameView`, `PlayerInput`, `Quality` and `TEAM_NAME` from Task 2.
- Produces:
  - `new MatchSession(game: GameRules, cfg: GameConfig, names: Record<number, string>)`. It needs only `serve` and `createMatch`.
  - `session.view: GameView`, `session.step(dt, nowMs): GameEvent[]`.
  - `phoneState(slot)`:
    - prompt `'serve'` when `game.serve === 'toss'`, `'serveSwing'` when `'swing'`;
    - only for `view.serveWaitSlot === slot` and a human slot, with nobody being waited for;
    - score `view.scoreLabel`;
    - results score `view.resultLabel`.
  - `Takeover.promote(atServeBoundary: boolean): number[]`.
  - `Lobby`: `gameId: string` (default `'tennis'`), `length: number` (default 2). It replaces `gamesToWin`. `setGame(id: string, defaultLength: number)` sets both.
  - `gameConfigFrom(lobby: Lobby, seed: number): GameConfig` replaces `matchConfigFrom`.
  - `keyboard.ts` and `audio.ts` import `PlayerInput` and `Quality` from `core/game.ts`.
- After this task, the only core file still importing `src/games` is `render/*` (fixed in Task 5).

- [ ] **Step 1: Update the tests.**
  - `session.test.ts` builds sessions with the `tennisRules` game from Task 2. Its existing checks stay, read through `GameView`: `scene.phase` for the tennis-phase assertions (cast to tennis `MatchView`), and `serveWaitSlot` for "asked to serve".
  - Add this test, with a stub game:

```ts
it('asks a swing-serve game for serveSwing', () => {
  const stub: GameRules = { ...tennisRules, id: 'stub', serve: 'swing' };
  const s = new MatchSession(stub, { mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 }, { 0: 'Ann' });
  expect(s.phoneState(0).prompt).toBe('serveSwing');
});
```

  - `takeover.test.ts`: `promote('serveWait')` becomes `promote(true)`, and `promote('rally')` becomes `promote(false)`.
  - `helpers.test.ts`: `gameConfigFrom` returns `{ mode: 'singles', length: 3, … }` where the old test expected `gamesToWin: 3`.
  - `lobby.test.ts`: `setGame('badminton', 21)` sets `gameId` and `length`, and keeps players, slots and mode.
- [ ] **Step 2: Run** `npx vitest run tests/core`. Expected: FAIL.
- [ ] **Step 3: Implement.** `src/host/main.ts` is adapted minimally so it compiles: `new MatchSession(tennisRules, gameConfigFrom(lobby, seed), names)`, and the HUD uses `view.hudScore`. Attract restart uses `view.winner !== null`, replacing `phase === 'matchOver'`. Events go through the `GameEvent` switch (hit label, toast, fx → renderer for `bounce`/`powerServe`, `sound`).
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "refactor(core): session, takeover and lobby run any Game"`

---

### Task 5: Renderer shell, tennis scene, game registry, boundary test

**Files:**
- Create:
  - `src/games/tennis/render/racket.ts`: the racket group from today's `player.ts`.
  - `src/games/tennis/render/scene.ts`: `createTennisScene(): GameScene`, with court, ball and today's camera poses.
  - `src/games/index.ts`.
  - `tests/core/boundary.test.ts`.
- Modify: `src/core/render/scene.ts`, `src/core/render/player.ts`, `src/games/tennis/index.ts`, `src/host/main.ts`.

**Interfaces:**
- Produces:
  - `export const tennis: Game = { ...tennisRules, createScene: createTennisScene }`.
  - `export const GAMES: readonly Game[] = [tennis]`. Badminton is appended in Task 13.
  - `GameRenderer`:
    - `setGame(scene: GameScene)`: swaps the root, rebuilds the player figures with `scene.racket()`, keeps the camera kind.
    - `setCamera(kind: 'solo' | 'broadcast')`, using the current scene's `cameras`.
    - `render(view: GameView, dt)`: player figures from `view.players`, then `scene.update(view.scene, dt)`.
    - `onEvent(e: GameEvent)`: forwards to the scene.
    - `worldToScreen` and `resize` are unchanged.
  - `PlayerMesh(team: 0 | 1, racket: Object3D)`, with `update(p: CorePlayerView, dt)`.

- [ ] **Step 1: Write the boundary test:**

```ts
it('core never imports games', () => {
  const files = readdirSync('src/core', { recursive: true }).filter((f) => String(f).endsWith('.ts'));
  for (const f of files) expect(readFileSync(join('src/core', String(f)), 'utf8')).not.toMatch(/from '[^']*games\//);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/core/boundary.test.ts`. Expected: FAIL (render files import tennis).
- [ ] **Step 3: Implement.** `main.ts` picks `GAMES[0]`, calls `renderer.setGame(game.createScene())` at start-up, and creates sessions with that game.
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run build`. Expected: PASS.
- [ ] **Step 5: Manual check.**
  - `npm run dev` → open the host page with `?demo`.
  - Expected: the tennis AI match looks and plays as before: court, ball, rackets, bounce marks, power-serve flash, sounds.
  - Stop the dev server you started.
- [ ] **Step 6: Commit.** `git commit -m "refactor(core): renderer shell takes the game's scene; game registry"`

---

### Task 6: Android: protocol v3, tip, swing-to-serve

**Files:**
- Modify: `protocol/Protocol.kt`, `motion/SwingDetector.kt`, `motion/MotionPipeline.kt`, `AppViewModel.kt`, `ui/MatchScreen.kt` (all under `android/app/src/main/java/dev/phonetennis/controller/`).
- Test: `protocol/ProtocolFixturesTest.kt`, `motion/SwingDetectorTest.kt`, `motion/MotionPipelineTest.kt`.

**Interfaces:**
- Produces:
  - `const val PROTOCOL_VERSION = 3`.
  - `PhoneMsg.Swing(t, power, side, shot, aim: Double? = null, tip: Double? = null)`. The validator accepts `tip == null || tip in -90.0..90.0`.
  - `ToPhone.State.prompt` valid values are `null`, `"serve"` and `"serveSwing"`.
  - `DetectedSwing.tipDeg: Double?` = `asin(clamp(contact.rotate(Vec3(0,1,0)).z, −1, 1))` in degrees, null without `contact`.
  - `MotionPipeline.push(s: MotionSample, prompt: String?): List<PhoneMsg>`. The toss detector runs only for `prompt == "serve"`. Swings always pass through. `tip` is sent, clamped to [−90, 90].
  - The callers in `AppViewModel` pass the state's prompt. The toss re-arm in `PromptTracker` keeps using the boolean `prompt == "serve"`.
  - `MatchScreen` shows "Swing to serve" for `"serveSwing"`.

- [ ] **Step 1: Write the failing tests.**
  - **Fixtures:** they already contain the v3 cases from Task 3. Today they fail for the version, `tip` and `serveSwing`.
  - **`SwingDetectorTest.tipFollowsThePhoneTop`:** feed a swing whose rotation seed is each of these poses, and assert `tipDeg` within ±3°:
    - top up: the phone rotated so device +Y points to world +Z, giving 90;
    - top level: giving 0;
    - top down at 45°: giving −45.

    Build the poses with `Quat.axisAngle` and the existing fixture helpers.
  - **`MotionPipelineTest.serveSwingPromptNeverTosses`:** push a toss-shaped flick followed by a swing with `prompt = "serveSwing"`. Expect no `ServeReady` and one `Swing`. With `prompt = "serve"`, the same input still gives `ServeReady` first.
- [ ] **Step 2: Run** `cd android && JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ./gradlew :app:testDebugUnitTest --tests '*ProtocolFixtures*' --tests '*SwingDetector*' --tests '*MotionPipeline*'`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ./gradlew test lint`. Expected: BUILD SUCCESSFUL.
- [ ] **Step 5: Commit.** `git commit -m "feat(android): protocol v3: swing tip and swing-to-serve"`

---

### Task 7: Android: aim-signal logging (log only)

**Files:**
- Modify: `motion/SwingDetector.kt`, `motion/Aim.kt`, `motion/MotionPipeline.kt`.
- Test: `motion/AimTest.kt`, `motion/MotionPipelineTest.kt`.

**Interfaces:**
- Consumes: the contact window, the orientation track, and the `onDebug` logger.
- Produces:
  - `DetectedSwing.travel: Vec3?`: world-frame `ω_world × tip_world`, where `ω_world = q.rotate(ω_device)` (ω in rad/s) and `tip_world = q.rotate(Vec3(0,1,0))`. Both are averaged over the samples within ±`CONTACT_WINDOW_MS` of the peak. Null without orientation.
  - `AimTracker.relHeading(v: Vec3): Double?`: `wrapDeg(headingDeg(v) − forward)` when anchored and the horizontal length of `v / |v|` ≥ `AimConfig.LOG_MIN_HORIZONTAL` (0.3), else null.
  - `AimTracker.faceHeadingRaw(q: Quat): Double?`: like `faceYaw` (the ±Z face pointing more forward) but without the ±75° and 0.5 limits. Only the 0.3 horizontal floor applies.
- Ruling (refines the spec):
  - The swing detector ends a swing when rotation falls below 0.6 × peak, right after contact, and the swing message must not wait.
  - So `follow` is measured by a post-swing tracker in `MotionPipeline`. It is seeded with the swing's last tracked orientation and integrates the gyro over the next samples.
  - It stops at the first sample below 100 dps, or 300 ms after the peak, whichever comes first.
  - It logs a second line: `follow follow=<deg|none> tipEnd=<deg|none>`.
  - A new swing starting before it ends drops it, logging `follow follow=none tipEnd=none`.
- The swing debug line gains ` faceAt=<deg|none> travel=<deg|none> tip=<deg|none>`, formatted with one decimal like the existing fields.

- [ ] **Step 1: Write the failing tests.**
  - `AimTest.relHeadingRightAndLeft`: with forward 0, `relHeading(Vec3(1.0, 1.0, 0.0))` ≈ 45, and `relHeading(Vec3(-1.0, 1.0, 0.0))` ≈ −45. `relHeading(Vec3(0.1, 0.1, 1.0))` is null.
  - `MotionPipelineTest.logsTravelAndFollowForLeftAndRightSwings`: feed two synthetic forehands rotating about world Z in opposite directions, after anchoring forward. Capture `onDebug` lines. Expect the `travel` values to have opposite signs, and a `follow` line after each swing whose value has the same sign as that swing's turn.
- [ ] **Step 2: Run** `./gradlew :app:testDebugUnitTest --tests '*AimTest*' --tests '*MotionPipeline*'` (with `JAVA_HOME` set). Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `./gradlew test lint`. Expected: BUILD SUCCESSFUL.
- [ ] **Step 5: Commit.** `git commit -m "feat(android): log candidate aim signals per swing"`

---

### Task 8: Badminton court and shuttle flight

**Files:**
- Create: `src/games/badminton/court.ts`, `src/games/badminton/shuttle.ts`.
- Test: `tests/games/badminton/court.test.ts`, `tests/games/badminton/shuttle.test.ts`.

**Interfaces:**
- Produces:
  - `BCOURT = { halfLength: 6.7, doublesHalfWidth: 3.05, singlesHalfWidth: 2.59, shortService: 1.98, doublesLongService: 5.94, netCenter: 1.524, netPost: 1.55 } as const`.
  - `netHeightAt(x)`: linear from the centre to the posts at the doubles width.
  - `isInCourt(p, receivingTeam, mode)`.
  - `type ServeCourt = 'right' | 'left'`.
  - `courtSign(team, court)`: +1 or −1 world-x sign of that team's court. Team 0's right is +x, as in tennis `serverX`.
  - `isInServiceCourt(p, receivingTeam, court: ServeCourt, mode)`: `court` is the receiver's court, which is diagonal to the server's, so it's the same name. The x sign comes from `courtSign(receivingTeam, court)`. Depth runs from `shortService` to the long service line for the mode; the side edge is the mode's half width; the centre line counts as in.
  - `interface Shuttle { pos: Vec3; vel: Vec3 }`.
  - `SHUTTLE = { g: 9.81, vt: 6.8, k: 9.81 / 6.8 ** 2, dt: PHYS.dt, tape: 0.04 }`.
  - `type ShuttleEvent = { type: 'net' } | { type: 'netCord' } | { type: 'floor'; pos: Vec3 }`.
  - `stepShuttle(s, dt): ShuttleEvent[]`: semi-implicit Euler.
    - Crossing z = 0 below `netHeightAt(x) − tape`: event `net`; `vel.z *= −0.1`, `vel.x *= 0.3`, `vel.y = min(vel.y, 0)`; it falls on the hitter's side.
    - Crossing within `tape` below the top: event `netCord`; it continues with `vel` scaled by 0.4.
    - `y ≤ 0`: event `floor`, y clamped to 0, and the shuttle stops.
  - `simulateShuttle(s, maxT, cb: (s, t, ev) => void | boolean)`: returning `true` from `cb` stops it early.

- [ ] **Step 1: Write the failing tests.**
  - **Court:**
    - `isInServiceCourt(v3(1.0, 0, -3.0), 1, 'right', 'singles')` is true when `courtSign(1, 'right') === 1`. Assert via `courtSign` so the test doesn't hard-code a sign.
    - (0, 0, −1.5) is short (false).
    - Doubles (x, 0, −6.2) is past the long service line (false); singles (x, 0, −6.2) is true.
    - `netHeightAt(0) = 1.524`, `netHeightAt(3.05) = 1.55`.
  - **Shuttle:**
    - Dropped from 10 m at rest, after 3 s `|vel.y|` is within 0.1 of 6.8.
    - Launched at 40 m/s, 15° up from (0, 2.5, 6.0) toward −z: its speed falls below 15 m/s within 0.5 s.
    - The descent angle at the floor is steeper than the launch angle.
    - Launched low into the net (from z = 2 at y = 1.0 toward −z, flat at 10 m/s): emits `net`, and the floor contact has z > 0.
    - A shuttle crossing at the net height minus 0.02 emits `netCord` and lands at z < 0.
- [ ] **Step 2: Run** `npx vitest run tests/games/badminton`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(badminton): court and shuttle flight"`

---

### Task 9: Badminton shots: choice, target and launch

**Files:**
- Create: `src/games/badminton/shots.ts`.
- Test: `tests/games/badminton/shots.test.ts`.

**Interfaces:**
- Consumes: `Shuttle`, `simulateShuttle`, `BCOURT` and `netHeightAt` from Task 8; `Rng` and `gaussian` from `src/core/rng.ts`.
- Produces:
  - `type BShot = 'smash' | 'clear' | 'drive' | 'lift' | 'drop' | 'serveShort' | 'serveLong'`.
  - `TIP = { over: 35, under: -20 }`, `POWER = { smash: 0.6, lift: 0.5, serveLong: 0.6 }`, `HEIGHT = { overhead: 2.2, underhand: 1.0, smashMin: 2.0 }`, `CAP = { smash: 45, drive: 30, clear: 28, lift: 28, drop: 12, serveShort: 12, serveLong: 28 }`, `BHIT = { window: 0.25, perfect: 0.06, good: 0.15 }`.
  - `pickShot(tip: number | undefined, power: number, contactY: number): BShot`: the table in Global Constraints.
  - `dirX(dt, hitX, team, halfWidth): number`: the tennis rule.
    - `s` = sign of `hitX`, or the team's forehand sign (team 0 +1, team 1 −1) when `|hitX| < 0.5`.
    - Returns `s · clamp(dt/0.15, −1, 1) · (halfWidth − 0.4)`.
  - Depth zones (distance from the net on the receiver's side): `ZONE = { smash: [3.0, 5.0], clear: [5.6, 6.4], drive: [3.5, 5.5], lift: [5.4, 6.4], drop: [0.6, 2.2], serveShort: [2.0, 2.6], serveLong: [5.0, 5.9] }`. Power interpolates within the zone. The singles `serveLong` far end is 6.4.
  - Quality from `|dt|`: perfect ≤ 0.06, good ≤ 0.15, weak ≤ 0.25, else null (a miss). Weak adds `gaussian·0.8` to x and `gaussian·0.6` to depth.
  - `resolveShot(input: { dt: number; power: number; tip?: number; hitPos: Vec3; team: 0 | 1; mode: 'singles' | 'doubles'; shot?: BShot }, rng): { quality; shot: BShot; target: Vec3; launch: Shuttle } | null`. A given `shot` (AI or serve) skips `pickShot`.
  - `solveShuttle(from: Vec3, target: Vec3, shot: BShot): Shuttle`. The method is the builder's choice (for example, a bisection on launch elevation and speed, using `simulateShuttle`). It must meet the tests below.

- [ ] **Step 1: Write the failing tests:**

```ts
it.each([
  [60, 0.8, 2.5, 'smash'], [60, 0.3, 2.5, 'clear'], [60, 0.8, 1.5, 'clear'],
  [0, 0.9, 1.2, 'drive'], [-40, 0.7, 0.6, 'lift'], [-40, 0.2, 0.6, 'drop'],
  [undefined, 0.8, 2.5, 'smash'], [undefined, 0.4, 1.5, 'drive'], [undefined, 0.3, 0.5, 'drop'],
])('pickShot(%s, %s, %s) = %s', (tip, power, y, shot) => expect(pickShot(tip, power, y)).toBe(shot));
```

  For each shot type launched by `solveShuttle` from (0.5, h, 4.0) for team 0 toward its zone, where h is 2.6 for smash and clear, 1.2 for drive, 0.5 for lift and drop:
  - The landing point (from `simulateShuttle`) is within 0.35 m of the target.
  - The height when crossing z = 0 exceeds `netHeightAt(x) + 0.05`.
  - The launch speed is ≤ `CAP[shot]`.
  - A smash has `vel.y < 0` at launch.
  - A clear's apex is ≥ 5.0 m, a lift's ≥ 4.0 m, a drive's ≤ 2.6 m.
  - A drop lands with depth ≤ 2.2.

  Also:
  - `dirX(0.15, 2.0, 0, 3.05)` > 0 (late goes down the line on the hitter's side).
  - `dirX(-0.15, 2.0, 0, 3.05)` < 0.
  - `resolveShot` with `dt = 0.3` returns null.
- [ ] **Step 2: Run** `npx vitest run tests/games/badminton/shots.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it again. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(badminton): shot choice by swing height, targets and launch"`

---

### Task 10: Badminton scoring and serve courts

**Files:**
- Create: `src/games/badminton/scoring.ts`.
- Test: `tests/games/badminton/scoring.test.ts`.

**Interfaces:**
- Produces:

```ts
interface BScore {
  target: 11 | 15 | 21; cap: 15 | 21 | 30;
  points: [number, number]; servingTeam: 0 | 1;
  /** doubles: which slot of each team stands in its right court; singles: the team's only slot */
  rightSlot: [number, number];
  winner: 0 | 1 | null;
}
createBScore(target: 11 | 15 | 21, mode: 'singles' | 'doubles'): BScore   // team 0 serves first; rightSlot [0, 2]
rallyWon(s: BScore, team: 0 | 1): BScore   // pure; returns a new score
serveCourt(s: BScore): ServeCourt          // from the serving team's points: even 'right', odd 'left'
serverSlot(s: BScore, mode): number        // doubles: the serving team's slot standing in serveCourt(s); singles: 0 or 2
receiverSlot(s: BScore, mode): number      // the receiving team's slot in the diagonal court (same court name)
scoreLabel(s: BScore): string              // `${serving}\u2013${other}`, e.g. "14–12"
```

- Rules in `rallyWon`:
  - Add a point to `team`.
  - If `team` was serving, in doubles swap that team's right/left slots.
  - If `team` was receiving, it becomes the serving team with no swap.
  - Winner: `points[team] >= target && lead >= 2`, or `points[team] === cap`.

- [ ] **Step 1: Write the failing tests:**
  - **Rally scoring:** from a new score, `rallyWon(·, 1)` gives points [0, 1], `servingTeam` 1.
  - **Deuce and caps:**
    - In a game to 21, 20–20 → 21–20 has no winner; 22–20 wins.
    - 29–29 → 30–29 wins at the cap.
    - In a game to 11, 14–14 → 15–14 wins.
    - In a game to 15, 20–20 → 21–20 wins.
  - **Serve court:** the serving team on 0 → `'right'`, on 5 → `'left'`.
  - **Doubles rotation:**
    - Team 0 serving wins: its `rightSlot` swaps 0 ↔ 1, and `serverSlot` changes to the partner now in the court matching the new score.
    - Team 1 wins a rally on team 0's serve: team 1 serves from its own `rightSlot` setup, with no swap; the server is the player in `serveCourt`.
  - **Label:** `scoreLabel` puts the serving side first.
- [ ] **Step 2: Run** `npx vitest run tests/games/badminton/scoring.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it again. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(badminton): rally scoring and serve courts"`

---

### Task 11: Badminton players and AI

**Files:**
- Create: `src/games/badminton/players.ts`, `src/games/badminton/ai.ts`.
- Test: `tests/games/badminton/players.test.ts`, `tests/games/badminton/ai.test.ts`.

**Interfaces:**
- Consumes: Tasks 8 to 10.
- Produces:
  - `BMOVE = { speed: 6.0, reach: 1.2, minHeight: 0.1, maxHeight: 3.0 }`.
  - `interface BPlayer { slot: number; team: 0 | 1; pos: Vec3; target: Vec3 }`.
  - `createBPlayers(mode)`: slots [0, 2] for singles, [0, 1, 2, 3] for doubles.
  - `homePosition(p, mode, score)`:
    - singles: x 0, depth 3.5;
    - doubles: side by side, each at the centre of the half matching its court (from `rightSlot`), depth 3.5.
  - `servePositions(players, score, mode)`:
    - the server and receiver at the centre of their diagonal service courts (depth 2.4 for the receiver, 2.2 for the server);
    - doubles partners in their other half: the server's partner at depth 4.2, the receiver's at depth 2.4.
  - `predictContact(shuttle, p, noReceiverRule?)`: the earliest time the shuttle is on p's side within `[minHeight, maxHeight]` and reachable at `BMOVE.speed` (plus `reach`). Returns `{ time, pos }` or null.
  - `chooseOwner(players, shuttle, mode, forcedSlot?: number)`:
    - singles: the receiving team's player;
    - doubles: the partner whose half (x sign) the predicted contact falls in, with ties to the closer one;
    - `forcedSlot` (the diagonal receiver on a serve) overrides.
  - `B_AI = { easy: { sigma: 0.12, power: [0.4, 0.65], reaction: 0.35, speed: 5.0, smash: 0.2 }, normal: { sigma: 0.07, power: [0.5, 0.85], reaction: 0.22, speed: 5.6, smash: 0.55 }, hard: { sigma: 0.035, power: [0.6, 0.95], reaction: 0.12, speed: 6.0, smash: 0.85 } }`.
  - `planAiShot(d, rng, contactY): { timingOffset: number; power: number; shot: BShot }`:
    - contactY ≥ 2.0: smash with probability `smash`, else clear;
    - 1.0 ≤ y < 2.0: drive, or drop with probability 0.25;
    - y < 1.0: lift, or drop with probability 0.35.
  - `planAiServe(d, rng): 'serveShort' | 'serveLong'`: easy is always long; normal is 50/50; hard is 70% short.

- [ ] **Step 1: Write the failing tests:**
  - Singles homes have x = 0. Doubles homes are on opposite x signs per team.
  - Doubles serve positions put the server's partner in the other half from the server.
  - `chooseOwner`:
    - for a shuttle heading into team 1's +x half, picks the team-1 player whose half is +x;
    - with `forcedSlot`, it returns that slot.
  - `predictContact` for a clear from the other side returns a contact with y in [0.1, 3.0] on the player's side.
  - `planAiShot('hard', rng, 2.6)` over 200 seeded draws is a smash at least 70% of the time; `'easy'` at most 35%.
- [ ] **Step 2: Run** `npx vitest run tests/games/badminton/players.test.ts tests/games/badminton/ai.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(badminton): players, ownership and AI"`

---

### Task 12: Badminton match (GameMatch)

**Files:**
- Create: `src/games/badminton/match.ts`, `src/games/badminton/index.ts`.
- Test: `tests/games/badminton/match.test.ts`.

**Interfaces:**
- Consumes: Tasks 8 to 11; `GameMatch`, `GameView`, `GameEvent` and `PlayerInput` from Task 2.
- Produces:
  - `class BadmintonMatch implements GameMatch`, built with `(cfg: GameConfig)`. `cfg.length` is 11, 15 or 21.
  - `export const badmintonRules: GameRules = { id: 'badminton', name: 'Badminton', lengths: [{value:11,label:'11 points'},{value:15,label:'15 points'},{value:21,label:'21 points'}], defaultLength: 21, lengthTitle: 'Points', serve: 'swing', createMatch: (c) => new BadmintonMatch(c) }`. Task 13 completes `badminton: Game`.
  - The scene view (`GameView.scene`) is `BadmintonSceneView = { shuttle: Shuttle | null; players: (BPlayer & { swinging: number; owner: boolean })[]; phase }`.
- Behaviour:
  - **Phases:** `'serveWait' | 'rally' | 'pointOver' | 'matchOver'`. `atServeBoundary` is true only in `serveWait`.
  - **Input handling:** mirror tennis `Match`: queued inputs, `ageSec`/`arrivedMs` aging, the owner latch with the ideal contact time, early in-window swings held until contact, `swingMissed` for early/late/lag, history snapshots so late arrivals are judged where the shuttle was, and humans getting extra reach slack.
    - Copy, don't import, any tennis internals that need changes. Import only unchanged helpers.
  - **Serve wait:**
    - Players are placed with `servePositions`.
    - A human server's swing serves, unless its swing time `t − ageSec` is earlier than `serveWaitStart + 0.3`.
    - Power picks `serveShort`/`serveLong`, quality is "good", the launch is from the server's position at height 1.0, and the target is in the receiver's service court.
    - An AI server serves 0.8 s after the wait starts.
  - **Point endings:**
    - The `floor` event inside the receiving side's court: the hitter's team scores.
    - `floor` outside the court or on the hitter's side: the other team scores.
    - **A serve's** first floor contact must be inside the diagonal service court (`isInServiceCourt`), or the receivers score. There's no second serve.
    - `net` followed by a floor contact on the hitter's side: the other team scores.
    - `netCord`: play continues.
    - A shuttle nobody can reach just lands. The same floor rules apply.
  - **Serve return:** on a serve, only `receiverSlot` may return it, via `chooseOwner(…, forcedSlot)`.
  - **Events:**
    - `hit` with label `'SMASH!'` for a perfect smash; otherwise `'NICE!'` for perfect, `'EARLY'`/`'LATE'` by timing sign.
    - `fx` `'netCord'`, `fx` `'floor'` with `pos` and `data: { inside }`, and `fx` `'net'`.
    - `point`, then `match` when `winner` is set. `point` is followed by a 1.5 s `pointOver`.
  - **View:**
    - `serveWaitSlot` = `phase === 'serveWait' ? serverSlot : null`.
    - `scoreLabel` = `hudScore[1]` = `scoreLabel(score)`; `hudScore[0]` = `` `to ${target}` ``.
    - `resultLabel` = `` `${points[0]}\u2013${points[1]}` ``.

- [ ] **Step 1: Write the failing tests:**
  - **AI-vs-AI smoke:** for each difficulty, seed 3, length 11, singles and doubles. The match reaches `winner !== null` within 240 × 900 steps of 1/240 s, every `hit` has a non-empty label, and at least one `fx` `'floor'`.
  - **Serve boundary:** `atServeBoundary` is true at the start and false after an AI serve, during the rally.
  - **Human swing serve:** `controllers: { 0: 'human', 2: 'ai' }`. `step(0.4)` first, then a swing with `ageSec: 0` produces a `hit` from slot 0 within one step. A swing during the first 0.3 s (`ageSec: 0` right after construction) produces nothing, and the phase stays `serveWait`.
  - **Serve fault, no second serve:** force a serve target outside the service court (expose a `debugServeTarget` override for tests, or serve with power that lands short of `shortService` by placing the server). Expect the receivers to score, and the next serve wait to come from the correct court per `serveCourt`.
  - **Net:** a shuttle that hits the net (test hook launching into the net) gives the point to the other team.
  - **Doubles serve return:** on a doubles serve, the `owner` in the view is `receiverSlot`.
- [ ] **Step 2: Run** `npx vitest run tests/games/badminton/match.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Test hooks must be clearly named and unused by the game, for example `forTest_serveTarget`.
- [ ] **Step 4: Run** `npx vitest run tests/games/badminton && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(badminton): match rules, serving and AI play"`

---

### Task 13: Badminton scene and registration

**Files:**
- Create: `src/games/badminton/render/court.ts`, `src/games/badminton/render/shuttle.ts`, `src/games/badminton/render/racket.ts`, `src/games/badminton/render/scene.ts`.
- Modify: `src/games/badminton/index.ts`, `src/games/index.ts`.

**Interfaces:**
- Consumes: `GameScene` (Task 2), `BadmintonSceneView` (Task 12), `BCOURT` (Task 8).
- Produces:
  - `createBadmintonScene(): GameScene`.
  - `export const badminton: Game = { ...badmintonRules, createScene: createBadmintonScene }`.
  - `GAMES = [tennis, badminton]`.
- Look (original):
  - A wooden hall floor, a green court with white 0.04 m lines (all badminton lines, doubles and singles), net posts, and a tall thin net with a white tape.
  - **Shuttle:** a white cork hemisphere (radius 0.025) plus an open truncated cone (length 0.07, top radius 0.033) of feathers, oriented nose first along the velocity.
  - **Racket:** a thin shaft and an oval head, lighter and longer than the tennis racket.
  - Cameras fitted to the smaller court: solo behind team 0, broadcast high and wide.
  - `onEvent`: a small floor mark at `fx` `'floor'`.
  - `sound`: `fx` `'floor'` → `'bounce'`, `fx` `'net'` → `'net'`, else null.

- [ ] **Step 1: Implement** the scene and register the game.
- [ ] **Step 2: Verify the build.** Run `npm run typecheck && npm test && npm run build`. Expected: PASS.
- [ ] **Step 3: Commit.** (Task 14 adds `?demo=badminton` and the visual check of this scene.) `git commit -m "feat(badminton): court, shuttle and racket rendering"`

---

### Task 14: Lobby game picker, title and demo

**Files:**
- Modify: `src/core/ui.ts`, `src/core/lobby.ts` (if needed), `src/host/main.ts`, `README.md`.
- Test: `tests/core/lobby.test.ts`, `tests/core/helpers.test.ts`.

**Interfaces:**
- Consumes: `GAMES` (Task 13), `Lobby.setGame` (Task 4).
- Produces:
  - `LobbyModel` gains `games: { id: string; name: string }[]`, `gameId: string`, `lengths: { value: number; label: string }[]` and `length: number`. `gamesToWin` is removed.
  - `LobbyHandlers.onGame(id: string)`; `onLength(n: number)`.
  - The length control is rebuilt only when the game changes, so clicks are never lost.
  - Its title comes from `Game.lengthTitle` (Task 2), defaulting to "Length": "Games" for tennis, "Points" for badminton.
  - **`main.ts`:**
    - `onGame` → `lobby.setGame(id, game.defaultLength)` and `renderer.setGame(game.createScene())`.
    - The attract match uses the chosen game.
    - `?demo` runs tennis; `?demo=badminton` runs badminton (any other value → tennis).
    - `titleView` heading "Phone Games", note "Your phone is the racket. Up to four players on one big screen."
  - **README:** the Play section names both games and says how badminton picks shots (overhead, waist, underhand) and that you serve by swinging.

- [ ] **Step 1: Write the failing tests:**
  - **Lobby:** after `setGame('badminton', 21)`, then `setGame('tennis', 2)`, `length` is 2.
  - **Helpers:** `gameConfigFrom` carries `length` from the lobby after a game switch.
- [ ] **Step 2: Run** `npx vitest run tests/core`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run build`. Expected: PASS.
- [ ] **Step 5: Manual check.**
  - `npm run dev`. Switch Tennis ↔ Badminton in the lobby: the court changes behind the lobby, and the length choices change.
  - Start a badminton match with a keyboard player (K, then Space): the serve fires on Space with no toss.
  - `?demo=badminton` plays an AI match that finishes. The court reads clearly from both cameras, the shuttle flies nose first, slows and drops steeply, and the rackets are visible.
  - Stop the dev server you started.
- [ ] **Step 6: Commit.** `git commit -m "feat(lobby): game picker, per-game lengths, game-neutral title"`

---

### Task 15: Build, install and on-device check (with the user)

**Files:** none. This is a manual verification task. It is complete only once the user confirms.

- [ ] **Step 1: Run the full checks.** `npm test && npm run typecheck && npm run build`, then `cd android && JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ./gradlew test lint`. Expected: all green.
- [ ] **Step 2: Build and install the APK.**
  - Run `npm run apk`, then `adb -s adb-DIWOS4V4XOROLF8X-Jk82sL._adb-tls-connect._tcp install -r dist-apk/phone-tennis.apk`. Expected: `Success`.
  - If the wireless debugging pairing has changed, ask the user to reconnect.
- [ ] **Step 3: Record the log.** Start `adb logcat -v time -s PhoneTennis:D` in the background into the session scratchpad. Start `npm run dev` for the host.
- [ ] **Step 4: Ask the user for the badminton check.** On Solo vs AI:
  - overhead hard, then soft;
  - waist;
  - underhand hard, then soft;
  - serve short and long.

  Then the aim-data run: 5 firm forehands each aimed LEFT, MIDDLE and RIGHT.
- [ ] **Step 5: Read the log.**
  - For each pose: `tip` values against the +35 / −20 thresholds, and the shot played.
  - For the aim run: whether `faceAt`, `travel` or `follow` separates LEFT, MIDDLE and RIGHT.
  - Report the findings. Threshold tuning or the next aim design is follow-up work, decided with the user.
- [ ] **Step 6: Stop the processes you started** (logcat and the dev server).
