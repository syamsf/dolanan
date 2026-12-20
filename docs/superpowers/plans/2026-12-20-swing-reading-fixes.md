# Swing Reading Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Fix the swing readings that the calibration data showed to be wrong. The wind-up must
not stand in for the swing, tennis aim and spin must stop reading noise, and the badminton swing
zone should come from the shuttle's height.

**Architecture:** The phone's swing detector stops discarding a stronger swing that follows a
weaker, opposite one. On the laptop, a shared core rule lets that stronger swing replace the
wind-up, both in matches and in calibration. Tennis aim goes back to timing; tennis lob and slice
need a very clear face tilt. Badminton picks its zone from the contact height and asks the
phone's tip only near a zone boundary. The phone also logs a new debug signal: how the racket tip
moves up or down at contact.

**Tech Stack:** TypeScript 7, Vitest, Kotlin (Android, JUnit), protocol v4 (no version bump: the
new debug field is optional and parsed leniently).

**Spec:** the approved proposals F, C, D, A and E from the calibration analysis of 2026-12-20
(four badminton runs and two tennis runs). B, a personal power line, is parked. The decisions are
recorded here, and this plan is their record.

## Evidence (calibration files, git-ignored)

- **Wind-up (F).** In tennis run 2, all 4 forehands read as weak backhands (power 0.20–0.57,
  moving backwards). Most other weak swings read as backhands too.
  - `SwingDetector` starts a swing at 400 dps, so a brisk backswing qualifies.
  - It then drops any opposite turn within `RETURN_MS` 1200 ms, which throws away the real swing.
- **Aim (C).** Across 4 runs the face aim never followed left, middle or right. It was right 11/30
  in tennis, about chance.
- **Spin (D).** The face tilt at contact is noise. Plain forehands reached +69°, slice swings +38°,
  and topspin swings went anywhere from −65° to +71°.
- **Zone (A).** Across 3 badminton runs, no phone signal at contact separates underhand from waist.
  Overheads are reliable.

## Global Constraints

- `src/core` never imports from `src/games`, and no game imports another
  (`tests/core/boundary.test.ts`).
- TypeScript strict, with `.ts` import extensions.
- Gate: `npm test && npm run typecheck && npm run build`.
- Android gate: `cd android && JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ./gradlew test lint`.
- No Claude attribution in commits.
- Never print or commit the keystore or `android/keystore.properties`.

## Review Focus

1. **A follow-through after a real swing** is weaker and opposite. It must still be dropped (phone)
   and must never replace the swing (laptop).
2. **Keyboard swings** (`side: 'auto'`) never replace one another.
3. **A wind-up before the timing window** is ignored as today. The real swing is then judged
   normally.
4. **Replacement happens only before contact.** A swing already struck is never undone.
5. **Badminton AI and serve shots** set `shot` explicitly, so they must not change.

---

### Task 1: Phone, a stronger opposite swing is the swing (F1)

**Files:** `android/.../motion/SwingDetector.kt`, `android/.../motion/SwingDetectorTest.kt`

- [ ] **Test** `strongerOppositeSwingAfterAWindUpIsKept`. Feed a back trace with peak 600, then a
  fore trace with peak 1200 whose peak comes 300 ms later. Expected sides: `["back", "fore"]`.
  The existing `armComingBackWithinReturnWindowIsIgnored` must still pass.
- [ ] **Test** `swingStartingInsideTheRefractoryAfterAWindUpKeepsItsPeak`. The forward swing above
  begins before `blockedUntil`. Its detected power is 1.0 and its `t` is the true peak.
- [ ] **Implement.**
  - Keep `lastPeakDps`.
  - Drop an opposite swing within `RETURN_MS` only when `peak <= lastPeakDps`.
  - Let a swing start during the refractory when its axis is opposite to `lastAxis`.
- [ ] Run the Android gate, then commit `fix(android): a stronger swing after a wind-up is kept`.

### Task 2: Laptop, the swing replaces its wind-up (F2, F3)

**Files:**
- Create `src/core/windup.ts`, tested in `tests/core/windup.test.ts`.
- Modify `src/games/tennis/match.ts`, `src/games/badminton/match.ts` and `src/core/calibration.ts`.
- Add tests to `tests/games/tennis/match.test.ts`, `tests/games/badminton/match.test.ts` and
  `tests/core/calibration.test.ts`.

**Interfaces:**
- `export const WINDUP_MS = 700`
- `export function supersedes(prev: SwingMark, next: SwingMark): boolean`, where `SwingMark` is
  `{ ms: number; side: SwingSide; power: number }`.
  - It returns true when `next.ms - prev.ms` is in [0, WINDUP_MS].
  - Both sides must be fore or back, and they must differ.
  - `next.power` must be greater than `prev.power`.

