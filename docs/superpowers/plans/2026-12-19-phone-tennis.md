# Phone Tennis Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser tennis game shown on a laptop or TV. Each player's smartphone
is a motion-controlled racket, connected over home Wi-Fi. Modes: Solo vs AI,
Versus, and Doubles.

**Architecture:** A single Vite dev server, run with `npm run dev`, serves HTTPS
(self-signed) and two pages: the host game at `/` and the phone controller at
`/play/`. A Vite plugin mounts a `ws` relay on `/ws`. The relay only routes
messages. The host page owns all game logic: a pure TypeScript simulation in
`src/sim/`, rendered with Three.js. Phones detect swings locally and send
timestamped swing events.

**Tech Stack:** TypeScript (strict), Vite, `@vitejs/plugin-basic-ssl`, Three.js,
`ws`, `qrcode`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-19-phone-tennis-design.md`

## Global Constraints

- Node 24. ES modules (`"type": "module"`). TypeScript `strict: true`.
- Runtime dependencies are limited to `three`, `ws` and `qrcode`. Dev
  dependencies are limited to `vite`, `@vitejs/plugin-basic-ssl`, `vitest`,
  `typescript`, `@types/node`, `@types/ws`, `@types/three` and `@types/qrcode`.
- No asset files. All visuals come from Three.js primitives, and all sound is
  synthesized with WebAudio. Everything is original: no names, characters, art
  or UI from existing games.
- Units are metres and seconds. The y axis points up. The net lies in the plane
  `z = 0`. Team 0 is at `z > 0` and faces −z. Team 1 is at `z < 0`.
- Slots: 0 and 1 are team 0; 2 and 3 are team 1 (`team = slot < 2 ? 0 : 1`).
  Singles uses slots 0 and 2. Doubles uses all four.
- `src/sim/**` and `src/controller/swing.ts` must not import `three` or touch
  the DOM, so they run under Vitest in Node.
- One command, `npm run dev`, serves HTTPS on all interfaces (`server.host: true`)
  and prints the LAN URL.
- The match length is 1, 3 or 5 games, first to the majority (`gamesToWin`
  1, 2 or 3).
- A swing is judged by its phone timestamp converted to host time, not by when it
  arrives.

## Review Focus

1. **A phone sleeps or the browser is backgrounded mid-match.** The socket drops.
   The match pauses with "Waiting for NAME…". After 10 s the AI takes over the
   slot. When the phone rejoins with the same `clientId`, it gets the slot back at
   the next point. Pinned in Task 3 (`lobby.test.ts`) and Task 9
   (`match.test.ts`).
2. **Motion permission is denied, or the device has no sensors.** The phone must
   switch to the touch controls, never show a dead screen. Pinned in Task 10
   (`input-mode.test.ts`).
3. **A swing arrives late or stale.** A swing whose age puts it outside the hit
   window, or one that arrives after the point is over, is ignored without
   throwing. Pinned in Task 9.
4. **Double peaks and out-of-turn swings.** One physical swing that produces two
   sensor peaks counts once. A swing from a player who doesn't own the ball does
   nothing. Pinned in Task 6 and Task 9.
5. **Dead-ball edge cases.** A ball rolling on the ground, resting on the
   net-cord, or flying out of the world must still end the point within a bounded
   time. Pinned in Task 4 (`ball.test.ts`) and Task 9.

---

## File Structure

```
package.json, tsconfig.json, vite.config.ts, README.md
index.html                       host page entry
play/index.html                  controller page entry
server/relay.ts                  pure room/routing logic (no sockets)
server/plugin.ts                 Vite plugin: ws on /ws + GET /api/info
src/shared/protocol.ts           every message type + parse helpers
src/sim/court.ts                 court dimensions, in/out, service boxes, net height
src/sim/vec.ts                   tiny Vec3 helpers
src/sim/rng.ts                   seeded RNG (mulberry32)
src/sim/ball.ts                  ball state + physics step
src/sim/scoring.ts               tennis scoring + server rotation
src/sim/shot.ts                  swing → shot target → launch velocity
src/sim/players.ts               formation, auto-move, contact prediction, ownership
src/sim/ai.ts                    AI virtual swings and serves
src/sim/clock.ts                 phone↔host clock offset estimation
src/sim/match.ts                 rally/point/game orchestration (the Match class)
src/host/lobby.ts                pure lobby model: clientId → slot, mode, rejoin
src/host/net.ts                  host socket client
src/host/render/scene.ts         renderer, lights, cameras
src/host/render/court.ts         court, lines, net meshes
src/host/render/player.ts        low-poly player + swing animation
src/host/render/ball.ts          ball, shadow, bounce marker
src/host/audio.ts                synthesized sounds
src/host/ui.ts                   DOM overlays: title, lobby, HUD, labels, results
src/host/keyboard.ts             dev keyboard input
src/host/main.ts                 wires everything together
src/controller/swing.ts          pure swing detector
src/controller/input-mode.ts     pure: motion or touch fallback
src/controller/main.ts           phone UI flow, sensors, socket, wake lock
src/controller/style.css, src/host/style.css
tests/**                         mirrors the src paths, *.test.ts
```

---

### Task 1: Scaffold + shared protocol

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`,
  `play/index.html`, `src/host/main.ts` (placeholder), `src/controller/main.ts`
  (placeholder), `src/shared/protocol.ts`
- Test: `tests/shared/protocol.test.ts`

**Interfaces:**
- Produces (`src/shared/protocol.ts`):
  ```ts
  export type ShotType = 'flat' | 'topspin' | 'lob' | 'slice';
  export type SwingSide = 'fore' | 'back' | 'auto';
  export type Screen = 'lobby' | 'match' | 'paused' | 'results';
  // phone → server
  export type PhoneMsg =
    | { type: 'join'; room: string; name: string; clientId: string }
    | { type: 'swing'; t: number; power: number; side: SwingSide; shot: ShotType }
    | { type: 'serveReady'; t: number }
    | { type: 'pickTeam'; team: 0 | 1 }
    | { type: 'pong'; id: number; h0: number; p: number };
  // host → server
  export type HostMsg =
    | { type: 'host' }
    | { type: 'toPhone'; clientId: string | '*'; msg: HostToPhone };
  // host → phone (wrapped in toPhone, delivered unwrapped)
  export type HostToPhone =
    | { type: 'state'; screen: Screen; slot: number | null; team: 0 | 1 | null;
        score: string; prompt: 'serve' | null; banner: string | null }
    | { type: 'hit'; quality: 'perfect' | 'good' | 'weak' }
    | { type: 'ping'; id: number; h0: number };
  // server → host
  export type ServerToHost =
    | { type: 'roomCreated'; room: string }
    | { type: 'phoneJoined'; clientId: string; name: string }
    | { type: 'phoneLeft'; clientId: string }
    | { type: 'fromPhone'; clientId: string; msg: PhoneMsg };
  // server → phone
  export type ServerToPhone =
    | { type: 'joined'; room: string }
    | { type: 'error'; reason: 'noRoom' | 'full' | 'hostLeft' | 'badMessage' }
    | HostToPhone;
  export function parsePhoneMsg(raw: string): PhoneMsg | null;
  export function parseHostMsg(raw: string): HostMsg | null;
  export function parseJson<T>(raw: string): T | null; // for trusted server→client data
  ```

- [ ] **Step 1: Scaffold.** `npm init`, install the dependencies listed in Global
  Constraints, and set the scripts: `"dev": "vite"`, `"build": "tsc --noEmit &&
  vite build"`, `"test": "vitest run"`, `"typecheck": "tsc --noEmit"`. Set up
  `tsconfig.json` (strict, `moduleResolution: "bundler"`, `lib:
  ["ES2023","DOM"]`, `types: ["node","vite/client"]`, `noEmit`). In
  `vite.config.ts`: `plugins: [basicSsl()]`, `server: { host: true }`, `test: {
  include: ['tests/**/*.test.ts'], environment: 'node' }`, and
  `build.rolldownOptions.input` pointing at both HTML files. Use `rollupOptions`
  if the installed Vite version predates `rolldownOptions`. Each HTML file loads
  its `main.ts`.

