# Android Controller App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the web phone controller with a native Kotlin Android app. Add a
protocol version and `ready` handshake, a toss-and-hit serve with timing-based speed,
one judged swing per ball, and an http-only host with a `/join` landing page and APK download.

**Architecture:** The host (Vite + `ws` relay + Three.js + `src/sim`) keeps owning the
simulation. The Android app (`android/`, a standalone Gradle project) speaks the same JSON
protocol over `ws://host:port/ws`, detects swings and tosses from the gyroscope and gravity
sensors, and sends timestamped events. Shared JSON fixtures in `protocol-fixtures/` keep the
TypeScript and Kotlin sides of the protocol in step.

**Tech Stack:**
- Host: TypeScript (strict), Vite 8, `ws`, Three.js, `qrcode`, Vitest.
- Android: Kotlin (AGP 9 built-in Kotlin), Jetpack Compose (Material 3), OkHttp WebSocket,
  kotlinx.serialization, Google code scanner (Play services), JUnit 4.

**Spec:** `docs/superpowers/specs/2026-12-19-android-controller-design.md` (also the original
`docs/superpowers/specs/2026-12-19-phone-tennis-design.md` for the host game).

## Global Constraints

**Host project**
- Node 24, ES modules, TypeScript `strict`, explicit `.ts` import extensions.
- Runtime dependencies: only `three`, `ws`, `qrcode`. Dev dependencies: only `vite`, `vitest`,
  `typescript`, `@types/node`, `@types/ws`, `@types/three`, `@types/qrcode`.
  `@vitejs/plugin-basic-ssl` is removed in Task 9.

**Protocol**
- `PROTOCOL_VERSION = 2`.
- Any object with `type:'join'` is version-checked before its fields are validated. A missing
  or unequal `v` gets `{type:'error', reason:'outdated', v: 2}`.
- Phone times (`swing.t`, `serveReady.t`, `pong.p`) are milliseconds on one monotonic phone
  clock: on Android, `SystemClock.elapsedRealtimeNanos() / 1e6`.

**Android**
- Kotlin only. `applicationId` and package `dev.phonetennis.controller`. minSdk 26.
- Libraries: only Compose (via the BOM: ui, material3, activity-compose, ui-tooling-preview),
  `androidx.core:core-ktx`, `androidx.lifecycle` (runtime-compose / viewmodel-compose),
  OkHttp, kotlinx-serialization-json, kotlinx-coroutines (android + test),
  `com.google.android.gms:play-services-code-scanner`, JUnit 4.
  Any other library needs a recorded ruling.
- Versions verified against Google Maven / Maven Central on 2026-12-19, as starting points:
  - Gradle 9.9.4, AGP 9.5.3, Compose BOM 2026.12.00, OkHttp 5.5.1, code scanner 16.1.0.
  - AGP 9's built-in Kotlin is used (no `org.jetbrains.kotlin.android` plugin). The Compose
    compiler plugin (`org.jetbrains.kotlin.plugin.compose`) and the serialization plugin must
    use the **same version as the Kotlin Gradle plugin in use**.
  - Use Context7 or the official docs to confirm AGP/Gradle/JDK 25 compatibility. If
    something doesn't line up, pick the nearest compatible stable versions and record the
    ruling.
- Gyroscope input is rad/s and becomes deg/s before detection: beta = device x, gamma =
  device y, alpha = device z.
- Swing thresholds, unchanged from the web port: `startDps 250`, `fullDps 1200`,
  `refractoryMs 350`, `tiltDeg 25`, `topspinPower 0.75`, `preMs 150`. New: active-swing
  timeout `1000 ms`.
- Toss flick: the gravity angle from neutral rises by **≥ 35° within 300 ms**, ending
  screen-up (tilt > 0). Swings are suppressed for **250 ms** after a flick. One toss per serve
  prompt.
- Reconnect delay: 1000 ms while less than 10 000 ms have passed since the drop, then 3000 ms.
- Haptics (ms):
  - perfect: one 60 ms pulse;
  - good: one 35 ms pulse;
  - weak: two 15 ms pulses;
  - toss: one 20 ms pulse.
- No on-screen play buttons. A phone without `TYPE_GYROSCOPE` sees exactly: "This phone has no
  gyroscope, so it can't be used as a racket".
- Fixed texts:
  - "Update the app — ask the host for the latest APK"
  - "Update the laptop game"
  - "That isn't a Phone Tennis code"
  - "Didn't catch that — swing a bit harder"
- Everything original: no names, art, sounds or UI from existing games. The words "Nintendo"
  and "Switch" appear nowhere in the app or the host UI.

**Shared world rules (host)**
- Units are metres and seconds, y is up, the net is at z = 0. Team 0 is at z > 0.
- Slots 0 and 1 are team 0; slots 2 and 3 are team 1.

## Review Focus

1. **The phone's sensor clock isn't elapsedRealtime-based.** Swing times would be seconds off,
   and every swing would be judged wildly late or ignored. Expected: the app detects a skew of
   more than 100 ms at the first sensor event and falls back to arrival time. Pinned in Task 6
   (`SensorClockTest`).
2. **The app is backgrounded or the screen turns off mid-match.** Expected:
   - the socket closes;
   - the host pauses with "Waiting for NAME…";
   - on return the app rejoins with the same `clientId` and, with its saved calibration, sends
     `ready` at once;
   - the match resumes.

   Pinned in Task 2 (lobby ready state cleared on leave, set on ready) and Task 7
   (`PhoneSessionTest`: rejoin with a saved calibration sends `join` then `ready`).
