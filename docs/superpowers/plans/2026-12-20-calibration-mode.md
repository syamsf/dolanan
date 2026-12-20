# Calibration Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a guided Calibrate mode for tennis and badminton. It has no AI and no ball, shows the
game's read of each swing live, and saves every labelled swing, including the phone's aim signals,
to a JSON file on the laptop.

**Architecture:**
- A game-neutral `CalibrationRun` in `src/core/calibration.ts` drives the steps.
- Each game supplies an optional `Game.calibration`, which holds its steps, a read rule and its
  thresholds.
- Protocol v4 adds `state.debug`, an optional swing `dbg` record and a `swingFollow` message. The
  Android pipeline sends these only while `debug` is true.
- The host saves the file by sending `saveCalibration` to the relay over its existing WebSocket. The
  relay writes `calibration/<game>-<stamp>.json`.

**Tech Stack:** TypeScript 7 strict with `.ts` imports, Vite 8, Three.js, Vitest, the `ws` relay in
a Vite plugin, Kotlin with kotlinx.serialization on Android.

**Spec:** `docs/superpowers/specs/2026-12-20-calibration-mode-design.md`

## Global Constraints

**Code and build**
- No new dependencies on either side.
- `src/core` never imports `src/games`, and no game imports another game.
  `tests/core/boundary.test.ts` enforces both.
- Each game's calibration steps, read rule and thresholds live in that game's folder.
- Normal play is unchanged:
  - `state.debug` is `false` outside calibration;
  - the phone sends no `dbg` and no `swingFollow` unless the last `state` had `debug: true`.
- Host commands: `npm test && npm run typecheck && npm run build`.
- Android commands: `cd android && JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ./gradlew test lint`.

**Protocol**
- `PROTOCOL_VERSION = 4` on the host and on Android. The relay answers older joins with
  `{type:'error', reason:'outdated', v:4}`, as it does today.
- `dbg` whitelist:
  - numbers: `peak`, `tilt`, `faceElev`, `elev`, `zHeading`, `zHoriz`, `faceAt`, `travel`,
    `tipDir`, `fwd`;
  - boolean: `anchored`.
  - The host keeps only whitelisted keys of the right type, with finite numbers. It drops anything
    else, and never rejects a swing because of its `dbg`.
- `swingFollow`: `{type:'swingFollow', t:number, follow?:number, tipEnd?:number}`. Missing or
  non-finite optional values are dropped.

**Saving**
- The file path is built only by the server: `calibration/<game>-<YYYYMMDD-HHMMSS>.json` under the
  Vite project root.
- `game` must match `^[a-z0-9-]{1,32}$`.
- The JSON is capped at 256 KB.
- The WebSocket `maxPayload` is 256 KB. The relay rejects any message over 4096 bytes from a
  connection that is not a room host.
- The relay runs only in the dev server, so saving works only there.
- There is no HTTP write route.
- `calibration/` is git-ignored.

**Session behaviour**
- After the last step, and on Finish, wait 500 ms before saving.
- A `swingFollow` attaches by `t` to a swing in any step until the file is saved.
- On phone disconnect the run pauses, with "Phone disconnected: waiting". The same phone
  rejoining resumes it.

**Git and secrets**
- Commit messages carry no Co-Authored-By and no Claude attribution.
- Never print, read or commit the keystore or `android/keystore.properties`.

## Review Focus

1. **Duplicate or late `swingFollow`.** A second follow for the same `t` must not overwrite the
   first. A follow for a swing discarded by Redo is ignored. A follow that arrives after the save is
   ignored. Tested in Task 3.
2. **Swings during the 500 ms save wait, or while paused.** They must not be recorded and must not
   advance anything. Tested in Task 3.
3. **A huge or hostile `saveCalibration` / `dbg`.**
   - Over 256 KB → `calibrationError` with reason `tooBig`.
   - A bad `game` id → rejected without writing.
   - A phone that sends `saveCalibration` → `badMessage`, with nothing written.
   - A phone message over 4096 bytes → `badMessage`.
   - Tested in Task 2.
4. **Switching to a game without calibration while the mode is Calibrate.** The mode falls back to
   Solo. Tested in Task 6.
5. **A swing with no tip in badminton, or no aim in tennis.** The read is `?` (badminton) or
   `timing` (tennis), with ok = false, and nothing crashes. Tested in Tasks 4 and 5.