- [ ] **Step 2: Write the failing test** `tests/shared/protocol.test.ts`:
  ```ts
  it('accepts a valid swing', () => {
    expect(parsePhoneMsg('{"type":"swing","t":12.5,"power":0.7,"side":"fore","shot":"lob"}'))
      .toEqual({ type: 'swing', t: 12.5, power: 0.7, side: 'fore', shot: 'lob' });
  });
  it('rejects bad json, unknown type, wrong field types, out-of-range power', () => {
    expect(parsePhoneMsg('nope')).toBeNull();
    expect(parsePhoneMsg('{"type":"hack"}')).toBeNull();
    expect(parsePhoneMsg('{"type":"swing","t":"x","power":0.5,"side":"fore","shot":"flat"}')).toBeNull();
    expect(parsePhoneMsg('{"type":"swing","t":1,"power":1.5,"side":"fore","shot":"flat"}')).toBeNull();
  });
  it('trims and limits join name to 12 chars, rejects empty room', () => {
    expect(parsePhoneMsg('{"type":"join","room":"ABCD","name":"  Alexandria the Great ","clientId":"c1"}'))
      .toEqual({ type: 'join', room: 'ABCD', name: 'Alexandria t', clientId: 'c1' });
    expect(parsePhoneMsg('{"type":"join","room":"","name":"A","clientId":"c1"}')).toBeNull();
  });
  it('parses host toPhone with "*" target', () => {
    expect(parseHostMsg('{"type":"toPhone","clientId":"*","msg":{"type":"ping","id":1,"h0":5}}'))
      .toEqual({ type: 'toPhone', clientId: '*', msg: { type: 'ping', id: 1, h0: 5 } });
  });
  ```

- [ ] **Step 3: Run** `npx vitest run tests/shared/protocol.test.ts`. Expected:
  FAIL (module or functions missing).

- [ ] **Step 4: Implement** the types and parsers in `src/shared/protocol.ts`.
  Validate by hand (typeof checks, enum sets, numbers finite, `power` in
  [0, 1]). No validation library. Room codes are uppercased.

- [ ] **Step 5: Run** `npm test && npm run typecheck`. Expected: PASS, with no
  type errors.

- [ ] **Step 6: Run** `npm run dev` and open `https://localhost:5173/` and
  `/play/`. Expected: both placeholder pages load over HTTPS after the
  certificate warning.

- [ ] **Step 7: Commit:** `git add -A && git commit -m "feat: scaffold project and shared protocol"`

---

### Task 2: Relay logic + Vite plugin

**Files:**
- Create: `server/relay.ts`, `server/plugin.ts`
- Modify: `vite.config.ts` (add `relayPlugin()`)
- Test: `tests/server/relay.test.ts`, `tests/server/plugin.test.ts`

**Interfaces:**
- Consumes: `parsePhoneMsg`, `parseHostMsg` and the message types from Task 1.
- Produces:
  ```ts
  // server/relay.ts
  export interface Conn { id: string; send(data: string): void; close(): void }
  export class Relay {
    constructor(opts?: { makeCode?: () => string; maxPhones?: number }); // maxPhones default 4
    onConnect(conn: Conn): void;
    onMessage(conn: Conn, raw: string): void;
    onClose(conn: Conn): void;
    roomCount(): number;
  }
  export function makeRoomCode(rand?: () => number): string; // 4 letters from "ABCDEFGHJKLMNPQRSTUVWXYZ" (no I, O)
  // server/plugin.ts
  export function relayPlugin(): import('vite').Plugin;
  ```
- Relay rules:
  - A connection sending `host` creates a room and gets `roomCreated`.
  - A phone sending `join` to an unknown room gets `error noRoom`.
  - A phone sending `join` to a room that already has `maxPhones` *distinct*
    `clientId`s gets `error full`. A known `clientId` replaces its old connection
    (rejoin) and never counts as full.
  - On a successful join the phone gets `joined`, and the host gets
    `phoneJoined`, which is sent again on rejoin.
  - Every other valid phone message is forwarded to the host as `fromPhone`.
  - `toPhone` goes to one phone, or to all phones for `'*'`, sending the inner
    `msg` unwrapped.
  - When a phone closes, the host gets `phoneLeft`, but the `clientId` is kept so
    the phone can rejoin.
  - When the host closes, every phone gets `error hostLeft` and the room is
    deleted.
  - Unparseable messages get `error badMessage` and are otherwise ignored.

- [ ] **Step 1: Write the failing relay tests.** Use a fake `Conn` that records
  the parsed messages it was sent. Tests, with the assertions each one makes:
  - `host gets a room code` → `roomCreated.room` matches `/^[A-HJ-NP-Z]{4}$/`.
  - `phone joins and host is told` → the phone gets `{type:'joined',room}`, and
    the host gets `{type:'phoneJoined',clientId:'c1',name:'Ann'}`.
  - `wrong room code` → `{type:'error',reason:'noRoom'}`.
  - `fifth distinct phone is refused but a rejoin is not` → four joins succeed,
    the fifth gets `full`, and `c1` joining again on a new conn gets `joined`.
  - `swing forwarded to host` → the host gets `{type:'fromPhone',clientId:'c1',msg:{...swing}}`.
  - `toPhone '*' reaches every phone unwrapped`.
  - `phone close → phoneLeft; host close → hostLeft to phones and roomCount()===0`.
  - `garbage → badMessage, relay keeps working`.

- [ ] **Step 2: Run** `npx vitest run tests/server/relay.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement `Relay`** in `server/relay.ts`, keeping maps from conn
  id to room membership. It does no I/O beyond `Conn.send` and `Conn.close`.

- [ ] **Step 4: Run** the relay tests. Expected: PASS.

- [ ] **Step 5: Write the failing plugin test** `tests/server/plugin.test.ts`.
  Use `createServer({ configFile: false, plugins: [relayPlugin()], server: {
  host: '127.0.0.1', port: 0 } })` from `vite`, `await server.listen()`, and read
  the port from `server.httpServer.address()`. Connect a host and a phone with
  the `ws` client to `ws://127.0.0.1:PORT/ws`. Assert that the host gets
  `roomCreated` and that the phone join produces `phoneJoined`. Then
  `fetch('http://127.0.0.1:PORT/api/info')` and assert it returns
  `{ lanIp: string | null }`. Close everything in `afterAll`.