3. **Old APK, new laptop (or the reverse).** Expected: a clear "Update …" message, never a
   silent hang or `badMessage`. Pinned in Task 1 (relay test: a join with no `v` or `v:1` gives
   `outdated` with `v:2`) and Task 5 (decoding `error/outdated` with `v`).
4. **A scanned QR or typed address that isn't ours.** Cases: a random URL, `https://` instead
   of `http://`, a missing port, port 0 or 70000, a lowercase room, a room of 3 letters.
   Expected: one clear error, no crash; a lowercase room is accepted after uppercasing. Pinned
   in Task 5 (`JoinTargetTest`).
5. **The toss misfires.** A slow raise must not toss. The flick itself must not register as a
   swing. A second flick in the same prompt must not toss twice. Pinned in Task 6
   (`TossDetectorTest`, `MotionPipelineTest`).

---

### Task 1: Protocol v2, fixtures and relay version check (host)

**Files:**
- Modify: `src/shared/protocol.ts`, `server/relay.ts`
- Create: `protocol-fixtures/phone-to-server.json`, `protocol-fixtures/server-to-phone.json`
- Test: `tests/shared/protocol.test.ts`, `tests/shared/fixtures.test.ts` (new),
  `tests/server/relay.test.ts`

**Interfaces:**
- Produces:
  - `export const PROTOCOL_VERSION = 2`.
  - `PhoneMsg` join becomes `{ type:'join'; v: number; room; name; clientId }`.
  - New `PhoneMsg` `{ type: 'ready' }`.
  - `ServerToPhone` error becomes
    `{ type:'error'; reason: 'noRoom'|'full'|'hostLeft'|'badMessage'|'outdated'; v?: number }`.
  - `parsePhoneMsg` returns the join with `v` and accepts `ready`.
  - The clock contract doc comment sits above `PhoneMsg`.
- Fixture format, consumed by Task 5:
  - `phone-to-server.json`: `{ "valid": [{ "name": string, "json": object }], "invalid": [{ "name": string, "raw": string }] }`.
    Valid entries are already normalised: the room is uppercase and the name trimmed and at
    most 12 characters.
  - `server-to-phone.json`: `{ "valid": [{ "name", "from": "host"|"server", "json" }], "invalid": [{ "name", "from": "host", "raw" }] }`.
  - Valid entries cover every message type at least once: join, swing (each side and shot),
    serveReady, pickTeam, pong, ready / joined, every error reason (outdated with `v`), state
    with nulls and with values, hit (each quality), ping.
  - Invalid entries cover a bad side, power 1.5, a room `AB1`, a clientId with spaces, a state
    with screen `"menu"`, and a hit with quality `"great"`.

- [ ] **Step 1: Write failing tests**
  - `protocol.test.ts`:
    - `parsePhoneMsg('{"type":"ready"}')` → `{type:'ready'}`.
    - A join with `v:2` keeps `v:2` in the result.
    - A join without `v` → `null` (the parser still requires `v`; the relay checks the version
      first).
  - `fixtures.test.ts`:
    - every `phone-to-server` valid `json`: `parsePhoneMsg(JSON.stringify(json))` deep-equals
      `json`;
    - every invalid `raw` → `null`;
    - every `server-to-phone` valid entry with `from:"host"`:
      `parseHostMsg(JSON.stringify({type:'toPhone', clientId:'c1', msg: json}))?.msg`
      deep-equals `json`;
    - every invalid `from:"host"` raw, wrapped the same way, → `null`.
  - `relay.test.ts`:
    - an unassigned conn sending `{"type":"join","room":"ABCD","name":"A","clientId":"c1"}`
      (no `v`) receives exactly `{"type":"error","reason":"outdated","v":2}`;
    - the same with `v:1`, and with `v:3`;
    - with `v:2` and an unknown room → `noRoom`, as before;
    - a member phone sending `{"type":"ready"}` → the host gets
      `{type:'fromPhone', clientId:'c1', msg:{type:'ready'}}`.
  - Update every existing join in tests (`relay.test.ts`, `plugin.test.ts`) to include `v: 2`.
- [ ] **Step 2: Run** `npx vitest run tests/shared tests/server`. Expected: FAIL on the new
  cases.
- [ ] **Step 3: Implement.**
  - The relay's unassigned-conn path parses the raw object once. If `type === 'join'` and
    `v !== PROTOCOL_VERSION`, it sends the outdated error and returns. Otherwise the flow is
    unchanged.
  - Write the fixtures and the clock contract comment (the contract text is under Global
    Constraints → Protocol).
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS. The web controller
  still compiles, because its join gets `v: PROTOCOL_VERSION` (one-line change in
  `src/controller/main.ts`; the controller is deleted in Task 9).
- [ ] **Step 5: Commit** `feat: protocol v2 (join version, ready, outdated) with shared fixtures`

### Task 2: Ready handshake in lobby and match (host)

**Files:**
- Modify: `src/host/lobby.ts`, `src/host/helpers.ts` (SlotCard), `src/host/ui.ts`,
  `src/host/main.ts`
- Test: `tests/host/lobby.test.ts`, `tests/host/helpers.test.ts`

