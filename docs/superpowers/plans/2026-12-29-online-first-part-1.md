# Online First, Part 1: Every Phone by the Internet — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A public server that gives each game a room with its own key, so that every phone joins over the internet; tried by the user on `play.example.com` through their present tunnel, with nothing stored.

**Architecture:** A new program, `server/site.ts`, answers only the built page, the app, `/join` and `/ws`. It shares `Relay` and `Live` with the home server. `Relay` learns rooms with a key of their own ("linked" rooms). The host's page finds out that it is on the site because `roomCreated` carries that key; it then builds internet links, reconnects by itself, stores nothing, and gives phones at its own screen more time.

**Tech Stack:** TypeScript 7, Node 24, `ws` 8, Vite 8, Vitest 5, three.js. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-29-online-first-design.md`. This is part 1 of 3. Limits for strangers, the database, pages for phones and iPhones, and the rented server are **not** in it.

## Global Constraints

- Work in `<project>/.worktrees/online-first`, branch `feat/online-first`, which stands on `master` 6131f27 (all of Last Shell stage 5, app 1.19). Do not touch the main checkout, the other worktrees, the servers on 5173 and 5174, or the `cloudflared` service.
- App 1.7 and newer must work unchanged (what a sport needs of the app stays with `NEEDS_APP` in `helpers.ts`: Last Shell among friends asks for 1.17 to 1.19): links stay `/join?room=ABCD&key=K`, `/?room=ABCD&key=K`, `/ws?key=K`, with `K` matching `^[A-Za-z0-9_-]{16,64}$`. No change under `android/`. `PROTOCOL_VERSION` stays as it is.
- `npm start` and `npm run dev` behave as today, "Play online" and the tunnel included.
- Only a page with the user's secret can make a room, and the site writes **nothing about players or matches** to disk or a database. The one thing it may write is its own `SITE_PASS` line in `.env`.
- Allowance at the host's screen on the site, tennis and badminton only: 0.25 s from the first ball, up to 0.3. The match stands still only when a person is on the other side.
- A room waits 60 s for its host's page (`HOST_BACK_MS`).
- Every text on screen in English and Indonesian, in `src/core/words.ts`. `src/core` never imports `src/games` (`tests/core/boundary.test.ts`).
- Commit subjects in the repository's style (`feat: ...`), with no attribution lines. Do not push.

## Before the first task

The worktree lacks what git ignores. Link `node_modules` and `dist-apk` to the main checkout's (`ln -s ../../node_modules node_modules`, the same for `dist-apk`), and write a new
`.env` here with only the `ONLINE_URL` line of the main checkout's. Then run the whole suite once (as in Task 7, Step 1) and note what fails before anything is changed.
Commit the spec and this plan: `docs: online first`.

## Review Focus

1. The Wi-Fi dies without the connection being closed: the browser says nothing for minutes. The page must notice within 5 s. (Task 5)
2. A phone leaves while the host's line is down: the host must hear of it when it is back, or it waits for a player who is gone. (Tasks 2 and 5)
3. The browser's "Duplicate tab" copies the tab's secret: two pages must not take the room from each other again and again. (Tasks 2 and 5)
4. The server was restarted, or the room has ended, while the page was away: it must say so and not go on silently in a new, empty room. (Tasks 2 and 5)
5. The other person leaves and the computer takes over in mid-match: from then on the match no longer stands still. (Task 4)

## Files

| File | What it is for |
|---|---|
| `src/core/reach.ts` | Also `lineReach`, and `stands` apart from `waits` |
| `src/games/tennis/match.ts`, `src/games/badminton/match.ts` | Standing still goes by `stands` |
| `src/shared/protocol.ts` | Key, `here`, `beat`, `refused`; `back` and `pass` |
| `server/relay.ts` | Linked rooms |
| `server/built.ts` (new) | The built page's files, taken out of `door.ts`, used by both |
| `server/site.ts`, `server/site-main.ts` (new) | The public server; the program that starts it |
| `src/core/hostLine.ts` (new) | The host's line, with coming back; replaces `HostNet`'s socket handling |
| `src/core/onTheWay.ts` (new) | How long swings were on their way |
| `src/core/session.ts` | Standing still for more than one reason |
| `src/host/matchSaver.ts`, `src/core/actRecorder.ts` and the other recorders | Not changed: on the site no record is made |
| `src/host/joinCode.ts`, `src/host/main.ts`, `src/core/ui.ts`, `src/core/words.ts` | The host's page on the site |

---

### Task 1: Time for swings that come by the internet

**Files:**
- Modify: `src/core/reach.ts`, `src/games/tennis/match.ts`, `src/games/badminton/match.ts`
- Test: `tests/games/reach.test.ts`; `Reach` literals in `tests/games/archery/match.test.ts`, `tests/games/bowling/match.test.ts`, `tests/games/sword/two.test.ts`

**Interfaces:**
- Produces: `interface Reach { delay: number; transit: number; waits: boolean; stands: boolean }`. `waits`: they play at another screen (as now). `stands`: the match stands still while their swing may be on its way.
- Produces: `lineReach(delay: number, rtt: number | null, slow: number, person: boolean): Reach` (`rtt` in ms, the rest in s).
- `near` gives `stands: false`, `farReach` gives `stands: true`.

- [ ] **Step 1: Write the failing tests** in `tests/games/reach.test.ts`

```ts
it('gives a phone that comes by the internet a quarter of a second at once, and 0.3 at most', () => {
  expect(lineReach(0.02, null, 0, false)).toEqual({ delay: 0.02, transit: 0.25, waits: false, stands: false });
  expect(lineReach(0, 60, 0.1, true)).toEqual({ delay: 0, transit: 0.25, waits: false, stands: true });
  expect(lineReach(0, 200, 0, true).transit).toBeCloseTo(0.28);
  expect(lineReach(0, 60, 0.27, true).transit).toBeCloseTo(0.27);
  expect(lineReach(0, 900, 0.9, true).transit).toBe(0.3);
});
```

Then, with that file's `rally` helper, for tennis and badminton each:
- `'a swing 0.24 s on its way counts from the first ball'`: `reach: lineReach(0, 60, 0, person)`, `age: 0.24`, for `person` true and false: every return is a hit, none is `lag`.
- `'against a person the time to the next contact is as at home'`: same person against another at `lineReach(0, 60, 0, true)`: the time from a hit to the next contact, as the receiver can use it, equals that of two `athome()` players within one step. Follow the present test for `far` that proves this.
- `'against the computer the match never stands still'`: `lineReach(0, 60, 0, false)`, age 0.24: the match's time after n steps equals n × dt.
- `'with a screen delay of 0.1 s as well'`: `lineReach(0.1, 60, 0, true)`, `age: 0.24 + 0.1`: counts.

- [ ] **Step 2: Run them**: `npx vitest run tests/games/reach.test.ts`. Expected: FAIL, `lineReach` is not exported.

- [ ] **Step 3: Implement.** In `reach.ts` add `line: 0.25` to `TRANSIT`; `transit = min(far, max(line, phone + rtt/1000, slow))`. `holdOf` goes by `stands`.
  In the two matches, these uses of `waits` mean "the match has stood still" and become `stands`: badminton `standsStill`, `applyInput`'s stroke time at line 707 (`? this.t : swungAt`), `canStillHit` in `advance`; tennis `standsStill` (404), the serve's launch (739), and 988. These stay `waits`, as they are about seeing the match late: badminton 494-502, tennis 496-498. Archery, bowling and sword are not touched.

- [ ] **Step 4: Update the present `Reach` literals** in tests (`waits: true` gets `stands: true`), then run `npx vitest run tests/games/reach.test.ts tests/games/slowSwing.test.ts tests/games/replays.test.ts tests/games/archery/match.test.ts tests/games/bowling/match.test.ts tests/games/sword/two.test.ts tests/games/badminton/steer.test.ts` and `npx tsc --noEmit`. Expected: PASS, no type errors.

- [ ] **Step 5: Commit**: `feat: more time for swings that come by the internet`

---

### Task 2: Rooms with a key of their own

**Files:**
- Modify: `src/shared/protocol.ts`, `server/relay.ts`
- Test: `tests/server/relay.test.ts`, `tests/shared/` (where `parseHostMsg` is tested)

**Interfaces:**
- `HostMsg`: `{ type: 'host'; key?: string; /** the page was here before and only wants its own room */ back?: true; /** the user's secret, for a site that is not open yet */ pass?: string }`. `pass` is accepted up to 64 characters, else dropped.
- `ServerToHost`: `{ type: 'roomCreated'; room: string; /** for the links */ key?: string; /** the phones that are there, when the page is back */ here?: string[] }`, `{ type: 'beat' }`, `{ type: 'refused'; why: 'closed' | 'gone' | 'replaced' }`. `ServerToScreen` also gets `{ type: 'beat' }`.
- `Relay` option: `links?: { makeKey(): string; mayHost(pass: string | undefined): boolean }`.
- `Relay.roomByKey(key: string): string | null`: the room's code. `Relay.beat(): void`.
- `Conn.guest` stays the room's code.

- [ ] **Step 1: Write the failing tests**, in a new `describe('rooms with a key of their own')`, with `links: { makeKey: () => 'key-of-room-' + n++ + '-0000', mayHost: (p) => p === 'mine' }`:
  - a host with the right `pass` gets `{ type: 'roomCreated', room, key }`; `roomByKey(key)` is that room; two rooms have different keys.
  - with a wrong or no `pass`: `{ type: 'refused', why: 'closed' }`, `roomCount()` stays 0.
  - without `links`, `roomCreated` has no `key` and a room without screens still ends at once (today's tests stay as they are).
  - a guest of room A joins A as a phone; for B's code it gets `noRoom` and is closed. A guest that sends `host` gets `badMessage`.
  - the host goes, with only a phone there: the room stays; after `HOST_BACK_MS` the phone gets `hostLeft` and `roomByKey(key)` is null.
  - the host is back with the same `key` and `back: true`: `roomCreated` with the same room and key, `here` holds the phones there now and not the one that left meanwhile; then `phoneJoined` for each, as today.
  - `back: true` when the room has ended: `{ type: 'refused', why: 'gone' }`, no new room. Without `back`: a new room.
  - the same secret from a second connection while the first is still there: the first gets `{ type: 'refused', why: 'replaced' }` before it is closed, the second has the room.
  - `beat()` reaches every host and screen of linked rooms, no phone, and nobody in a room without a key.
  - a phone's messages while the host is away are dropped without an error.

- [ ] **Step 2: Run them**: `npx vitest run tests/server/relay.test.ts`. Expected: the new ones FAIL.

- [ ] **Step 3: Implement.** `Room` gets `link?: string`. The check at the top of `take` ("the door is closing") lets a guest through when its room is `up` or has a `link`. `online` in a linked room is ignored. `noRoom` for guests closes as now. Compare keys by a `Map<string, Room>` kept with `rooms`.

- [ ] **Step 4: Run** `npx vitest run tests/server tests/shared` and `npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 5: Commit**: `feat: rooms with a key of their own`