- [ ] **Tests:**
  - `supersedes` truth table: `auto` never supersedes; equal power never; a gap over 700 ms never;
    a weaker or same-side swing never.
  - Tennis: a weak wind-up in the window (back, power 0.3, at −0.2 s) is replaced by the strong
    real swing (expected side, power 0.9, at −0.04 s). The hit's quality is not 'weak', and its
    timing is 'early'.
  - Tennis: a weaker swing after a pending one changes nothing.
  - Badminton: the same replacement case.
  - Calibration: wind-up then swing within 700 ms gives one record, the stronger one. This holds
    even when the wind-up completed the step and the run advanced. It keeps the wind-up's toss
    flag.
- [ ] **Implement.**
  - In both matches: when `attempted` already has the slot and `pendingHuman` belongs to it, and
    the new swing supersedes it, replace `pendingHuman` (new `dt`, power, side, shot).
  - In `CalibrationRun.swing`: when the last record supersedes-matches, overwrite it in place and
    don't count it again.
- [ ] Run the gate, then commit `fix: a swing replaces the wind-up before it`.

### Task 3: Tennis aim by timing (C)

**Files:** `src/games/tennis/shot.ts`, `src/games/tennis/match.ts`, and tests (`shot.test.ts`,
`match.test.ts`).

- [ ] **Test:** `resolveHit` ignores `aim`. With aim −50, 0 or +50 the target x is the same, and
  timing still steers. Replace the match test "a phone swing with aim steers the ball for team 1
  too" with "a phone swing's face aim no longer steers; timing does".
- [ ] **Implement:** remove the aim branch and the `aim` field from `HitInput` and the match's swing
  records. `AIM` stays, because calibration still uses it.
- [ ] Run the gate, then commit `fix(tennis): aim by timing again; face aim stays in calibration only`.

### Task 4: Tennis lob and slice need a clear face tilt (D)

**Files:** `SwingDetector.kt` (`TILT_DEG` 25 → 60), `SwingDetectorTest.kt`.

- [ ] **Test:** update `shotTypeFollowsTiltAndPower` and `faceTiltAtContactPicksLobAndSlice`.
  A tilt of 70 gives lob or slice, while 40 gives topspin (power 1) or flat (power 0.33).
- [ ] Run the Android gate, then commit `fix(android): lob and slice only on a clear face tilt`.

### Task 5: Badminton zone from the shuttle's height (A)

**Files:** `src/games/badminton/shots.ts`, `src/games/badminton/calibration.ts`, and tests
(`shots.test.ts`, `match.test.ts`).

**Interfaces:**
- `export type Zone = 'overhead' | 'middle' | 'underhand'`
- `export const NEAR = 0.25` (m)
- `tipZone(tip: number): Zone`
- `hitZone(tip: number | undefined, contactY: number): Zone`
- `shotFor(zone: Zone, power: number, contactY: number): BShot`
- `pickShot(tip, power, contactY) = shotFor(hitZone(tip, contactY), power, contactY)`

**Rules for `hitZone`:**
- At or above `overhead + NEAR` it is overhead; at or below `underhand - NEAR` it is underhand.
- Within NEAR of the overhead line, a tip at or above `TIP.over` gives overhead, otherwise middle.
- Within NEAR of the underhand line, a tip below `TIP.under` gives underhand, otherwise middle.
- Everything else is middle.
- With no tip, the old height rule applies.

Calibration labels the phone's own read: `shotFor(tip === undefined ? 'middle' : tipZone(tip), power, HEIGHT.overhead)`.

- [ ] **Tests:** the `hitZone` table, `pickShot` at 3 m with tip −40 giving smash, and at 0.5 m with
  tip 60 giving lift or drop. The badminton calibration tests are unchanged.
- [ ] **Replace** the match test "an underhand tip at overhead height is a lift, not a smash" with
  "at overhead height an underhand tip still plays an overhead shot".
- [ ] Run the gate, then commit `fix(badminton): the shuttle's height picks the swing zone`.

### Task 6: Log the tip's vertical travel at contact (E)

**Files:** `SwingDetector.kt` (`DetectedSwing.rise`), `MotionPipeline.kt` (dbg), `Protocol.kt`
(SwingDbg `rise`), `src/shared/protocol.ts` (`DBG_NUMS` adds `rise`), and tests on both sides.

- [ ] **Define** `rise`: the elevation in degrees of the averaged `travel` vector,
  `atan2(z, hypot(x, y))`. It is positive when the tip moves up at contact and absent with no
  rotation vector.
- [ ] **Tests:** Kotlin, a swing about a horizontal axis that lifts the tip gives `rise > 30`, and
  the mirror swing gives `rise < -30`; the encoder includes `rise`. TypeScript, `parseDbg` keeps
  `rise`.
- [ ] Run both gates, then commit `feat: log the racket tip's vertical travel at contact`.

### Task 7: APK

- [ ] Run `npm run apk` and report the path. Installing on the phone waits for the user's word.
