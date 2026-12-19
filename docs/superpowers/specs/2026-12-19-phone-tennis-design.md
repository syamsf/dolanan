# Phone Tennis — Design

Date: 2026-12-19
Status: draft, awaiting approval

> Superseded for the phone client by 2026-12-19-android-controller-design.md

## Intent

An original, casual motion-controlled tennis game in the spirit of console party
sports games. The game runs in a browser on a big screen (laptop or TV). Each
player's smartphone is their racket: they open a page on the phone, and swinging
the phone swings their player's racket. Players play alone against an AI or with
friends, each friend using their own phone.

The point is fun with zero install friction: run one command on the laptop, scan a
QR code with each phone, play.

## Goals

- Swinging a phone hits the ball; swing timing and phone tilt meaningfully change
  the shot.
- Modes:
  - **Solo vs AI**: 1 human vs 1 AI, difficulty Easy / Normal / Hard.
  - **Versus**: 1 human vs 1 human.
  - **Doubles**: 2 vs 2, any mix of humans and AI (1–4 phones). The AI fills
    every empty slot.
- Real tennis scoring (15 / 30 / 40 / deuce / advantage). Match length is set in
  the lobby: 1, 3 or 5 games, first to the majority wins.
- 3D court rendered with Three.js, with stylized low-poly players built from
  primitives in team colours.
- Phones join by scanning a QR code shown on the game screen. No app install.

## Non-goals

- Play over the internet. Everyone is on the same Wi-Fi as the laptop.
- Accounts, saved progress, leaderboards, tournaments.
- Manual movement control. Players run to the ball automatically, as is usual in
  the genre. Humans only swing.
- Native mobile apps.
- Licensed or imitated art, characters, sounds or UI from any existing game.
  Everything is original and generated in code.

## Anti-goals (failure even if it "works")

- **Laggy swings.** If a swing doesn't register within about 100 ms on home
  Wi-Fi, the game feels broken.
- **Setup pain.** If joining takes more than "scan QR, accept the certificate
  warning once, tap Allow Motion", it has failed.
- **Random-feeling hits.** If players can't tell why a shot went where it did, the
  controls are failing.

## Constraints

- Phone motion sensors (`DeviceMotionEvent` / `DeviceOrientationEvent`) need a
  secure context. The server must serve HTTPS on the LAN with a self-signed
  certificate. Phones show a one-time warning that the user taps through.
- iOS also needs `DeviceMotionEvent.requestPermission()` to be called from a user
  tap. The controller page has an explicit "Enable motion" button.
- `navigator.vibrate` works on Android only. Haptics are a bonus, not relied on.
- Node 24 is available on the dev machine. The project folder starts empty.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | 3D court with Three.js, camera behind the human side (solo) or a high broadcast camera (multiplayer). | Most work. Real depth makes swing timing readable, which matters most for motion controls. |
| B | 2D top-down canvas. | Quick and light, but you can't read ball height, so timing feels arbitrary. |
| C | Fake 3D (perspective canvas, flat sprites). | Middle effort, but lobs, shadows and the camera look worse than A for little saving. |

The user picked A.

## Architecture

Three pieces, all served by one local Node process:

1. **Server** (`server/`): a `ws` WebSocket relay, mounted inside the Vite dev
   server as a Vite plugin (`configureServer`), so one process serves everything.
   - HTTPS comes from `@vitejs/plugin-basic-ssl`, which creates and caches a
     self-signed certificate.
   - Serves the host page and the controller page as static files.
   - Prints the LAN URL. The host page shows the same URL as a QR code.
   - Acts as a **relay only**: it manages rooms (a 4-letter code), assigns phones
     to slots, and forwards messages between phones and the host. It runs no game
     logic.
2. **Host** (`client/host/`): the game screen in a desktop browser.
   - Owns the entire simulation: ball physics, players, AI, rules and scoring.
     This puts one authority next to the renderer and keeps the relay simple.
   - Renders with Three.js and plays sound with WebAudio (synthesized, no asset
     files).
   - Screens: Title, then Lobby (QR code, slots, mode/difficulty/length), then
     Match, then Results.
3. **Controller** (`client/controller/`): a mobile web page.
   - Join (name), then Enable Motion, then Calibrate (hold the phone like a
     racket and tap), then a Ready/in-match screen showing the player's colour,
     the score and prompts such as "Raise to serve".
   - Detects swings **on the phone** and sends compact swing events, so network
     jitter never corrupts gesture detection.
   - Includes a touch fallback (a big swing button with swipe direction) for
     phones without sensors and for desktop testing.

The host also accepts keyboard input as a dev fallback, so the whole game can be
played without a phone.

### Message protocol (JSON over WebSocket)

- Phone → server: `join {room, name}`, `swing {t, power, side, tilt}`,
  `serveReady`, `ping`.
- Server → host: `playerJoined {slot, name}`, `playerLeft {slot}`, plus forwarded
  `swing` / `serveReady` tagged with the slot.
