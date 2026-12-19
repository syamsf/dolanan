# Game modules and badminton: design

Date: 2026-12-19. Status: draft for approval.

## Intent

The project is a party game for a laptop or TV: the browser is the shared screen, and Android phones running the native controller app are the rackets. Today it plays only tennis.

The user wants to add **badminton**. They know badminton better than tennis, so its swings will make more sense to them. They also plan to add **several more games**, so each game must be a self-contained module, not a branch inside the tennis code.

Tennis stays as it is. The playtest tuning (c94be32) is committed and kept.

## Goals

1. **A game-module structure on the host.** A game is a folder that implements one interface. Adding a game means a new folder plus one line in a list of games.
2. **Tennis moved into that structure with no change in play.** The existing tests keep passing, moved along with the code.
3. **Badminton as the first new module.** It has the same three modes as tennis (Solo vs AI, Versus, Doubles), its own court, shuttle flight, rules, scoring, AI and look.
4. **Swing height picks the badminton shot** (the user chose this, option A):
   - Overhead: **smash** if hard, **clear** if soft.
   - Waist height: **drive**.
   - Underhand: **lift** if hard, **net drop** if soft.
   - Direction comes from **timing**: early swings go cross-court, late swings go down the line, as in tennis without aim.
5. **One generic phone app for every game.** The phone reports raw swing facts (time, strength, fore/back, face aim, and the new swing height). Each game turns those into its own shots.

## Non-goals

- Renaming the Android app, its package or its "Phone Tennis" wording. A later rename can happen once there are more games.
- Runtime-loaded or third-party plugins. Games are compiled into the one host app.
- Face-angle or gyro aiming in badminton. The tennis playtest showed the face angle at contact doesn't follow the player's intent yet. This work only **logs** candidate aim signals (Android change 6), so a later piece of work can pick one from real data. No swappable aim source is built now.
- Best-of-three badminton matches, player switching of ends, or hall/venue choice.
- Any change to tennis rules, physics, feel or the tennis tests' expectations.

## Anti-goals (a failure even if it works)

- **Tennis plays differently after the refactor.** Any change in tennis behaviour is a bug.
- **Badminton is tennis with a different skin:** a bouncing ball, or a shuttle that flies like a ball. The shuttle must slow sharply and fall steeply, and the point must end on the first floor contact.
- **The core still knows about tennis**, for example with `bounce`, `gamesToWin` or `ShotType` in core types. Then the next game would have the same problem.
- **Copying an existing game's names, art, characters or look.** Everything stays original.

## Constraints

**Host:**
- Node 24 and TypeScript strict, with `.ts` import extensions.
- Vite 8, Three.js and Vitest.
- `npm test`, `npm run typecheck` and the lint must stay green.
- The sim stays host-authoritative and deterministic for a given seed, with a fixed physics step.

**Android:**
- Kotlin, package `dev.phonetennis.controller`.
- Gradle needs `JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64`.
- Unit tests run with `./gradlew test lint`.
- `npm run apk` builds the signed APK.

**Protocol:** v2 today. This work bumps it to **v3**, because the phone must understand a new serve prompt. A v2 phone gets the existing `outdated` error and is asked to update.

**Standing project rules:**
- No AI attribution in commits.
- Never print or commit the keystore or `android/keystore.properties`.
- No home network name in any file.

## Approaches considered

- **A. Game modules inside one app (chosen).**
  - Shared core: lobby, phones, clocks, takeover, HUD, renderer shell.
  - `src/games/<id>/` per game, plus a list of games.
  - Phones stay connected while you switch games, and nothing is duplicated.
- **B. A separate web page per game, sharing a library.**
  - Stronger isolation.
  - But phones must reconnect whenever the game changes, and the lobby and HUD get duplicated. That's bad for a party game.
- **C. Badminton as a setting inside tennis.**
  - Fastest.
  - But it works against the plan for more games, and it puts both rule sets in one 650-line `Match`.