- [ ] **Step 6: Implement `relayPlugin()`** in `server/plugin.ts`:
  - In `configureServer(server)`: if `server.httpServer` is null (middleware
    mode, as under Vitest), do nothing.
  - Otherwise create `new WebSocketServer({ noServer: true })`. On the
    `httpServer` `'upgrade'` event, handle the request only when the pathname is
    exactly `/ws`. **Do not destroy other upgrade requests.** Vite's own live
    reload uses the same server.
  - Wrap each socket as a `Conn` and feed a single `Relay`.
  - Add the middleware `GET /api/info` → `{ lanIp }`, the first non-internal IPv4
    from `os.networkInterfaces()`, or `null` if there is none.

  Add `relayPlugin()` to `vite.config.ts`.

- [ ] **Step 7: Run** `npm test`. Expected: PASS. Then run `npm run dev`, load the
  page, and confirm in the browser console that Vite's live reload still connects
  (no WebSocket errors).

- [ ] **Step 8: Commit:** `git commit -am "feat: websocket relay as vite plugin"` (add the new files first).

---

### Task 3: Host lobby model

**Files:**
- Create: `src/host/lobby.ts`
- Test: `tests/host/lobby.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Mode = 'solo' | 'versus' | 'doubles';   // maps to MatchConfig.mode: solo/versus → 'singles'
  // Difficulty is imported from src/sim/ai.ts (sim must not import host code)
  export interface LobbyPlayer { clientId: string; name: string; slot: number; connected: boolean }
  export class Lobby {
    mode: Mode;              // default 'solo'
    difficulty: Difficulty;  // default 'normal'
    gamesToWin: 1 | 2 | 3;   // default 2 (a 3-game match)
    join(clientId: string, name: string): LobbyPlayer;      // rejoin keeps slot, sets connected
    leave(clientId: string): void;                           // connected=false, slot kept
    pickTeam(clientId: string, team: 0 | 1): boolean;        // false if that team has no free active slot
    setMode(mode: Mode): void;                               // re-packs humans into active slots
    activeSlots(): number[];                                 // singles: [0,2]; doubles: [0,1,2,3]
    players(): LobbyPlayer[];
    slotController(slot: number): 'human' | 'ai';            // human iff a player holds the slot
    canStart(): { ok: boolean; reason?: string };
    bench(): LobbyPlayer[];                                  // humans with no active slot
  }
  ```
- Rules:
  - `join` fills the first free active slot in the order team 0, then team 1;
    otherwise the player goes on the bench (`slot = -1`).
  - Solo: exactly one human, who must be on team 0. Their slot is 0 and slot 2 is
    AI.
  - Versus: needs humans in slots 0 and 2.
  - Doubles: needs at least one human. Every empty slot is AI.
  - `canStart` reasons are user-facing copy: `"Scan the QR code to join"`
    (no humans), `"Versus needs two phones"`, `"Solo is for one player — pick
    Versus or Doubles"`.

- [ ] **Step 1: Write the failing tests:**
  - `first phone gets slot 0, second slot 2 in singles`.
  - `rejoin with same clientId keeps slot and reconnects`. Join c1, then
    `leave('c1')`, so `connected` is false and the slot is still 0. Join c1 again
    and expect `slot === 0` and `connected === true`. *(Review Focus 1)*
  - `pickTeam moves to the other team when a slot is free, refuses when full`.
  - `switching doubles → solo with 3 humans benches extras and canStart is false
    with the solo reason`.
  - `doubles with 1 human: slotController is ai for the 3 others`.
  - `canStart reasons` → one assertion per reason string above.

