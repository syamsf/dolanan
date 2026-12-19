# Racket-Angle Aiming Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rally shots go left/right according to where the phone's screen (the racket face) points at contact. Timing only grades the shot.

**Architecture:**
- The phone pairs Android's game rotation vector with each gyro sample.
- At swing start it seeds an orientation from that reading and integrates the raw gyro up to the peak sample. It turns the face direction at the peak into a yaw relative to a calibrated "forward", and sends it as an optional `aim` (degrees) on the existing `swing` message.
- Forward is re-centred automatically while the phone is held still facing the TV.
- The host maps `aim` linearly to the target `x`. When `aim` is missing, the host uses today's timing aim.

**Tech Stack:** TypeScript (strict, `.ts` imports, Vitest) and Kotlin (Android, JUnit, kotlinx.serialization). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-19-racket-angle-aiming-design.md`

## Global Constraints

- Android: use `Sensor.TYPE_GAME_ROTATION_VECTOR`, registered at the same explicit `SAMPLING_PERIOD_US = 5000` as the other sensors. Pair the latest reading with each gyro sample, the way gravity is paired. No new libraries.
- Host: TypeScript strict, `.ts` import extensions, no new dependencies.
- Wire: optional `swing.aim`, degrees in [−90, 90].
  - **No protocol version bump.**
  - The phone clamps to ±90 and omits `aim` when it has none.
  - The host drops an `aim` that is not a finite number in [−90, 90] and keeps the rest of the message.
- Host mapping: `x = clamp(aim / AIM.fullDeg, −1, 1) × (halfWidth − 0.6)`, with `AIM.fullDeg = 30`.
  - There is **no per-team sign flip**: positive aim means +x for both teams.
  - When `aim` is present it replaces the whole timing `x`, including the `foreSign` branch.
  - Everything after `x` is unchanged.
- Thresholds, all in one `AimConfig` object in `motion/`:
  - face horizontal projection ≥ 0.5 (no more than 60° from vertical)
  - |yaw| ≤ 75°
  - still means gyro < 30 °/s for 500 ms
  - re-centring needs tilt within ±30° of `neutralGrav` and face within ±40° of forward
  - each nudge moves forward halfway, at most once per 500 ms
- Yaw is **positive to the player's right** as they face the TV.
- Re-centring runs only in Waiting and Match, never during calibration.
- An old saved calibration (6 numbers) stays valid and simply sends no aim.
- Calibration hold text: **"Hold still like a racket, screen facing the TV"**.
- Serves, shot type, power, fore/back detection, the left-handed switch, keyboard players and the AI are unchanged.
- Commits: never add a `Co-Authored-By` or any other Claude attribution line.
- Never print, cat or commit `android/keystore.properties` or any keystore.
- Commands:
  - Gradle needs `JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64`. Run it from `android/`.
  - Host checks are `npm test` and `npm run typecheck`.

## Review Focus

1. **A team 1 player points right, and the ball must still go to TV-right (+x).** The old timing code flipped by team; aim must not. Pinned in Task 1 (`aim maps to +x for both teams`) and as a Match-level test.
2. **A backhand, where the back of the phone faces forward.** It must aim with the correct sign, not the mirror image. Pinned in Task 2 (`backhand face uses −Z`).
3. **Forward near the ±180° heading wrap.** A face 20° right of forward must read +20, not −340. Pinned in Task 2 (`yaw wraps around ±180`).
4. **An app update keeps an old 6-number saved calibration.** It must load and play with no aim. It must not force setup or crash. Pinned in Task 3 (`old six-number calibration decodes without forward`).
5. **A phone without a game rotation vector sensor, so every sample has `rot = null`.** Swings are still detected and sent with no `aim`, re-centring does nothing, and calibration succeeds with `forwardDeg = null`. Pinned in Task 3 (`no rotation vector means swings without aim`).

---

### Task 1: `aim` on the wire and in the host's shot

**Files:**
- Modify:
  - `src/shared/protocol.ts`: the `PhoneMsg` swing type and the `parsePhoneMsg` swing case
  - `src/sim/shot.ts`: `HitInput`, a new `AIM` export, and the `x` line in `resolveHit`
  - `src/sim/match.ts`:
    - the `PlayerInput` swing (line 32)
    - the `pendingHuman` type (line 183)
    - the `swing` object built in the rally input (about line 347)
    - the `resolveHit` call in `humanHit` (about line 362)
  - `src/host/main.ts:252`: pass `aim: msg.aim`
  - `protocol-fixtures/phone-to-server.json`
  - `android/app/src/main/java/dev/phonetennis/controller/protocol/Protocol.kt`: the `Swing` class and its validity check
- Test:
  - `tests/shared/protocol.test.ts`
  - `tests/shared/fixtures.test.ts`
  - `tests/sim/shot.test.ts`
  - `tests/sim/match.test.ts`
  - `android/app/src/test/java/dev/phonetennis/controller/protocol/ProtocolFixturesTest.kt` (runs unchanged against the new fixtures)

**Interfaces:**
- Produces (TS):
  - `PhoneMsg` swing: `{ type: 'swing'; t; power; side; shot; aim?: number }`
  - `PlayerInput` swing: `aim?: number`
  - `HitInput.aim?: number`
  - `export const AIM = { fullDeg: 30 } as const` in `shot.ts`
- Produces (Kotlin): `PhoneMsg.Swing(t: Double, power: Double, side: String, shot: String, aim: Double? = null)`. A null `aim` is omitted from the JSON, because `encodeDefaults` is false in the project's `Json`.

- [ ] **Step 1: Add the fixtures.**
  - In `"valid"`:
    - `"swing aim right"`: t 1234.5, power 0.8, side `"fore"`, shot `"flat"`, aim `20`
    - `"swing aim left"`: same fields, side `"back"`, aim `-35.5`
    - `"swing aim edge"`: aim `90`
  - Add a new top-level array, `"lenient"`. Each entry is `{ name, raw, json }`: `raw` must parse to `json`, with the bad field dropped. Entries:
    - `"swing aim out of range"`: raw has `"aim": 120`; json is the same message without `aim`
    - `"swing aim not a number"`: raw has `"aim": "20"`; json is the same message without `aim`

  The Kotlin fixture test reads only `valid` and `invalid`, so it ignores `lenient`.

- [ ] **Step 2: Write the failing tests.**
  - `tests/shared/fixtures.test.ts`: `it('phone-to-server lenient entries parse with the bad field dropped')`. For each lenient entry: `expect(parsePhoneMsg(raw), name).toEqual(json)` and `expect(parsePhoneMsg(raw)).not.toHaveProperty('aim')`. Extend the `Fixture` interface with `lenient?: { name: string; raw: string; json: object }[]`.
  - `tests/shared/protocol.test.ts`:
    - `aim -90` and `aim 90` are kept.
    - `aim 90.5` is dropped and the message kept.
    - A swing without `aim` has no `aim` key: `not.toHaveProperty('aim')`.
  - `tests/sim/shot.test.ts`, in `describe('resolveHit')`:
    - `it('aim maps to +x for both teams')`: with `dt: 0` (perfect, so no spread), singles, aim `15`, the target `x` is `0.5 * (COURT.singlesHalfWidth - 0.6)` (`toBeCloseTo`) for `team: 0` **and** for `team: 1`.
    - `it('aim clamps at AIM.fullDeg')`: aim `60` and aim `30` give the same `target.x`, which is `COURT.singlesHalfWidth - 0.6`. Aim `-60` gives the negative of that.
    - `it('aim replaces timing aim, including the centre-line branch')`: `hitPos: v3(0.2, 1, 11)`, `dt: -0.12`, aim `0` gives `target.x` close to 0 (no spread, because `|dt| ≤ good` makes the quality good).
      - `it('aim keeps the wrong-side penalty')`: `side: 'back', expectedSide: 'fore', aim: 10` still gives quality `'weak'`.
  - `tests/sim/match.test.ts`: `it('a phone swing with aim steers the ball for team 1 too')`.
    - Set up a match where the human is on team 1 and gets a rally contact. Reuse `humanServe`, `untilOwner` and `contactTime`, with slots chosen so the human is on team 1; check `MatchConfig` for how teams map to slots.
    - Send an on-time swing with `aim: 30`. Then `m.view.ball!.vel.x > 0`.
    - Repeat with the same seed and `aim: -30`. Then `vel.x < 0`.

- [ ] **Step 3: Run the tests and confirm they fail.**

  Run: `npx vitest run tests/shared tests/sim/shot.test.ts tests/sim/match.test.ts`

  Expected: FAIL. The new aim tests fail, and so does the lenient fixture test.

- [ ] **Step 4: Implement the TS changes.**
  - Parser: keep `aim` only when `num(m.aim) && m.aim >= -90 && m.aim <= 90`. Add it with a conditional spread so the key is absent otherwise.
  - `resolveHit`: `let x = h.aim !== undefined ? clamp(h.aim / AIM.fullDeg, -1, 1) * (halfWidth - 0.6) : <today's s × timing expression>`. Compute `foreSign`/`s` only in the timing branch.
  - Thread `aim` through `PlayerInput`, `pendingHuman`, the rally `swing` object and `humanHit`'s `resolveHit` call.
  - Pass `aim: msg.aim` in `main.ts`.
  - Leave `keyboard.ts` and the AI's `tryHit` unchanged: no aim.