**Interfaces:**
- Consumes: `PhoneMsg` `ready` (Task 1).
- Produces:
  - `LobbyPlayer.ready: boolean`.
  - `Lobby.setReady(clientId: string, ready: boolean): void`.
  - `SlotCard.ready: boolean`.

- [ ] **Step 1: Write failing tests** (`lobby.test.ts`):
  - a new join has `ready === false`;
  - `setReady(id, true)` sets it;
  - `leave(id)` clears it;
  - a rejoin (`join` with the same id) leaves it `false` until `setReady`;
  - in versus with both seated and connected, and one not ready:
    `canStart()` → `{ok:false, reason:'Waiting for Bo to finish setup'}` (that player's name);
  - once both are ready → `{ok:true}`;
  - an existing reason (e.g. "Versus needs two phones") still wins when it applies;
  - a benched player who isn't ready does not block.

  In `helpers.test.ts`, `slotCards` reports `ready` for human cards and `true` for AI/empty/off
  cards.
- [ ] **Step 2: Run** `npx vitest run tests/host`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **`canStart`:** the new not-ready reason comes after the existing checks pass.
  - **Keyboard players:** `main.ts` marks them ready right after `phoneJoined`.
  - **On a `ready` message:** `main.ts` calls `lobby.setReady(id, true)`, then:
    - in the lobby, `changed()`;
    - in a match with a seated slot, `session.joined(slot, name)`.
  - **A phone rejoining mid-match:** it no longer calls `session.joined` in `phoneJoined`.
    The pause lasts until its `ready` (the takeover deadline still applies).
  - **Lobby card UI:** a human card that isn't ready shows "Setting up…" under the name
    (class `slot-setup`).
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: ready handshake gates start and mid-match resume`

### Task 3: One swing per ball, serve speed tiers, power-serve flash (sim + host render)

**Files:**
- Modify: `src/sim/match.ts`, `src/sim/shot.ts`, `src/host/main.ts`,
  `src/host/render/ball.ts` (+ `scene.ts` pass-through)
- Test: `tests/sim/match.test.ts`, `tests/sim/shot.test.ts`

**Interfaces:**
- Produces:
  - `MatchEvent` `hit` gains `serve: boolean`.
  - `resolveServe` keeps its signature. Its speed now depends on timing quality through
    `SERVE_TIERS`.
  - `GameRenderer.powerServe(): void`: a short ball trail and flash (about 0.6 s).

`SERVE_TIERS` in `shot.ts` (values measured against the current solver on 2026-12-19: perfect
29–50 m/s, good 21–30, weak 18–24, all landing in the box):

```ts
export const SERVE_TIERS = {
  perfect: { clearance: 0.05, cap: 50 },
  good: { clearance: 0.3, cap: 38 },
  weak: { clearance: 0.6, cap: 28 },
} as const;
```

- [ ] **Step 1: Write failing tests.**
  - `shot.test.ts`, from a deuce-side serve position for team 0 at contact height 2.66 m,
    power 0.9, `rng` fixed:
    - launch speed `perfect > good > weak`;
    - with power 0.3, `perfect ≥ good ≥ weak`;
    - the perfect launch speed is ≤ 50 and ≥ 40;
    - perfect and good launches have their first bounce inside the receiver's service box
      (simulate with `simulate`).
  - `match.test.ts`:
    - **One swing per ball:** set up a rally (the existing test helpers), then give the owner
      a swing inside the gate but too early (it misses), then an on-time swing. Expected: no
      `hit` event from the second swing.
    - **Reset after a hit:** after the opponent's return the same player can swing again.
    - **Swings outside the gate don't count:** a swing outside the gate (`t >
      contactTime + window + grace`, or a non-owner) doesn't use up the attempt.
    - **Serves are exempt:** a serve whiff doesn't block the receiver's later return swing.
    - **Serve flag:** the `hit` event for a serve has `serve: true`; a rally hit has
      `serve: false`.
- [ ] **Step 2: Run** `npx vitest run tests/sim`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `Match` keeps `attempted: Set<number>`. It is cleared in `launch()` and on
    `enterServeWait()`.
  - In `applyInput`, after the owner/time gate passes: if `attempted.has(slot)` return, else
    add the slot and call `tryHit`. AI swings go through the same gate.
  - `resolveServe` picks the tier by quality and calls `solveShape(from, target,
    { clearance: tier.clearance, spin: 0 }, tier.cap)`. Weak keeps `SERVE.noise` scatter.
  - In `main.ts`, a serve `hit` with `quality === 'perfect'` → `renderer.powerServe()`, plus
    the label "POWER SERVE" instead of "NICE!".
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Then run the `?demo` smoke: load
  `/?demo` headless and confirm points still complete (the existing headless-screenshot
  approach is fine).
- [ ] **Step 5: Commit** `feat: one judged swing per ball; serve speed from toss timing`

### Task 4: Android project scaffold, signing and npm scripts

**Files:**
- Create:
  - `android/settings.gradle.kts`, `android/build.gradle.kts`, `android/gradle.properties`,
    `android/gradle/libs.versions.toml`, `android/gradlew`, `android/gradlew.bat`,
    `android/gradle/wrapper/*`;
  - `android/app/build.gradle.kts`, `android/app/src/main/AndroidManifest.xml`,
    `android/app/src/main/res/xml/network_security_config.xml`,
    `android/app/src/main/java/dev/phonetennis/controller/MainActivity.kt` (placeholder
    screen);
  - `android/app/src/test/java/dev/phonetennis/controller/SmokeTest.kt`,
    `android/keystore.properties.example`;
  - `scripts/apk.mjs`, `scripts/apk-keygen.mjs`.
- Modify: `package.json` (scripts `apk`, `apk:keygen`), `.gitignore`

**Interfaces:**
- Produces:
  - A Gradle project that builds with `cd android && ./gradlew test assembleRelease`.
  - Unit tests get the system property `fixtures` = absolute path of `protocol-fixtures/`
    (set in `testOptions.unitTests.all { … }`).
  - The manifest declares:
    - `INTERNET` and `VIBRATE` permissions;
    - `android:networkSecurityConfig` with `<base-config cleartextTrafficPermitted="true"/>`;
    - a portrait `MainActivity`, `launchMode="singleTask"`, with an intent filter for
      `phonetennis://join` (VIEW, DEFAULT, BROWSABLE).
  - The release `signingConfig` reads `android/keystore.properties`: `storeFile`,
    `storePassword`, `keyAlias`, `keyPassword`.

- [ ] **Step 1:** Generate the wrapper. Download Gradle 9.9.4 to a temp dir (no global
  install) and run `gradle wrapper --gradle-version 9.9.4` in `android/`. Commit the wrapper
  jar and scripts. `local.properties` gets `sdk.dir=/home/you/Android/Sdk` and is
  git-ignored.
- [ ] **Step 2:** Write the build files.
  - Use a version catalog.
  - compileSdk/targetSdk: the newest installed platform (36, 37.0 or 37.1) that AGP 9.5.3
    supports.
  - Set Java/Kotlin JVM target 17.
  - Enable Compose; apply the Compose and serialization plugins.
  - Release build: `minifyEnabled false` (keeps it simple; a ruling if changed).
- [ ] **Step 3:** Write the scripts.
  - **`scripts/apk-keygen.mjs`:**
    - creates `~/.config/phone-tennis/release.jks` with `keytool` (alias `phonetennis`,
      RSA 2048, validity 10000 days, a random 24-character password used for store and key);
    - writes `android/keystore.properties`;
    - refuses to overwrite an existing keystore and prints where it is and "back this file up".
  - **`scripts/apk.mjs`:**
    - fails with "No signing key — run npm run apk:keygen first" if
      `android/keystore.properties` or its `storeFile` is missing;
    - otherwise runs `./gradlew test assembleRelease` in `android/`;
    - copies the release APK to `dist-apk/phone-tennis.apk`.
  - **`.gitignore`:** add `dist-apk/`, `android/keystore.properties`, `android/local.properties`,
    `android/.gradle/`, `android/build/`, `android/app/build/`, `*.jks`.
- [ ] **Step 4: Verify.**
  - `cd android && ./gradlew test assembleDebug` → BUILD SUCCESSFUL (`SmokeTest` asserts
    `1 + 1 == 2`).
  - `npm run apk` without a keystore → the exact "No signing key" message, exit code ≠ 0.
  - Run `npm run apk:keygen` once (Ruling: this creates the user's real release key at
    `~/.config/phone-tennis/release.jks`), then `npm run apk` → `dist-apk/phone-tennis.apk`
    exists.
  - `~/Android/Sdk/build-tools/<ver>/apksigner verify --print-certs dist-apk/phone-tennis.apk`
    succeeds.
- [ ] **Step 5: Commit** `feat: android project scaffold with release signing and npm run apk`
  (never commit the keystore or `keystore.properties`).

### Task 5: Kotlin protocol codec, join-target parsing, reconnect backoff

**Files:**
- Create in `android/app/src/main/java/dev/phonetennis/controller/`:
  - `protocol/Protocol.kt`
  - `join/JoinTarget.kt`
  - `net/Backoff.kt`
- Test in `android/app/src/test/java/dev/phonetennis/controller/`:
  - `protocol/ProtocolFixturesTest.kt`
  - `join/JoinTargetTest.kt`
  - `net/BackoffTest.kt`

**Interfaces:**
- Consumes: `protocol-fixtures/*.json` (Task 1). Read it via `System.getProperty("fixtures")`.
- Produces:
  - `const val PROTOCOL_VERSION = 2`.
  - `sealed interface PhoneMsg`, a kotlinx `@Serializable` sealed hierarchy using the default
    `"type"` discriminator:
    - `Join(v: Int, room: String, name: String, clientId: String)`;
    - `Swing(t: Double, power: Double, side: String, shot: String)`;
    - `ServeReady(t: Double)`;
    - `PickTeam(team: Int)`;
    - `Pong(id: Double, h0: Double, p: Double)`;
    - `Ready`.
  - `fun encode(m: PhoneMsg): String` and `fun decodePhoneMsg(raw: String): PhoneMsg?`. The
    decoder exists only so the fixtures can be checked.
  - `sealed interface ToPhone`:
    - `Joined(room)`;
    - `Error(reason: String, v: Int? = null)`;
    - `State(screen: String, slot: Int?, team: Int?, score: String, prompt: String?, banner: String?)`;
    - `Hit(quality: String)`;
    - `Ping(id: Double, h0: Double)`.
  - `fun decodeToPhone(raw: String): ToPhone?`. It ignores unknown keys, and returns null for
    malformed JSON, an unknown type, a screen outside lobby|match|paused|results, a quality
    outside perfect|good|weak, a prompt other than null|"serve", or a team outside null|0|1.
  - `data class JoinTarget(val host: String, val port: Int, val room: String?)`, with:
    - `fun parseJoinLink(text: String): JoinTarget?`. It accepts
      `http://HOST:PORT/join?room=XXXX` and `phonetennis://join?host=HOST&port=PORT&room=XXXX`,
      using `java.net.URI`.
    - `fun parseAddress(text: String): Pair<String, Int>?`. Input is `HOST:PORT`; trim it.
      HOST is an IPv4 literal or a hostname made of `[A-Za-z0-9.-]`; PORT is 1–65535.
    - `fun normalizeRoom(text: String): String?`. Trim, uppercase, then `^[A-Z]{4}$`.
  - `fun reconnectDelayMs(sinceDropMs: Long): Long`: 1000 while `sinceDropMs < 10_000`,
    otherwise 3000.

- [ ] **Step 1: Write failing tests.**
  - `ProtocolFixturesTest`:
    - every phone-to-server valid `json` → `decodePhoneMsg` non-null, and
      `encode(decoded)` equals `json` as a JSON tree (numbers compared by value);
    - every server-to-phone valid `json` (both `from` values) → `decodeToPhone` non-null;
    - every server-to-phone invalid `raw` → null;
    - `decodeToPhone("""{"type":"error","reason":"outdated","v":2}""")` ==
      `Error("outdated", 2)`.
  - `JoinTargetTest`:
    - `http://192.168.1.20:5173/join?room=ABCD` → `("192.168.1.20", 5173, "ABCD")`;
    - `phonetennis://join?host=10.0.0.5&port=5173&room=abcd` → room `"ABCD"`;
    - null for `https://192.168.1.20:5173/join?room=ABCD`, `http://192.168.1.20/join?room=ABCD`
      (no port), port `0`, port `70000`, `http://example.com:5173/other`, `room=ABC`, and
      `hello`;
    - `parseAddress(" 192.168.1.20:5173 ")` → `("192.168.1.20", 5173)`;
    - `parseAddress("laptop.local:5173")` is accepted;
    - `parseAddress("192.168.1.20")` → null;
    - `normalizeRoom(" abcd ")` → `"ABCD"`.
  - `BackoffTest`: 0 → 1000, 9999 → 1000, 10000 → 3000, 60000 → 3000.
- [ ] **Step 2: Run** `cd android && ./gradlew test`. Expected: FAIL.
- [ ] **Step 3: Implement** to pass. `Json { ignoreUnknownKeys = true; explicitNulls = true }`,
  with validation in `decodeToPhone`.
- [ ] **Step 4: Run** `./gradlew test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(android): protocol codec, join links and backoff`

### Task 6: Motion: swing detector port, calibration, toss flick, sensor clock

**Files:**
- Create in `android/app/src/main/java/dev/phonetennis/controller/motion/`:
  - `Vec.kt`, `MotionSample.kt`
  - `SwingDetector.kt` (with `Calibrator` and `SwingConfig`)
  - `TossDetector.kt`, `MotionPipeline.kt`, `SensorClock.kt`
- Test (same package under `src/test`):
  - `SwingDetectorTest.kt`, `CalibratorTest.kt`, `TossDetectorTest.kt`
  - `MotionPipelineTest.kt`, `SensorClockTest.kt`, `AxisMappingTest.kt`

**Interfaces:**
- Consumes: the algorithm in `src/controller/swing.ts` and `src/controller/motion.ts`
  (port them faithfully), and the cases in `tests/controller/swing.test.ts` and
  `tests/controller/motion.test.ts` (port every case).
- Produces:
  - `data class Vec3(x: Double, y: Double, z: Double)`.
  - `data class MotionSample(t: Double /*ms*/, a: Double, b: Double, g: Double /*deg/s*/, grav: Vec3)`.
  - `fun sampleFromAndroid(tMs: Double, gyroRadS: FloatArray, gravity: FloatArray): MotionSample`.
    b = x·180/π, g = y·180/π, a = z·180/π; grav = the gravity array as-is.
  - `data class Calibration(neutralGrav: Vec3, foreAxis: Vec3)`.
  - `class SwingDetector(cal: Calibration)` with `fun push(s: MotionSample): DetectedSwing?`
    and `fun suppressUntil(tMs: Double)`.
  - `data class DetectedSwing(t: Double, power: Double, side: String /*fore|back*/, shot: String)`.
  - `class Calibrator` with `pushNeutral`, `pushForehand`, and `result(): Calibration?`.
  - `fun angleBetween(a: Vec3, b: Vec3): Double` (degrees).
  - `class TossDetector(neutral: Vec3)` with `fun update(s: MotionSample): Boolean` (true once
    on a flick) and `fun reset()`.
  - `class MotionPipeline(cal: Calibration, leftHanded: () -> Boolean)` with
    `fun push(s: MotionSample, servePrompt: Boolean): List<PhoneMsg>`. It returns `Swing` and
    `ServeReady` messages with side flipped when left-handed, and suppresses swings for 250 ms
    after a toss. Call `onPromptChanged(prompt: Boolean)` to reset the toss detector when the
    prompt clears.
  - `object SensorClock` with
    `fun chooseBase(firstEventNanos: Long, nowElapsedNanos: Long): Base /*SENSOR|ARRIVAL*/`
    (SENSOR when |diff| ≤ 100 ms) and
    `fun eventMs(base: Base, eventNanos: Long, arrivalElapsedNanos: Long): Double`.
- Algorithm the port doesn't determine (toss):
  - keep the last 300 ms of `(t, angleBetween(grav, neutral), signedTiltUp)`;
  - fire when `angle_now − min(angle over window) ≥ 35` and the current gravity is tilted
    screen-up relative to neutral (`grav.z/|grav| > neutral.z/|neutral|`), and it hasn't
    fired since the last `reset()`.

- [ ] **Step 1: Write failing tests.**
  - **Ported swing/calibration cases:**
    - below threshold;
    - a 1200 dps forehand → power 1 and fore;
    - the opposite axis → back;
    - power scaling;
    - a double peak within 350 ms counts once;
    - two swings 500 ms apart count twice;
    - shot from tilt and power;
    - the three Calibrator cases.
  - **New swing cases:**
    - **Timeout:** a rotation held at ≥ 600 dps for 1200 ms with no drop below 60% finishes
      with exactly one swing, at or before t₀ + 1000 ms.
    - **Axis mapping:** gyro `[1, 0, 0]` rad/s → b ≈ 57.2958 with a = g = 0.
  - **Toss:**
    - a rise from neutral to 50° over 200 ms → `true` once;
    - the same rise over 1000 ms → never;
    - a second flick before `reset()` → false;
    - a 50° rise tilted screen-down → false.
  - **Pipeline:**
    - with a serve prompt, a flick trace that also exceeds 250 dps produces `[ServeReady]` and
      no `Swing` within 250 ms;
    - a swing 400 ms after the flick produces `Swing`;
    - left-handed flips fore→back.
  - **Sensor clock:** diff 50 ms → SENSOR; diff 5 s → ARRIVAL; `eventMs` returns
    `eventNanos/1e6` for SENSOR and `arrivalElapsedNanos/1e6` for ARRIVAL.
- [ ] **Step 2: Run** `./gradlew test`. Expected: FAIL.
- [ ] **Step 3: Implement** to pass (pure Kotlin, no Android imports in `motion/`).
- [ ] **Step 4: Run** `./gradlew test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(android): swing detector port, toss flick, sensor clock`

### Task 7: Connection and phone session state machine

**Files:**
- Create in `android/app/src/main/java/dev/phonetennis/controller/`:
  - `net/WsConnector.kt` (interface + OkHttp implementation)
  - `session/PhoneSession.kt`, `session/UiState.kt`
- Test: `android/app/src/test/java/dev/phonetennis/controller/session/PhoneSessionTest.kt`

**Interfaces:**
- Consumes: `encode`/`decodeToPhone`, `JoinTarget`, `reconnectDelayMs` (Task 5), and
  `Calibration` (Task 6).
- Produces:
  - `interface WsConnector { fun connect(url: String, listener: WsListener): WsHandle }`.
  - `interface WsListener { fun onOpen(); fun onMessage(text: String); fun onClosed() }`.
  - `interface WsHandle { fun send(text: String): Boolean; fun close() }`.
  - `class OkHttpConnector : WsConnector`. Its `OkHttpClient` has a 10 s ping interval and a
    5 s connect timeout.
  - `class PhoneSession(connector: WsConnector, clockMs: () -> Double, scope: CoroutineScope)`:
    - `val ui: StateFlow<UiState>`
    - `fun join(target: JoinTarget, name: String, clientId: String, calibration: Calibration?)`
    - `fun calibrated(c: Calibration)`: sends `Ready`
    - `fun send(m: PhoneMsg)`
    - `fun pickTeam(team: Int)`
    - `fun pause()`: closes the socket, no reconnect
    - `fun resume()`: reconnects and rejoins
    - `fun leave()`: back to the join screen
  - `sealed interface UiState`:
    - `Join(error: String?)`
    - `Connecting`
    - `Reconnecting`
    - `NeedsCalibration`
    - `Waiting(state: ToPhone.State?)`
    - `Match(state: ToPhone.State)`
    - `Results(state: ToPhone.State)`
    - `Fatal(text: String)`
- Behaviour:
  - **Pings:** a host `Ping` is answered at once with `Pong(id, h0, clockMs())`.
  - **On `Joined`:** with a calibration → send `Ready` and go to `Waiting`; without one →
    `NeedsCalibration`.
  - **`State` routing:** a `State` maps to Waiting (lobby), Match (match or paused) or Results.
  - **Socket drops:** a drop without a fatal error → `Reconnecting`. Retry after
    `reconnectDelayMs(since drop)`. On reopen, resend `Join`.
  - **Fatal errors:**
    - `noRoom` → "Room not found — check the code on the big screen"
    - `full` → "This game already has 4 players"
    - `hostLeft` → "Game closed on the big screen"
    - `outdated` with `v` < `PROTOCOL_VERSION` → "Update the laptop game"
    - `outdated` otherwise → "Update the app — ask the host for the latest APK"

    Each one goes to `Fatal`, with no retry.
  - **`badMessage`** is logged and ignored.

- [ ] **Step 1: Write failing tests** with a fake connector and
  `kotlinx-coroutines-test` virtual time:
  - **Join:** `join` opens `ws://10.0.0.5:5173/ws` and sends a `Join` with `v:2`.
  - **Joined, calibrated:** `Joined` with a saved calibration → the sent list ends with
    `{"type":"ready"}` and the UI is `Waiting`.
  - **Joined, not calibrated:** no calibration → `NeedsCalibration`; then `calibrated(c)`
    sends ready.
  - **Ping:** `Ping(7, 100)` → `Pong(7, 100, clockMs())`.
  - **Reconnect:** a drop → `Reconnecting`; reconnect attempts at virtual 1000, 2000, … ms,
    then every 3000 ms after 10 s; on reopen it rejoins and resends ready.
  - **Fatal error:** `Error("full")` then a close → `Fatal("This game already has 4 players")`
    and no further connect calls.
  - **Outdated:** `Error("outdated", 3)` → the "Update the laptop game" text.
  - **Pause/resume:** `pause()` closes with no reconnect; `resume()` connects and rejoins.
  - **State routing:** `State` with screen `paused` → `Match`.