- [ ] **Step 2: Run** `npx vitest run tests/host/lobby.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `Lobby`.**
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit:** `git add -A && git commit -m "feat: host lobby model"`

---

### Task 4: Court, vectors, RNG, ball physics

**Files:**
- Create: `src/sim/vec.ts`, `src/sim/rng.ts`, `src/sim/court.ts`, `src/sim/ball.ts`
- Test: `tests/sim/court.test.ts`, `tests/sim/ball.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // vec.ts
  export interface Vec3 { x: number; y: number; z: number }
  export const v3: (x: number, y: number, z: number) => Vec3;  // plus add, sub, scale, len, dist2D
  // rng.ts
  export type Rng = () => number; // [0,1)
  export function createRng(seed: number): Rng;   // mulberry32
  export function gaussian(rng: Rng): number;      // standard normal (Box–Muller)
  // court.ts
  export const COURT = { halfLength: 11.885, singlesHalfWidth: 4.115, doublesHalfWidth: 5.485,
    serviceLine: 6.40, netCenter: 0.914, netPost: 1.07, ballRadius: 0.033 } as const;
  export type CourtMode = 'singles' | 'doubles';
  export type ServeSide = 'deuce' | 'ad';
  export function netHeightAt(x: number): number;  // linear from center to post at doublesHalfWidth
  export function teamOfZ(z: number): 0 | 1;       // z > 0 → 0
  export function isInCourt(p: Vec3, receivingTeam: 0 | 1, mode: CourtMode): boolean; // lines are in
  export function serverX(team: 0 | 1, side: ServeSide): number; // ±1.0, deuce = server's right
  export function isInServiceBox(p: Vec3, receivingTeam: 0 | 1, side: ServeSide): boolean; // always singles width
  // ball.ts
  export interface Ball { pos: Vec3; vel: Vec3; spin: number /* -1 slice … +1 topspin */ }
  export type BallEvent = { type: 'bounce'; pos: Vec3 } | { type: 'net'; pos: Vec3 };
  export const PHYS = { g: 9.81, drag: 0.0045, magnus: 0.12, restitution: 0.75, friction: 0.8, dt: 1 / 120 } as const;
  export function stepBall(b: Ball, dt: number): BallEvent[];  // mutates b
  export function simulate(b: Ball, seconds: number, onStep?: (b: Ball, t: number, ev: BallEvent[]) => boolean | void): void; // works on a copy; onStep returns true to stop
  export function isBallDead(b: Ball): boolean; // speed < 0.5 m/s, or |x| > 25, or |z| > 30, or y < -1
  ```
- Physics:
  - Each step applies gravity, then quadratic drag `vel -= drag·|v|·v·dt`, then
    Magnus `vel.y -= magnus·spin·|v_xz|·dt`.
  - On a bounce (the ball's y falls below its radius while moving down):
    `vy = -vy·restitution·(spin < 0 ? 0.85 : 1)`, and the horizontal velocity is
    multiplied by `friction + 0.1·spin`, clamped to [0.6, 0.95]. After the bounce
    the spin decays by half.
  - Net: if z changes sign during a step and the ball's y at the crossing is below
    `netHeightAt(x) + radius`, emit `net`, set `vel.z *= -0.2` and `vel.x *= 0.3`,
    and keep the ball on its original side.
- Coordinates: team 0's deuce side is +x (the server's right while facing −z).
  Team 1's deuce side is −x.

- [ ] **Step 1: Write the failing court tests:**
  - `netHeightAt(0) === 0.914` and `netHeightAt(5.485) ≈ 1.07`.
  - `line ball is in`: `isInCourt({x:4.115,y:0,z:-11.885}, 1, 'singles')` is true.
  - `doubles alley is out in singles, in in doubles`, using `x = 5`.
  - `serverX(0,'deuce') > 0` and `serverX(1,'deuce') < 0`.
  - `deuce serve from team 0 lands in team 1 box at x<0`:
    `isInServiceBox({x:-2,y:0,z:-3},1,'deuce')` is true;
    `isInServiceBox({x:2,y:0,z:-3},1,'deuce')` is false;
    `isInServiceBox({x:-2,y:0,z:-7},1,'deuce')` is false.

- [ ] **Step 2: Write the failing ball tests:**
  - `dropped ball bounces lower each time`. Drop from y=2. Use `simulate` to
    collect bounce events over 3 s and assert at least 3 bounces, with the apex
    after each one lower than the previous apex.
  - `topspin dips: lands shorter than flat with same launch`. Launch both from
    (0,1,10) with vel (0,4,-25). Compare the z of the first bounce.
  - `low ball into net emits net and stays on hitter side`. Launch from (0,0.5,5)
    with vel (0,0.5,-20). Expect a `net` event, and every later sample has
    z > 0.
  - `rolling ball becomes dead within 10 s` *(Review Focus 5)*. Start at
    (0,0.033,0) with vel (0,0,-3) and simulate until `isBallDead`. Expect it to be
    true before t = 10.
  - `ball resting on net-cord becomes dead`: place it at (0,0.95,0) with zero
    velocity, then simulate 3 s. The `isBallDead` check is reached
    *(Review Focus 5)*.

- [ ] **Step 3: Run** `npx vitest run tests/sim`. Expected: FAIL.
- [ ] **Step 4: Implement** `vec.ts`, `rng.ts`, `court.ts` and `ball.ts` as
  specified above.
- [ ] **Step 5: Run** the tests. Expected: PASS.
- [ ] **Step 6: Commit:** `git add -A && git commit -m "feat: court geometry and ball physics"`

---

### Task 5: Scoring and server rotation

**Files:**
- Create: `src/sim/scoring.ts`
- Test: `tests/sim/scoring.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface Score {
    gamesToWin: 1 | 2 | 3; mode: 'singles' | 'doubles';
    points: [number, number]; games: [number, number];
    serverSlot: number; servesTaken: number;  // index into the serve order
    winner: 0 | 1 | null;
  }
  export function createScore(gamesToWin: 1 | 2 | 3, mode: 'singles' | 'doubles'): Score; // serverSlot 0
  export function pointWon(s: Score, team: 0 | 1): { score: Score; gameWonBy: 0 | 1 | null; matchWonBy: 0 | 1 | null };
  export function pointLabel(s: Score): string;   // "0-0" "15-30" "40-40"→"Deuce" "Adv A"/"Adv B"; server's team first
  export function gamesLabel(s: Score): string;    // "A 1 - 0 B"
  export function serveSide(s: Score): 'deuce' | 'ad'; // even total points → deuce
  ```
- Serve order: singles is `[0, 2]`; doubles is `[0, 2, 1, 3]`. The server
  advances one place each game.

- [ ] **Step 1: Write the failing tests:**
  - `four straight points win a game`, so `gameWonBy === 0` and the server
    becomes slot 2.
  - `deuce and advantage`. Reach 3–3 and check the label is `"Deuce"`. A team 0
    point gives `"Adv A"` while team 0 serves. A team 1 point returns to
    `"Deuce"`. Two more team 1 points give `gameWonBy === 1`.
  - `serve side alternates`: deuce at 0–0, ad at 15–0.
  - `doubles serve order 0,2,1,3,0`.
  - `best of 3 (gamesToWin 2) ends at 2 games` → `matchWonBy === 0` and
    `score.winner === 0`.
  - `pointWon after match over leaves score unchanged`.

- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** as pure functions that return new objects.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit:** `git add -A && git commit -m "feat: tennis scoring"`

---

### Task 6: Swing detector (phone side)

**Files:**
- Create: `src/controller/swing.ts`
- Test: `tests/controller/swing.test.ts`

**Interfaces:**
- Consumes: `ShotType` and `SwingSide` from the protocol.
- Produces:
  ```ts
  export interface MotionSample { t: number /* ms, performance.now */;
    rot: { a: number; b: number; g: number } /* deg/s: alpha(z), beta(x), gamma(y) */;
    grav: { x: number; y: number; z: number } /* accelerationIncludingGravity, m/s² */ }
  export interface Calibration { neutralGrav: { x: number; y: number; z: number };
    foreAxis: { x: number; y: number; z: number } /* unit vector, in rotation-rate space (b, g, a) */ }
  export interface DetectedSwing { t: number; power: number; side: 'fore' | 'back'; shot: ShotType }
  export const SWING = { startDps: 250, fullDps: 1200, refractoryMs: 350, tiltDeg: 25, topspinPower: 0.75, preMs: 150 } as const;
  export class SwingDetector {
    constructor(cal: Calibration);
    push(s: MotionSample): DetectedSwing | null;  // emits once per swing at its peak
  }
  export class Calibrator {
    pushNeutral(s: MotionSample): void;         // while user holds still
    pushForehand(s: MotionSample): void;        // during one forehand swing
    result(): Calibration | null;               // null if no swing peak ≥ startDps was seen
  }
  ```
- Algorithm:
  - A swing starts when `|rot| ≥ startDps`. It ends at the first sample where
    `|rot|` falls below 60% of the running peak. The detector then emits:
    - `t`: the timestamp of the peak sample.
    - `power`: `clamp((peak − startDps)/(fullDps − startDps), 0, 1)`.
    - `side`: `'fore'` if the dot product of the peak rotation vector with
      `foreAxis` is positive, otherwise `'back'`. This covers left-handers with
      no toggle, because the calibration forehand defines the axis.
  - It ignores new starts for `refractoryMs` after an emit.
  - **Shot type.** Average `grav` over the `preMs` window before the start and
    compute `tilt` as the angle in degrees between that vector and
    `neutralGrav`, signed by the change in the z component (screen facing
    more up is positive).
    - `tilt ≥ tiltDeg` → `lob`.
    - `tilt ≤ −tiltDeg` → `slice`.
    - Otherwise, `power ≥ topspinPower` → `topspin`, and anything weaker →
      `flat`.
  - This simplifies the spec's "upward wrist roll" topspin: hard neutral swings
    get topspin.

- [ ] **Step 1: Write the failing tests.** Synthetic traces come from a helper
  `trace(peakDps, axis, durationMs, grav)` that produces 100 Hz samples rising and
  falling in a triangle:
  - `no swing below threshold` (peak 200) → no emit.
  - `forehand peak 1200 dps → one swing, power 1, side fore`.
  - `same trace on the opposite axis → side back`.
  - `power scales`: peak 725 → power ≈ 0.5 (±0.05).
  - `double peak within 350 ms counts once` *(Review Focus 4)*. Two triangles
    100 ms apart give exactly one emit.
  - `two swings 500 ms apart count twice`.
  - `phone face tilted up 40° before swing → lob; down 40° → slice; neutral hard
    → topspin; neutral soft → flat`.
  - `Calibrator.result() is null with no forehand swing; returns a unit foreAxis
    when given one`.

- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** `SwingDetector` and `Calibrator`.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit:** `git add -A && git commit -m "feat: phone swing detector"`

---

### Task 7: Clock sync + shot model

**Files:**
- Create: `src/sim/clock.ts`, `src/sim/shot.ts`
- Test: `tests/sim/clock.test.ts`, `tests/sim/shot.test.ts`

**Interfaces:**
- Consumes: `Ball`, `simulate`, `COURT`, `isInCourt`, `isInServiceBox` and
  `serverX` (Task 4); `ShotType` and `SwingSide` (Task 1).
- Produces:
  ```ts
  // clock.ts
  export class ClockSync {
    addSample(h0: number, p: number, h1: number): void; // host send, phone time, host receive (ms)
    offset(): number | null;      // phone − host; median of the 5 lowest-RTT of the last 20 samples
    toHostTime(p: number): number | null;
  }
  // shot.ts
  export const HIT = { window: 0.25, perfect: 0.06, good: 0.15, transitGrace: 0.15 } as const;
  export type Quality = 'perfect' | 'good' | 'weak';
  export type Timing = 'early' | 'ontime' | 'late';
  export interface HitInput { dt: number /* swing time − ideal contact, s */; power: number;
    side: SwingSide; expectedSide: 'fore' | 'back'; shot: ShotType;
    hitPos: Vec3; team: 0 | 1; mode: 'singles' | 'doubles' }
  export interface HitResult { quality: Quality; timing: Timing; target: Vec3; launch: Ball }
  export function resolveHit(h: HitInput, rng: Rng): HitResult | null;          // null if |dt| > window
  export function resolveServe(dtFromApex: number, power: number, from: Vec3, team: 0 | 1,
                               side: 'deuce' | 'ad', rng: Rng): HitResult | null; // null if |dt| > 0.3
  export function solveLaunch(from: Vec3, target: Vec3, shot: ShotType): Ball;  // iterative, uses simulate()
  ```
- Shot rules, with all values pinned:
  - **Quality.** `|dt| ≤ 0.06` → perfect; `≤ 0.15` → good; otherwise weak. A
    side mismatch (`side !== 'auto'` and `side !== expectedSide`) forces weak and
    halves the power.
  - **Timing label.** `dt < −0.06` → early; `> 0.06` → late; otherwise ontime.
  - **Lateral target.** Let `s = sign(hitPos.x)`, or `+1` when `|hitPos.x| < 0.5`
    on a forehand and `−1` on a backhand. Then
    `targetX = s · clamp(dt/0.15, −1, 1) · (halfWidth − 0.6)`. Early (dt < 0) goes
    to the opposite side (cross-court); late goes down the line. For weak shots,
    add `gaussian·1.2` to x, which can go wide.
  - **Depth.** This is the distance past the net into the opponent's half.
    - flat: `lerp(6.0, 10.5, power)`
    - topspin: `lerp(7.5, 11.0, power)`
    - slice: `lerp(5.0, 9.0, power)`
    - lob: `lerp(9.0, 11.2, power)`
    - When `power > 0.9` and the quality is not perfect, add `+1.5`, which can go
      long. For weak shots, add `gaussian·1.0`.
  - **Flight shape** (net clearance or apex), which `solveLaunch` targets:
    - flat: clear the net by 0.6 m, spin 0.
    - topspin: clear by 1.0 m, spin +1.
    - slice: clear by 0.35 m, spin −0.8.
    - lob: apex 7.0 m, spin +0.3.
  - **`solveLaunch` method.** Binary-search the launch speed and elevation, using
    `simulate()` with the real physics, until the first bounce lands within 0.2 m
    of the target and the net clearance meets the shape. Allow at most 30
    iterations and return the best attempt.
  - **Serve.** The target is the centre of the receiver's diagonal box, pushed
    toward its back corner by `power`. `|dtFromApex| ≤ 0.08` → perfect; `≤ 0.18`
    → good; otherwise weak, with x/z noise `gaussian·0.8` (which can fault).
    Speed rises with power; use the flat shape with 0.3 m clearance.

- [ ] **Step 1: Write the failing clock tests.** Simulate a phone clock offset of
  +5000 ms with an RTT jittering between 10 and 80 ms (seeded):
  - After 20 samples, `offset()` is within 10 ms of 5000.
  - `toHostTime(p)` equals `p − offset`.
  - `offset()` is null with no samples.

- [ ] **Step 2: Write the failing shot tests** (seeded rng):
  - `|dt| > 0.25 misses` → null.
  - `quality bands`: dt 0.03 → perfect, 0.1 → good, 0.2 → weak.
  - `wrong side forces weak`.
  - `early forehand from right side goes cross-court`. Use hitPos x = 2 (team 0)
    and dt = −0.12, and expect `target.x < 0`. `late` (dt = +0.12) gives
    `target.x > 0`.
  - `perfect flat shot lands in the opponent court and clears the net`.
    Simulate `launch` and expect the first bounce to satisfy
    `isInCourt(..., 1, 'singles')` and no `net` event.
  - `lob apex above 5 m`.
  - `solveLaunch hits within 0.3 m of a target 20 m away`.
  - `perfect serve lands in the correct box` for both serve sides and both teams
    (4 cases).

- [ ] **Step 3: Run** the tests. Expected: FAIL.
- [ ] **Step 4: Implement** `ClockSync`, `resolveHit`, `resolveServe` and
  `solveLaunch`.
- [ ] **Step 5: Run** the tests. Expected: PASS.
- [ ] **Step 6: Commit:** `git add -A && git commit -m "feat: clock sync and shot model"`

---

### Task 8: Players + AI

**Files:**
- Create: `src/sim/players.ts`, `src/sim/ai.ts`
- Test: `tests/sim/players.test.ts`, `tests/sim/ai.test.ts`

**Interfaces:**
- Consumes: Task 4 (`Ball`, `simulate`, `Vec3`), Task 7 (`HIT`), `Rng`.
- Produces:
  ```ts
  // players.ts
  export const MOVE = { speed: 6.5, reach: 1.0, minHeight: 0.3, maxHeight: 2.0 } as const;
  export interface Player { slot: number; team: 0 | 1; pos: Vec3; target: Vec3; role: 'back' | 'front' | 'single' }
  export function createPlayers(mode: 'singles' | 'doubles'): Player[];
  export function homePosition(p: Player): Vec3;   // single: z=±11.5 x=0; back: z=±11.5; front: z=±4.0; x offset ±1.5 for doubles pairs
  export function servePosition(p: Player, side: 'deuce' | 'ad'): Vec3; // just behind baseline at serverX
  export interface Contact { time: number /* s from now */; pos: Vec3; expectedSide: 'fore' | 'back' }
  export function predictContact(ball: Ball, p: Player): Contact | null; // first point on p's side, height in [minHeight,maxHeight], reachable at MOVE.speed (lateral reach counts)
  export function chooseOwner(teamPlayers: Player[], ball: Ball): { player: Player; contact: Contact } | null; // earliest reachable contact; ties → nearest
  export function movePlayers(players: Player[], dt: number): void; // move toward target, clamp speed
  // ai.ts
  export type Difficulty = 'easy' | 'normal' | 'hard';
  export interface AiSwingPlan { timingOffset: number; power: number; shot: ShotType }
  export const AI = { easy: { sigma: 0.12, power: [0.4, 0.6], aimProb: 0, lob: 0, slice: 0 },
    normal: { sigma: 0.07, power: [0.5, 0.8], aimProb: 0.3, lob: 0.1, slice: 0.1 },
    hard: { sigma: 0.035, power: [0.6, 0.95], aimProb: 0.7, lob: 0.15, slice: 0.2 } } as const;
  export function planAiSwing(d: Difficulty, rng: Rng, contactZ: number): AiSwingPlan;
  // intended offset ±0.10 with prob aimProb (else 0) + gaussian·sigma; hard adds +0.15 power when |contactZ| < 6
  export function planAiServe(d: Difficulty, rng: Rng): { dtFromApex: number; power: number; delay: number /* 0.8 s */ };
  ```
- `expectedSide`: for team 0 (facing −z), a contact at a larger x than the player
  is a forehand. Team 1 mirrors this. Assume all players are right-handed for the
  AI and for the lateral offset. Humans get `'auto'` matching through
  calibration, so their handedness doesn't matter here.

- [ ] **Step 1: Write the failing tests:**
  - `singles players start at home`: slot 0 at z ≈ 11.5, slot 2 at z ≈ −11.5.
  - `predictContact finds a reachable contact for a ball hit toward the player`.
    Launch from (0,1,−10) toward (1,0,9), and the contact should be at z > 0 with
    height in [0.3, 2.0].
  - `predictContact returns null for a ball landing out of reach`: (5.4, …, 1)
    when the player is at x = −4 with too little time.
  - `doubles owner is the earliest reachable teammate`: the front player owns a
    ball that crosses near z = 3.
  - `movePlayers never exceeds MOVE.speed`.
  - `AI easy timing spread is wider than hard`. Draw 500 plans each and compare
    the standard deviation of `timingOffset`.
  - `hard AI attacks short balls`: average power with contactZ 4 is greater than
    with contactZ 11.

- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** `players.ts` and `ai.ts`.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit:** `git add -A && git commit -m "feat: player movement, contact prediction, AI"`

---

### Task 9: Match orchestration

**Files:**
- Create: `src/sim/match.ts`
- Test: `tests/sim/match.test.ts`

**Interfaces:**
- Consumes: everything in `src/sim/`.
- Produces:
  ```ts
  export interface MatchConfig { mode: 'singles' | 'doubles'; gamesToWin: 1 | 2 | 3;
    controllers: Record<number, 'human' | 'ai'>; difficulty: Difficulty; seed: number }
  export type PlayerInput =
    | { kind: 'swing'; ageSec: number; power: number; side: SwingSide; shot: ShotType }
    | { kind: 'serveReady' };
  export type Phase = 'serveWait' | 'toss' | 'rally' | 'pointOver' | 'matchOver';
  export type MatchEvent =
    | { type: 'hit'; slot: number; quality: Quality; timing: Timing }
    | { type: 'bounce'; pos: Vec3; inside: boolean }
    | { type: 'net' } | { type: 'fault'; n: 1 | 2 } | { type: 'let' }
    | { type: 'point'; team: 0 | 1; reason: 'out' | 'net' | 'doubleBounce' | 'doubleFault' | 'dead' }
    | { type: 'game'; team: 0 | 1 } | { type: 'match'; team: 0 | 1 };
  export interface MatchView { phase: Phase; paused: boolean; ball: Ball | null; ballVisible: boolean;
    players: (Player & { swinging: number /* 0..1 anim phase, 0 = idle */; owner: boolean })[];
    serverSlot: number; score: Score; pointLabel: string; gamesLabel: string }
  export class Match {
    constructor(cfg: MatchConfig);
    step(dt: number): MatchEvent[];               // fixed internal substeps of PHYS.dt
    input(slot: number, i: PlayerInput): void;    // queued, applied on next step
    setController(slot: number, c: 'human' | 'ai'): void;
    setPaused(p: boolean): void;
    get view(): MatchView;
    get time(): number;                           // sim seconds
  }
  ```
- Flow rules:
  - **serveWait.** The server stands at `servePosition` and receivers at home.
    A human server needs `serveReady` or a swing; an AI server waits `delay`.
    Either way the phase becomes `toss`.
  - **toss.** The ball goes up from the server's hand at 1.2 m with vy = 5.5 m/s
    (apex about 0.56 s). A swing at time `ts` uses `dtFromApex = ts − apexTime` in
    `resolveServe`. If there's no swing, or `resolveServe` returns null, before
    the ball drops below 1.0 m, the server re-tosses with no fault.
  - **Serve outcome.** The first bounce in the correct box goes to `rally`. A net
    touch followed by a box landing is `let` (re-serve). Otherwise it's `fault`,
    and two faults are a `point` for the receiver with reason `doubleFault`.
  - **rally.**
    - After every hit, `chooseOwner` runs for the receiving team. The owner's
      target is the contact position offset by the lateral reach. Teammates
      return home.
    - Human swings: `swingTime = time − ageSec`, and `dt = swingTime −
      contactTime`. The swing is applied when it arrives, launched from the
      ball's current position.
    - A swing is accepted only when its slot owns the ball, the phase is `rally`
      or `toss` (server only), and
      `time ≤ contactTime + HIT.window + HIT.transitGrace`.
    - Every other swing is dropped silently *(Review Focus 3 and 4)*.
    - AI swings are scheduled at `contactTime + timingOffset`.
  - **Point end.**
    - The first bounce after a hit lands outside the receiving team's court
      (doubles width in doubles) → hitter loses (`out`).
    - The ball never crosses the net → hitter loses (`net`).
    - A second bounce on the receiver's side → receiver loses (`doubleBounce`).
    - `isBallDead`, or more than 4 s since the last hit or bounce → the team on
      whose side the ball lies loses (`dead`) *(Review Focus 5)*.
  - **pointOver.** Wait 1.5 s, then apply `pointWon` and emit `game` and `match`
    as returned. Reset positions, then go to `serveWait` or `matchOver`.
  - **Paused.** `step` returns `[]` and nothing moves.

- [ ] **Step 1: Write the failing tests.** Use a helper `run(match, seconds)` that
  steps at 1/60 and collects events.
  - `AI vs AI singles match finishes`. Run a `gamesToWin: 1`, hard vs hard,
    seed 1 match for up to 600 s. Expect a `match` event to occur. Every `point`
    has a reason, and `view.score.winner` is not null.
  - `human server with no input stays in serveWait`. Run 10 s and expect the
    phase to be `serveWait` with no events.
  - `human serve: serveReady then a well-timed swing starts a rally`. Send the
    swing at the apex with power 0.6. Expect a `hit` event, then a `bounce` with
    `inside: true`.
  - `swing outside the window is ignored`. During a rally aimed at human slot 0,
    send a swing with `ageSec` placing it 0.6 s before contact. Expect no `hit`
    from slot 0, and the point ends with `doubleBounce` or `out` for team 1
    winning *(Review Focus 3)*.
  - `swing after the point is over does nothing and does not throw`
    *(Review Focus 3)*.
  - `swing from a non-owner does nothing`. In doubles, slot 1 swings while slot 0
    owns the ball *(Review Focus 4)*.
  - `setController(slot,'ai') mid-rally lets the AI play that slot`. After the
    switch, a `hit` from that slot occurs within the rally
    *(Review Focus 1 — AI takeover)*.
  - `paused match does not advance`: `time` and `ball.pos` are unchanged after
    5 s of steps.
  - `doubles AI match rotates servers`. Run an AI-only doubles match with
    `gamesToWin: 3` until it ends (cap 1800 s). The sequence of distinct
    `serverSlot` values, one per game, starts with `[0, 2, 1]`. If four or more
    games were played, the fourth server is 3.

- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement `Match`.** Keep it to orchestration, delegating to the
  modules in Tasks 4–8. If the file passes about 400 lines, extract the serve
  logic into `src/sim/serve.ts`.
- [ ] **Step 4: Run** `npm test`. Expected: all PASS. If the AI-vs-AI test fails
  to finish, tune `solveLaunch` or AI constants, not the test.
- [ ] **Step 5: Commit:** `git add -A && git commit -m "feat: match orchestration"`

---

### Task 10: Phone controller page

**Files:**
- Create: `src/controller/input-mode.ts`, `src/controller/main.ts` (replacing the
  placeholder), `src/controller/style.css`
- Modify: `play/index.html`
- Test: `tests/controller/input-mode.test.ts`

**Interfaces:**
- Consumes: `SwingDetector` and `Calibrator` (Task 6), protocol types (Task 1).
- Produces:
  ```ts
  // input-mode.ts
  export type InputMode = 'motion' | 'touch';
  export function chooseInputMode(o: { hasMotionApi: boolean; permission: 'granted' | 'denied' | 'not-needed' | 'error';
    sawSampleWithin1s: boolean }): InputMode;
  ```
  `motion` only when the API exists, the permission is granted or not needed, and
  a sample with non-null rotation arrived within 1 s. Otherwise `touch`.
- Screens: **Join → Motion → Calibrate → Waiting → Match → Results**. Every
  screen except Join and Motion follows the host's `state` messages.
  - **Join.**
    - The room comes from `?room=`. If it's missing, show a 4-letter input.
    - Name input, remembered in `localStorage`.
    - `clientId` is created once with `crypto.randomUUID()` and kept in
      `localStorage`.
  - **Motion.**
    - A big "Enable motion" button. On iOS it calls
      `DeviceMotionEvent.requestPermission()`.
    - Then `chooseInputMode`. Touch mode shows the banner "Motion not available —
      using touch controls".
  - **Calibrate** (motion only).
    - "Hold your phone like a racket handle and keep still" (1 s of
      `pushNeutral`).
    - Then "Now do one forehand swing". If `result()` is null after 5 s, retry
      with "Didn't catch that — swing a bit harder".
  - **Waiting.** Shows the player's colour, slot and team, "Team A" / "Team B"
    buttons (sending `pickTeam`), and the host banner.
  - **Match.**
    - A full-screen team colour with the score label. The prompt "Raise your phone
      or tap to serve" sends `serveReady`.
    - Motion: every `DetectedSwing` becomes `{type:'swing', t, power, side, shot}`.
      In motion mode, pitching the phone up more than 45° while prompted also
      sends `serveReady`.
    - Touch: one big pad. A tap is a flat swing, a swipe up is a lob, a swipe down
      is a slice, and a fast swipe (> 1.5 px/ms) is topspin. Side is `'auto'`,
      power is 0.7, and `t` is `performance.now()` at touchstart.
    - On `hit`: flash, plus `navigator.vibrate(30 | 60 | 15)` for perfect / good /
      weak where supported.
  - **Always.**
    - Answer `ping` with `pong {id, h0, p: performance.now()}`.
    - Request `navigator.wakeLock.request('screen')` when the match starts, and
      again on `visibilitychange`.
    - On socket close, reconnect every 1 s with the same `join`.
    - On `hostLeft`, show "Game closed on the big screen". On `full`, show "This
      game already has 4 players". On `noRoom`, show "Room not found — check the
      code on the big screen".

- [ ] **Step 1: Write the failing tests** `tests/controller/input-mode.test.ts`
  *(Review Focus 2)*:
  - granted + sample → motion.
  - denied → touch.
  - `not-needed` (Android) + no sample within 1 s (desktop) → touch.
  - no API → touch.
  - error → touch.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** `chooseInputMode`, then the page in `main.ts` with
  plain DOM (no framework). The layout is mobile-first with large touch targets
  (at least 56 px).
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Manual check.** With `npm run dev`, open `/play/?room=TEST` in a
  desktop browser. Expected: after Enable motion it falls back to touch, and
  "Room not found" appears because no host created TEST.
- [ ] **Step 6: Commit:** `git add -A && git commit -m "feat: phone controller page"`

---

### Task 11: Host renderer

**Files:**
- Create: `src/host/render/scene.ts`, `src/host/render/court.ts`,
  `src/host/render/player.ts`, `src/host/render/ball.ts`

**Interfaces:**
- Consumes: `MatchView`, `COURT`, `Vec3`.
- Produces:
  ```ts
  export class GameRenderer {
    constructor(canvas: HTMLCanvasElement);
    setCamera(kind: 'solo' | 'broadcast'): void; // solo: pos (0,4.2,18.5) look (0,0,-4); broadcast: pos (0,22,16) look (0,0,-1)
    render(view: MatchView, dt: number): void;
    showBounce(pos: Vec3): void;                 // ring fades over 0.6 s
    worldToScreen(p: Vec3): { x: number; y: number }; // for DOM labels
    resize(): void;
  }
  ```
- Visuals:
  - Court: a blue-green court (`#2f7d6d`) inside a terracotta surround
    (`#c86b4a`), white 5 cm lines for both singles and doubles, a net mesh with
    a white band, and posts. Simple stands as coloured boxes in the distance.
  - Players: a capsule body plus a sphere head plus a racket (cylinder handle and
    torus head) in team colours (team 0 `#ff7a3d`, team 1 `#3d8bff`). The owner
    gets a ground ring. The racket arm rotates through the swing via `swinging`.
    A small bob while moving.
  - Ball: rendered at radius 0.06 (twice real size for readability) in
    `#e8ff3a`. A soft dark circle shadow sits on the ground under the ball, with
    opacity `0.6 → 0.15` and scale rising with height. The shadow is
    essential for reading depth.
  - Lighting: hemisphere light plus a directional light with shadows on players
    only.
