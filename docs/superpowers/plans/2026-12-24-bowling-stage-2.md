# Bowling stage 2: the phone

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** bowl with a phone in the hand: aim with buttons, hold, swing, and the ball goes by itself.

**Architecture:** the phone finds the throw in its motion sensors and sends raw measurements (arm speed, wrist twist, heading). The laptop makes a ball of them, so fitting the numbers later needs no new app. While the button is held the phone also says how far the arm has swung, and the bowler on screen follows it.

**Tech stack:** as before: TypeScript, Vitest; Kotlin, Compose, JUnit. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-24-bowling-design.md`, "Throwing", and "How it fits the code".

**Order of work:** built in this session on `feat/bowling`, one fresh reviewer after stage 3.

## Global constraints

- `PROTOCOL_VERSION` stays 4: only new optional fields and new messages. A phone message is at most 4096 bytes.
- An app older than 1.4 can join; the lobby then says that player must update before bowling can start.
- Ball speeds 4.5 to 10.5 m/s (16 to 38 km/h). A small twist does nothing. A crooked swing moves the ball only a little.
- Letting go of the button before the forward swing puts the ball back; nothing is lost.
- Tennis and badminton play as before, on the new app and on 1.3.
- The match stays decided by its seed and inputs. Commits only when the user asks, with no Claude attribution.

## Decisions

- **Which way is forward.** Not from the calibration hold: a phone read upright in the lobby can leave that facing backwards. It comes from how the phone is held while aiming (screen towards the player, or lying flat with its top away from them), else from the last throw, else the first big turn of the arm is taken as the backswing.
- **The moment of the throw** is when the arm swings fastest, which is where it passes straight down. That needs no knowledge of how the phone is gripped.
- **Crooked** means compared with the player's own last throws, not with the TV.

## Review focus

1. A small push forward before the backswing, or the arm put down slowly: not a throw. (Task 2)
2. The thumb lets go during the forward swing: still a throw. (Task 2)
3. The button is held when the phone drops out, or when the turn ends: the bowler goes back to standing, and the next press works. (Tasks 2, 3)
4. A second swing with the button still held after a throw: nothing. (Task 2)
5. Arm messages lost or late: the throw still counts, and the ball goes at most 0.35 s after it. (Task 3)

## Tasks

### Task 1: messages

**Files:** `src/shared/protocol.ts`, `server/relay.ts`, `protocol-fixtures/*.json`, `android/.../protocol/Protocol.kt`; tests `tests/shared/protocol.test.ts`, `tests/server/relay.test.ts`, the fixtures tests.

**Produces:**
```ts
// phone -> server
| { type: 'aim'; move: -1 | 0 | 1; turn: -1 | 0 | 1 }
| { type: 'arm'; swing?: number }              // 0 ready, 1 arm fully back, towards 2 swinging forward; absent: let go
| { type: 'throw'; t: number; dps: number; twist: number; dir?: number }
| { type: 'throwTrace'; t: number; q: [number, number, number, number]; step: number; g: number[] }
| { type: 'skip' }
// host -> phone: state gets `lane?: 'throw' | 'skip' | 'watch'`; HitKind gets 'pins' | 'strike'
// server -> host: phoneJoined gets `app?: string`
```
`dps`: the arm's fastest, degrees per second, 0 to 3000. `twist`: degrees around the throw, + = to the left. `dir`: compass heading of the swing, -180 to 180. `g`: whole deg/s, three per step, at most 600 numbers; `q`: how the phone was turned at its start.

- [ ] Failing: fixtures for each message; bad ones rejected (move 2, dps "fast"); lenient: `dir` 400 dropped, `swing` above 2 clamped out; relay passes the app version. Then implement both sides.

### Task 2: the throw detector (phone)

**Files:** create `motion/ThrowDetector.kt`, `session/HoldButton.kt`; tests beside the others.

**Produces:**
```kotlin
sealed interface ThrowEvent {
  data class Arm(val swing: Double?) : ThrowEvent
  data class Thrown(val t: Double, val dps: Double, val twist: Double, val dir: Double?) : ThrowEvent
  data class Trace(val t: Double, val q: Quat, val step: Double, val g: List<Int>) : ThrowEvent
}
class ThrowDetector { fun push(s: MotionSample, held: Boolean, trace: Boolean = false): List<ThrowEvent>; fun reset() }
class HoldButton { val down: Boolean; fun press(); fun release() }
```
Rules: after a backswing of at least 25 degrees, a forward swing starts at 120 deg/s; it is a throw once it has turned 35 degrees, has reached 200 deg/s and has slowed to 85% of its fastest (or turned 120 degrees). `t` is the moment of the fastest.

- [ ] Failing tests over a simulated arm (any grip, 200 a second): a normal throw goes once, within 25 ms of the bottom; soft and hard ones measure right; the five review-focus cases; twist left and right with the right sign, a straight one under 5 degrees; a phone without a rotation sensor; three different grips. Then implement.

### Task 3: the match follows the arm

**Files:** create `src/games/bowling/arm.ts`; modify `match.ts`, `render/scene.ts`, `src/core/game.ts`; tests `tests/games/bowling/{arm,match,scene}.test.ts`.

**Produces:**
```ts
// LaneInput gets: { kind: 'arm'; swing: number | null } | { kind: 'release'; dps: number; twist: number; dir?: number } | { kind: 'skip' }
// arm.ts
export const FIT: { slow: 250; fast: 800; still: 25; full: 90; crooked: 0.00035; most: 25 };
export function ballFrom(m: { dps: number; twist: number; dir?: number }, before: readonly number[]): { power: number; curve: number; off: number };
export function armTime(swing: number): number;   // into the throw, s
// BowlingView gets `throwing: number | null`; GameView gets `skippable?: boolean`; Game gets `throws?: true`
// GameEvent gets { type: 'buzz'; slot: number; kind: 'pins' | 'strike' }
```

- [ ] Failing tests: the bowler goes forward with the arm and back when it is let go; a release from the top of the backswing sends the ball within 0.35 s; the same without any arm message; power and curve from `FIT`; small twist gives 0; skip works at once and only in the computer's turn; one `pins` buzz a ball, `strike` for a strike, none for the computer; keyboard throws as before. Then implement.

### Task 4: the laptop side

**Files:** `src/core/{session,helpers,lobby}.ts`, `src/host/{main,phoneInput}.ts`, create `src/host/throwLog.ts`; tests beside.

- [ ] Failing tests: phone state `lane` is throw on your turn, skip on the computer's, else watch, with no prompt; `mayStart` names the player whose app is older than 1.4, and lets keyboards and 1.4 and later (1.10 too) through; phone messages become inputs; the throw log pairs a throw with its trace and is empty after it is taken.
- [ ] Implement. For now a bowling game has the phone send traces (`debug`), and stores them at the end like a calibration run, for the fitting.

### Task 5: the phone's bowling screen

**Files:** create `ui/BowlScreen.kt`; modify `ui/MatchScreen.kt`, `AppViewModel.kt`, `haptics/Haptics.kt`, `MainActivity.kt`, `build.gradle.kts` (1.4, code 5); tests `HapticsTest`.

- [ ] Score on top; two rows of two buttons (move, turn), held; the big button in the lower part: "Hold, then swing". "Hold on tight to your phone!" until the first throw of a game. Skip in the same place in the computer's turn. Buzz at once as the ball goes; pins; strongest for a strike.

### Task 6: try it out

- [ ] A script plays a full game over the real server as a phone (aim, arm, throw, skip) in real Chrome; look at pictures of the bowler at three arm positions.
- [ ] README. All tests on both sides, type check, build, `npm run apk` with nobody playing.
- [ ] Ask the user to install 1.4 and play a 10-frame game: three frames straight, two soft, two hard, three twisted. Then fit `FIT` and the detector to the stored throws.