---

### Task 1: Protocol v4 on the host

**Files:**
- Modify: `src/shared/protocol.ts`, `src/core/session.ts` (`phoneState`), and `src/core/helpers.ts`
  (`lobbyState`): both gain `debug: false`.
- Modify: `protocol-fixtures/phone-to-server.json`, `protocol-fixtures/server-to-phone.json`.
- Test: `tests/shared/protocol.test.ts`, `tests/shared/fixtures.test.ts`, `tests/core/session.test.ts`.

**Interfaces:**
- Produces in `src/shared/protocol.ts`:
  - `PROTOCOL_VERSION = 4`.
  - `export interface SwingDbg { peak?: number; tilt?: number; faceElev?: number; elev?: number; zHeading?: number; zHoriz?: number; faceAt?: number; travel?: number; tipDir?: number; fwd?: number; anchored?: boolean }`.
  - `PhoneMsg` swing gains `dbg?: SwingDbg`. `PhoneMsg` gains
    `{ type: 'swingFollow'; t: number; follow?: number; tipEnd?: number }`.
  - The `state` message gains `debug: boolean` (required).
  - `HostMsg` gains `{ type: 'saveCalibration'; game: string; data: unknown }`.
  - `ServerToHost` gains `{ type: 'calibrationSaved'; path: string }` and
    `{ type: 'calibrationError'; reason: 'tooBig' | 'badGame' | 'unavailable' | 'writeFailed' }`.
  - `parseHostMsg` accepts `saveCalibration` only when `game` matches `^[a-z0-9-]{1,32}$` and
    `data` is a non-array object.

- [ ] **Step 1: Write failing tests** in `tests/shared/protocol.test.ts`:
  - `it('keeps only whitelisted finite dbg fields')`:
    - parse a swing whose `dbg` is
      `{peak: 900, tilt: 12.5, anchored: true, bogus: 1, faceAt: 'x', travel: Infinity}`;
    - expect `dbg` to equal `{peak: 900, tilt: 12.5, anchored: true}`.
  - `it('drops a non-object dbg but keeps the swing')`: `dbg: [1,2]` gives a swing with no `dbg` key.
  - `it('parses swingFollow and drops bad optionals')`: `{type:'swingFollow', t:5, follow:-11.7, tipEnd:'x'}`
    gives `{type:'swingFollow', t:5, follow:-11.7}`. Missing `t` gives null.
  - `it('requires state.debug')`: a `toPhone` state without `debug` is rejected by `parseHostMsg`,
    and one with `debug: true` passes.
  - `it('accepts saveCalibration only with a safe game id')`: `game: 'badminton'` is accepted, and
    `'../x'`, `''`, `'A'` and `data: []` give null.
- [ ] **Step 2: Update the fixtures.**
  - Every `v: 3` becomes `v: 4`.
  - Every valid `state` gets `"debug": false`. Add one valid state with `"debug": true` and a
    banner.
  - Add a valid `swing with dbg` carrying all 11 whitelisted keys, and a valid `swingFollow`.
  - Add invalid entries: a `state` missing `debug`, and a `swingFollow` without `t`.
  - Add a lenient `swing dbg with unknown key` whose expected `json` has the unknown key removed.
- [ ] **Step 3: Run** `npx vitest run tests/shared` → expect FAIL (no dbg parsing, v3).
- [ ] **Step 4: Implement the parsing.** Then add `debug: false` to every `state` the host builds:
  `MatchSession.phoneState` and the lobby state. Add a `session.test.ts` assertion that
  `phoneState(0).debug === false`.
- [ ] **Step 5: Run** `npm test && npm run typecheck` → PASS.
- [ ] **Step 6: Commit** `feat(protocol): v4 with debug state, swing dbg and swingFollow`.

### Task 2: Relay saves calibration files

**Files:**
- Modify: `server/relay.ts`, `server/plugin.ts`, `.gitignore`.
- Test: `tests/server/relay.test.ts`, `tests/server/plugin.test.ts`.

**Interfaces:**
- Consumes: Task 1's `saveCalibration`, `calibrationSaved` and `calibrationError`.
- Produces:
  - `new Relay({ save?: (game: string, json: string) => Promise<string> })`, where `save` resolves
    to the written path relative to the project root;
  - `export const MAX_PHONE_MSG = 4096`;
  - `export const MAX_CALIBRATION_BYTES = 256 * 1024`;
  - `export function calibrationFileName(game: string, at: Date): string` in `server/plugin.ts`,
    giving `calibration/<game>-<YYYYMMDD-HHMMSS>.json` in local time.

