# Online play, part 1: a second screen at home

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Another computer on the same Wi-Fi opens a link and shows the match from its own people's side, and its players' swings are judged by what they saw there, also over a slow line.

**Architecture:** The laptop's page runs the match and sends each other screen three things through the relay: what the match is about, 30 moments a second, and events. The other page plays them back a little in the past with the same drawing code. The match knows for each player how late they see it, and stands still when the ball reaches a far player whose swing may still be on its way.

**Tech Stack:** TypeScript, three.js, Vite, ws, Vitest. Nothing new.

**Spec:** `docs/superpowers/specs/2026-12-24-online-play-design.md`, part 1

## Global Constraints

- `core` never imports `games`; games never import each other; the code of a match loads in Node without a canvas.
- With no other screen, every match goes exactly as before: all existing tests pass unchanged.
- Protocol version stays 4 and the app 1.6 works as it is: a phone notices nothing.
- A moment is below 4 KB; 30 a second; shown 100 ms in the past, up to 300, changing slowly.
- Seen late: at most 500 ms (300 in the past + 200 Screen setting). On its way: 0.15 s, for a far player up to 0.3 s.
- At most 3 other screens; 4 phones in all.
- 60 pictures a second on both pages, at most 450 draw calls.
- Nothing is put on the internet in this part. No commits until the user asks.

## Review Focus

1. A friend never swings: the match stands still once for that ball, goes on, and the point is played out (Task 1).
2. A screen is opened, or its page reloaded, in the middle of a match: it shows the match within a second, with the right sport, names and score, and its phones stay (Tasks 4, 5).
3. One of two other screens is on a bad line: the other one and the laptop notice nothing (Task 3).
4. A phone is connected but its screen has gone: the match waits, then the computer takes over, and both can come back (Task 5).
5. The laptop's page is hidden for a minute, then shown again: the other screen says it waits, then goes on, without running backwards or playing a minute of sounds at once (Tasks 3, 5).

---

### Task 1: The match knows how late each player sees it, and waits for a far one

**Files:** Create `src/core/reach.ts`, `tests/games/reach.test.ts`. Modify `src/core/game.ts`, `src/core/session.ts`, `src/games/tennis/{match,index}.ts`, `src/games/badminton/match.ts`.

**Interfaces, produces:**
- `interface Reach { delay: number; transit: number; waits: boolean }`: how late they see the match, s; how long their swing may be on its way, s; whether the match stands still for it.
- `near(delay: number): Reach` = `{ delay, transit: 0.15, waits: false }`; `farReach(seenLate: number, rttMs: number | null): Reach` with the limits above.
- `GameMatch.setReach?(slot: number, r: Reach): void`; `MatchSession.setReach(slot, r)` (for both slots of a solo pair).

How it stands still: `stood` counts the seconds since the ball was hit (or tossed) that the match has not moved. A swing's moment is `t + stood - age - delay`. While standing, `t`, the players and the ball stay; only `stood` grows. It stands from the contact of a far human (or the top of their toss) until their swing is judged, and at most `window + delay + transit`. A far player's serve leaves at once, never back-dated.

- [ ] **Step 1: tests** for both sports, with a pretend friend who swings at what they see, `delay` and `age` later: 
  `'a swing timed on what they saw is judged as at the laptop'` (timing offsets -0.2, -0.05, 0, 0.05, 0.2; delays 0.1, 0.3, 0.5; age 0.05, 0.25: same quality and same launch as with no delay);
  `'the other player gets the same time to the next contact as at home'` (for serve and rally, equal within one step);
  `'stands still once when they never swing, and the point is played out'`;
  `'an early swing makes no pause'`; `'a soft swing gives way to the real one'`; `'a computer that takes over while it stands still plays on'`;
  `'nobody far: the same match, step for step'` (a rally of two people at the laptop, with and without `setReach(near(0))`).
- [ ] **Step 2:** they fail. **Step 3:** build. **Step 4:** `npx vitest run tests/games tests/core` passes.

### Task 2: A match that can be sent, and blended

