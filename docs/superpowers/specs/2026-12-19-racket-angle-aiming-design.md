# Racket-angle aiming — design

Status: draft for approval (2026-12-19). It builds on the Android controller
(`2026-12-19-android-controller-design.md`).

## Intent

Rally shots are aimed left/right **by where the racket face points at contact**, not by swing
timing. The phone's screen is the racket face. Point it left of the TV and the ball goes left;
square sends it straight; right sends it right. Timing still decides shot quality
(perfect/good/weak), and with it speed and accuracy. The goal is a richer, more intuitive way to
place the ball: "point where you want it to go".

## Decisions made with the user

- **Replace, not add.** The face angle alone sets the horizontal aim of a rally shot. Timing no
  longer pushes the ball cross-court or down the line. It only grades quality, as before: weak
  adds random spread, a wrong side halves power, and so on.
- **Approach B for drift.** "Forward" (straight at the TV) is set during calibration. It is then
  re-centred automatically whenever the phone is held still with the screen facing roughly at the
  TV.

## Goals

- Horizontal aim of rally shots from the racket-face yaw at contact, on Android phones that have
  the game rotation vector sensor.
- Stays accurate over a whole match without the player doing anything (automatic re-centring).
- No regression for anything else: shot type from tilt (lob/slice), power from swing speed,
  forehand/backhand detection, the left-handed switch, serves, keyboard players, AI.

## Non-goals

- Aiming serves. Serves keep today's logic.
- A golf-style mode, live racket display, or on-screen aim indicator.
- Changing how shot *type* or *depth* is chosen.

## Anti-goals (failure even if it "works")

- Aim that wanders during a match, so every shot drifts wide after a few minutes.
- Aim that depends on how fast the phone's sensor fusion keeps up with a swing (see "Measuring at
  contact").
- Friends with an older APK being locked out. The change must stay backward compatible.

## How it works

### The racket face

The face is the phone screen. Its normal is the device +Z axis (out of the screen) or −Z (out of
the back). This already matches the app: the lob/slice tilt reads the screen facing up or down.
On a forehand the screen faces the ball; on a backhand the back of the phone does. At contact the
**face direction** is whichever of ±Z points more toward "forward".

### Calibration: setting "forward"

The setup screen already asks the player to "Hold still like a racket" and then swing a forehand.

- The text for the hold step becomes: **"Hold still like a racket, screen facing the TV"**.
- During that hold, the app also reads the game rotation vector and stores **forward**: the
  horizontal (yaw) direction of the screen normal in the sensor's world frame. It is saved with
  the calibration, so Recalibrate resets it too.
- If the phone has no game rotation vector sensor, there is no forward and the phone never sends
  aim. Those players keep timing aim (see "Fallbacks").

*(Ruling after final review.)* The measured forward is only valid for the sensor activation in
which it was taken (see "Automatic re-centring"). After the sensors restart, the first still
upright hold sets forward afresh; until then shots use timing aim.

### Measuring at contact

Contact is the swing's peak-rotation sample, the same moment already sent as the swing time `t`.

- **Don't** read the fused orientation at the peak. Fusion output lags fast motion, and at
  1200 °/s a 10 ms lag is a 12° aim error.
- **Do** take the fused orientation at the **start of the swing**, when the phone is still moving
  slowly. Then **integrate the raw gyroscope samples** (200 Hz) from the start to the peak. That
  gives the orientation at contact. Over the 0.1–0.4 s of a swing, gyro integration error is
  negligible.
- Face yaw = the signed horizontal angle between the face direction and forward. **Positive means
  to the player's right** as they face the TV. Range −180°..180°.
- If the face is too close to horizontal (its horizontal projection is shorter than 0.5, i.e.
  tilted more than 60° up or down), the yaw is meaningless and no aim is sent.
