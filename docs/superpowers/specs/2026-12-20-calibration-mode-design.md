# Calibration mode — design

Date: 2026-12-20. Branch: `calibration` (stacked on `game-modules`, which is not merged yet).

## Intent

Tuning the swing reading by playing real rallies does not work well. I can't tell from the phone log
what each swing was meant to be. The player can't see what the game read: the hit label shows
timing, and only SMASH names a shot. The phone log also stops whenever wireless debugging drops,
which happened twice in one session.

Calibration mode is a guided session with no AI and no ball. The laptop tells the player which
swing to make. It shows what the game read from that swing, with ✓ if the read matches the
instruction and ✗ if not, and moves to the next step by itself. At the end it saves every swing,
labelled with its step, to a file on the laptop. That file is the input for tuning badminton's
swing-height thresholds and for building the next aim system. It replaces the phone log for this
purpose.

## Goals

- A **Calibrate** choice in the lobby, next to Solo, Versus and Doubles, for every game that
  defines calibration steps. Tennis and badminton both get steps now.
- One guided run per session. The steps come from the game. Each step has an instruction, a swing
  count and a rule for what the game "read".
- A live readout on the laptop after every swing: the raw values (power, side, tip, aim) and the
  game's read with ✓ or ✗.
- The run advances automatically after a step's count. A wrong read never blocks progress.
- The laptop saves one JSON file per run into a git-ignored `calibration/` folder. The file holds
  the host's view of each swing and the phone's own aim signals.
- During calibration only, the phone sends its aim debug signals with each swing, so no phone log
  is needed.

## Non-goals

- Automatic tuning from the data. I read the file and tune the thresholds by hand afterwards.
- The new aim system itself. This mode only collects its data.
- Calibrating more than one phone at a time.
- Any change to normal play.

## Anti-goals (a failure even if it works)

- A new HTTP route on the dev server that accepts writes from the Wi-Fi network. The dev server is
  reachable from the LAN and was hardened before.
- Debug signals sent, or extra work done, during normal matches.
- A step that refuses to move on until the game reads it "right". Wrong reads are the data we want.
- Calibration code in `src/core` importing a game, or one game importing another.

## Approaches considered

1. **Laptop data only.** The file holds what the host already receives: power, side, the phone's
   shot guess, tip and aim. No phone change. Rejected: the extra aim signals (face heading, travel,
   tip direction, follow-through) would stay in logcat, and logcat keeps dropping.
2. **The phone also sends its aim signals (chosen by the user).** During calibration the phone
   attaches its debug signals to each swing. Costs a small protocol addition and one app reinstall.
   One file then holds everything.
3. **Steps on the phone screen.** Rejected: the player watches the laptop, and the game's read
   lives on the host.

## How it works (decided)

### Lobby and session

- The lobby mode picker gains **Calibrate**. It appears only when the selected game defines
  calibration. It behaves like Solo for seating: one human in slot 0, no AI.
- Starting it runs a calibration session, not a match. The 3D court of the current game may stay
  on screen behind the panel. No ball or shuttle is in play.
- The laptop panel shows:
  - the game name, the step number out of the total, and the instruction in large type;
  - progress dots for the step;
  - the last swing's readout;
  - three controls: **Redo step**, **Skip step**, **Finish**.

  The controls take a mouse click and keys (R, S, F). Finish saves what has been collected so far.
  Esc ends the run without saving. All of these act only on the laptop.
- After the last step a summary shows each step with its ✓ count out of its swings, plus the saved
  file's path. A button returns to the lobby.

```
┌────────────────────────────────────────────┐
│  BADMINTON CALIBRATION        step 3 / 10  │
│      Swing  OVERHEAD · HARD   (2 of 4)     │
│   last swing:  tip +62°  power 0.81  fore  │
│   game read:   SMASH   ✓                   │
│   ●●○○              [R]edo [S]kip [F]inish │
└────────────────────────────────────────────┘
```

### Game interface

- `Game` gains an optional `calibration?: Calibration`.
- `Calibration` lists the steps in order. A step has:
  - `id`, a stable string written to the file;
  - `text`, the instruction shown;
  - `count`, the swings it collects;
  - `kind`: `'swing'` collects swing messages, `'serve'` collects a toss (`serveReady`) and then
    a swing.
