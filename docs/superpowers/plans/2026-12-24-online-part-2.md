# Online play, part 2: over the internet

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "Play online" in the lobby gives a link; a friend opens it at home, scans the code there with the app 1.7, and plays.

**Architecture:** `npm start` builds the game and serves it with Vite's preview server, on which the same relay runs. "Play online" opens a second, small HTTP server on 127.0.0.1 with its own short list of files, and points a free `cloudflared` quick tunnel at it. What comes through that door is marked as a guest: it can only be a screen or a phone, in the one room that is online.

**Tech Stack:** Node http, ws, Vite preview, cloudflared, OkHttp. Nothing new.

**Spec:** `docs/superpowers/specs/2026-12-24-online-play-design.md`, part 2

## Global Constraints

- The Vite servers are never put on the internet; only the door is, and it listens on 127.0.0.1 only.
- The door serves the built files, `/join`, `/dolanan.apk` and `/ws` with the right key. Anything else is 404.
- Limits: 12 live connections; 4 KB a message; 200 messages a second each (saved up to 400, for a line that stalls); 3 screens, 4 phones.
- The first look at a new address 10 s after the tunnel is up, then every 5 s; after 45 s it says what went wrong.
- Protocol version stays 4; app 1.6 works at home as before; `targetSdk` 36. App 1.7, versionCode 9.
- Playing at home does not need the internet and does not change.
- No commits, no installing on the phone, until the user asks.

## Review Focus

1. The laptop's page is reloaded while online: the link stays, also before any friend has come (Tasks 1, 3).
2. "Stop" in the middle of a match: friends see that the game has ended, the laptop's own players go on, nothing stays open (Tasks 1, 3).
3. `npm start` is stopped with Ctrl+C or killed: no `cloudflared` is left running (Task 3).
4. The friend's phone still has app 1.6: it is offered the new app, and does not hang (Tasks 2, 5).
5. Someone else on the Wi-Fi presses "Play online" on their own computer's copy of the page: refused (Tasks 1, 3).

---

### Task 1: Guests in the relay

**Files:** Modify `server/relay.ts`, `src/shared/protocol.ts`. Test `tests/server/relay.test.ts`.

**Produces:** `Conn.guest?: string` (the one room it may come to), `Conn.own?: boolean` (on this computer); host message `{ type: 'online'; on: boolean }`; to the host `{ type: 'online' } & OnlineState`, with `type OnlineState = { state: 'off'; why?: 'missing' | 'failed' | 'slow' | 'ended' | 'elsewhere' } | { state: 'starting' } | { state: 'on'; url: string }`; Relay option `online?: (room: string, tell: (s: OnlineState) => void) => { stop(): void }`.

- [ ] Tests: `'a guest cannot be a host, whatever it says'` (every host message refused, as first message and later); `'a guest comes only to the room that is online'` (its code and its screens' codes; another room's is `noRoom`); `'only the computer that runs the game can go online'` (`why: 'elsewhere'`); `'a reload keeps the link, also with nobody there yet'` and tells its state to the new page; `'stop sends guests away and leaves the others'` (screens `ended`, phones `hostLeft`, the host is told); `'the room ending stops the tunnel'`. Build. They pass.

### Task 2: The door

**Files:** Create `server/live.ts` (sockets and heartbeat, shared by the plugin and the door), `server/door.ts`. Modify `server/plugin.ts`, `server/join-page.ts`. Tests `tests/server/door.test.ts`, `join-page.test.ts`.

**Produces:** `live(relay, limits?): { accept(req, socket, head, conn): void; close(): void }`; `openDoor(o: { relay: Relay; dist: string; apk: string; room: string; key: string }): Promise<{ port: number; close(): Promise<void> }>`; `joinPageHtml({ ..., key?: string })`.

The join page at the door: links over `https`, `intent://online?...` (which app 1.6 does not know, so the phone goes to the download), one line on what is stored and that 1.7 is needed.

- [ ] Tests: `'serves the page, its files, the join page and the app'`; `'does not know anything else'` (`/package.json`, `/src/host/main.ts`, `/docker/.env`, `/api/info`, `/../package.json`, `/%2e%2e/package.json`, POST); `'needs the right key'`; `'does not shut friends out for the wrong keys of someone else'`; `'takes 12 connections, 4 KB a message and 200 messages a second'`; `'refuses a page from elsewhere'`. Build. They pass.

### Task 3: The tunnel, and `npm start`

**Files:** Create `server/tunnel.ts`, `server/online.ts`. Modify `server/plugin.ts`, `vite.config.ts`, `package.json`. Tests `tests/server/{tunnel,online,plugin}.test.ts` with a pretend `cloudflared` (a small script); no test uses the internet.

**Produces:** `startTunnel(port, on: { url(u: string): void; end(why: 'missing' | 'failed' | 'ended'): void }, command?): { stop(): void }`; `goOnline(o): { stop(): void }` for the relay's option: key, door, tunnel, first look, and back.

- [ ] Tests: the address is read from what `cloudflared` really prints, not `api.trycloudflare.com`; missing program; it ends early and late; stop while starting; the look at 10, 15 ... 45 s; `npm start`'s server relays and serves `/api/info` (preview). Build. They pass.

### Task 4: The pages

**Files:** Modify `src/core/{ui,net,helpers}.ts`, `src/host/{main,friend,joinCode}.ts`, `src/host/style.css`. Tests `tests/core/helpers.test.ts`.

"Play online" under the room code; while starting, that it takes about 20 s; then the link with Copy and Stop; what went wrong in plain words. In `npm run dev` it says to use `npm start`. The friend's page passes `key` on to `/ws` and to its own QR code.

- [ ] Tests for `joinUrl` with a key. Build.

### Task 5: App 1.7

**Files:** Modify `JoinTarget.kt`, `PhoneSession.kt`, `AppViewModel.kt`, `Guards.kt`, `Protocol.kt`, `BowlScreen.kt`, `AndroidManifest.xml`, `build.gradle.kts`; `src/shared/protocol.ts`, `src/host/main.ts`, `protocol-fixtures/phone-to-server.json`. Their tests.

`JoinTarget(host, port, room, key: String? = null)`, `url`: `wss://host:port/ws?key=...` with a key, else `ws://host:port/ws`. Links `https://host/join?room=&key=` and `phonetennis://online?...`. An online address is not remembered. `aim` carries `t`.

- [ ] Tests for the links, the address used, and the fixtures. `npm run apk` builds and its tests pass.

### Task 6: Check it all

- [ ] README. Fresh reviewer. All tests. In the browser over the real tunnel: laptop and friend's page, all four sports, link, reload, stop; what a stranger gets. App 1.7 in an emulator through the tunnel. Then the user, with a real friend.