---

### Task 3: The public server

**Files:**
- Create: `server/built.ts`, `server/site.ts`, `server/site-main.ts`
- Modify: `server/door.ts`, `server/routes.ts`, `server/join-page.ts`, `package.json`
- Test: `tests/server/site.test.ts`, `tests/server/join-page.test.ts`; `tests/server/door.test.ts` stays as it is

**Interfaces:**
- Consumes: Task 2's `links`, `roomByKey`, `beat`.
- `built.ts`: `builtPages(dist: string): Promise<{ send(req: IncomingMessage, res: ServerResponse): boolean }>` (true when it was one of them), and `safeHeaders(res: ServerResponse): void`. Both moved out of `door.ts` unchanged in behaviour.
- `site.ts`: `openSite(o: { dist: string; apk: string; port: number; address?: string; pass: string }): Promise<{ port: number; close(): void }>`; `address` defaults to `127.0.0.1`. `SITE = { connections: 40, rate: { perSecond: 200, saved: 400 }, hostRate: { perSecond: 600, saved: 1200 }, hostMessage: 64 * 1024, beatMs: 2000 }`.
- `sendJoinPage(req, res, apk, key?, kept?: 'friend' | 'nothing')`, default `'friend'`.
- `npm run site`: `vite build && node --experimental-transform-types --no-warnings server/site-main.ts`.