- `Calibration` also has a `read(step, input)` rule. It returns
  `{ label: string; ok: boolean | null }`. `ok: null` means there is nothing to check, so the step
  just records and the panel shows "recorded".
- Calibration has no contact height. A game's `read` works from the phone's input only.

### Badminton steps and read

| id | text | count | read |
|---|---|---|---|
| serve-short | Serve SOFT | 4 | serveShort when power < `POWER.serveLong`, else serveLong. ok = matches |
| serve-long | Serve HARD | 4 | as above |
| overhead-hard | OVERHEAD · HARD | 4 | `pickShot` by tip and power. ok = smash |
| overhead-soft | OVERHEAD · SOFT | 4 | ok = clear |
| waist | WAIST · flat swing | 4 | ok = drive |
| underhand-hard | UNDERHAND · HARD | 4 | ok = lift |
| underhand-soft | UNDERHAND · SOFT | 4 | ok = drop |
| aim-left / aim-middle / aim-right | Forehand aimed LEFT / MIDDLE / RIGHT | 5 each | label "recorded", ok = null (badminton aims by timing) |

- Contact height is not used for the read. Tip decides the zone, and it is the signal under test.
- In the smash check, the contact-height rule (`HEIGHT.smashMin`) is treated as met.
- With no tip, the read is `?` and ok = false.

### Tennis steps and read

| id | text | count | read |
|---|---|---|---|
| forehand / backhand | FOREHAND / BACKHAND | 4 each | the phone's `side`. ok = matches |
| lob / slice / topspin | LOB / SLICE / TOPSPIN swing | 4 each | the phone's `shot`. ok = matches |
| serve | SERVE · toss then swing | 3 | ok = a toss was seen before the swing |
| aim-left / aim-middle / aim-right | Forehand aimed LEFT / MIDDLE / RIGHT | 5 each | the phone's `aim` against tennis `AIM.fullDeg`: left if aim < −fullDeg/5, right if > +fullDeg/5, else middle; "timing" when there is no aim. ok = matches |

### Protocol (bump to v4)

- `PROTOCOL_VERSION` goes to 4 on the host and Android, and the relay rejects older versions with
  `outdated`. Both sides change together, and a reinstall is needed anyway.
- `state` gains a required `debug: boolean`. It is true only during calibration. The phone shows
  `banner` as it does today. During calibration the banner carries the current instruction, for
  example "Calibrating: OVERHEAD · HARD".
- The swing message gains an optional `dbg` object. The phone sends it only when the last `state`
  had `debug: true`. Its keys are a fixed whitelist matching the current log fields: `peak`,
  `tilt`, `faceElev`, `elev`, `zHeading`, `zHoriz`, `faceAt`, `travel`, `tipDir`, `fwd` (numbers)
  and `anchored` (boolean).
  - A missing value is omitted.
  - Validation is lenient: the host keeps only whitelisted keys with finite numbers (or the boolean
    for `anchored`). It drops anything else and never rejects the swing over `dbg`.
- A new phone message `{ type: 'swingFollow', t, follow?, tipEnd? }` is sent once, after the
  follow-through window, for the swing whose phone time is `t`. It is sent only in debug state. The
  host attaches it to the recorded swing with the same `t`. If none matches, it is ignored.
- `serveReady` is unchanged. In a tennis `serve` step the host records that a toss was seen.
- Shared fixtures in `protocol-fixtures/` gain cases for `dbg`, `swingFollow` and `state.debug`.
  Both sides' fixture tests run them.

### Saving the file

- The host sends the relay `{ type: 'saveCalibration', game, data }`. The relay accepts it only
  from the host connection of a room.
- The server builds the file name itself: `calibration/<game>-<YYYYMMDD-HHMMSS>.json` under the
  project root. `game` must match `^[a-z0-9-]{1,32}$`. The JSON is capped at 256 KB (a full run is about 20–30 KB).
  - It writes the file and replies `{ type: 'calibrationSaved', path }` or
    `{ type: 'calibrationError', reason }`. The panel shows the result.
- `calibration/` is added to `.gitignore`.
- No HTTP route is added. Saving goes over the existing host WebSocket.