- [ ] **Step 1: Write failing relay tests:**
  - `it('saves for the host and replies calibrationSaved')`: a fake `save` resolves
    `'calibration/badminton-20261220-071500.json'`. After the host sends `saveCalibration`, the host
    receives `{type:'calibrationSaved', path}`, and `save` was called with `'badminton'` and the
    JSON of `data`.
  - `it('refuses saveCalibration from a phone')`: the phone gets `badMessage` and `save` is not called.
  - `it('replies tooBig over 256 KB')`: `data` is about 300 KB, giving
    `calibrationError: 'tooBig'` with `save` not called.
  - `it('replies unavailable without a save function')`.
  - `it('replies writeFailed when save rejects')`.
  - `it('rejects a phone message over 4096 bytes')`: a 5000-byte swing from a joined phone gets
    `badMessage`, and the host receives nothing.
  - `it('lets the host send messages over 4096 bytes')`: a 10 KB `saveCalibration` is accepted.
- [ ] **Step 2: Write a failing plugin test:**
  `calibrationFileName('tennis', new Date(2026, 11, 20, 7, 5, 9))` equals
  `'calibration/tennis-20261220-070509.json'`.
- [ ] **Step 3: Run** `npx vitest run tests/server` → FAIL.
- [ ] **Step 4: Implement.**
  - The relay checks `raw.length > MAX_PHONE_MSG` first for every connection that is not a host.
  - It measures the host's `saveCalibration` with `JSON.stringify(data).length`.
  - The plugin sets `maxPayload: MAX_CALIBRATION_BYTES`. It passes a `save` that runs
    `mkdir(join(root, 'calibration'), {recursive: true})` and then `writeFile` with
    `calibrationFileName`.
  - Add `calibration/` to `.gitignore`.
- [ ] **Step 5: Run** `npm test && npm run typecheck` → PASS.
- [ ] **Step 6: Commit** `feat(relay): save calibration files for the host`.

### Task 3: Core calibration run

**Files:**
- Create: `src/core/calibration.ts`.
- Modify: `src/core/game.ts`, adding `calibration?: Calibration` to `Game` (and so to `GameRules`).
- Test: `tests/core/calibration.test.ts`.

**Interfaces:**
- Consumes: Task 1's `SwingDbg` and the `PhoneState` type from `src/core/session.ts`.
- Produces, from `src/core/calibration.ts`:
  ```ts
  export interface CalStep { id: string; text: string; count: number; kind: 'swing' | 'serve' }
  export interface CalInput { power: number; side: 'fore' | 'back' | 'auto'; shot?: string; aim?: number; tip?: number; toss: boolean }
  export interface CalRead { label: string; ok: boolean | null }
  export interface Calibration { steps: CalStep[]; thresholds: Record<string, unknown>; read(step: CalStep, input: CalInput): CalRead }
  export interface CalRecord extends CalInput { t: number; atMs: number; read: string; ok: boolean | null; dbg?: SwingDbg; follow?: number; tipEnd?: number }
  export interface CalStepResult { id: string; text: string; skipped: boolean; swings: CalRecord[] }
  export interface CalFile { game: string; protocol: number; startedAt: string; phone: string; finished: boolean; thresholds: Record<string, unknown>; steps: CalStepResult[] }
  export type CalPhase = 'running' | 'saving' | 'done';
  export class CalibrationRun {
    constructor(gameId: string, cal: Calibration, phone: string, startedAt: Date);
    readonly phase: CalPhase;               // 'saving' after the last step or finish(); 'done' after saved()
    readonly paused: boolean;
    setPaused(p: boolean): void;
    swing(s: { t: number; atMs: number; power: number; side: 'fore'|'back'|'auto'; shot?: string; aim?: number; tip?: number; dbg?: SwingDbg }): CalRecord | null; // null when not recording
    toss(): void;                           // a serveReady arrived; consumed by the next swing in a 'serve' step
    follow(t: number, follow?: number, tipEnd?: number): void;
    redo(): void; skip(): void; finish(): void;
    saved(): void;                          // the file was written (or failed): phase → 'done'
    get stepIndex(): number; get step(): CalStep | null; get doneInStep(): number; get last(): CalRecord | null;
    prompt(): 'serve' | null;               // 'serve' while the current step's kind is 'serve' and phase is 'running'
    banner(): string;                       // `Calibrating: ${step.text}` / 'Calibration done' / 'Phone disconnected: waiting' when paused
    summary(): { id: string; text: string; ok: number; total: number; skipped: boolean }[];
    toFile(): CalFile;                      // protocol = PROTOCOL_VERSION; steps never visited are omitted
  }
  export function calPhoneState(run: CalibrationRun, mine: boolean): PhoneState;
  ```
  - `calPhoneState`, for the calibrating phone: `screen: 'match'`, `slot: 0`, `team: 0`,
    `score: ''`, `prompt: run.prompt()`, `banner: run.banner()`, `debug: true`.
  - For any other phone: `screen: 'match'`, `slot: null`, `team: null`, `score: ''`,
    `prompt: null`, `banner: 'Calibration in progress'`, `debug: false`.