- [ ] **Step 5: Implement the Kotlin wire change.** In `Protocol.kt`:
  - `Swing` gains `val aim: Double? = null`.
  - The validity check adds `&& (m.aim == null || m.aim in -90.0..90.0)`. NaN fails the `in` check.

- [ ] **Step 6: Run everything and confirm it passes.**

  Run: `npm test && npm run typecheck`
  Expected: all pass, typecheck clean.

  Run: `cd android && JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ./gradlew test --tests 'dev.phonetennis.controller.protocol.*'`
  Expected: PASS. The round trip of `"swing fore"` proves a null `aim` is omitted, and `"swing aim right"` proves it is kept.

- [ ] **Step 7: Commit.**

```bash
git add src/shared/protocol.ts src/sim/shot.ts src/sim/match.ts src/host/main.ts protocol-fixtures/phone-to-server.json tests/shared tests/sim/shot.test.ts tests/sim/match.test.ts android/app/src/main/java/dev/phonetennis/controller/protocol/Protocol.kt
git commit -m "feat: optional swing aim sets the rally shot's left/right target"
```

---

### Task 2: Face-yaw math, the quaternion helpers and re-centring (pure Kotlin)

**Files:**
- Create:
  - `android/app/src/main/java/dev/phonetennis/controller/motion/Quat.kt`
  - `android/app/src/main/java/dev/phonetennis/controller/motion/Aim.kt`