- [ ] **Step 1: Write the failing tests** in `tests/server/site.test.ts`, with the folder and helpers of `door.test.ts` (move the shared ones to `tests/server/folder.ts`):
  - it serves what the door serves; everything on `door.test.ts`'s list "does not know anything else" is 404 here too, `/api/info` included.
  - `/ws` without a key: with `pass` it becomes a host and gets a key; with that key a screen and a phone come in; with any other key 403; another origin 403; after the room has ended its key gives 403.
  - `/join?room=..&key=..` answers only for a key of a room that is there, contains `intent://online?` with that key, and says nothing about a friend's computer.
  - two hosts, two keys: a phone with key A cannot join room B.
  - a host may send one message of 60 KB, a guest none above 4 KB (closed with 1009).
  - after a save of each kind (`saveMatch`, `saveCalibration`, `saveAim`) the folder holds the same files as before.
  - a host hears `beat` (with `beatMs` lowered by an option for tests).

- [ ] **Step 2: Run them**: `npx vitest run tests/server/site.test.ts`. Expected: FAIL, no such module.

- [ ] **Step 3: Implement.** The site makes its `Relay` without `save`, `store` and `online`. `mayHost` compares digests with `timingSafeEqual`, as `door.ts` does. Two `Live` servers share the relay, one for hosts and one for guests, as their limits differ. Keys: `randomBytes(18).toString('base64url')`.
  `site-main.ts` reads `SITE_PASS` from `.env` through `parseEnv`; without one it makes 18 random bytes, adds the line to `.env` and keeps the rest of the file. It listens on 127.0.0.1:5180 and prints `Open https://play.example.com/#try=<pass>`, taking the address from `ONLINE_URL` when that is set, else `http://localhost:5180`. SIGINT and SIGTERM close it.