- [ ] **Step 1: Write failing tests**, using a fake two-step calibration:
  `[{id:'a', text:'A', count:2, kind:'swing'}, {id:'s', text:'S', count:1, kind:'serve'}]`, with
  `read` returning `{label: input.side, ok: input.side === 'fore'}`.
  - `advances after count swings`: after 2 swings, `stepIndex` is 1 and `prompt()` is `'serve'`.
  - `records the read and raw values`: the returned record has `read: 'fore'`, `ok: true` and the
    given power and tip.
  - `ends in saving after the last step`: `phase === 'saving'`, a further `swing()` returns null,
    and `saved()` moves the phase to `'done'`.
  - `serve step marks toss`: `toss()` then `swing()` gives `toss: true`. The following swing (if
    the count allows) has `toss: false`.
  - `redo discards the step's swings` and `skip marks skipped and moves on`: the skipped step keeps
    the swings it already had.
  - `finish early omits unvisited steps and sets finished false`, using `toFile()`.
  - `paused ignores swings`: `setPaused(true)` makes `swing()` return null, and `banner()` is
    `'Phone disconnected: waiting'`.
  - `follow attaches by t across steps`.
  - `follow does not overwrite`: a second `follow` for the same `t` is ignored.
  - `follow after redo is ignored`, and `follow after saved() is ignored`.
  - `calPhoneState gives debug true only to the calibrating phone`.
- [ ] **Step 2: Run** `npx vitest run tests/core/calibration.test.ts` → FAIL.
- [ ] **Step 3: Implement** `src/core/calibration.ts` and the optional `Game.calibration`.
- [ ] **Step 4: Run** `npm test && npm run typecheck` → PASS. The boundary test stays green.
- [ ] **Step 5: Commit** `feat(core): guided calibration run`.

### Task 4: Badminton calibration

**Files:**
- Create: `src/games/badminton/calibration.ts`.
- Modify: `src/games/badminton/index.ts`, adding `calibration: badmintonCalibration` to
  `badmintonRules`.
- Test: `tests/games/badminton/calibration.test.ts`.

**Interfaces:**
- Consumes: Task 3's `Calibration`, `CalStep` and `CalInput`, plus `pickShot`, `TIP`, `POWER` and
  `HEIGHT` from `./shots.ts`.
- Produces: `export const badmintonCalibration: Calibration`.

Steps, in order:

| id | text | count | kind |
|---|---|---|---|
| `serve-short` | `Serve SOFT` | 4 | swing |
| `serve-long` | `Serve HARD` | 4 | swing |
| `overhead-hard` | `OVERHEAD · HARD` | 4 | swing |
| `overhead-soft` | `OVERHEAD · SOFT` | 4 | swing |
| `waist` | `WAIST · flat swing` | 4 | swing |
| `underhand-hard` | `UNDERHAND · HARD` | 4 | swing |
| `underhand-soft` | `UNDERHAND · SOFT` | 4 | swing |
| `aim-left` | `Forehand aimed LEFT` | 5 | swing |
| `aim-middle` | `Forehand aimed MIDDLE` | 5 | swing |
| `aim-right` | `Forehand aimed RIGHT` | 5 | swing |

`thresholds` is `{ TIP, POWER, HEIGHT }`.

Read rules:
- **Serve steps:** the label is `serveShort` when power < `POWER.serveLong`, else `serveLong`.
  ok = the label matches the step (`serve-short` → `serveShort`, `serve-long` → `serveLong`).