The user picked **A**.

## Design

### Layout

```
src/core/                 game-neutral host code (moved from src/host and src/sim)
  game.ts                 the Game interface and core types (below)
  lobby.ts, session.ts, takeover.ts, clocks.ts, net.ts, keyboard.ts, audio.ts, ui.ts, helpers.ts
  render/scene.ts         renderer shell: WebGL, lights, camera, player figures
  render/player.ts        player figure, with a racket supplied by the game
  rng.ts, vec.ts, clock.ts
src/games/index.ts        GAMES: readonly Game[], in lobby order: [tennis, badminton]
src/games/tennis/         today's src/sim tennis files plus court/ball rendering, adapted to Game
src/games/badminton/      new
src/host/main.ts          entry point: wires core and the chosen game
src/shared/protocol.ts    wire protocol (v3)
```

Tests move to mirror this layout: `tests/core/…`, `tests/games/tennis/…` and `tests/games/badminton/…`.

Exact file names inside each folder are left to the builder. The rule is that **nothing in `src/core` imports from `src/games`**. Only `src/games/index.ts` and `src/host/main.ts` do.

### The Game interface (core/game.ts)

These are the names the core relies on. Field types are indicative, and the builder may refine them as long as the core stays game-neutral.

```ts
interface Game {
  id: string;                              // 'tennis' | 'badminton' | ...
  name: string;                            // shown in the lobby picker
  /** Match-length choices for the lobby, e.g. tennis games 1/2/3, badminton points 11/15/21. */
  lengths: { value: number; label: string }[];
  defaultLength: number;
  /** How a human serves: 'toss' = flick then swing (tennis), 'swing' = just swing (badminton). */
  serve: 'toss' | 'swing';
  createMatch(cfg: GameConfig): GameMatch;
  createScene(): GameScene;
}

interface GameConfig {
  mode: 'singles' | 'doubles';
  length: number;                          // one of lengths[].value
  controllers: Record<number, 'human' | 'ai'>;
  difficulty: 'easy' | 'normal' | 'hard';
  seed: number;
}

interface GameMatch {
  readonly view: GameView;
  input(slot: number, i: PlayerInput): void;
  step(dt: number, nowMs?: number): GameEvent[];
  setPaused(p: boolean): void;
  setController(slot: number, c: 'human' | 'ai'): void;
}

/** What the core needs to know each frame. A game's scene receives its own richer view (below). */
interface GameView {
  phase: string;                           // game-defined; the core only checks the two below
  serveWaitSlot: number | null;            // the slot being asked to serve, else null
  atServeBoundary: boolean;                // a safe moment for a rejoining human to take a slot back
  paused: boolean;
  players: { slot: number; team: 0 | 1; pos: Vec3; swinging: number; owner: boolean }[];
  scoreLabel: string;                      // e.g. "2-1  30-15" or "14-12"
  resultLabel: string;                     // shown on the results screen
  winner: 0 | 1 | null;
  scene: unknown;                          // the game's own view, passed to its GameScene untouched
}

/** Swing facts from the phone, already converted to host time. */
type PlayerInput =
  | { kind: 'swing'; ageSec: number; arrivedMs?: number; power: number;
      side: 'fore' | 'back' | 'auto'; shot?: string; aim?: number; tip?: number }
  | { kind: 'serveReady'; ageSec?: number; arrivedMs?: number };

/** Events the core reacts to; each game may add its own `type: 'fx'` events for its scene and sounds. */
type GameEvent =
  | { type: 'hit'; slot: number; quality: 'perfect' | 'good' | 'weak'; label: string }
  | { type: 'swingMissed'; slot: number; why: 'early' | 'late' | 'lag' }
  | { type: 'toast'; text: string }
  | { type: 'point'; team: 0 | 1 }
  | { type: 'match'; team: 0 | 1 }
  | { type: 'fx'; name: string; pos?: Vec3; data?: unknown };

interface GameScene {
  readonly root: Object3D;                 // court, net, ball/shuttle; added to the shared scene
  racket(): Object3D;                      // one racket mesh for a player figure
  cameras: { solo: CameraPose; broadcast: CameraPose };
  update(view: unknown, dt: number): void; // receives GameView.scene
  onEvent(e: GameEvent): void;             // bounce marks, power-serve flash, shuttle effects
  sound(e: GameEvent): SoundCue | null;    // which shared sound plays, if any
}
```