- Modify: `android/app/src/main/java/dev/phonetennis/controller/motion/MotionSample.kt`. Add `val rot: Quat? = null` as the **last** constructor parameter.
- Test:
  - `android/app/src/test/java/dev/phonetennis/controller/motion/QuatTest.kt`
  - `android/app/src/test/java/dev/phonetennis/controller/motion/AimTest.kt`
  - Add the `facing` helper below to `motion/Fixtures.kt`.

**Interfaces:**
- Produces, in `Quat.kt`:
  - `data class Quat(val w: Double, val x: Double, val y: Double, val z: Double)` with `operator fun times(o: Quat): Quat` (Hamilton product), `fun rotate(v: Vec3): Vec3` and `fun normalized(): Quat`.
  - `Quat.Companion.axisAngle(axis: Vec3, deg: Double): Quat`
  - `Quat.Companion.fromRotationVector(x: Double, y: Double, z: Double, w: Double?): Quat`. If `w` is null, use `sqrt(max(0, 1 − x² − y² − z²))`. The result rotates device coordinates into world coordinates (world Z up), as Android's rotation vector does.
  - `fun integrateGyro(q: Quat, s: MotionSample, dtMs: Double): Quat`. Body-frame update `q ⊗ axisAngle(ω̂, |ω|·dt)`, where ω = (`s.b`, `s.g`, `s.a`) in deg/s is the device (x, y, z) rate. Normalise the result.