- [ ] **Step 2: Run** `./gradlew test`. Expected: FAIL.
- [ ] **Step 3: Implement** to pass.
- [ ] **Step 4: Run** `./gradlew test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(android): websocket session with rejoin, ready and reconnect`

### Task 8: Screens, sensors, preferences, scanner, haptics

**Files:**
- Create in `android/app/src/main/java/dev/phonetennis/controller/`:
  - `MainActivity.kt` (replaces the placeholder)
  - `ui/` (Compose screens + theme)
  - `sensors/SensorSource.kt`, `prefs/Prefs.kt`, `haptics/Haptics.kt`,
    `scan/Scanner.kt`, `AppViewModel.kt`
- Modify: `android/app/build.gradle.kts` (dependencies)
- Test: `android/app/src/test/java/dev/phonetennis/controller/prefs/CalibrationCodecTest.kt`

**Interfaces:**
- Consumes: `PhoneSession`/`UiState` (Task 7), `MotionPipeline`/`Calibrator`/
  `SensorClock`/`sampleFromAndroid` (Task 6), and `parseJoinLink`/`parseAddress`/
  `normalizeRoom` (Task 5).
- Produces:
  - `Prefs`: SharedPreferences holding `clientId` (a UUID made once), `name`, `lastAddress`,
    `leftHanded`, and `calibration`.
  - `fun encodeCalibration(c: Calibration): String` and
    `fun decodeCalibration(s: String?): Calibration?` (JSON; null on garbage).