- *(Builder's call.)* If, after picking the more-forward of ±Z, the yaw is still beyond **±75°**,
  the face is side-on. Near ±90° the choice between +Z and −Z flips back and forth, so no aim is
  sent and that shot uses timing.
- *(Builder's call.)* All thresholds live in one `AimConfig` object in `motion/` (60°, 75°, 30 °/s,
  500 ms, ±30° tilt, ±40°, halfway nudge), so playtesting can tune them in one place. No debug UI.
- *(Builder's call.)* The calibration hold is the reference pose for re-centring: screen upright
  and facing the TV. "Tilt within ±30° of the calibrated neutral" means relative to the gravity
  recorded in that hold (`neutralGrav`), the same reference the lob/slice tilt already uses.
- *(Builder's call.)* The rotation-vector reading travels on `MotionSample` as a new **optional**
  field (default `null`), so existing tests and constructors keep compiling.

### Automatic re-centring (drift)

The game rotation vector has no compass, so its yaw slowly drifts. Rule:

- Re-centring applies only while the phone is in Waiting or Match, never during calibration.
- If the gyroscope magnitude stays below **30 °/s for 500 ms**, the screen is roughly upright
  (tilt within **±30°** of the calibrated neutral), and the face direction is within **±40°** of
  forward, then **forward moves halfway** toward the current face direction.
- Further still time keeps repeating the nudge, at most once per 500 ms.
- A swing in progress, or a phone face-down or at the player's side (more than 40° off), never
  re-centres.

- *(Ruling after final review.)* Forward is trusted only within one sensor activation. The
  heading lives in the rotation vector's world frame, whose yaw reference can change whenever the
  sensor restarts (app relaunch, screen off, after a match). A gap of more than 200 ms between
  samples drops the anchor; until the first still upright hold (500 ms, within ±30° of neutral)
  sets forward again, with no ±40° limit, shots use timing aim. A saved calibration forward does
  not survive a restart.

### On the wire

The `swing` message gets an optional field: `aim`, the face yaw in degrees, a number in [−90, 90].

- The phone clamps to ±90 and omits `aim` when it has none.
- **No protocol version bump.**
  - An old host ignores the unknown field, because `parsePhoneMsg` copies known fields only.
  - An old APK sends no `aim`, and the host falls back to timing aim.
  - So everyone stays compatible.
- The host's parser accepts `aim` only if it is a finite number within [−90, 90]. Otherwise it
  drops just that field and keeps the message.
- Shared fixtures (`protocol-fixtures/phone-to-server.json`) gain cases with and without `aim`,
  and with an out-of-range `aim`.
- The clock-contract comment is unchanged.

### On the host: turning aim into a target

- `PlayerInput` swing and `HitInput` carry `aim?: number`, passed through `Match` to
  `resolveHit`.
- In `resolveHit`, when `aim` is present, the horizontal target is:
  - `x = clamp(aim / AIM.fullDeg, −1, 1) × (halfWidth − 0.6)`
  - `AIM.fullDeg = 50`: ±50° reaches the full usable width. (Tuned from 30 after the first device
    playtest, where most shots read beyond ±30°. The contact face is also averaged over ±20 ms around
    the peak sample, `AimConfig.CONTACT_WINDOW_MS`, to cut sample-to-sample jitter.)
- *(Builder's call, from the code.)* Both camera views (`solo` and `broadcast` in
  `render/scene.ts`) sit behind team 0 looking toward −z, so **the TV's right is +x for every
  player**. Everyone physically faces the TV, so "the ball goes where you point on the screen"
  means `+x` for positive aim on **both teams**. There is no per-team sign flip, even though
  team 1's on-screen character faces the camera.
- When `aim` is present it replaces the whole timing-based `x`, including the near-centre-line
  `foreSign` branch, which only chooses the timing direction. The wrong-side power penalty still
  uses `expectedSide`, unchanged.
- Without `aim`, today's timing-based `x` is used unchanged: keyboard players, old APKs, and
  phones with no rotation vector sensor.
- Everything after `x` is unchanged: depth, the weak-quality spread on `x` and depth, the
  wrong-side power penalty, the flight solver.
- Timing labels (early/on time/late) still show. They describe timing, which still sets quality.

### Fallbacks

| Situation | Aim used |
|---|---|
| Phone with game rotation vector, calibrated with forward | Face angle |
| No game rotation vector sensor | Timing (today's behaviour) |
| Face tilted > 60° from vertical at contact | Timing for that shot |
| Keyboard player, AI | Timing / AI's own logic (unchanged) |
| Older APK | Timing |

## Constraints

- **Android:** use `Sensor.TYPE_GAME_ROTATION_VECTOR` (fused gyro + accelerometer, no
  magnetometer), registered at the same explicit 5000 µs period as the other sensors. Pair the
  latest rotation-vector reading with each gyro sample, as gravity is paired today. No new
  libraries.
- **Host:** TypeScript strict, `.ts` import extensions, no new dependencies.
- **Calibration storage:** forward is persisted with the existing calibration (`Prefs`
  encode/decode). An old saved calibration without forward is still valid: it simply sends no
  aim until the player recalibrates.
- **Tests:**
  - Pure-Kotlin unit tests for face-yaw math (sign, forehand vs backhand, flat-face rejection,
    gyro integration across a swing) and the re-centring rule.
  - Vitest for parsing `aim` and for `resolveHit` mapping (both teams, clamping, fallback).
  - Fixtures cover both sides.
- **README:** "How to play" says to aim by pointing the screen, and that the calibration hold
  should face the TV.

## Approaches considered

- **A — calibrate once, recenter only via Recalibrate.** Simplest, but aim silently drifts during
  long matches. Rejected.
- **B — calibrate once, plus automatic re-centring when held still facing the TV.** Chosen:
  corrects drift with no player action. Risk: holding still while pointing up to 40° off shifts
  forward a little.
- **C — aim relative to the swing path (face-vs-path, like golf).** No drift at all, but no
  longer "point where you want it". Rejected as harder to learn.

## Left to the builder

- Quaternion/rotation-matrix helpers and how the orientation is integrated (any correct method).
- Where the face-yaw and re-centring code lives inside `motion/`. It should be pure and
  unit-testable, with no Android types.
- The exact wording beyond the one calibration line above, and any README phrasing.
- How `aim` threads through `MotionPipeline` → `PhoneSession` → the swing message.

## Playtest tuning (2026-12-19)

Changes made after the first on-device sessions, from the per-swing debug log (`adb logcat -s PhoneTennis`):

- The calibration hold no longer starts on the Recalibrate tap, when the phone is usually flat in the
  hand. It starts once the phone is still and the screen is within 30° of upright, and a buzz marks
  the end of the hold.
- Re-centring and anchoring no longer compare tilt with the calibration hold. They require the screen
  to be within 30° of upright (from the rotation vector). A flat hold had made anchoring impossible.
- Swing detection starts at 400 °/s (was 250). Full power is reached at 1000 °/s (was 1200).
- A swing that turns the opposite way within 1.2 s of the last one is treated as the arm coming back
  and ignored.
- The host's aim gain is `AIM.fullDeg = 50`. The contact face is averaged over ±20 ms around the peak.
- Re-centring moves forward 10% toward a still pose within 20° (was 50% within 40°): forward had
  wandered 30° between groups of shots.
- In a match, after a sensor restart, forward is learnt from the mean screen direction of the first 3
  forehands, which must agree. Still-hold anchoring is kept for the waiting screen only, because in play
  it once locked onto the phone resting at the player's side, 100° off.
- With a rotation vector, lob and slice come from the racket face's tilt at contact (±25°), not the
  tilt at swing start, which mostly reflects the backswing.