### File contents

```json
{
  "game": "badminton", "protocol": 4, "startedAt": "<ISO time>", "phone": "<player name>",
  "thresholds": { "...": "the game's current constants the read used, e.g. TIP and POWER" },
  "steps": [
    { "id": "overhead-hard", "text": "OVERHEAD · HARD", "skipped": false,
      "swings": [
        { "t": 0, "atMs": 0, "power": 0.81, "side": "fore", "shot": "flat", "aim": 12.0, "tip": 62.0,
          "toss": false, "read": "smash", "ok": true,
          "dbg": { "peak": 913, "tilt": 76.0, "...": "..." }, "follow": -11.7, "tipEnd": 61.7 } ] } ]
}
```

Redo discards the step's swings collected so far. Skip marks the step `skipped: true` and keeps
whatever it already has.

### Settled after the builder check (my calls)

- **Serve steps.** Badminton serves are plain swings (`kind: 'swing'`), because badminton has no
  toss. Only the tennis `serve` step is `kind: 'serve'`.
- **Prompt and banner.** The calibration session sets `state.prompt` itself. It sends `'serve'`
  during a tennis serve step so the phone runs its toss detector, and `null` everywhere else.
- **Tennis serve read.** A swing counts toward the step whether or not a toss came first. With a
  toss it is labelled "toss ✓" and ok = true. Without one it is labelled "no toss", ok = false, and
  recorded with `toss: false`.
- **Finishing early.** Steps never visited are left out of the file. The file carries
  `"finished": true | false`.
- **Phone disconnect mid-run.** The run pauses and the panel shows "Phone disconnected: waiting".
  When the same phone rejoins, it gets `debug: true` and the current banner back, and the run
  resumes. A host page reload loses the run. That is accepted: a run takes about three minutes.
- **Late `swingFollow`.**
  - It attaches by `t` to the matching swing in any step, until the file is saved.
  - Finish, and the end of the last step, wait 500 ms before saving, so the last swing's follow
    signal can arrive.
  - A `swingFollow` for a swing discarded by Redo is ignored.
- **Message size.** The WebSocket server's `maxPayload` (4096 today in `server/plugin.ts`) rises
  to 256 KB. The relay itself rejects any message over 4096 bytes from a connection that is not a
  room host, so phones keep today's limit. The relay runs only in the dev server (`npm run dev`), which
  knows the project root; the preview server has no relay, so phones and saving need the dev server. If the write fails, the relay replies
  `calibrationError` and never crashes.
- **Old phones.** v3 phones are refused at join by the version check, and the `state` parser
  requires `debug`. `server/join-page.ts` is only the QR landing page and APK link, so it is
  unaffected.
- **Thresholds in the file.** `Calibration` has a `thresholds` field: plain data the game fills
  with the constants its read uses. For badminton that is `TIP`, `POWER` and `HEIGHT`. For tennis
  it is `AIM`.
- **Badminton read.** `read` calls `pickShot(tip, power, HEIGHT.overhead)` only when tip is
  present, so a tip-driven overhead swing can still read as a smash. With no tip the read is `?`.
- **Seating.** Calibrate uses only the phone in slot 0. Other joined phones stay on a waiting
  banner ("Calibration in progress"). The length option is hidden in this mode.
- **Keys.** While a run is active, calibration's keys (R, S, F, Esc) take precedence over the
  match keys.

## Constraints

- Keep the existing stack: TypeScript strict, Vite, Three.js, Vitest, `ws` relay, Kotlin Android.
  No new dependencies.
- `src/core` stays game-neutral. Each game's calibration steps and read live in the game's folder.
- Normal play is unchanged. `debug` is false outside calibration, and the phone then sends no
  `dbg` and no `swingFollow`.
- Commit messages carry no Claude attribution. Never touch or print the keystore or
  `android/keystore.properties`.

## Left to the builder

- The exact panel styling within the current lobby look.
- Whether the court stays visible behind the panel.
- The file layout inside `src/core` and inside each game's folder.
- Test structure. The read rules, the session's step flow (advance, redo, skip, finish), the relay's
  save validation and the protocol fixtures each need tests.