What the core does with these:

- **Lobby:** gains a game picker. Lengths come from the chosen game. Modes, slots, teams, difficulty and readiness are unchanged.
- **Session:** the phone prompt is `serve` when `serve === 'toss'` and `serveSwing` when `serve === 'swing'`, for the slot in `serveWaitSlot`. Takeover promotion uses `atServeBoundary` instead of the tennis phase name. The score and results strings come from the view.
- **HUD and labels:** a `hit` event shows its `label` ("NICE!", "EARLY", "POWER SERVE", "SMASH!"…) above the hitter. Toasts show `text`.
- **Renderer shell:** owns the WebGL renderer, lights, camera, and player figures, using `scene.racket()` for each figure. It adds `scene.root`, applies the game's camera poses, and calls `update`/`onEvent`.
- **Sounds:** the shared `Sfx` keeps its sounds (hit by quality, bounce, net, cheer, crowd). A game maps its events to them through `sound()`, and may ask for a new shared sound if it needs one.

**Tennis adapter:** tennis's current `Match`, events and rendering move under `src/games/tennis/` unchanged in logic. A thin adapter maps:
- `bounce` → `fx` plus the bounce sound
- `fault`, `let` and `game` → `toast`
- `hit` → `hit` with today's `timingText` / "POWER SERVE" label
- `gamesToWin` → `length`

All tennis sim tests (`tests/sim/*`) move along and pass unmodified, apart from import paths. Core tests (session, takeover, lobby, helpers) may change in substance where they touch the new interface (`atServeBoundary`, `serveWaitSlot`, `scoreLabel`, the game picker), but they must keep checking the same behaviour.

### Protocol v3

- `PROTOCOL_VERSION = 3`.
- **swing:** gains an optional `tip`, in degrees within [−90, 90]: how far the phone's top points above the horizon at contact. It's lenient like `aim`: a bad value is dropped and the swing still counts.
  - `shot` stays required on the wire for tennis. Other games ignore it.
- **state.prompt:** the allowed values become `null | 'serve' | 'serveSwing'`.
  - `'serve'` is the tennis toss flow, unchanged.
  - With `'serveSwing'`, the phone does not arm the toss detector. It shows "Swing to serve", and the next swing is sent as a normal swing.
- The fixtures test is updated for both changes. The host and phone codecs validate the new values.

### Android changes