- No automated test: rendering. Verification is visual, in Task 12.

- [ ] **Step 1: Implement** the four render files to the interface above.
- [ ] **Step 2: Run** `npm run typecheck`. Expected: no errors.
- [ ] **Step 3: Commit:** `git add -A && git commit -m "feat: three.js court, players, ball rendering"`

---

### Task 12: Host app — screens, network, audio, keyboard, wiring

**Files:**
- Create: `src/host/net.ts`, `src/host/audio.ts`, `src/host/ui.ts`,
  `src/host/keyboard.ts`, `src/host/style.css`
- Modify: `src/host/main.ts` (replacing the placeholder), `index.html`

**Interfaces:**
- Consumes: `Lobby` (Task 3), `Match` and `MatchEvent` (Task 9), `ClockSync`
  (Task 7), `GameRenderer` (Task 11), protocol (Task 1), `qrcode` (browser
  `toDataURL`).
- Produces:
  ```ts
  // net.ts
  export class HostNet { constructor(onMsg: (m: ServerToHost) => void); connect(): void; send(m: HostMsg): void; toPhone(clientId: string | '*', msg: HostToPhone): void }
  // audio.ts
  export class Sfx { unlock(): void; hit(q: Quality): void; bounce(): void; net(): void; cheer(): void; startCrowd(): void; stopCrowd(): void }
  // keyboard.ts
  export function bindKeyboard(onInput: (slot: number, i: PlayerInput) => void): () => void;
  ```
