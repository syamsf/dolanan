# Motion controls: how console motion controllers work, and how Phone Tennis compares

Background notes for future motion features. The controller internals have not been published. The
hardware facts come from public teardowns and reverse-engineering. The game mechanics are the usual
approaches motion games take, not confirmed source code.

## The hardware

A typical motion controller, such as a Joy-Con, has a **6-axis inertial sensor (IMU)**:

- **Gyroscope:** rotation speed on each axis, in degrees per second. This is the main signal for
  swings.
- **Accelerometer:** linear acceleration, including gravity. At rest it shows which way is down,
  which gives the controller's tilt.

The sensor is sampled at about **200 Hz**. Over Bluetooth the controller sends a report roughly
**every 15 ms**, each carrying about 3 IMU samples. The game therefore gets the full 200 Hz motion
a few milliseconds late. The link is direct, with no Wi-Fi router in between, so latency is low
and steady. Games can judge a swing on arrival without the timestamp correction Phone Tennis needs.

## Two ways games use motion

### 1. Gesture detection (tennis, badminton, boxing)

The game does not track the controller's exact position. It watches for patterns:

- **Swing:** a spike in rotation speed. It starts when the speed crosses a threshold, and the
  peak is the hit moment.
- **Timing:** that moment compared with when the ball reaches the player. Early or late decides
  direction (cross-court or down the line) and shot quality.
- **Shot type:** how the swing was made. A wrist twist (roll) during the swing gives topspin or
  slice, and an upward swing gives a lob.
- **Power:** peak rotation speed.
- **Automatic movement:** players run to the ball by themselves, because nobody can run around a
  living room. The player only controls the swing.

### 2. Full orientation tracking (golf, sword fighting, aiming)

The game tracks the controller's **exact angle in 3D** and moves the club or sword one-to-one with
the hand. It does this with **sensor fusion**:

- Integrating the gyroscope over time gives the angle, but small errors build up into drift.
- The accelerometer's gravity reading corrects tilt (pitch and roll) back to the truth.
- Heading (yaw, left/right) can't be corrected by gravity. Games add a **recenter button**:
  point at the screen and press to reset "forward".

Golf-style example:

- The live orientation shows the backswing as it happens.
- Swing speed at impact sets power.
- Club-face angle at impact sets hook or slice.

### Details that make it feel good

- **Gyro bias calibration:** when the controller is still, the game measures the gyro's resting
  error and subtracts it.
- **Generous timing windows:** timing grades the shot rather than causing a whiff.
- **Rumble on contact:** timed to the hit, it sells the impact.
- **Refractory period:** a short lockout after a swing, so one motion never counts twice.

## How Phone Tennis compares

| Console motion controller | Phone Tennis |
|---|---|
| 200 Hz gyroscope and accelerometer | Same sensors, registered at 200 Hz (5000 µs period) |
| Swing = rotation-speed spike | Same: starts at 250 °/s, full power at 1200 °/s, 350 ms refractory |
| Shot type from wrist twist or angle | Racket tilt at the swing's start: screen up ≥ 25° = lob, screen down ≥ 25° = slice, otherwise topspin at ≥ 0.75 power, else flat |
| Automatic movement | Same: the player runs to any reachable ball |
| Low, steady Bluetooth latency | Wi-Fi: phone timestamps, clock sync, low-latency Wi-Fi lock, back-dated toss |
| Rumble on hit | Phone vibration by quality: perfect 60 ms, good 35 ms, weak 2 × 15 ms |
| Recenter button | Calibration screen, plus Recalibrate on the waiting screen |
| Generous timing window | Any swing within ±0.25 s strikes at the contact; timing grades it |

## Ideas not yet built

- **Full orientation tracking on the phone.** Android's `TYPE_GAME_ROTATION_VECTOR` sensor
  already fuses the gyroscope and accelerometer into a smooth 3D orientation, without magnetometer
  jumps. Uses:
  - **Racket-angle aiming:** the racket-face angle at impact aims the shot, instead of timing
    alone.
  - **A golf-style mode:** a live backswing on screen, power from swing speed at impact, and hook
    or slice from the face angle.
- **Bluetooth transport (Web Bluetooth).** It would remove Wi-Fi lag and the LAN-exposed dev
  server, but it is a full rewrite of the transport. On this laptop's Linux Chrome it needs
  `chrome://flags/#enable-experimental-web-platform-features`. It was discussed on 2026-12-19
  but not chosen; Wi-Fi was kept and hardened instead.