- Produces, in `Aim.kt`:
  - `object AimConfig { MIN_HORIZONTAL = 0.5; MAX_YAW_DEG = 75.0; STILL_DPS = 30.0; STILL_MS = 500.0; RECENTER_TILT_DEG = 30.0; RECENTER_YAW_DEG = 40.0; RECENTER_FRACTION = 0.5; SEND_CLAMP_DEG = 90.0 }`, all `const val`.
  - `fun headingDeg(v: Vec3): Double = Math.toDegrees(atan2(v.x, v.y))`. This is the world heading, clockwise from world +Y seen from above, so a larger value is further to the right.
  - `fun wrapDeg(d: Double): Double`. Maps to (−180, 180].
  - `fun faceYaw(q: Quat, forwardDeg: Double): Double?`
    - Rotate ±Z (`Vec3(0,0,±1)`) into world coordinates.
    - Pick the one whose horizontal part has the larger dot product with `(sin f, cos f)`.
    - Return null if that face's horizontal length is < `MIN_HORIZONTAL`.
    - Otherwise compute `yaw = wrapDeg(headingDeg(face) − forwardDeg)` and return null if `|yaw| > MAX_YAW_DEG`, else `yaw`.
  - `fun forwardFromHold(qs: List<Quat>): Double?`
    - For each quaternion, take the world +Z with its vertical part dropped. Average those horizontal vectors.
    - Return null if the list is empty or the average's length is < `MIN_HORIZONTAL`. Otherwise return the average's `headingDeg`.
  - `class AimTracker(forwardDeg: Double?, private val neutralGrav: Vec3)`:
    - `var forwardDeg: Double?` (private set)
    - `fun observe(s: MotionSample)`: the re-centring rule.
    - `fun aimAt(contact: Quat?): Double?`: returns `faceYaw(contact, forwardDeg)` clamped to ±`SEND_CLAMP_DEG`. Returns null when `forwardDeg` or `contact` is null.

**Re-centring rule for `observe`** (the tests pin the timing):
- When `|(s.b, s.g, s.a)| ≥ STILL_DPS`, or `s.rot` is null, or `forwardDeg` is null: reset `stillSince` to `s.t` and return.
- Once `s.t − stillSince ≥ STILL_MS` and `s.t − lastNudge ≥ STILL_MS`, check that `angleBetween(s.grav, neutralGrav) ≤ RECENTER_TILT_DEG`. Then `y = faceYaw(s.rot, forwardDeg)` must be non-null with `|y| ≤ RECENTER_YAW_DEG`.
- If both hold: `forwardDeg = wrapDeg(forwardDeg + RECENTER_FRACTION × y)` and `lastNudge = s.t`.
- Initialise `lastNudge` to −∞. `stillSince` starts as null and is set to `s.t` on the first sample.

**Test helper** (`Fixtures.kt`). This pose has the screen facing the TV (world +Y), turned right by `yawRightDeg` and tilted screen-up by `tiltUpDeg`. In the base pose, device Y maps to world up, device Z to world +Y, and device X to world −X.

```kotlin
fun facing(yawRightDeg: Double, tiltUpDeg: Double = 0.0): Quat =
    Quat.axisAngle(Vec3(0.0, 0.0, 1.0), -yawRightDeg) *
        Quat.axisAngle(Vec3(1.0, 0.0, 0.0), tiltUpDeg - 90.0) *
        Quat.axisAngle(Vec3(0.0, 0.0, 1.0), 180.0)
```

- [ ] **Step 1: Write `QuatTest`.**
  - `facing(0).rotate(Vec3(0,0,1))` ≈ (0, 1, 0), and `facing(0).rotate(Vec3(0,1,0))` ≈ (0, 0, 1). Tolerance 1e-9.
  - `fromRotationVector` with `w = null` equals the version with an explicit `w`.
  - `integrateGyro`: 100 samples, each 10 ms, at `g = -90` deg/s (device −Y, which is world up in this pose), starting from `facing(0)`. The result ≈ `facing(90)`: `headingDeg` of its +Z is 90 within 0.5°.