- Host → phone (via server): `state {screen, score, yourTeam, prompt}`,
  `hit {quality}` (for haptics and feedback).
- Phones send `ping` so the host can estimate and display latency per phone.

## Gameplay design

### Swing detection (on the phone)

- Sample `devicemotion` rotation rate. A swing is a rotation-rate magnitude peak
  above a threshold, with a short refractory period so one swing isn't counted
  twice.
- **power**: from the peak angular speed, normalized 0–1.
- **side**: forehand or backhand, from the sign of the dominant rotation axis
  relative to the calibrated pose.
- **tilt**: phone face angle at swing time, relative to calibration:
  - face tilted up → **lob** (high, deep)
  - neutral → **flat drive**
  - face tilted down / chopping motion → **slice** (low, skids)
  - a fast swing with an upward wrist roll → **topspin** (dips, kicks up)

### Hitting (on the host)

- Players run toward the predicted ball landing point automatically, then line up
  forehand or backhand.
- A swing counts if it arrives while the ball is inside the player's hit window
  (a time window around the ball's closest approach).
- **Timing sets the direction**: early → pulled cross-court, on time → centre,
  late → pushed down the line. Very early or very late → weak shot or a miss.
- **Power sets ball speed and depth**. Too much power plus bad timing can go long.
- **The wrong side** (backhand swing on a forehand ball) still connects, but weakly.
- **Serve**: the server raises the phone (pitch up past a threshold, or the
  `serveReady` button), which tosses the ball. The next swing hits the serve, and
  timing at the top of the toss sets the speed. Two faults lose the point.

### Ball physics

Custom code with a fixed timestep, no physics library: gravity, air drag, a simple
spin (Magnus) term, bounce with restitution and spin-dependent skid or kick, net
collision, and in/out detection against singles or doubles lines (doubles uses the
wide court).

### AI

Same physics and hit model as humans, using generated "virtual swings" with
timing error and shot choice set by difficulty:

- **Easy**: large timing error, mostly centre shots.
- **Normal**: moderate error, aims for the corners sometimes.
- **Hard**: small error, mixes in lobs and slices, attacks short balls.

### Camera

- **Solo**: behind and above the human's baseline.
- **Versus / Doubles**: a high, fixed broadcast view of the whole court, fair to
  both ends.

### Feedback

Hit sound with pitch by quality, ball shadow (essential for reading depth), a
bounce marker, a brief "NICE!" / "LATE" timing label over the hitter, crowd
murmur and cheer, phone vibration on hit (Android).

## Testing

- Unit tests (Vitest) for the pure modules: scoring state
  machine, ball physics (bounce, net, in/out), hit-timing → direction mapping,
  swing detector (fed recorded or synthetic sensor traces), and room/slot
  management.
- Simulation code lives in plain TypeScript modules with no Three.js or DOM
  dependencies, so it runs under Vitest in Node.
- Manual playtest on a real phone over LAN for feel and latency.

## Tech stack (agreed with the user)

- **TypeScript** everywhere: server, host and controller. The message protocol
  types live in one shared module that all three import.
- **Vite** as the build tool and dev server: multi-page (host and controller
  entries), `server.host: true` for LAN access, `@vitejs/plugin-basic-ssl` for
  HTTPS.
- **Three.js** for rendering.
- **`ws`** for the WebSocket relay, attached to Vite's HTTP server through a
  plugin.
- **Custom ball physics**, no physics engine.
- **Vitest** for tests.
- **`qrcode`** for the lobby QR code.
- One command, `npm run dev`, starts everything and prints the LAN URL.
- Considered and rejected: a Go backend (a second toolchain, protocol types
  defined twice, two processes, for a relay that does almost no work), Unity or
  Godot web export, Babylon.js, Socket.IO, WebRTC, and Rapier or cannon physics.

## Calls made after review (designer's calls, not user-confirmed)

- **Doubles ball ownership**: the teammate nearest the predicted contact point
  takes the ball and is highlighted. The partner holds their position. Serve order
  follows standard doubles rotation.
- **Latency**: clocks are synced with `ping`, and each swing is judged by its
  phone timestamp `t`, not by when it arrives at the host. Wi-Fi jitter therefore
  doesn't change shot direction.
- **Left-handed players**: the controller has a handedness toggle at calibration.
  It flips the forehand/backhand detection.
- **Team choice**: in the lobby, players pick their slot (team and side), so
  friends can play on the same team against AI or on opposite teams.

## Left to the builder

- Exact thresholds and tuning constants for swings, physics and AI. Expect to
  tune these by playtesting.
- Visual style details (palette, low-poly shapes, court surface colour) within
  "original, bright, friendly".
- File layout inside the folders above.
- How lost connections are handled mid-match. Suggested: pause, show a rejoin
  prompt, and the AI takes over the slot after 10 s.
