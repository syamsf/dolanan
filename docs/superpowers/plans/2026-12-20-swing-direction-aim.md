# Swing-Direction Aim Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Tennis forehands aim left / middle / right from where the racket points at contact, learned per player in calibration; timing stays the fallback.

**Architecture:** The phone sends `point` (racket direction at contact, degrees from the forward anchor) on every swing. A game-neutral `core/aim.ts` learns a per-player profile (median `point` per lane) from calibration steps whose demo has `aim`, checks separation, classifies a swing to its nearest lane, and stores profiles per game + player name in localStorage. The host turns a phone swing's `point` into `lane` with the player's profile; tennis's `resolveHit` uses `lane` instead of timing for the direction when present.

**Tech Stack:** TypeScript (Vitest), Kotlin (JUnit), shared JSON protocol fixtures.

**Spec:** the design agreed in conversation on 2026-12-20 (no separate spec file): racket direction at contact separated the user's three aims (left −62..+2°, middle +23..+36°, right +82..+87°); learned per player, saved on the laptop under the player name; forehands only; under 20° apart → timing.

## Global Constraints

- `src/core` never imports games (`tests/core/boundary.test.ts`).
- Protocol stays v4: `point` is optional and parsed leniently (a bad one is dropped, the swing still counts), range [-180, 180].
- Lanes come only from forehands (`side === 'fore'`); backhands, a missing `point`, or no profile → timing as now.
- `MIN_SEPARATION_DEG = 20`; at least 2 forehand readings per lane to learn.
- Commit only on gates: `npm test && npm run typecheck && npm run build`; Android `./gradlew test lint`.

## Review Focus

1. Angles wrap at ±180°: a lane near 180° must learn and classify correctly.
2. An old APK (no `point`) or no profile plays exactly as before (timing aim).
3. A later calibration with too-close aims removes the old profile; one that skipped the aim steps keeps it.
4. Team 1 (facing +z) aims left to its own left, not the screen's left.
5. A held wind-up replaced by the real swing carries the real swing's lane.

---

### Task 1: Phone sends `point` (protocol + Android)

**Files:** `src/shared/protocol.ts`, `protocol-fixtures/phone-to-server.json`, `android/.../protocol/Protocol.kt`, `android/.../motion/MotionPipeline.kt`, their tests.

- [ ] Fixtures: valid "swing with point" (`point: -29.5`); lenient "swing with point out of range" (`point: 200` dropped).
- [ ] TS parse keeps `point` in [-180, 180]; Kotlin `PhoneMsg.Swing.point: Double?`, validated the same; pipeline sets `point = tipDir` on every swing (not only in debug).
- [ ] Tests: fixtures (both sides), a MotionPipeline test that a swing with a rotation vector carries `point` equal to `dbg.tipDir`.

### Task 2: `core/aim.ts` — learn, classify, store

**Produces:** `type Lane = 'left' | 'middle' | 'right'`; `AimProfile = Record<Lane, number>`; `MIN_SEPARATION_DEG`; `learnAim(samples: {lane: Lane; point: number}[]): {profile: AimProfile} | {tooClose: [Lane, Lane]} | null`; `aimLane(profile: AimProfile | null, point: number | undefined, side): Lane | undefined`; `AimStore(storage: Pick<Storage,'getItem'|'setItem'|'removeItem'>)` with `get(game, name)`, `set(game, name, profile)`, `clear(game, name)`.

- [ ] Tests: medians per lane with an outlier; wrap at ±180; fewer than 2 per lane → null; two lanes under 20° → tooClose; nearest-lane classification incl. wrap; non-fore → undefined; store round-trip and a corrupt entry reads null.

### Task 3: Calibration learns and shows the aim

**Files:** `src/core/calibration.ts`, `src/host/phoneInput.ts`, `src/core/helpers.ts`, `src/core/ui.ts`, `src/host/main.ts`.

- [ ] `CalSwing`/`CalRecord` carry `point`; `CalibrationRun.aim()` = `learnAim` over forehand records with `point` in steps whose `demo.aim` is set.
- [ ] Done panel line: `aim: left −29°  middle +32°  right +84° ✓` or `aim: middle and right too close: matches aim by timing`; none when no aim data.
- [ ] Host on save: profile → `AimStore.set`; tooClose → `clear`; null → keep.

### Task 4: Matches aim forehands by lane

**Files:** `src/core/game.ts` (PlayerInput `lane?`), `src/host/phoneInput.ts`/`main.ts`, `src/games/tennis/index.ts`, `match.ts`, `shot.ts`.

- [ ] Host: `lane = aimLane(store.get(game.id, playerName), msg.point, msg.side)` into the input.
- [ ] Tennis: `pendingHuman` carries `lane` (a replacing swing brings its own); `resolveHit` with `lane`: `x = rightSign * {left:-1, middle:0, right:1}[lane] * 0.75 * (halfWidth - 0.6)`, `rightSign = team 0 ? +1 : −1`; weak still sprays.
- [ ] Tests: resolveHit lanes for both teams; no lane → timing unchanged; match test that a phone forehand with lane 'left' lands on the hitter's left.