- **Shot steps:**
  - With no tip, the label is `?` and ok = false.
  - Otherwise the label is `pickShot(tip, power, HEIGHT.overhead)`.
  - Expected shots: `overhead-hard` smash, `overhead-soft` clear, `waist` drive,
    `underhand-hard` lift, `underhand-soft` drop.
- **Aim steps:** label `recorded`, ok = null.

- [ ] **Step 1: Write failing tests:**
  - It lists 10 steps with the ids above, in order.
  - Overhead-hard: tip 60, power 0.8 → `{label:'smash', ok:true}`.
  - Overhead-hard: tip 60, power 0.3 → `{label:'clear', ok:false}`.
  - Waist: tip 10 → `drive`, ok true.
  - Underhand-soft: tip −60, power 0.2 → `drop`, ok true.
  - Underhand-hard: tip −40, power 0.7 → `lift`, ok true.
  - No tip → `{label:'?', ok:false}`.
  - Serve-short: power 0.3 → `{label:'serveShort', ok:true}`.
  - Serve-short: power 0.8 → `{label:'serveLong', ok:false}`.
  - Aim-left → `{label:'recorded', ok:null}`.
  - `badminton.calibration` is defined.
- [ ] **Step 2: Run** `npx vitest run tests/games/badminton/calibration.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat(badminton): calibration steps and read`.

### Task 5: Tennis calibration

**Files:**
- Create: `src/games/tennis/calibration.ts`.
- Modify: `src/games/tennis/index.ts`, adding `calibration: tennisCalibration` to `tennisRules`.
- Test: `tests/games/tennis/calibration.test.ts`.

**Interfaces:**
- Consumes: Task 3's types, plus `AIM` from `./shot.ts`.
- Produces: `export const tennisCalibration: Calibration`.

Steps, in order:

| id | text | count | kind |
|---|---|---|---|
| `forehand` | `FOREHAND` | 4 | swing |
| `backhand` | `BACKHAND` | 4 | swing |
| `lob` | `LOB swing` | 4 | swing |
| `slice` | `SLICE swing` | 4 | swing |
| `topspin` | `TOPSPIN swing` | 4 | swing |
| `serve` | `SERVE · toss then swing` | 3 | serve |
| `aim-left` | `Forehand aimed LEFT` | 5 | swing |
| `aim-middle` | `Forehand aimed MIDDLE` | 5 | swing |
| `aim-right` | `Forehand aimed RIGHT` | 5 | swing |

`thresholds` is `{ AIM }`.

Read rules:
- **Forehand and backhand:** the label is `side`. ok = `side` equals `fore` or `back` respectively.
- **Lob, slice and topspin:** the label is `shot ?? '?'`. ok = it matches the step id.
- **Serve:** with a toss, the label is `toss ✓` and ok = true. Without one, the label is `no toss`
  and ok = false.
- **Aim steps:**
  - No aim → `{label:'timing', ok:false}`.
  - Otherwise `edge = AIM.fullDeg / 5`. The label is `left` when aim < −edge, `right` when
    aim > +edge, else `middle`.
  - ok = the label matches the step's direction.

- [ ] **Step 1: Write failing tests:**
  - 9 steps with the ids above, in order, and the serve step has kind `serve`.
  - Forehand with side `back` → `{label:'back', ok:false}`.
  - Slice with shot `slice` → ok true.
  - Serve with toss true → `{label:'toss ✓', ok:true}`, and with toss false →
    `{label:'no toss', ok:false}`.
  - With `AIM.fullDeg` 50: aim-left with aim −20 → `{label:'left', ok:true}`.
  - Aim-middle with aim 5 → `middle`, ok true.
  - Aim-right with aim 8 → `{label:'middle', ok:false}`.
  - No aim → `{label:'timing', ok:false}`.
- [ ] **Step 2: Run** `npx vitest run tests/games/tennis/calibration.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat(tennis): calibration steps and read`.

### Task 6: Calibrate in the lobby and the host flow

**Files:**
- Modify:
  - `src/core/lobby.ts`: `Mode` gains `'calibrate'`.
  - `src/core/ui.ts`: the mode option and a calibration panel.
  - `src/host/main.ts`.
  - `src/core/helpers.ts`, only if `gameConfigFrom` or `cameraFor` must reject `'calibrate'`.
  - `src/host/style.css`.