- Wiring rules in `main.ts`:
  - **Title.** The "Start" button unlocks audio, connects `HostNet`, and sends
    `host`.
  - **Lobby.**
    - Fetch `/api/info`, then build the join URL
      `https://{lanIp ?? location.hostname}:{location.port}/play/?room={code}`.
    - Show the QR code (at least 240 px), the URL text and the room code.
    - Show four slot cards; inactive slots are dimmed in singles. Each card shows
      the name, AI, or empty.
    - Mode buttons Solo / Versus / Doubles, difficulty Easy / Normal / Hard, and
      length 1 / 3 / 5 games. Start is disabled with the `canStart().reason` text.
    - The same `state` messages go to every phone, with their slot and team.
  - **Lobby events.**
    - `phoneJoined` → `lobby.join`.
    - `phoneLeft` → `lobby.leave`.
    - `fromPhone pickTeam` → `lobby.pickTeam`.
    - Every change re-renders the lobby and pushes `state` to the phones.
  - **Match.**
    - Camera is `solo` in Solo mode, `broadcast` otherwise.
    - The loop calls `requestAnimationFrame`, then `match.step(dt)` (dt clamped
      to 0.05), then `renderer.render`, then events go to the sounds, the timing
      label ("NICE!" for perfect, "EARLY" / "LATE" otherwise, shown above the
      hitter for 0.8 s), bounce rings, and `hit` messages to the phone that hit.
    - HUD: games and points labels top-centre, with a per-phone latency dot
      (green < 60 ms RTT, yellow < 150 ms, red otherwise).
  - **Clock.**
    - Ping each phone every 1000 ms (`ping {id, h0: performance.now()}`).
    - On `pong`, call `ClockSync.addSample(h0, p, now)`.
    - On `swing`: `hostT = clock.toHostTime(t) ?? now`, then
      `ageSec = max(0, (now − hostT)/1000)`, then `match.input(slot, {kind:'swing',
      ageSec, …})`.
  - **Disconnect** *(Review Focus 1)*.
    - On `phoneLeft` of an active player mid-match, `setPaused(true)`, send the
      `paused` state, and show "Waiting for NAME…".
    - After 10 s, `setController(slot, 'ai')` and unpause.
    - On rejoin, `setController(slot, 'human')` takes effect from the next
      `serveWait`, and the match unpauses if it was waiting on that player.
  - **Results.** Winner banner, then "Play again" back to the lobby with the
    players kept.
  - **Keyboard** (dev): Space = swing or serve for slot 0 (`side: 'auto'`, power
    0.7, shot from a held key: ArrowUp = lob, ArrowDown = slice, Shift = topspin,
    none = flat). Enter does the same for slot 2. The keys work in the lobby too:
    "K" adds a keyboard player as a pseudo phone (`clientId` `kb-0`, then `kb-2`),
    so the whole game is playable with no phone.
  - **Sounds** (synthesized):
    - hit: a 40 ms noise burst plus a sine thump at 180, 150 or 110 Hz for
      perfect, good and weak.
    - bounce: a 90 Hz thump.
    - net: a low-passed noise thud.
    - crowd: a looping low-passed noise at low gain.
    - cheer: a 1.2 s swell of band-passed noise on `point`.