1. **`SwingDetector`:** compute `tipDeg` from the contact orientation that is already averaged around the peak.
   - Rotate device +Y (the phone's top) into world coordinates; tip = `asin(z)` in degrees.
   - It's null when there's no rotation sensor.
   - The value goes into `DetectedSwing` and the debug log line.
   - **Grip:** as the app and the playtests already teach, the phone is held like a paddle: gripped at the bottom third, the top of the phone pointing along the racket head, the screen as the face. So +Y is the racket-head direction: up on an overhead, roughly sideways at the waist, down on an underhand.
   - Tip is the same for forehands and backhands. It uses +Y only, never the screen or the back, so the fore/back classification doesn't affect it.
2. **`MotionPipeline` and `Protocol`:** send `tip` on swings. Accept and validate `prompt == "serveSwing"`.
   - Run the toss detector only for `"serve"`.
   - A `serveSwing` prompt needs no re-arm logic beyond what `PromptTracker` already does for prompt changes.
3. **UI:** the match screen shows "Swing to serve" for `serveSwing`, and keeps today's toss wording for `serve`.
4. **Version:** bump the protocol version constant to 3.
5. **Tests:** unit tests for tip (overhead, level and underhand poses), the codec, and the serveSwing behaviour, meaning no `ServeReady` is ever emitted.
6. **Aim-signal logging (log only; nothing is sent or used).** This prepares the next aim design. Each detected swing's debug line (logcat tag `PhoneTennis`) gains three horizontal directions, each in degrees relative to the current aim forward (+ = right, `none` when unanchored or the direction is too vertical to read). Each one comes from the orientation track the detector already integrates from the rotation-vector seed with the gyro:
   - `faceAt`: the racket-face heading at contact. This is today's `faceYaw` reading, shown even when it is rejected (for example, beyond the ±75° limit).
   - `travel`: the direction the phone's top is moving at contact, the horizontal heading of `ω_world × tip_world`. Here `ω_world` is the gyro rate rotated into world coordinates and `tip_world` is device +Y in world coordinates, both averaged over the same ±20 ms contact window.
   - `follow`: where the phone's top points at the end of the follow-through: its horizontal heading at the last tracked sample before the swing finishes (rotation back below the start threshold), or at most 300 ms after the peak.
   - Plus `tip` (elevation of the top at contact) and `tipEnd` (at the end of the follow-through).
   - Unit tests cover each direction for synthetic swings turning left and right, and `none` for a vertical direction.

### Badminton module

**Court** (real dimensions, metres, net along z = 0, team 0 at z > 0 like tennis):

| Measure | Value |
|---|---|
| Half length (net to back line) | 6.70 |
| Half width, doubles | 3.05 |
| Half width, singles | 2.59 |
| Short service line from the net | 1.98 |
| Doubles long service line from the net | 5.94 |
| Singles long service line | the back line |
| Net height | 1.524 at the centre, 1.55 at the posts |
| Lines | count as in |

**Shuttle flight:**
- Gravity plus quadratic drag: `a = −g·ŷ − k·|v|·v`, with `k = g / vₜ²` and terminal speed `vₜ = 6.8 m/s`, so k ≈ 0.212 per metre.
- No spin and no bounce.
- The rally ends on the **first floor contact**: in the opponent's court, the hitter's side wins the point; out or on the hitter's own side, the hitter's side loses it.
- A shuttle that strikes the net tape and falls on the hitter's side loses the point. One that clips the net and carries over plays on.
- Launch speeds are capped per shot (below). Launch solving aims the shot at a target point and height profile, the same idea as tennis's `solveLaunch`, but integrating the drag model.

**Shots.** Tip comes from the phone; power runs 0–1.

| Swing | Tip | Power | Shot | Flight |
|---|---|---|---|---|
| Overhead | ≥ +35° | ≥ 0.6 | **Smash** | steep and fast, down into the mid or back court |
| Overhead | ≥ +35° | < 0.6 | **Clear** | high and deep, to near the back line |
| Waist | −20° to +35° | any | **Drive** | flat and fast, just over the net, mid or back court |
| Underhand | < −20° | ≥ 0.5 | **Lift** | high and deep, defensive |
| Underhand | < −20° | < 0.5 | **Net drop** | just over the tape, lands near the short service line |

- The thresholds are first guesses. The on-device check logs `tip` per pose (the debug line from Android change 1), and they are tuned from that.
- With no `tip` (no rotation sensor, or keyboard play), the contact height decides instead: above 2.2 m reads as overhead, below 1.0 m as underhand, otherwise waist.
- **A smash needs height:** if the contact is below 2.0 m, an overhead hard swing plays a clear instead. This keeps smashes believable without punishing the player.
- **Direction:** the timing offset within the window maps to left/right, as in tennis without aim. Early goes cross-court, late goes down the line, on-time goes to the middle third.
- **Quality:** perfect, good or weak from the timing error, using the same bands as tennis rallies (window ±0.25 s, perfect ±0.06 s, good ±0.15 s). Weak shots lose speed and accuracy.
- **Side:** fore/back doesn't matter in badminton. There's no "wrong side" penalty, and the `side` field is ignored.
- **Labels:** "SMASH!" appears on a perfect smash. Otherwise the timing labels are used ("NICE!", "EARLY", "LATE").

**Serving:**
- Serving is underhand and diagonal, into the receiver's service court:
  - Its near edge is the short service line.
  - Its far edge is the long service line: the doubles one in doubles, the back line in singles.
  - Its side edge is the side line for the mode.
- **Serve courts:**
  - The server serves from their right court when the serving side's score is even, from the left when odd.
  - In singles, both players stand in the court matching the server's score.
  - In doubles, partners swap courts only when their side wins a point while serving. When a side regains the serve, the partner standing in the court matching the side's score serves.
- **Faults:** a serve that lands outside the service court, or hits the net and stays on the server's side, gives the point to the receiving side. There is **no second serve**.
- **Human serve:** the phone shows "Swing to serve" (`serveSwing`). The server's next swing serves.
  - Power picks the serve: below 0.6 is a short low serve, landing just past the short service line; 0.6 or more is a high long serve, landing near the long service line.
  - Swing height is ignored, to keep serving forgiving.
  - Timing has no window (there's no toss), so serve quality is always "good".
- **Stray-swing guard** (no wire change): during the serve wait, a swing is ignored if its host-converted swing time (`t − ageSec`) is earlier than 0.3 s after the serve wait began. A late follow-through from the last rally, or a swing sent before the prompt arrived, never fires a serve.
- **AI serve:** after a short pause, the AI picks short or long by difficulty.
- **Doubles positions during the serve:**
  - The server and receiver stand in the diagonal service courts set by the score.
  - Their partners stand in the other half of their own side: the server's partner a little behind, the receiver's partner level.
  - Only the diagonal receiver may return the serve (real rule). After the return, normal ownership applies.

**Scoring:**
- Rally point scoring: every rally scores a point, and the rally winner serves next.
- One game to the lobby's chosen length: **11, 15 or 21 points** (default 21). The leader must win by 2, with a cap: at 20–20 in a game to 21, the first to 30 wins. Games to 11 and 15 cap at 15 and 21.
- Score label: "14–12" with the server's side first.
- The toast "Game point" or "Match point" is optional. Builder's call.

**Players and movement:**
- Auto-run to the predicted contact point, like tennis. Humans never steer; they only swing.
- Hitting heights run from 0.1 m to 3.0 m, so overhead contacts above the head count. Reach is 1.2 m plus the same human slack idea as tennis.
- **Ball ownership:**
  - Singles: the player on that side.
  - Doubles: the partner whose half (left or right of the centre line) the shuttle is heading into. Ties go to whoever is closer.
- **Home positions:**
  - Singles: the centre of the court, about 3.5 m from the net.
  - Doubles: side by side, each in the centre of their half.

**Keyboard players** have no `tip`, so the contact-height fallback picks their shot. That's acceptable for a testing input.

**AI:** AI players don't use `tip` either; they choose the shot directly. Easy, normal and hard levels in the same style as tennis's `AI` table:
- timing noise
- power range
- reaction time and run speed
- shot choice by contact height: high contacts smash or clear, mid contacts drive, low contacts lift or drop, weighted by difficulty

Hard AI smashes most high shuttles. Easy AI mostly clears and lifts.

**Look** (original, indoor, not copied from any game):
- A wooden hall floor with a green playing court and white lines.
- A tall, thin net with posts.
- A shuttle mesh: a white cork hemisphere plus a truncated cone of feathers, nose first along the velocity.
- Each player holds a light racket: thin shaft, oval head.
- Camera poses fitted to the smaller court.
- Sounds: the shared hit sounds, cheer on a point. A softer "shuttle" hit is optional.

### Host lobby and title

- The lobby gains a **Game** segmented control at the top (Tennis / Badminton). The length control relabels per game: "Games: 1 / 2 / 3" for tennis, "Points: 11 / 15 / 21" for badminton.
- Changing the game keeps the players, slots and mode.
- The title screen becomes game-neutral: "Phone Games", tagline "Your phone is the racket. Up to four players on one big screen." This is a placeholder name and the user can change it.
- The AI-vs-AI demo (`?demo`) keeps running tennis. A `?demo=badminton` variant is a nice-to-have.

## Testing

**Host (Vitest):**
- **Tennis:** all existing tests move and pass. Add a test that the tennis adapter maps events and the serve prompt correctly.
- **Core:** the lobby game picker and per-game lengths; session prompts (`serve` vs `serveSwing`); takeover using `atServeBoundary`.
- **Badminton:**
  - Shuttle flight: falls steeply, terminal speed is about 6.8 m/s, a high clear lands near the back line.
  - The shot table, including the no-tip fallback and the smash-needs-height downgrade.
  - Timing direction.
  - Serve courts by score parity, the doubles serve rotation, service-court faults, no second serve.
  - Rally scoring with deuce to 30.
  - Point endings: in, out, own side, net.
  - AI-vs-AI matches finish for each difficulty with a fixed seed, as a smoke test.
- **Protocol:** v3 fixtures, `tip` leniency, and `serveSwing` validation.

**Android:** tip from known poses, `serveSwing` arming, codec round trips. `./gradlew test lint` stays green.

**On device, aim data:** with logcat recording, 5 firm forehands each aimed LEFT, MIDDLE and RIGHT in a badminton match. The log then shows which of `faceAt`, `travel` and `follow` separates the three groups. That result feeds a later aim design and is not part of this work's acceptance.

**On device:** a short badminton check on the user's phone (Solo vs AI):
- overhead hard, then soft
- waist
- underhand hard, then soft
- serve short and long

## Order of work

1. **Core plus the game interface, with tennis moved behind it.** No visible change; every test green.
2. **Protocol v3 on the host and the Android app** (`tip`, `serveSwing`).
3. **Badminton module:** rules and flight, then scene and AI.
4. **Lobby game picker and the title change.**
5. **Build and install the APK, then the on-device check.**

## Left to the builder

- Exact file split inside each folder, helper names, and how much of tennis's internal code (history snapshots, latching, swing timing judgement) is shared through `src/core` versus copied into badminton.
  - Prefer sharing a helper only when both games use it unchanged.
- Exact launch-solving method for the shuttle, its speed caps (a guide: smash ≤ 45 m/s, drive ≤ 30, clear/lift ≤ 28, drop ≤ 12, at launch), and the target-point details within the zones above.
- Camera pose numbers, materials and colours, within the look described.
- Whether badminton shows "Game point" toasts.

## Calls made without asking

These are proposals the user can change while reading:

1. Badminton is a **single game to 11, 15 or 21 points** (default 21), not best of three.
2. **No second serve**, which is real badminton. The serve power picks short or long; serve swing height is ignored.
3. **Fore/back is ignored** in badminton, so there's no wrong-side penalty.
4. **Thresholds:** overhead at +35° or more, underhand below −20°, smash at power 0.6, lift at 0.5, smash needs a contact of 2.0 m or more. All are tunable constants.
5. **Protocol bumped to v3**, so the phone must be updated, which it is anyway for swing height.
6. **TV title "Phone Games"** as a placeholder. The Android app keeps its name for now.
7. **Stray-swing guard:** during the badminton serve wait, swings made in the first 0.3 s are ignored.
8. **Only the diagonal receiver may return a doubles serve.** Partners stand in their other half.
