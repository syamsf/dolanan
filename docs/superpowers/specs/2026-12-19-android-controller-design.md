# Phone Tennis — Android Controller App (Design)

Status: draft for approval · 2026-12-19 · follows `2026-12-19-phone-tennis-design.md`

## Intent and why

The phone racket becomes a native Android app written in Kotlin, and it replaces the web
controller at `/play/`. The user's words: "i prefer native apk because the current target is
android" and "don't need web controller as backup". A native app gets direct, reliable sensor
access. It needs no self-signed HTTPS certificate or browser permission prompts, and it can
vibrate and keep the screen awake properly.

Friends get the app as a **signed APK file** (sent by chat or Drive, or downloaded from the
laptop, see below) and install it once. The user chose this over USB-only debug installs and
over a Play Store testing track.

The laptop/TV host game (Three.js, the simulation, the `ws` relay) stays as it is, except for
the joining changes below.

## Goals

- A Kotlin Android app that joins a room, calibrates, detects swings and serves, and sends the
  same messages the web controller sent today. The existing host simulation keeps working
  unchanged, apart from the additions listed here.
- Joining by QR: the phone's normal camera works, and so does an in-app scanner. Manual entry
  covers phones where neither works.
- Plain `http`/`ws` on the LAN. The self-signed HTTPS setup goes away from the whole project.
- The web controller is removed: `play/`, `src/controller/*`, `tests/controller/*`, its Vite
  build input and its README section.
- In scope from the deferred list (Ruling T):
  - left-handed toggle;
  - one swing counts once per ball;
  - protocol version check plus a `ready` message;
  - a written clock contract.
- A signed release APK, built reproducibly with one command.

## Non-goals

- iPhone support, and any cross-platform framework.
- On-screen play buttons (touch mode). Phones without a gyroscope can't play.
- Play Store publishing, accounts, internet access, analytics.
- Gameplay changes beyond those listed. Picking front/back in doubles is **deferred until
  after a playtest**. (Serve speed from timing moved into scope; see Serving.)
- LAN auto-discovery (mDNS etc.). Manual address entry is the fallback.

## Anti-goals (a failure even if it technically works)

- A swing that registers late or on the wrong side often enough to feel unfair. Timing honesty
  beats features.
- Friends having to fiddle (certificates, settings, typing IPs) just to play, beyond the one
  APK install.
- The app copying another game's name, characters, art or look. The style stays original, in
  line with the host.

## Approaches considered

1. **Native Kotlin with Jetpack Compose screens and OkHttp WebSocket (chosen).** Modern,
   little UI code, and OkHttp is the standard Android WebSocket client.
2. **Kotlin with classic XML views.** Same result with more boilerplate and no benefit.
3. **Flutter / React Native.** Only worth it for iPhone support, which is out of scope.
   Rejected.

QR scanner: **Google code scanner (Play services) was chosen.** It needs no camera permission
and makes the APK tiny. The cost is that it doesn't work on phones without Google Play services
(e.g. recent Huawei); those players use manual entry. A bundled ZXing scanner was rejected
because it needs camera permission and makes the app bigger.

## Decided by the user

- Native Kotlin, Android only, no web controller.
- Distribution: a signed APK file that friends install.
- Compose + OkHttp + Google code scanner. The scope split is as listed in Goals / Non-goals.

## Design

### Repo layout

- `android/`: a standalone Gradle project (Gradle wrapper committed) with one `app` module.
  The package name and Android `applicationId` are `dev.phonetennis.controller` (my call).
- Toolchain on this machine: SDK `~/Android/Sdk` (platforms 36, 37.0, 37.1; build-tools 36.0.0
  and 37.0.0), JDK 25, adb. There is no global Gradle, so the builder downloads a Gradle
  distribution once to generate the wrapper. Use the newest stable AGP/Kotlin/Compose that
  support the installed SDK and JDK, and check versions with current docs.
- minSdk 26. compileSdk/targetSdk = the newest installed platform that the chosen AGP supports.
- `npm run apk` builds the signed release APK and copies it to `dist-apk/phone-tennis.apk`
  (git-ignored).

### Signing (my call)

- A release keystore is generated once at `~/.config/phone-tennis/release.jks`, outside the
  repo.
- Its passwords go in `android/keystore.properties` (git-ignored); a
  `keystore.properties.example` is committed.
- If the keystore is missing, `npm run apk` fails with a clear message telling the user how to
  create it (a script: `npm run apk:keygen`).
- The README warns that losing the keystore means friends must uninstall before installing a
  newer build.

### Joining