- Test: `tests/core/lobby.test.ts`, `tests/core/helpers.test.ts` (if touched).

**Interfaces:**
- Consumes:
  - Tasks 1–5: `CalibrationRun`, `calPhoneState`, `Game.calibration`;
  - the `saveCalibration`, `calibrationSaved` and `calibrationError` messages.
- Produces:
  - `Lobby`, for mode `'calibrate'`:
    - assignable slots are `[0]`;
    - `activeSlots()` returns `[0]`;
    - `canStart()` is ok when the slot-0 holder is connected and ready. Other connected phones
      may sit on the bench.
    - When slot 0 is empty, the reason is `'Scan the QR code to join'` if nobody is connected,
      else `'Calibrate uses the phone in P1'`.
  - `LobbyModel.calibrate: boolean`, true when the selected game has calibration. The mode
    segment shows `Calibrate` only when it is true.
  - `LobbyHandlers` unchanged: `onMode('calibrate')`.
  - `calibrationView(h: { onRedo(): void; onSkip(): void; onFinish(): void; onLobby(): void })`
    in `src/core/ui.ts` returns `{ root: HTMLElement; update(m: CalibrationModel): void }`, where:
    ```ts
    export interface CalibrationModel {
      game: string; stepNo: number; total: number; text: string; done: number; count: number;
      last: { power: number; side: string; tip?: number; aim?: number; label: string; ok: boolean | null } | null;
      paused: boolean; summary: { text: string; ok: number; total: number; skipped: boolean }[] | null; saved: string | null;
    }
    ```

- [ ] **Step 1: Write failing lobby tests:**
  - `calibrate seats one player in slot 0 and benches the rest`.
  - `calibrate can start with a ready P1 even with a second phone benched`.
  - `calibrate cannot start when P1 is not ready`: the reason says the player is still setting up,
    as for the other modes.