- Behaviour:
  - **Startup:** with no `TYPE_GYROSCOPE` (`SensorManager.getDefaultSensor == null`), the app
    shows only the no-gyroscope text.
  - **`SensorSource`:**
    - registers `TYPE_GYROSCOPE` and `TYPE_GRAVITY` (falling back to `TYPE_ACCELEROMETER`) at
      `SENSOR_DELAY_FASTEST`;
    - pairs the latest gravity with each gyro event;
    - stamps samples with `SensorClock` (base chosen at the first event);
    - is active only in Setup / Waiting / Match.
  - **Screens:** as sketched in the spec.
    - **Join:**
      - "Scan code" uses `GmsBarcodeScanning` with `FORMAT_QR_CODE`. A result goes through
        `parseJoinLink`, else "That isn't a Phone Tennis code". Scanner unavailable → a short
        message pointing to manual entry.
      - Address and room fields, name, the Left-handed switch, and Join.
    - **Setup** (calibration):
      - hold still for 1 s, then a forehand;
      - after 5 s with no result, "Didn't catch that — swing a bit harder", and keep waiting;
      - a "Start over" text button.
    - **Waiting:** name, team (no latency dot), Team A/B buttons, Left-handed switch,
      "Recalibrate", and the banner.
    - **Match:** score, "Flick up to toss, then swing" when the prompt is `serve`, the banner,
      and a full-screen colour flash on `Hit`.
    - **Results:** score + "Waiting for the host".
    - **Fatal:** the text + "Back to join".
  - **Deep links:** the deep-link intent (cold start or `onNewIntent`) fills the target and
    auto-joins if a name is saved; otherwise it focuses the name field.
  - **Lifecycle:** `ON_STOP` → `session.pause()`; `ON_START` → `session.resume()`, if it was
    joined.
  - **Screen awake:** `FLAG_KEEP_SCREEN_ON` while in Setup / Waiting / Match.
  - **Haptics:** `Haptics` plays the Global Constraints patterns through `VibratorManager`
    (API 31+) or `Vibrator`.
  - **Look:** an original look, a dark court-green background, and the host's team colours.