- [ ] **Step 2: Write `AimTest`.**
  - `yaw sign: right is positive`: `faceYaw(facing(30.0), 0.0)` ≈ 30, and `faceYaw(facing(-30.0), 0.0)` ≈ −30.
  - `backhand face uses −Z`: `faceYaw(facing(200.0), 0.0)` ≈ 20, and `faceYaw(facing(160.0), 0.0)` ≈ −20.
  - `yaw wraps around ±180`: `faceYaw(facing(-170.0), 170.0)` ≈ 20.
  - `flat face gives no aim`: `faceYaw(facing(0.0, tiltUpDeg = 61.0), 0.0)` is null, and `facing(0.0, 59.0)` is non-null.
  - `side-on face gives no aim`: `faceYaw(facing(80.0), 0.0)` is null, and `facing(70.0)` gives ≈ 70.
  - `forwardFromHold averages the screen heading`: `[facing(10.0), facing(20.0)]` gives ≈ 15. An empty list gives null. `[facing(0.0, 70.0)]` gives null.
  - `aimAt clamps and needs forward`: `AimTracker(null, UP).aimAt(facing(10.0))` is null, and `AimTracker(0.0, UP).aimAt(null)` is null.
  - `recentre nudges halfway after 500 ms still`:
    - Tracker with forward 0. Feed samples every 10 ms at 0 deg/s, `grav = UP`, `rot = facing(20.0)`.
    - At t = 490 ms, forward is still 0. At t = 500 ms, forward ≈ 10.
    - At t = 990 ms, still ≈ 10. At t = 1000 ms, ≈ 15.
  - `no recentre while moving, off-axis, tilted or rot-less`. Starting from forward 0, each of these over 1 s leaves forward at exactly 0:
    - 40 deg/s rotation
    - `facing(45.0)`
    - grav `pose(80.0)`, which is more than 30° from `UP = pose(45)`
    - `rot = null`
  - `a moving sample restarts the still timer`: 400 ms still, one sample at 100 deg/s, then 400 ms still. No nudge.

- [ ] **Step 3: Run the tests and confirm they fail.**

  Run: `cd android && JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ./gradlew test --tests 'dev.phonetennis.controller.motion.QuatTest' --tests 'dev.phonetennis.controller.motion.AimTest'`

  Expected: FAIL to compile, because `Quat`, `faceYaw` and the other names are not defined yet.

- [ ] **Step 4: Implement `Quat.kt` and `Aim.kt`, and add `MotionSample.rot`.** Use the signatures above. No Android imports.

- [ ] **Step 5: Run the tests again, then the whole unit suite.**

  Run: the same command, then `./gradlew test`
  Expected: PASS, and every existing test still compiles, because `rot` defaults to null.

- [ ] **Step 6: Commit.**

```bash
git add android/app/src/main/java/dev/phonetennis/controller/motion android/app/src/test/java/dev/phonetennis/controller/motion
git commit -m "feat(android): face-yaw math, gyro integration and aim re-centring"
```

---

### Task 3: Aim from swings, forward from calibration, and calibration storage

**Files:**
- Modify (all under `android/app/src/main/java/dev/phonetennis/controller/`):
  - `motion/SwingDetector.kt`: `Calibration`, `DetectedSwing`, `Active`, `push`, `finish`, `Calibrator.result`
  - `motion/MotionPipeline.kt`
  - `prefs/Prefs.kt`: `encodeCalibration`, `decodeCalibration`
- Test (all under `android/app/src/test/java/dev/phonetennis/controller/`):
  - `motion/SwingDetectorTest.kt`
  - `motion/CalibratorTest.kt`
  - `motion/MotionPipelineTest.kt`
  - `prefs/CalibrationCodecTest.kt`

**Interfaces:**
- Consumes from Task 2: `Quat`, `integrateGyro`, `forwardFromHold`, `AimTracker`, `MotionSample.rot`.
- Consumes from Task 1: `PhoneMsg.Swing(..., aim: Double? = null)`.
- Produces:
  - `data class Calibration(val neutralGrav: Vec3, val foreAxis: Vec3, val forwardDeg: Double? = null)`
  - `data class DetectedSwing(t, power, side, shot, val contact: Quat? = null)`
  - `MotionPipeline.observe(s: MotionSample)`: re-centring only, for the Waiting screen.
  - `MotionPipeline.push` keeps its signature. It now also re-centres, and sets `aim` on each `Swing`.
  - The calibration codec writes 6 numbers, or 7 with forward; decode accepts both.