- [ ] **Step 4: Run** `npx vitest run tests/server` and `npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 5: Commit**: `feat: a server for the public site`

---

### Task 4: The host's page on the site

**Files:**
- Modify: `src/host/joinCode.ts`, `src/host/main.ts`, `src/core/ui.ts`, `src/core/words.ts`, `src/core/helpers.ts`
- Test: `tests/core/helpers.test.ts`, `tests/core/words.test.ts`

**Interfaces:**
- Consumes: `lineReach` (Task 1), `roomCreated.key`, `refused` (Task 2).
- `JoinCode.set(room: string, key?: string)`: with a key the address is `onlineJoinUrl(location.origin, key, room)`, and the LAN address is never asked for.
- `helpers.ts`: `personAcross(slot: number, humans: readonly number[]): boolean` (somebody human in the other team; slots 0, 1 against 2, 3).
- `LobbyModel.link?: string`: on the site, the link for a friend.
- `main.ts`: `let site = false`, true once `roomCreated` has a key.

- [ ] **Step 1: Write the failing tests**: `personAcross(0, [0, 2])` true, `(0, [0])` false, `(0, [0, 1])` false, `(2, [1, 2])` true. In `words.test.ts`, with its `model` and `foreign`: a lobby with `link` shows the link and the word `farFriend`, has no "Play online" button and no long address, and has no English in Indonesian.
- [ ] **Step 2: Run them**: `npx vitest run tests/core/helpers.test.ts tests/core/words.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The `host` message carries `pass` from `location.hash` (`#try=...`), kept in `sessionStorage` so that a reload needs no hash.
  - `refused` with `closed` shows the word `closed`.
  - On the site the lobby shows QR and code without the long address, and the word `farFriend` over the link with its Copy button; no "Play online", no Stop.
  - On the site no match is recorded: `startMatch` sets `record` to null in place of `startRecord(cfg)`. All that uses `record` already allows for that. So there is no `MatchSaver`, no `saveMatch`, no `notSaved`, and Last Shell's shots and runs are not kept either.
  - `saveCalibration` and `saveAim` go through one function `keep(m: HostMsg)`, which drops them on the site. The calls: the throws, arrows and swords in `showResults`, the movements at a table in `frame` (`atTable.log`), a calibration's file and its aim.
  - On the site `pushStates` leaves `ask` out of a phone's state: nobody would keep the answer to "how did it feel?". Since stage 5 Last Shell asks it too.
  - Mode "Calibrate" is not offered on the site (it comes back in part 2, with the aim kept in the browser).
  - In `setReaches`, a phone (not a keyboard) at this screen, on the site, in a sport that is not `untimed` (that rule of `lobbyModel`: `each`, `sword` or `table`, taken out as one function), gets `lineReach(screenDelay / 1000, clocks.rtt(id), clocks.slow(id), personAcross(slot, slots for which session.isHuman))`. This is asked every frame, so a take-over by the computer counts at once. Everybody else as today.
  - Words:

```ts
closed: ['This site is not open to everyone yet.', 'Situs ini belum dibuka untuk umum.'],
farFriend: ['Playing with someone elsewhere? Send them this link:', 'Main dengan teman di tempat lain? Kirim tautan ini:'],
```

- [ ] **Step 4: Run** `npx vitest run tests/core tests/host` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Look at it.** `npm run site` on another port with a trial `.env`, in a headless browser with software drawing (`--disable-gpu --use-angle=swiftshader --enable-unsafe-swiftshader`): the lobby shows a QR for `/join?room=..&key=..`; without the hash the page says it is not open. `npm start`'s lobby (another port, by `vite preview --port`) looks as before.
- [ ] **Step 6: Commit**: `feat: the site's lobby, where every phone comes by the internet`

---

### Task 5: The host's line comes back

**Files:**
- Create: `src/core/hostLine.ts`
- Modify: `src/core/net.ts`, `src/core/session.ts`, `src/host/main.ts`, `src/core/ui.ts` (`messageView`), `src/core/words.ts`
- Test: `tests/core/hostLine.test.ts`, `tests/core/session.test.ts`

**Interfaces:**
- `HostLine`: `constructor(o: { open(): Socket; hello(back: boolean): HostMsg; onMsg(m: ServerToHost): void; onLost(): void; onEnd(why: 'gone' | 'replaced' | 'closed' | 'noServer'): void; now(): number })`, `connect()`, `send(m: HostMsg)`, `tick()`. `Socket` is the part of `WebSocket` it uses. `HostNet` keeps its public methods and is made of it.
- `LINE = { quietMs: 5000, againMs: 1000, giveUpMs: 75_000 }`.
- `MatchSession.hold(on: boolean, why: 'sword' | 'line' = 'sword')`: it stands still while either holds.
- `messageView(text: string, next?: { label: string; onClick(): void })`.

- [ ] **Step 1: Write the failing tests** with a pretend socket and clock:
  - the first message on every connection is `hello`, with `back` false the first time and true afterwards; what was sent before the first opening follows it.
  - at home (no `key` in `roomCreated`): a closed line is `onEnd('noServer')` at once, with no second try, as today.
  - on the site: a closed line is `onLost()` and is opened again after 1 s; what is sent meanwhile is dropped, not saved up.
  - on the site: nothing heard for 5 s, though the socket still says it is open: `onLost()`, and a new one is opened without waiting for the old one's `close`; what the old one says later is ignored.
  - `beat` keeps it going and does not reach `onMsg`.
  - `refused` ends it for good with its `why`; no more tries. After 75 s without success: `onEnd('gone')`.
  - `session.hold(true, 'line')` then `hold(false, 'sword')`: it still stands still; the 10 s of the take-over do not run while the line is lost.
  - in `tests/games/shell/market.test.ts`, with its `sell`: a stall among friends that is held for 60 s has as many seconds left afterwards, and nobody's turn has gone by.
- [ ] **Step 2: Run them**: `npx vitest run tests/core/hostLine.test.ts tests/core/session.test.ts tests/games/shell/market.test.ts`. Expected: FAIL, but for the stall if `setPaused` holds it already.
- [ ] **Step 3: Implement.** In `main.ts`:
  - `onLost`: `session.hold(true, 'line')`; `waiting()` gives the word `lost` before anything else; the lobby shows it as its note and cannot start.
  - while it is lost `frame` leaves out `screens.tick`, `watchSwords` and the pings: a silence that is our own must not count as a friend's screen gone dark (3 s) or a sword given up (2 s), which would hand their player to the computer.
  - `roomCreated` when it was lost: release the hold; every connected phone in the lobby that is not in `here` is handled as by `phoneLeft`; then `changed()`. The `phoneJoined` that follow are handled as today.
  - a match keeps its number (`matchNo`), score and players.
  - `onEnd` in a match first calls `keepRun(session.view)`, as Esc does, so that a long run in Last Shell still counts for the best. Then: `gone` shows `hostGone` with the button `newGame`, which reloads the page; `replaced` shows `hostTwice`; `noServer` as today.
  - `ScreenNet` also counts 5 s of silence as a lost line, but only once it has heard a `beat` (a home server sends none). `friend.ts` ignores `beat`.