- [ ] **Step 2: Run** `npx vitest run tests/core/lobby.test.ts` → FAIL.
- [ ] **Step 3: Implement** the lobby, the UI and the host flow in `main.ts`:
  - **Start:** with mode `'calibrate'`, `onStart` creates a `CalibrationRun` for
    `game.calibration` with the slot-0 player's name. It sets screen `'calibrate'` and shows
    `calibrationView`. The attract match keeps running behind, as in the lobby. The HUD stays
    hidden.
  - **Inputs:**
    - From the slot-0 phone or keyboard player: `swing` → `run.swing(...)`, with `atMs` the host
      arrival time; `serveReady` → `run.toss()`; `swingFollow` → `run.follow(...)`.
    - Inputs from other phones are ignored.
  - **Phone states:** `pushStates` uses `calPhoneState(run, p.slot === 0)` on screen
    `'calibrate'`.
  - **Disconnect:** when the slot-0 phone leaves, call `run.setPaused(true)`. On its rejoin and
    `ready`, call `run.setPaused(false)`.
  - **Saving:**
    - When `run.phase` becomes `'saving'`, wait 500 ms, then send
      `{type:'saveCalibration', game: game.id, data: run.toFile()}`.
    - On `calibrationSaved` or `calibrationError`, call `run.saved()` and show the summary with
      the path or the error text.
  - **Keys:** active only on screen `'calibrate'`. `r` redo, `s` skip, `f` finish, `Escape` back
    to the lobby without saving. Buttons call the same actions.
  - **Length:** the length option is hidden while the mode is `'calibrate'`.
  - **Switching games:** if the new game has no calibration and the mode is `'calibrate'`, set the
    mode to `'solo'`. Add a test for this with a lobby helper, or with `Lobby.setMode` plus a
    pure check in `helpers.ts`.
  - **Panel:** follow the spec sketch. The step is "N / total", the instruction is in large type,
    and the dots show the progress within the step. The last swing shows tip, power, side and aim
    when present. The game read has ✓ (ok true), ✗ (ok false) or "recorded" (null).
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run build` → PASS.
- [ ] **Step 5: Manual check without a phone.**
  - Run `npm run dev` and open the page. Press K to add a keyboard player, pick Calibrate and
    start.
  - Space swings advance the steps, R, S and F work, and Finish writes a file under
    `calibration/`. Check with `ls calibration/`.
  - Stop the dev server you started.
- [ ] **Step 6: Commit** `feat(lobby): calibrate mode with guided steps and saving`.

### Task 7: Android sends debug signals during calibration

**Files:**
- Modify:
  - `android/app/src/main/java/dev/phonetennis/controller/protocol/Protocol.kt`;
  - `.../motion/MotionPipeline.kt`;
  - `.../AppViewModel.kt`.
- Test:
  - `android/app/src/test/java/dev/phonetennis/controller/motion/MotionPipelineTest.kt`;
  - the existing `ProtocolFixturesTest` (which must pass on the v4 fixtures);
  - `PhoneSessionTest` (which uses `PROTOCOL_VERSION`).

**Interfaces:**
- Consumes: the v4 fixtures from Task 1.
- Produces:
  - `PROTOCOL_VERSION = 4`.
  - `@Serializable data class SwingDbg(val peak: Double? = null, val tilt: Double? = null, val faceElev: Double? = null, val elev: Double? = null, val zHeading: Double? = null, val zHoriz: Double? = null, val faceAt: Double? = null, val travel: Double? = null, val tipDir: Double? = null, val fwd: Double? = null, val anchored: Boolean? = null)`.
  - `PhoneMsg.Swing` gains `val dbg: SwingDbg? = null`.
  - `@SerialName("swingFollow") data class SwingFollow(val t: Double, val follow: Double? = null, val tipEnd: Double? = null)`.
  - `ToPhone.State` gains `val debug: Boolean` (required, so a state without it fails to decode).
  - `MotionPipeline.push(s: MotionSample, prompt: String?, debug: Boolean = false): List<PhoneMsg>`.
- Null fields must be omitted when encoding, so the valid fixtures round-trip exactly. Today's
  `explicitNulls = true` means the defaults need the right encoding settings for these classes;
  verify with `ProtocolFixturesTest`.

- [ ] **Step 1: Write failing pipeline tests**, reusing the swing sample helpers already in
  `MotionPipelineTest`:
  - `noDebugSignalsOutsideCalibration`: with `debug = false`, the swing's `dbg` is null and no
    `SwingFollow` is emitted within 400 ms of samples after it.
  - `debugSwingCarriesDbg`: with `debug = true`, the swing's `dbg` is non-null and its `peak`
    equals the detected peak rate.
  - `debugEmitsOneSwingFollowWithSwingT`: with `debug = true`, exactly one `SwingFollow` is
    emitted after the swing, within `FOLLOW_MAX_MS` plus one sample, and its `t` equals the
    swing's `t`.
- [ ] **Step 2: Run** `./gradlew :app:testDebugUnitTest --tests '*MotionPipelineTest*'` (with
  `JAVA_HOME` set) → FAIL.
- [ ] **Step 3: Implement.**
  - The pipeline fills `dbg` from the same values it logs today (`peakDps`, `tiltDeg`,
    `faceElevDeg`, `elevDeg`, the `describe()` `zHeading` and `zHoriz`, `faceAt`, `travel`,
    `tipDir`, `forwardDeg` and `anchored`).
    - Expose the numbers from `AimTracker` rather than parsing strings.
  - It runs the follow tracker when `debug || onDebug != null`. When the follow ends in debug
    state, it emits `SwingFollow(swing.t, follow, tipEnd)` alongside the log line.
  - `AppViewModel.onSample` passes `(u as? UiState.Match)?.state?.debug == true`.
- [ ] **Step 4: Run** the Android commands (test and lint) → PASS.
- [ ] **Step 5: Commit** `feat(android): protocol v4 and calibration debug signals`.

### Task 8: README and on-device calibration (manual, with the user)

**Files:**
- Modify: `README.md`, with a short "Calibrate" section: what it does, where files go
  (`calibration/`), and that it needs `npm run dev`.

- [ ] **Step 1:** Write the README section. Run `npm test && npm run typecheck && npm run build`
  and commit `docs: calibrate mode`.
- [ ] **Step 2:** Run `npm run apk`, then
  `adb -s <device> install -r dist-apk/phone-tennis.apk`. Start `npm run dev` in the background.
- [ ] **Step 3:** The user runs Calibrate for badminton, then for tennis.
- [ ] **Step 4:** Read the two files in `calibration/`.
  - Report the ✓ rate per step.
  - Report the tip and power ranges per badminton shot step.
  - Propose threshold changes from the data. Don't apply them in this plan.
- [ ] **Step 5:** Stop the processes you started.