**Files:** Create `src/core/online/{wire,blend}.ts`, `src/games/{tennis,badminton,bowling,archery}/blend.ts`, tests `tests/core/online/{wire,blend}.test.ts`, `tests/games/sent.test.ts`. Modify `src/core/game.ts`, each `index.ts`.

**Interfaces, produces:**
- `pack(v: unknown): string`, `unpack<T>(s: string): T | null`: JSON that keeps Maps.
- `Game.blend?: (a: unknown, b: unknown, k: number, newest: unknown) => unknown` for `GameView.scene`; without it, `a`.
- `blendViews(a: GameView, b: GameView, k: number, newest: GameView, scene?: Game['blend']): GameView`: places and running times are mixed, everything else comes from `a`; nothing slides when it jumped (more than 1.5 m for a player, or another phase, server or ball owner whose time restarts).
- `mix(a, b, k)`, `mixVec(a, b, k)` for the sports.

Archery takes the aim and pull from `newest` while the same player aims at the same arrow.

- [ ] **Step 1: tests:** `'every moment of a match comes back the same'` (each sport, a whole match of computers: `unpack(pack(view))` equals `view`, and each is below 4096 bytes); `'half way is half way'`; `'nobody slides when a new point begins'`; `'a score is never a fraction'` (each sport: every value blended from two moments that is a whole number in both and not a place or a time is one of the two).
- [ ] **Step 2-4** as above.

### Task 3: Sending and playing back over a bad line

**Files:** Create `src/core/online/{messages,sender,playback}.ts`, `server/slowLine.ts`, tests `tests/core/online/{sender,playback}.test.ts`, `tests/server/slowLine.test.ts`.

**Interfaces, produces:**
- `messages.ts`: `ToScreen` = `{ type: 'about'; about: About }` | `{ type: 'moment'; at: number; view: GameView }` | `{ type: 'events'; at: number; events: GameEvent[]; }` | `{ type: 'clock'; s: number; h: number }`; `FromScreen` = `{ type: 'got'; s: number; at: number | null; late: number }` (`s`: its own time, ms; `at`: the newest moment it has; `late`: how late its people see the match, ms, picture delay included).
- `class ScreenLink { constructor(send: (m: ToScreen) => void); about(a: About): void; frame(at: number, view: () => GameView, events: GameEvent[]): void; got(m, now: number): void; late: number | null; quiet(now: number): boolean }`: `about` only when changed; a moment every 33 ms unless 500 ms of them are unconfirmed; `quiet`: nothing heard for 3 s.
- `class Playback { moment(at, view, now); events(at, events, now); frame(now): { view: GameView | null; events: GameEvent[]; stalled: boolean }; readonly past: number; clear() }`: `now` on the laptop's clock.
- `slowLine(send: (data: string) => void, opts?: { least: 30; most: 150; gapEvery: 5000; gap: 400; rand; setTimeout }): (data: string) => void`: late, uneven and in order.

- [ ] **Step 1: tests:** `'time never runs backwards'`, `'every event is shown once and in order'`, `'none is shown before its time'`, all over a pretend line; `'100 ms on a good line, never more than 300'`; `'after a minute without news it goes on with the newest'` (events older than 1 s are dropped); `'sends no more moments while half a second is unconfirmed, but all events'`; `'then goes on with the newest'`; `'a second link is not held up by the first'`.
- [ ] **Step 2-4** as above.

### Task 4: Screens in the relay

**Files:** Modify `src/shared/protocol.ts`, `server/relay.ts`, `server/plugin.ts`, `src/core/net.ts`. Create `src/core/online/screenNet.ts`. Test `tests/server/relay.test.ts`, `tests/server/plugin.test.ts`.