**QR contents.** The host QR changes from `https://…/play/?room=ABCD` to
`http://<host>:<port>/join?room=ABCD`. **Address rule (my call):** use the page's hostname only
when it is an IPv4 literal that is not loopback; otherwise use the LAN IP from `/api/info`.
Android often can't resolve `.local` names, so QR codes always carry an IP. The app still
accepts hostnames typed by hand. An http URL was chosen over a bare
`phonetennis://` link because every camera app opens http links, while many ignore custom
schemes.

**`/join` landing page.** A tiny static page served by the host's Vite server. It is not a
controller. It shows:
- **"Open Phone Tennis"**, an `intent://join?host=…&port=…&room=…#Intent;scheme=phonetennis;package=dev.phonetennis.controller;S.browser_fallback_url=<encoded http://host:port/phone-tennis.apk>;end`
  link. Without `S.browser_fallback_url`, Chrome would send a phone without the app to the
  Play Store; with it, Chrome goes to the APK download.
- **"Download the app"**, linking to `/phone-tennis.apk`. The Vite plugin serves
  `dist-apk/phone-tennis.apk` when it exists, and otherwise shows the text "APK not built yet —
  run npm run apk".

The page shows the room code large, in case the player needs to type it.

**App deep link.** The app handles `phonetennis://join?host=&port=&room=`. It validates each
part:
- host is an IPv4 address or hostname;
- port is 1–65535;
- room matches `/^[A-Z]{4}$/` after trimming and uppercasing.

A bad link shows the join screen with an error.

**In-app scanner.** It accepts the same `http://host:port/join?room=XXXX` URL (and the
`phonetennis://` form), and rejects anything else with "That isn't a Phone Tennis code".

**Manual entry.** Fields for laptop address (`192.168.1.20:5173`) and room code. The host
lobby already shows the URL text, which contains both. The last address, name, handedness and
clientId are remembered (DataStore or SharedPreferences).

### Connection

- Plain `ws://host:port/ws` with OkHttp. Cleartext is allowed through a
  network-security-config, `cleartextTrafficPermitted=true` in base-config, because LAN IPs
  can't be listed ahead of time.
- The `clientId` is a UUID made on first launch and reused for every join, so rejoin works.
- **Reconnect:** when the socket drops, the app retries every 1 s for 10 s, then every 3 s, and
  shows "Reconnecting…". It stops on a fatal error (`noRoom`, `full`, `hostLeft`, `outdated`),
  which shows a message with a "Back to join" button.
- When the app is sent to the background, it closes the socket. When it returns it reconnects
  and rejoins, so the host's existing rejoin/takeover flow covers the gap. The host already
  handles a dropped phone mid-match through the pause/takeover wait.

### Protocol changes (TypeScript `src/shared/protocol.ts` + Kotlin mirror)

- **`join` gains `v: number`** (protocol version, starting at `2`). The relay rejects a `join`
  whose `v` is missing or not equal to the server's version with
  `{type:'error', reason:'outdated'}`. **Order (my call):** any object with `type:'join'` gets
  the version check first, so an old app with no `v` gets `outdated`, not `badMessage`. A
  `join` with the right `v` then gets the usual field checks. The app shows "Update the app — ask the host for the
  latest APK", or "Update the laptop game" if the app's `v` is higher. The reply can carry the
  server's `v` so the app knows which side is old: `{type:'error', reason:'outdated', v: 2}`.
- **New phone message `{type:'ready'}`**, sent when calibration finishes.
  - **Ready lifecycle (my call):**
    - The host clears a player's `ready` when the phone leaves.
    - The app saves its calibration (neutral gravity, forehand axis) with the other
      preferences. After a rejoin or an app restart it sends `ready` as soon as it is joined,
      without recalibrating.
    - The waiting screen has a "Recalibrate" button. It sends nothing until the new calibration
      is done, then sends `ready` again.
    - Mid-match, the host's existing pause/takeover wait also waits for the rejoined phone's
      `ready` before resuming.
  - The host keeps `ready` per player. The lobby card shows "Setting up…" until it arrives.
  - **Start is allowed only when every seated human is ready.** The existing remove control
    clears a stuck phone.
  - Keyboard players are always ready.
- **Clock contract** (written into `protocol.ts` as a doc comment, and into the Kotlin mirror):
  - `swing.t`, `serveReady.t` and `pong.p` are milliseconds on **one monotonic phone clock**.
  - Android uses `SystemClock.elapsedRealtimeNanos() / 1e6`.
  - Swing and serve times come from the sensor event that triggered them, converted to that
    clock. `SensorEvent.timestamp` is elapsedRealtime-based on modern devices. At startup the
    app compares the first sensor timestamp with `elapsedRealtimeNanos()`; if they differ by
    more than 100 ms it uses arrival time instead and logs that.
  - The host side (offset = median of the 5 lowest-RTT samples) is unchanged.