- [ ] **Step 1: Write a failing test** (`CalibrationCodecTest`): the round trip of a
  calibration; `decodeCalibration("x")` → null; `decodeCalibration(null)` → null.
- [ ] **Step 2: Run** `./gradlew test`. Expected: FAIL.
- [ ] **Step 3: Implement** the screens and wiring.
- [ ] **Step 4: Verify.**
  - Run `./gradlew test assembleDebug lint`: tests pass, the build succeeds, and lint reports
    no errors (warnings allowed, listed in the report).
  - If `adb devices` lists a device: `adb install -r` the debug APK, then
    `adb shell am start -W -a android.intent.action.VIEW -d "phonetennis://join?host=10.0.0.1&port=5173&room=ABCD"`,
    and confirm with `adb shell dumpsys activity activities | grep phonetennis` that it
    launched. Otherwise note "no device attached" in the report.
- [ ] **Step 5: Commit** `feat(android): screens, sensors, scanner, haptics and preferences`

### Task 9: Remove the web controller and HTTPS; `/join` page and APK route (host)

**Files:**
- Delete: `play/`, `src/controller/`, `tests/controller/`
- Create: `server/join-page.ts`, `tests/server/join-page.test.ts`
- Modify:
  - `vite.config.ts` (drop `basicSsl` and the `play` input)
  - `package.json` (uninstall `@vitejs/plugin-basic-ssl`)
  - `server/plugin.ts` (routes for dev and preview)
  - `src/host/helpers.ts` (`joinUrl`)
  - `tests/host/helpers.test.ts`, `tests/server/plugin.test.ts`

