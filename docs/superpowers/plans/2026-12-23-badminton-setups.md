# Badminton set-ups, drop button and vibration: implementation plan

> **For agentic workers:** use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** step 1 of the sports complex: off balance, drop shots with a phone button, trails, labels and vibration by kind of shot, with Normal tuned again.

**Architecture:** the rules live in the badminton match (host side). It tags each hit with an optional `kind`; the trail, the label, the figure and the phone's vibration all read that one tag. The phone only adds "the drop button was held" to a swing.

**Tech stack:** TypeScript, three.js 0.187, Vitest; Kotlin and Compose for the phone. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-23-sports-complex-design.md`

## Global constraints

- `core` never imports `games`; games never import each other.
- `PROTOCOL_VERSION` stays 4. New fields are optional, and an older app must keep working.
- Swing detection, timing windows and tennis results don't change: seeded tennis matches stay identical.
- Off balance: run over 2.9 m, a smash counts 1.1 m extra, stumble 0.8 s at 45% speed, never on a perfect hit, never on a serve return, and a human is never slowed.
- 60 fps at 1080p, at most 450 draw calls.
- Not committed until the user says so.

## Review focus

1. The drop button is let go just before the swing is sent: it must still count (held within 250 ms before).
2. A wind-up without the button, then the real swing with it: the real swing decides.
3. An old app joins: no button, hits still buzz. A new app gets a `kind` it doesn't know: it buzzes by quality.
4. The player drops every time: the rival must adapt.
5. The button is held while the match pauses, ends or the phone drops: it must not stay stuck.

### Task 1: The rules in the match

**Files:** create `src/games/badminton/pressure.ts`, `tests/games/badminton/pressure.test.ts`; modify `src/core/game.ts`, `src/games/badminton/{match,ai,shots,index}.ts`, `tests/games/badminton/{match,ai}.test.ts`.

**Produces:**
- `core/game.ts`: `type HitKind = 'smash' | 'drop' | 'save' | 'offBalance'`; hit event `kind?: HitKind`; swing input `drop?: boolean`; `CorePlayerView.stumble?: number` (1 at the hit, falling to 0); `GameView.chance?: number | null`, the slot that can punish a weak shot; `GameRules.dropShot?: true`.
- `pressure.ts`: `OFF_BALANCE`, `strain(run, afterSmash)`, `isOffBalance(strain, quality)`, `weakTarget(hitPos, team, rng): Vec3`, `isDropSwing(drop, power, contactY)`, `DROPS` (after how many drops the AI adapts, and where it then waits).
- AI profile fields `fake` (chance of its own drop from high), `punish` (chance to smash a weak shot), `fooled` (chance to fall for a fake).

- [x] Tests: a run of 3 m with good timing is off balance, perfect is not, 2.5 m is not, 2.5 m after a smash is; the weak shot lands 2.7 to 3.5 m past the net, inside the court, and passes 2 m high on the way down; a held drop at 0.9 power drops short of 2.3 m; a wind-up without the button then a swing with it drops; a human's contact after stumbling is the same as without; the same rival is not fooled twice in a row; after two drops in a rally it waits closer to the net.
- [x] Run them, see them fail, implement, run `npx vitest run tests/games tests/core`.

### Task 2: Balance

**Files:** modify `scripts/badminton-balance.ts`, `src/games/badminton/ai.ts`, README line.

- [x] Add a fifth argument, the share of the player's swings that are drops.
- [x] Tune Normal until a 0.09 s player over 96 matches wins 40 to 60% with 20% drops, and no more than 65% with 100% drops. Easy stays easier and Hard harder.

### Task 3: Messages

**Files:** modify `src/shared/protocol.ts`, `src/host/phoneInput.ts`, `src/core/{session,keyboard}.ts`, `src/host/main.ts`, `protocol-fixtures/*.json`, `Protocol.kt`, and their tests.

- `swing.drop?: true`, `hit.kind?: HitKind`, `state.drop?: true` (show the button). Absent when not set. A bad `drop` is dropped and the swing kept; an unknown `kind` is dropped and the hit kept.
- Keyboard: hold D.

- [x] Fixtures first (both test suites read them), see them fail, implement.

### Task 4: Phone app

**Files:** create `session/DropHold.kt`, `DropHoldTest.kt`; modify `ui/MatchScreen.kt`, `AppViewModel.kt`, `haptics/Haptics.kt`; create `HapticsPatternTest.kt`.

- `DropHold(clock)`: `press()`, `release()`, `heldNear(t)`: held now, or let go at most 250 ms before `t`.
- Match screen: lower half is the button, only when `state.drop == true`. Leaving the screen releases it.
- `patternFor(quality, kind)`: smash 90 ms at full strength; save 40, gap 50, 60 ms; offBalance three 12 ms ticks; drop 20 ms; otherwise as today.

### Task 5: What you see

**Files:** modify `src/core/render/{effects,player}.ts`, `src/core/ui.ts`, `src/host/{main.ts,style.css}`, and tests.

- Trails: smash orange, drop dotted blue, save pink, off balance pale. The dots stay put in the air.
- Labels by kind, beside the player. "Chance! Smash it" while the chance is a human's.
- The figure stumbles while `stumble > 0`.

### Task 6: Check it all

- [x] Both test suites, typecheck, build, seeded tennis matches unchanged, browser run at 1080p, an independent review, then build and install the app.