**Contact orientation in `SwingDetector`:**
- When a swing starts, seed `q` from the **earliest** pre-window sample (or `s`) that has a non-null `rot`.
- Integrate every later sample, up to and including `s`, with `integrateGyro(q, sample, sample.t − previous.t)`.
- On each active sample, integrate first. If that sample is the new peak, store `contact = q`.
- `finish` puts `contact` on `DetectedSwing`. With no `rot` anywhere, `q` and `contact` stay null.

**Left-handed:** aim needs no change. The ±Z choice already handles either hand, so `MotionPipeline` swaps only `side`, as it does today.

- [ ] **Step 1: Write the failing tests.**
  - `SwingDetectorTest`:
    - `contact orientation comes from integrated gyro, not the stale fused reading`.
      - Build a `trace(peakDps = 1000.0, axis = Vec3(0.0, -1.0, 0.0), durationMs = 200, grav = UP)`. Copy every sample with `rot = facing(0.0)`; the frozen reading imitates fusion lag.
      - The detected swing's `faceYaw(contact!!, 0.0)` is between 45 and 60. The exact integral to the peak is about 50–55°.
    - `no rotation vector means swings without aim`: the plain `trace(...)` gives a swing with `contact == null`. Side, shot and power match what the existing tests expect for the same trace.
  - `CalibratorTest`:
    - Neutral samples carrying `rot = facing(12.0)` give `result()!!.forwardDeg` ≈ 12.
    - Neutral samples without `rot` give `forwardDeg == null`, and the result is otherwise still valid.
  - `MotionPipelineTest`:
    - `swing carries aim from the face at contact`: `CAL.copy(forwardDeg = 0.0)` with the integrated-gyro trace above. The emitted `Swing.aim` is in 45..60.
    - `no forward means no aim`: plain `CAL` gives `aim == null`.
    - `left-handed swaps side but not aim`: the same trace with `leftHanded = { true }` gives the same `aim` and the opposite `side`.
    - `observe re-centres between points`: `observe` 600 ms of still samples at `facing(20.0)`, then swing `trace(1000.0, axis = Vec3(0.0, 0.0, 1.0), 200, UP, t0 = 600)` with every sample's `rot = facing(20.0)`. A roll about the screen normal keeps the face heading at 20. The aim is ≈ 10, not ≈ 20. Exactly one nudge happens, at 500 ms; the next would be due at 1000 ms, after the swing begins at 900 ms.
  - `CalibrationCodecTest`:
    - `round trip with forward`: `Calibration(..., forwardDeg = -33.5)` round-trips.
    - `old six-number calibration decodes without forward`: `decodeCalibration("[0.1,-9.7,1.25,0.6,0.0,-0.8]")` equals `Calibration(Vec3(0.1,-9.7,1.25), Vec3(0.6,0.0,-0.8), null)`.
    - Without forward, the encoder still writes exactly 6 numbers.
    - `[1,2,3,4,5,6,7,8]` decodes to null.

- [ ] **Step 2: Run the tests and confirm they fail.**

  Run: `cd android && JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ./gradlew test --tests 'dev.phonetennis.controller.motion.*' --tests 'dev.phonetennis.controller.prefs.*'`

  Expected: FAIL to compile or fail on assertions.

- [ ] **Step 3: Implement it.**
  - `Calibrator.result()`: `forwardDeg = forwardFromHold(neutral.mapNotNull { it.rot })`.
  - `MotionPipeline`: create `AimTracker(cal.forwardDeg, cal.neutralGrav)`. `push` calls `observe(s)` first, then builds `Swing(..., aim = tracker.aimAt(swing.contact))`.
  - Codec:
    - `encodeCalibration` appends `forwardDeg` when it is non-null.
    - `decodeCalibration` accepts size 6 or 7, with all values finite. Index 6 becomes `forwardDeg`.

- [ ] **Step 4: Run all the unit tests and lint.**

  Run: `./gradlew test lint`
  Expected: all tests pass, and lint reports no new warnings beyond the current 17.

- [ ] **Step 5: Commit.**

```bash
git add android/app/src/main/java/dev/phonetennis/controller/motion android/app/src/main/java/dev/phonetennis/controller/prefs android/app/src/test/java/dev/phonetennis/controller
git commit -m "feat(android): swings carry racket-face aim; calibration stores forward"
```

---

### Task 4: Sensor wiring, setup text, README and an on-device check