**Interfaces:**
- Produces:
  - `joinUrl(lanIp: string | null, hostname: string, port: string, room: string): string`
    → `http://HOST[:PORT]/join?room=ROOM`. HOST is `hostname` if it is a non-loopback IPv4
    literal, else `lanIp ?? hostname`.
  - `joinPageHtml(o: { host: string; port: number; room: string | null; apk: boolean }): string`.
    When the room is valid, it contains the room code and the "Open Phone Tennis" link
    `intent://join?host=H&port=P&room=R#Intent;scheme=phonetennis;package=dev.phonetennis.controller;S.browser_fallback_url=<encodeURIComponent(http://H:P/phone-tennis.apk)>;end`.
    It contains "Download the app" → `/phone-tennis.apk` when `apk`, else
    "APK not built yet — run npm run apk". With a null room it gives no intent link and says
    "Ask for the room code on the big screen". All interpolated values are HTML-escaped.
  - **Plugin routes**, registered in both `configureServer` and `configurePreviewServer`:
    - `GET /join?room=…`: room through `/^[A-Z]{4}$/` after uppercasing, else null;
      host/port from the `Host` header, validated as `[A-Za-z0-9.-]+(:\d{1,5})?`, else 400.
    - `GET /phone-tennis.apk`: streams `<root>/dist-apk/phone-tennis.apk` with
      `Content-Type: application/vnd.android.package-archive` and
      `Content-Disposition: attachment; filename="phone-tennis.apk"`. If missing: 404, text
      "APK not built yet — run npm run apk".
    - `/api/info` keeps working in dev, and is also added to preview.