**Interfaces, produces:**
- screen → server, first message: `{ type: 'screen'; v: 4; room: string; id: string; slow?: true }`. Server → screen: `{ type: 'screenJoined'; room: string }` (its own code), `{ type: 'error'; reason: 'noRoom' | 'full' | 'outdated' }`, `{ type: 'ended' }`, and what the host sends, unwrapped.
- host → server: `{ type: 'host'; key?: string }`, `{ type: 'toScreen'; screen: string; msg: object }` (`msg` up to 64 KB). Server → host: `screenJoined { screen, room }`, `screenLeft { screen }`, `fromScreen { screen, msg }`, and `phoneJoined` gets `screen?: string`, `ready?: true`.
- A screen that comes back with its `id` keeps its code. A room with screens whose host left is kept 60 s for a host with the same `key`, which is then told again of all screens and phones; without screens it closes at once, as today.
- `slow`: that screen and its phones get a pretend slow line, both ways.

- [ ] **Step 1: tests:** a phone with a screen's code lands in the host's room, marked; its messages reach the host; a screen can do nothing but `got` (each host and phone message: `badMessage`); a fourth screen: `full`; the same code after a reload; phones stay when their screen goes; the host's reload with and without the key, before and after 60 s; no screens: `hostLeft` at once; the slow line delays pings of its phones and nobody else's.
- [ ] **Step 2-4** as above.

### Task 5: The other screen's page

**Files:** Create `src/host/start.ts` (chooses the page), `src/host/display.ts` (picture, sound and HUD of a match, moved out of `main.ts`), `src/host/screens.ts` (the laptop's side: links, who sits where, reach), `src/host/friend.ts`. Modify `index.html`, `src/host/main.ts`, `src/host/style.css`, `src/core/{ui,lobby,helpers,session}.ts`. Tests `tests/core/helpers.test.ts`, `tests/core/lobby.test.ts`, `tests/host/screens.test.ts`.

**Interfaces, produces:**
- `About` (in `messages.ts`): `{ game; stage: 'lobby' | 'match' | 'results'; views; names: [slot, name][]; teams: [string, string]; humans: number[]; chips; lobby: { players: { name; slot; here: boolean }[]; line: string }; waiting: string | null; paused: boolean; title; result: string | Standing[]; solo: boolean }`.
- `viewsAt(mode, controllers, here: (slot: number) => boolean): readonly View[]`: the table in the spec; `viewsFor` stays for a laptop on its own.
- `LobbyPlayer.screen?: string`; `Lobby.canStart` lets nobody at another screen calibrate.
- `class Display`: `views`, `showViews(v)`, `events(events, state)`, `hud(state)`, used by both pages.

- [ ] **Step 1: tests** for `viewsAt` (every row of the table, for both screens), for `Screens`: a dropped screen's players leave after 3 s and return with it, a watching one changes nothing, `reachOf(slot)` far only for players at another screen; and `'calibrate is for someone at this screen'`.
- [ ] **Step 2-4** as above. **Step 5:** in two browsers with pretend phones, all four sports: the right views, names, sounds; a reload of either page; the slow line; 60 pictures a second.

### Task 6: Bowling and archery fair for a far player; the record

**Files:** Modify `src/games/{bowling,archery}/match.ts`, `src/shared/matchData.ts`, `src/core/tally.ts`, `server/db.ts`, the database's table file, the report, `src/host/main.ts`. Tests beside each.

- Archery: `setReach`; a shot at a swaying target is worked out for `clock - age - delay`, and the arrow is shown meeting the target where it met it.
- Bowling: `setReach`; when the aim buttons are let go the player goes back along the last `age + delay` of their steps (at most 0.8 s); `aim` gets `ageSec?`.
- Records: a match gets `online: boolean`, a player `delay_ms: number | null`; new columns only. The report leaves online matches out of its numbers on the computer.

- [ ] **Step 1: tests:** `'scores as where they saw the target'` (delays 0 to 0.5 s: same points as at the laptop); `'stops where they saw themselves stop'`; `'an online match is marked, and old records read as before'`.
- [ ] **Step 2-4** as above, with `DB_TESTS=1 npx vitest run tests/server/db.test.ts`.

### Task 7: Check it all

- [ ] README: how to open a second screen, and the pretend slow line. A fresh reviewer reads the branch. `npx tsc --noEmit` and `npx vitest run` pass. Look at it by eye once more, then hand it to the user to play.