- [ ] **Step 1: Implement** `net.ts`, `audio.ts`, `keyboard.ts` and `ui.ts`, then
  wire `main.ts` per the rules above.
- [ ] **Step 2: Run** `npm test && npm run typecheck && npm run build`. Expected:
  all pass, and the build emits both pages.
- [ ] **Step 3: Keyboard smoke test.** With `npm run dev`, open
  `https://localhost:5173/`, press Start, press K, choose Solo, then Start. Play
  with Space. Expected:
  - The court renders with the ball shadow.
  - The serve works.
  - Rallies happen.
  - The score advances.
  - The match ends with the results screen.
- [ ] **Step 4: Phone smoke test.** Connect a phone on the same Wi-Fi and scan the
  QR code. Expected:
  - The certificate warning appears once.
  - The Enable motion prompt appears, then calibration.
  - The phone's slot appears in the lobby.
  - Swinging the phone hits the ball.
  - Vibration on hit (Android).
  - Locking the phone mid-match pauses the game. The AI takes over after 10 s,
    and unlocking rejoins the player.
- [ ] **Step 5: Commit:** `git add -A && git commit -m "feat: host app screens, networking, audio, keyboard"`

---

### Task 13: README + playtest tuning pass

**Files:**
- Create: `README.md`
- Modify: tuning constants (`SWING`, `HIT`, `PHYS`, `AI`, `MOVE`) only as
  playtesting shows

- [ ] **Step 1: Write `README.md`.** Cover:
  - Requirements (Node 24, same Wi-Fi).
  - `npm install` and `npm run dev`.
  - Opening the printed `https://<LAN-IP>:5173` URL on the laptop.
  - What the certificate warning looks like on iPhone and Android, and how to tap
    through it.
  - The controls: how timing, power and tilt shape a shot.
  - The keyboard fallback.
  - Troubleshooting: the phone can't connect, motion is not working, or there is
    lag.
- [ ] **Step 2: Playtest** one Solo match and one Versus or Doubles match.
  Adjust constants where a swing feels unresponsive or shots feel random.
  Re-run `npm test` after every change. Tests may need their expected numbers
  updated **only** when the test encodes a tuning value, not a rule.
- [ ] **Step 3: Commit:** `git add -A && git commit -m "docs: readme; tune feel from playtest"`