- [ ] **Step 1: Write failing tests.**
  - **`helpers.test.ts`:**
    - `joinUrl(null, '192.168.1.20', '5173', 'ABCD')` → `http://192.168.1.20:5173/join?room=ABCD`;
    - `joinUrl('192.168.1.20', 'localhost', '5173', 'ABCD')` → the LAN IP;
    - `joinUrl('192.168.1.20', 'laptop.local', '5173', 'ABCD')` → the LAN IP;
    - `joinUrl(null, 'laptop.local', '5173', 'ABCD')` → `laptop.local`.
  - **`join-page.test.ts`:**
    - the intent link exactly as specified for host `192.168.1.20`, port 5173, room `ABCD`;
    - `apk:false` → the not-built text;
    - a null room → no `intent://`.
  - **`plugin.test.ts`:**
    - `GET /join?room=abcd` → 200 HTML containing `room=ABCD`;
    - `GET /phone-tennis.apk` with no file → 404 and the text;
    - with a temp root containing `dist-apk/phone-tennis.apk` (bytes `PK..`) → 200, with the
      Content-Type header and the same bytes.
- [ ] **Step 2: Run** `npx vitest run tests/server tests/host`. Expected: FAIL.
- [ ] **Step 3: Implement.** Also delete the controller files and the build input, and
  uninstall basic-ssl.
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run build`. Expected: PASS, no
  warnings. Then run `npm run dev`, `curl http://127.0.0.1:5173/join?room=ABCD`, check the
  HTML, and stop the server you started.
- [ ] **Step 5: Commit** `feat: http-only host with /join landing page and APK download; remove web controller`

### Task 10: README and end-to-end build check

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-12-19-phone-tennis-design.md`. Only add a one-line
  "Superseded for the phone client by 2026-12-19-android-controller-design.md" note at the
  top.

- [ ] **Step 1:** Rewrite the README's run and phone sections.
  - **Running:** plain http, no certificate step.
  - **Building and installing the app:**
    - `npm run apk:keygen` once, then back up `~/.config/phone-tennis/release.jks`; losing it
      means friends must uninstall before the next update;
    - `npm run apk` builds `dist-apk/phone-tennis.apk`.
  - **How friends install it:**
    - scan the QR code → "Download the app", or receive the file;
    - allow "install unknown apps" once.
  - **Joining:** scan with the camera, use the in-app scanner, or enter the address and room
    by hand.
  - **How to play:**
    - calibrate;
    - swing;
    - flick up to toss, swing at the top of the toss — the peak gives a power serve;
    - the left-handed switch.
  - **Troubleshooting:**
    - same Wi-Fi;
    - guest networks block devices from seeing each other;
    - phones without Google Play services: enter the address manually;
    - phones without a gyroscope can't play;
    - "Update the app/laptop" messages.
- [ ] **Step 2: Verify everything.**
  - `npm test`, `npm run typecheck`, `npm run build` → all clean.
  - `npm run apk` → it builds the signed APK and runs the Android unit tests.
  - Grep the repo (excluding `node_modules`, `docs/`) for `/play/`, `basicSsl`, `https://`
    in source, and `Nintendo` → none.
- [ ] **Step 3: Commit** `docs: readme for the Android app`