```ts
hostGone: ['The connection was gone for too long, so this game has ended.', 'Sambungannya terputus terlalu lama, jadi permainan ini sudah berakhir.'],
newGame: ['New game', 'Main baru'],
hostTwice: ['This game was opened again in another tab. Go on there.', 'Permainan ini dibuka lagi di tab lain. Lanjutkan di sana.'],
```

- [ ] **Step 4: Run** `npx vitest run tests/core tests/host tests/server tests/games/shell/market.test.ts` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: a match goes on when the line comes back`

---

### Task 6: The numbers of a playtest

**Files:**
- Create: `src/core/onTheWay.ts`
- Modify: `src/host/main.ts`
- Test: `tests/core/onTheWay.test.ts`

**Interfaces:**
- `class OnTheWay { swing(ageSec: number, allowedSec: number): void; trip(rttMs: number): void; text(): string }`
- Address switches, on the site only: `?still=on`, `?still=off` (always or never stand still, whoever is on the other side), absent: the rule of Task 4.

- [ ] **Step 1: Write the failing test**: after 99 swings of 0.09 s and one of 0.31 s with 0.25 allowed, and trips of 60 ms: `text()` is `Swings: 100. On the way: 90 ms, 95% within 90 ms, longest 310 ms. Too late: 1 (1.0%). Round trip: 60 ms, 95% within 60 ms.` With no swings: `''`.
- [ ] **Step 2: Run it**: `npx vitest run tests/core/onTheWay.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**: middle values by median; one `OnTheWay` for each match, fed in `fromPhone` (swings, pongs) for phones at this screen; the text is a line of the results and goes to the console. It is for the trial only and so in English.
- [ ] **Step 4: Run** the test and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: how long swings are on their way, for the trial`

---

### Task 7: The trial

**Files:**
- Create: `scripts/site-trial.ts` (pretend phones and a cut line)
- Modify: `README.md` (a short "Trying the public site" under "Playing online")

- [ ] **Step 1: Everything at once**: the whole suite in the parts of the main checkout's `.superpowers/sdd/all-tests.sh`, and the type check. That script goes to the main checkout by itself: use a copy whose `cd` leads here. Expected: all pass. Report every failure with its output.
- [ ] **Step 2: Each sport on the site, on this computer.** The script starts `openSite`, one headless page (software drawing) and two pretend phones that say they are app 1.19, starts a match in each of the six games (bowling, archery and Last Shell among friends, Last Shell with the stall), and cuts the page's line for 5 s in the middle: the match has the same score and players afterwards. Once, for tennis, for 70 s: page and phones say it has ended.
  It also notes the largest message and the most messages in a second that a host sends. By a measurement without a browser, Last Shell with four sends another screen 3.1 KB a moment, 3.6 at most, 30 times a second, and its phones some 20 states a second at the busiest: far below `SITE`'s 64 KB and 600 a second.
- [ ] **Step 3: Through the real tunnel.** Check that nothing listens on 5180, start `npm run site` in the background, and check from the internet address: `/` is 200; `/package.json`, `/api/info` and `/.env` are 404; the page without the hash says it is not open; with it a pretend phone joins by the link and swings.
- [ ] **Step 4: Nothing was stored**: `git status --short` and the folders `calibration/` and `docker/` are as before; the user's database has no new match.
- [ ] **Step 5: README and commit**: `docs: trying the public site`
- [ ] **Step 6: Whole-branch review**, and fix what it finds.
- [ ] **Step 7: Hand over to the user and STOP.** Leave the site running and give them the link. Ask them to play with their own phone, with Wi-Fi power saving on and the 5173 rule closed:
  1. tennis, ten minutes against the computer; note the line of numbers on the results;
  2. the same with a second person, and once each with `?still=on` and `?still=off`;
  3. power saving off for one match (`sudo iw dev wlp4s0 set power_save off`, back on afterwards) and compare the round trip. More than 30 ms apart at 95%: part 2 begins with keeping the card awake;
  4. switch the laptop's Wi-Fi off for a few seconds in mid-match.

  Nothing of part 2 is begun before the user has said how it felt. If more than 1 swing in 100 was too late, or it does not feel right, they choose what comes next.