- **Contract fixtures:** `protocol-fixtures/*.json` holds example messages, valid and invalid.
  TypeScript tests run them through `parsePhoneMsg`/`parseHostMsg`. Kotlin unit tests parse and
  serialise the same files, which catches drift between the two sides.

### Swing detection (port of `src/controller/swing.ts`)

- **Sensors:** `TYPE_GYROSCOPE` at `SENSOR_DELAY_FASTEST`, plus `TYPE_GRAVITY` (falling back to
  `TYPE_ACCELEROMETER` if absent) for tilt.
- **Unit conversion:** Android gyro reports rad/s around device x/y/z. Convert to deg/s and map
  to the web axes the detector expects: beta = x, gamma = y, alpha = z. The current thresholds
  (`startDps 250`, `fullDps 1200`, `refractoryMs 350`, `tiltDeg 25`, `topspinPower 0.75`,
  `preMs 150`) are a starting point, to be tuned in a playtest.
- **Gravity sign:** Android gravity reads z ≈ +9.8 when the screen faces up, matching the sign
  the detector was written for. No negation (Ruling P is moot).
- **New: active-swing timeout.** If a swing has been active for 1000 ms without dropping below
  60% of its peak, it is finished at that point, so the detector can't get stuck.
- **Calibration flow** unchanged: hold still for 1 s, then one forehand swing. After a miss
  it says "Didn't catch that — swing a bit harder" and keeps waiting. A "Start over" link
  restarts calibration from the hold-still step.