**Files:**
- Modify (all under `android/app/src/main/java/dev/phonetennis/controller/`):
  - `sensors/SensorSource.kt`
  - `motion/MotionSample.kt`: `sampleFromAndroid`
  - `AppViewModel.kt`: `onSample`
  - `ui/SetupScreen.kt:17`
- Modify: `README.md`, the "How shots work" and "Play" sections.
- Test: `android/app/src/test/java/dev/phonetennis/controller/motion/AxisMappingTest.kt`

**Interfaces:**
- Consumes: `MotionSample.rot` and `Quat.fromRotationVector` (Task 2), `MotionPipeline.observe` (Task 3).
- Produces: `sampleFromAndroid(tMs: Double, gyroRadS: FloatArray, gravity: FloatArray, rotationVector: FloatArray? = null): MotionSample`. A null or short (fewer than 3 values) `rotationVector` means `rot = null`. With 4 or more values, the 4th is `w`.

- [ ] **Step 1: Write the failing test.** In `AxisMappingTest`:
  - `rotation vector maps to rot`:
    - `sampleFromAndroid(0.0, gyro, grav, floatArrayOf(0f, 0f, 0f, 1f)).rot` is the identity quaternion.
    - A 3-value array `floatArrayOf(0f, 0f, sin(π/4).toFloat())` gives a 90° rotation about Z: rotating (1, 0, 0) gives ≈ (0, 1, 0) within 1e-6.
    - No array gives `rot == null`.

- [ ] **Step 2: Run the test and confirm it fails.**

  Run: `cd android && JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ./gradlew test --tests 'dev.phonetennis.controller.motion.AxisMappingTest'`

  Expected: FAIL to compile.

- [ ] **Step 3: Implement the wiring.**
  - `SensorSource`:
    - Get the `TYPE_GAME_ROTATION_VECTOR` sensor, which may be null.
    - Register it at `SAMPLING_PERIOD_US`, on the same handler.
    - In `onSensorChanged`, branch explicitly by sensor type. The current `else` treats every non-gyro event as gravity, which would now catch rotation events. Store `rotation = event.values.copyOf(minOf(4, event.values.size))` and reset it to null in `start()`.
    - Pass it to `sampleFromAndroid`.
  - `AppViewModel.onSample`: after the rearm check:
    - if `u is UiState.Waiting`, call `p.observe(s)` and return
    - if `u !is UiState.Match`, return
    - otherwise call `p.push(s, prompt)`, as today
  - `SetupScreen`: the holding title becomes `"Hold still like a racket, screen facing the TV"`.
  - `README.md`:
    - In "How shots work", replace "Timing steers the ball" with aiming by pointing the screen: left, square or right of the TV. Say that timing still sets quality: NICE!, EARLY, LATE, WRONG SIDE. Keyboard players and older app versions still aim by timing.
    - In "Play" step 1, say to hold the phone with the screen facing the TV during the hold.
    - Mention that holding the phone still facing the TV keeps the aim centred.

- [ ] **Step 4: Run every check.**

  Run: `cd android && JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ./gradlew test lint`
  Expected: PASS, with no new lint warnings.

  Run: `npm test && npm run typecheck && npm run apk`
  Expected: all pass, and `dist-apk/phone-tennis.apk` is written. Don't print signing secrets.

- [ ] **Step 5: Check on the device, if the phone is connected through wireless adb.**
  - `adb devices` lists the phone. Run `adb install -r dist-apk/phone-tennis.apk`.
  - `adb shell dumpsys sensorservice | grep -i "game rotation"` should show the sensor active while the app is open on the Setup or Waiting screen.

  If the phone isn't connected, record "device check owed" in the report instead of skipping silently.

- [ ] **Step 6: Commit.**

```bash
git add android/app/src/main/java/dev/phonetennis/controller/sensors android/app/src/main/java/dev/phonetennis/controller/motion/MotionSample.kt android/app/src/main/java/dev/phonetennis/controller/AppViewModel.kt android/app/src/main/java/dev/phonetennis/controller/ui/SetupScreen.kt android/app/src/test/java/dev/phonetennis/controller/motion/AxisMappingTest.kt README.md
git commit -m "feat(android): read the game rotation vector, re-centre in the lobby, explain aiming"
```