- **Motion only, no on-screen play buttons (user's decision).** Swinging and serving are done
  only by moving the phone. A phone with no `TYPE_GYROSCOPE` sees "This phone has no gyroscope,
  so it can't be used as a racket" on launch and can't join. The `auto` swing side stays in the
  protocol because the host's keyboard players use it.
- **Left-handed toggle:** a switch on the join and waiting screens, remembered between
  sessions. When on, the app flips the side it reports (fore ↔ back; `auto` unchanged) before
  sending. Calibration
  still records the player's real forehand. The host keeps assuming the
  forehand is on +x for team 0, so the flip makes a lefty's forehand read correctly.
- **Serve:** see "Serving: toss and hit" below.

### Serving: toss and hit (user's request: "make the serving like nintendo switch mechanic")

Serving works in two moves, like a real serve: **flick the phone up to toss the ball, then
swing to hit it at the top of the toss.** Hitting right at the peak gives the fastest serve. The
game already has most of this: a toss in the sim (apex about 0.56 s after the toss), the swing
judged against the apex (`SERVE.perfect 0.08 s`, `good 0.18 s`, `window 0.3 s`), and a missed
swing letting the ball drop for a re-toss with no fault. What changes:

1. **Toss gesture: an upward flick, not a slow tilt.**
   - While the phone shows the serve prompt, the toss fires when the angle between current
     gravity and the calibrated neutral rises by **≥ 35° within 300 ms**, ending tilted
     screen-up.
   - A slow raise doesn't count, so lifting the phone to look at it won't toss by accident.
   - The app sends `serveReady` with the flick's sensor time and gives a light 20 ms buzz.
   - For **250 ms after the flick** the swing detector ignores rotation, so the flick itself
     isn't sent as a swing.
   - One toss per prompt, as today. After a dropped toss the host sends the prompt again.
2. **Serve speed from timing (host sim change, `resolveServe`).** The serve's speed comes from
   how close the swing is to the apex. Power still sets the depth.

   | Timing | Speed | Placement |
   |---|---|---|
   | perfect (within 0.08 s) | the fastest launch ≤ 50 m/s (`SPEED_CAP.serve`) that lands in the box | aimed; the TV shows a "power serve" flash |
   | good (within 0.18 s) | ≤ 38 m/s | aimed |
   | weak (within 0.3 s) | ≤ 28 m/s | aimed, plus today's random scatter (`SERVE.noise`) |

   The exact caps are a starting point for the playtest. Sim tests pin the ordering
   (perfect faster than good, good faster than weak) and that each still lands in the box with
   no scatter.
3. **AI servers** use the same speed tiers through their existing timing spread per difficulty,
   so Hard serves fast more often.
4. **The TV** shows the toss as today, adds a short trail and flash on a power serve, and
   keeps the existing NICE / EARLY / LATE label over the server.
5. **Keyboard players** keep their serve key for the toss and the swing key for the hit, and
   get the same speed tiers.

This mechanic (toss, then hit at the peak) is common to tennis games and real tennis. No names,
art or sounds are taken from any existing game.

### One swing per ball (host simulation change)

A player gets **one judged attempt per incoming ball**.
- **Which swings count:** a swing counts as an attempt only if it passes the existing judging
  gate in `match.ts` (`HIT.window` + `transitGrace` around the predicted contact). It is then
  classified as early, late, on time or wrong side. Swings outside that gate are ignored and
  don't use up the attempt, as today.
- **After the attempt:** further swings from that player are ignored until the attempt resets.
- **What resets it:** every player's attempt resets whenever the ball changes owner, i.e. on
  any contact, the serve included, and when a new point starts. A ball that bounces twice or
  goes out ends the point, which also resets it.
- **Serving:** the serve itself (`tryServe`) is not limited by this rule. This lives in the sim (`match.ts`/`flight.ts`), with sim tests. It applies to AI and
keyboard players too, though they swing only once anyway.

### Phone screens (portrait, screen kept awake in waiting/match)

```
 JOIN                     SETUP                  WAITING                MATCH
┌──────────────┐        ┌──────────────┐       ┌──────────────┐       ┌──────────────┐
│ Phone Tennis │        │ Hold still   │       │ Sam  ● (green)│       │  30–15  G 2-1│
│ [ Scan code ]│        │ like a racket│       │ Team A·back  │       │              │
│ address ____ │        │   ◯ ◯ ◯      │       │ [Team A][B]  │       │  RAISE TO    │
│ room   ____  │        │ then swing a │       │ ☐ Left-handed│       │   SERVE      │
│ name   ____  │        │  forehand    │       │ waiting for  │       │ (flash: NICE)│
│ ☐ Left-handed│        │ [Start over] │       │ the host…    │       │              │
│ [  Join  ]   │        └──────────────┘       └──────────────┘       │              │
└──────────────┘                                                      └──────────────┘
```

- Results screen: final score and "Waiting for the host".
- Haptics: perfect = strong 60 ms; good = 35 ms; weak = two short 15 ms pulses.
- Visual style: a clean, original look with the host's palette. Exact styling is left to the
  builder.

### Host/web changes

- **Remove** `@vitejs/plugin-basic-ssl` and its use, the `play` Vite input, `play/`,
  `src/controller/`, `tests/controller/`, and the web-controller parts of the README.
- **`joinUrl`** → `http://<host>:<port>/join?room=XXXX`, with tests updated.
- **`/join` page and `/phone-tennis.apk` route** go in the relay Vite plugin, as middleware
  registered for both `vite` dev (`configureServer`) and `vite preview`
  (`configurePreviewServer`).
  Both are tested at the plugin level, like the existing `/api/info` route.
- **Lobby:**
  - the card shows "Setting up…" until `ready`;
  - Start is disabled with the reason "Waiting for <name> to finish setup";
  - the room code and address text stay visible for manual entry.
- **Relay:** checks the `join` version and returns the `outdated` error.
- **README:** run over plain http; build/install the APK (keygen, `npm run apk`, how friends
  install: "install unknown apps" permission); `/join` download; troubleshooting (same Wi-Fi,
  guest-network client isolation, Huawei → manual entry).

### Testing

- **TypeScript:** protocol (v, ready, outdated, fixtures), joinUrl, the lobby ready/start gate,
  the plugin `/join` and APK routes, and one-swing-per-ball in the sim.
- **Kotlin JVM unit tests:**
  - swing detector, porting today's `tests/controller/swing.test.ts` cases plus the timeout;
  - rad/s→deg/s axis mapping;
  - handedness flip;
  - deep link and QR URL parsing, valid and invalid;
  - protocol fixtures;
  - reconnect backoff schedule.
- **Build checks:** `./gradlew test assembleRelease` in `android/` (also run by `npm run apk`),
  plus `npm test`, typecheck and build.
- **On device:** a real-phone smoke test and threshold tuning are for the user, since agents
  have no phone (as Ruling C). If a phone is attached over adb during the build, the builder
  may install and launch the app to check it starts.

## Left to the builder

- Exact library versions (current stable, checked against docs).
- Kotlin code structure.
- Compose styling details.
- DataStore vs SharedPreferences.
- How the JSON is serialised (kotlinx.serialization or org.json), as long as the fixtures pass.
- The exact wording of screen text, other than the error texts given above.
