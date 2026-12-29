# Online First, Part 2: Ready for Strangers — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Anyone who opens the site can start a game, within limits, and what is kept of a match says nothing about who played it.

**Architecture:** Limits live in two places: connections in `server/site.ts` (per address and in all), rooms in `Relay` (in all, per address, quiet ones end). Matches go through a new store that takes names and phone IDs out before the present SQL sees them. The page learns from its own HTML that it is on the site, and whether that is open and keeps matches. Everything new is off at home.

**Tech Stack:** TypeScript 7, Node 24, `ws` 8, `pg`, Postgres 19, Vite 8, Vitest 5. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-29-online-first-design.md`. This is part 2 of 3. The compose file, deploying, copies, health and log lines, and the end of "Play online" are part 3.

## Global Constraints

- Work in `<project>/.worktrees/online-first`, branch `feat/online-first`. Do not touch the main checkout, other worktrees, servers on 5173 and 5174, or `cloudflared`.
- **The site stays closed until the user opens it.** `SITE_OPEN=yes` opens it; without that line only `SITE_PASS` makes rooms, as now. Nothing in this plan writes `SITE_OPEN`.
- **Nothing is kept unless `SITE_DB` names a database**, which is never the user's own: the names `game`, `postgres` and `template*` are refused at start. The user's own database is not touched. Tests use `game_test`.
- Limits, each settable in `.env` or the environment: `SITE_ROOMS` 200, `SITE_ROOMS_EACH` 5, `SITE_CONNECTIONS` 2000, `SITE_CONNECTIONS_EACH` 40, `SITE_IDLE_MINUTES` 30, `SITE_MATCHES` 50000. In one room 4 phones and 3 other screens, as today. A guest: 4 KB a message, 200 a second.
- An IPv6 address counts by its /64. Addresses are in memory only: not in the log, not in the database.
- On the public database: no name, no phone ID, no aim, no Android version, no motion recordings; also when a page sends them.
- App 1.7 and newer work unchanged; no change under `android/`; `PROTOCOL_VERSION` stays 4.
- `npm start`, `npm run dev`, Play online and split screen behave as today. New columns are added with `ADD COLUMN IF NOT EXISTS` and are null at home.
- Every text on screen in English and Indonesian, in `src/core/words.ts` or the game's own words. `src/core` never imports `src/games`.
- Commit subjects as in the repository, no attribution lines. Do not push.

- Still open from part 1: the user has not reported how it felt, nor the line of numbers. If Wi-Fi power saving proves to add more than 30 ms at 95%, or more than 1 swing in 100 is late, that is a task of its own and comes before the site is opened. Nothing in this plan depends on it.

## Review Focus

1. A school or a family behind one address: five games and 40 connections go; the sixth game gets a clear sentence, and one that ended makes room at once. (Tasks 1, 2)
2. Two people alone with the keyboard for an hour: nobody is connected but their page, and their game must not be ended as abandoned. (Task 1)
3. The database is down in mid-match: visitors see nothing of it and play on. (Task 3)
4. A page that was changed by its visitor sends names, phone IDs or long texts in every field there is. (Task 3)
5. A browser that forbids storage (private windows, some TVs): the page must still work, without the kept aim. (Task 4)

## Files

| File | What it is for |
|---|---|
| `server/settings.ts` (new) | `.env` and the environment made into checked settings |
| `server/visitors.ts` (new) | Which address a connection comes from, and how many it has |
| `server/siteStore.ts` (new) | Takes the identity out of a match and stores it |
| `server/kept-page.ts` (new) | "What is kept", in both languages |
| `server/site.ts`, `server/site-main.ts`, `server/live.ts`, `server/relay.ts`, `server/join-page.ts`, `server/routes.ts`, `server/built.ts` | The above put to use |
| `server/matches.ts`, `server/report.ts`, `scripts/report.ts`, `scripts/db-open.ts` | The phone's model with the match; the report of the site |
| `src/host/where.ts` (new) | At home or on the site, as the page's own HTML says |
| `src/host/aimBox.ts` (new) | Learned aim kept in this browser |
| `src/host/main.ts`, `src/core/ui.ts`, `src/core/words.ts`, `src/core/game.ts`, `src/games/shell/index.ts` | What visitors see |
| `scripts/site-load.ts` (new) | 200 rooms at once |

---

### Task 1: Limits

**Files:** Create `server/settings.ts`, `server/visitors.ts`. Modify `server/site.ts`, `server/site-main.ts`, `server/live.ts`, `server/relay.ts`, `src/shared/protocol.ts`. Test `tests/server/settings.test.ts`, `visitors.test.ts`, `relay.test.ts`, `site.test.ts`.

**Interfaces (produced):**
- `settings.ts`: `interface SiteSettings { open: boolean; pass: string; db: string | null; header: string | null; rooms: number; roomsEach: number; connections: number; connectionsEach: number; idleMinutes: number; matches: number }`; `siteSettings(env: Record<string, string>, pass: string): SiteSettings`. Throws with the name of the line for a number that is not a whole one above 0, for a forbidden `SITE_DB` or one that is not `^[a-z][a-z0-9_]{0,30}$`, and for a `SITE_PASS` that is not `^[A-Za-z0-9_-]{16,64}$`. `SITE_ADDRESS_HEADER` defaults to `cf-connecting-ip`; `none` gives null.
- `visitors.ts`: `addressOf(req: IncomingMessage, header: string | null): string`; `class Visitors { constructor(all: number, each: number); enter(address: string): (() => void) | null }`, null when full; the function lets go, once.
- `Conn.from?: string`. `LiveOptions.rate` gets `bytes?: { perSecond: number; saved: number }`; `LiveOptions.firstMs?: number`; `Live.accept(req, socket, head, guest?, more?: { from: string; left(): void })`.
- `Links` becomes `{ makeKey(): string; mayHost(pass: string | undefined): boolean; rooms: number; roomsEach: number; idleMs: number }`. `Relay.isMember(id: string): boolean`, `Relay.sweep(): void`.
- `refused.why` also `'busy' | 'idle'`. `HostMsg` also `{ type: 'playing' }`: a match is on, said once a minute on the site.
- `SITE.hostRate = { perSecond: 450, saved: 900, bytes: { perSecond: 1_000_000, saved: 4_000_000 } }`, `SITE.hostMessage = 128 * 1024`, `SITE.firstMs = 10_000`.

- [ ] **Step 1: Write the failing tests.**
  - `addressOf`: `'203.0.113.7'` stays; `'::ffff:203.0.113.7'` is `'203.0.113.7'`; `'2001:db8:1:2:aaaa::1'` and `'2001:db8:1:2::9'` are the same, `'2001:db8:1:3::9'` is another; the header counts when named, and the socket's own address when it is absent, empty or no address at all.
  - `Visitors(3, 2)`: a third of one address gets null, another address still comes in, a fourth in all gets null; letting go twice counts once.
  - `siteSettings({}, pass)` equals the values above with `open: false, db: null`; `SITE_OPEN` other than `yes` stays closed; each refusal named above throws with the line's name in it.
  - Relay, with `rooms: 3, roomsEach: 2`: the third room from one address is `refused: busy`, one from another address is made, the fourth in all is `busy`; after a room has ended there is place again; taking back one's own room is never `busy`.
  - Relay `sweep()` with a clock: a room with only its page ends after `idleMs` (`refused: idle`, key gone); one with a phone or a screen does not; one whose page said `playing` within that time does not.
  - Site: the 41st connection of one address is 503 while another address (by the header) comes in; a connection that says nothing for `firstMs` (lowered) is closed and its place is free; a joined phone that is silent is not; a host that sends more bytes than allowed is cut off; with `open: true` a page without a pass gets a room; with `open: false` it gets `closed`.
- [ ] **Step 2: Run** `npx vitest run tests/server/settings.test.ts tests/server/visitors.test.ts tests/server/relay.test.ts tests/server/site.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `openSite(o: { dist: string; apk: string; port: number; address?: string; settings: SiteSettings; beatMs?: number; firstMs?: number })`. A room's address is that of the connection that made it, and stays so when its page comes back from another one. `sweep` runs once a minute.
- [ ] **Step 4: Run** `npx vitest run tests/server tests/shared` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: limits for strangers`

---

### Task 2: What a visitor's page knows, and hears

**Files:** Create `src/host/where.ts`. Modify `server/built.ts`, `server/site.ts`, `src/host/main.ts`, `src/core/hostLine.ts`, `src/core/words.ts`. Test `tests/server/site.test.ts`, `tests/host/where.test.ts`, `tests/core/hostLine.test.ts`.

**Interfaces:**
- `builtPages(dist: string, mark?: string)`: puts `mark` into the opening `<html ...>` tag of `/` and `/index.html`.
- `where.ts`: `interface Where { site: boolean; open: boolean; keeps: boolean }`; `whereIs(data: DOMStringMap): Where`. The site serves `<html lang="en" data-site="open|closed" data-keeps="yes|no">`; without `data-site` it is home.
- `LineEnd` gets `'busy' | 'idle' | 'noSite'`; `HostLine` option `site: boolean` in place of finding out by the first `roomCreated`: a first connection that fails there is `noSite`.

- [ ] **Step 1: Write the failing tests**: the served page has the mark for open, closed, kept and not kept, and all else is as built; `whereIs({})` is home; `HostLine` with `site: true` ends with `noSite` when the first line never opens, and at home with `noServer`; `busy` and `idle` end it for good.
- [ ] **Step 2: Run** those three files. Expected: FAIL.
- [ ] **Step 3: Implement.** `main.ts` takes `site` from `whereIs(document.documentElement.dataset)` once. While a match is on it sends `playing` every 60 s on the site. `busy`, `idle`, `gone` and `noSite` have a button that loads the page again. The secret: once stored, `history.replaceState(null, '', location.pathname + location.search)`; `hashchange` with `#try=` loads the page again.

```ts
busy: ['Many people are playing right now. Try again in a few minutes.', 'Sedang banyak yang main. Coba lagi beberapa menit lagi.'],
idle: ['Nobody has played here for a while, so this room was closed.', 'Sudah lama tidak ada yang main di sini, jadi ruang ini ditutup.'],
noSite: ['The game cannot be reached right now. Try again in a few minutes.', 'Game-nya sedang tidak bisa dihubungi. Coba lagi beberapa menit lagi.'],
tryAgain: ['Try again', 'Coba lagi'],
```

- [ ] **Step 4: Run** `npx vitest run tests/core tests/host tests/server` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: a visitor hears why there is no room`

---

### Task 3: Matches without anyone's identity

**Files:** Create `server/siteStore.ts`. Modify `server/matches.ts`, `server/db.ts`, `server/relay.ts`, `server/site.ts`, `server/report.ts`, `scripts/report.ts`, `scripts/db-open.ts`, `src/shared/protocol.ts`, `src/host/main.ts`. Test `tests/server/siteStore.test.ts`, `tests/server/db.test.ts`, `tests/server/relay.test.ts`, `tests/server/report.test.ts`.

**Interfaces:**
- `phoneJoined` gets `no?: number` on the site: which phone of this room it is, from 1. The page sends `phone_id: String(no)` and `name: 'Player 1'` ... by slot; never the ID or name.
- `match_players` gets `model text`. `writeMatch(db, m, version, of: (phoneId: string) => { app: string | null; model: string | null }, maxMatches)`; at home `model` stays null.
- `siteStore.ts`: `withoutIdentity(m: SaveMatch): SaveMatch` and `siteStore(pool: Queryable, caps: { matches: number }): Pick<Store, 'ready' | 'saveMatch'>`. For each player: `name` is `AI` or `Player <slot + 1>`, `phone_id` and `aim` null; `model` and `app_version` come from what the phone itself said to the server, when it fits `^[A-Za-z0-9 _.()+-]{1,40}$`, else null.
- Texts a page could write into: `score` and `score_after` are kept when they fit `^(?:[0-9 \u2013\u00b7:.,\/-]|of|A[Dd])*$`, else `''`; of `rules`, `ai`, `charms`, `masks` and `bought` only numbers, booleans, null and strings of `^[A-Za-z0-9_-]{0,24}$` stay, other strings become `''`.
- A room may begin one new match in 20 s; more are answered `ok: false`.
- `report(db, { everyone?: boolean })`: phones without an ID are `Everyone with a phone` there. `npm run report -- --site` reads `SITE_DB`.

- [ ] **Step 1: Write the failing tests.**
  - `withoutIdentity` on a match of each kind in `tests/shared/matchData.ts`, every text field filled with `'Ann Secretname'` and `'phone-id-4711'`: neither is anywhere in `JSON.stringify` of the result.
  - Whole matches played by the tests' own players (`play`, `playBowling`, `playArchery`, `playSword`, and Last Shell for two with the stall): scores and rules come through unchanged, so nothing real is lost.
  - Relay with links: `phoneJoined` has `no` 1, 2, the same again for a phone that comes back, and none at home; a second new match within 20 s is `ok: false`, the first one goes on being saved.
  - With `DB_TESTS=1`, in `game_test`: a match with two phones stored through relay and site store has their models, and no name or ID in any row of any table (`SELECT row_to_json(t)::text` over all of them); past `matches` the oldest goes; `report` says `Everyone with a phone`; a match stored at home is as before, with `model` null.
  - Relay with a store that fails: the host gets `matchSaved ok: false`, nothing else happens.
- [ ] **Step 2: Run them**; for the database tests `docker/.env` is linked to the main checkout's for the length of the run only and then removed, so that nothing here can reach the user's own database by accident. Expected: FAIL.
- [ ] **Step 3: Implement.** `main.ts`: `record = site && !where.keeps ? null : startRecord(cfg)`; `ask` stays in the phone's state when the site keeps matches; `notSaved` is never shown on the site. A failing database is logged by its error code only: its messages can hold what was to be stored. A record that is larger than 120 KB is dropped by the page and counts as saved.
- [ ] **Step 4: Run** `npx vitest run tests/server tests/shared tests/host` with and without `DB_TESTS=1`, and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: matches of the public site, without names`

---

### Task 4: Calibrate on the site

**Files:** Create `src/host/aimBox.ts`. Modify `src/host/main.ts`, `src/core/words.ts`. Test `tests/host/aimBox.test.ts`.

**Interfaces:** `class AimBox { constructor(store: () => Pick<Storage, 'getItem' | 'setItem'>); load(game: string, phoneId: string): AimProfile | null; keep(game: string, phoneId: string, profile: AimProfile | null): boolean }`. The 50 phones used last are kept.

- [ ] **Step 1: Write the failing tests**: what is kept comes back, by game and phone; null drops it; the 51st phone drops the one used longest ago; a store that throws, is full or holds rubbish gives null and `false` and never throws; numbers that are not finite are not taken.
- [ ] **Step 2: Run** `npx vitest run tests/host/aimBox.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** On the site `loadAims` asks the box and sends nothing, for phones at this screen; Calibrate is offered again; `keep` puts an aim into the box and answers a finished calibration itself with the word `aimHere`. Files and recordings are never sent.

```ts
aimHere: ['Kept in this browser only', 'Hanya tersimpan di browser ini'],
```

- [ ] **Step 4: Run** `npx vitest run tests/host tests/core` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: learned aim stays in the visitor's own browser`

---

### Task 5: Pages for phones, and "What is kept"

**Files:** Create `server/kept-page.ts`. Modify `server/join-page.ts`, `server/routes.ts`, `server/site.ts`, `src/core/ui.ts`, `src/core/words.ts`, `src/host/where.ts`, `src/host/main.ts`, `src/host/style.css`. Test `tests/server/join-page.test.ts`, `tests/server/site.test.ts`, `tests/host/where.test.ts`, `tests/core/words.test.ts`.

**Interfaces:**
- `JoinPageOptions` gets `lang?: 'en' | 'id'` (from `Accept-Language`, site only; at home always English) and `apple?: boolean` (`iPhone`, `iPad` or `iPod` in the user agent). `kept` is `'friend' | 'nothing' | 'match'`.
- `keptPageHtml(keeps: boolean): string` at `/kept`, both languages one below the other.
- `where.ts`: `onPhone(userAgent: string): boolean`: an iPhone or iPod, or Android with `Mobile`. Tablets, TVs and computers are not.
- `titleView(onStart, o: { kept?: boolean; phone?: boolean }, t)`; the lobby gets the same small link (`LobbyModel.kept`).

- [ ] **Step 1: Write the failing tests**: `onPhone` for one real user agent each of an Android phone, an Android tablet, Android TV, iPhone, iPad, Windows and Linux; `/join` in Indonesian for `id-ID,id;q=0.9,en;q=0.8` and in English for `en-US` and for none; for an iPhone no app and no `intent:`, but the sentences below; `/kept` is 200 on the site and names what is kept or that nothing is; the title on a phone has the app and no Start; every new text is there in both languages.
- [ ] **Step 2: Run** those files. Expected: FAIL.
- [ ] **Step 3: Implement** with these texts:

```ts
needsScreen: ['Dolanan is played on a computer or TV, with your phone as the racket. Open this page there, then scan its code with this phone.', 'Dolanan dimainkan di komputer atau TV, dan ponselmu jadi raketnya. Buka halaman ini di sana, lalu pindai kodenya dengan ponsel ini.'],
whatKept: ['What is kept', 'Apa yang disimpan'],
```

  Join page, iPhone: `The app is for Android phones only for now. Without one, two people can play with one keyboard: press K in the lobby.` / `Untuk sekarang aplikasinya hanya untuk ponsel Android. Tanpa itu, dua orang bisa main di satu papan ketik: tekan K di lobi.`
  Join page, kept: `The match is kept without your name. What is kept` (linked) / `Permainannya disimpan tanpa namamu. Apa yang disimpan`.
  `/kept` says, in plain sentences: of each match the sport, mode, level, scores, timing and shots, the screen's delay and pictures a second, the phone's model, the app's version, and how the level felt; no names, no phone ID, no internet address, no recordings of movement; that up to 50,000 matches are kept and the oldest go first; that names and swings pass through the server during a game and are gone when it ends; that addresses are only counted, in memory, against overload; that best results and learned aim stay in the browser and go when its data is cleared; and that a single match cannot be found again for anyone, so none can be deleted on request.
- [ ] **Step 4: Run** `npx vitest run tests/server tests/host tests/core` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Look at them** at 390 × 844 and 1280 × 800 with `scripts/browser.ts`, in both languages.
- [ ] **Step 6: Commit**: `feat: pages for phones, and what is kept`

---

### Task 6: A word before Last Shell

**Files:** Modify `src/core/game.ts`, `src/games/shell/index.ts`, `src/core/ui.ts`, `src/core/words.ts`, `src/host/main.ts`. Test `tests/core/words.test.ts`.

**Interfaces:** `Game.warning?: readonly [en: string, id: string]`; `warningView(o: { name: string; text: string; onGo(): void; onBack(): void }, t?: Tongue): HTMLElement`.

- [ ] **Step 1: Write the failing test**: the view has the text and both buttons in each language; only Last Shell has a warning.
- [ ] **Step 2: Run** `npx vitest run tests/core/words.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** On the site only: picking a game with a warning shows it in place of the lobby, once in each tab (`sessionStorage`). `Play it` picks the game, `Another game` goes back with the old one. Phones that join meanwhile are taken in as always.

```ts
// games/shell
warning: ['A dark game of chance about a shotgun, at a table with an invented puppet master. Nobody is shown wounded. It is not for children.', 'Permainan nasib yang kelam tentang senapan, di meja seorang dalang rekaan. Tidak ada luka yang ditampilkan. Bukan untuk anak-anak.'],
// core/words
playIt: ['Play it', 'Mainkan'], otherGame: ['Another game', 'Game lain'],
```

  Before the text goes in, check in `src/games/shell/render` that what it says about wounds is true, and change it to what is shown if it is not.
- [ ] **Step 4: Run** `npx vitest run tests/core` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: a word before Last Shell on the public site`

---

### Task 7: A softer way back into the match

**Files:** Modify `server/relay.ts`, `src/shared/protocol.ts`, `src/host/main.ts`, `src/core/words.ts`. Create `src/core/comeBack.ts`. Test `tests/server/relay.test.ts`, `tests/core/comeBack.test.ts`.

**Interfaces:** `phoneJoined` gets `stayed?: true` on the site: this phone's own line never broke while the page was away. `class ComeBack { constructor(sec = 3); begin(now: number): void; left(now: number): number }`: whole seconds still to wait, 0 when over.

- [ ] **Step 1: Write the failing tests**: relay: a phone that was there all the time has `stayed`, one that dropped and joined again meanwhile has not; `ComeBack`: 3, 2, 1, 0 over three seconds, and it can be begun again before it is over.
- [ ] **Step 2: Run** both files. Expected: FAIL.
- [ ] **Step 3: Implement.** After the line is back in a match, the hold `line` stays for 3 s with the word `backIn`. For a phone that `stayed`, `phoneJoined` keeps its sword, compass, table hand and bow: it only sends its state again.

```ts
backIn: ['Back in {n}\u2026', 'Lanjut dalam {n}\u2026'],
```

- [ ] **Step 4: Run** `npx vitest run tests/server tests/core tests/host` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: three seconds to get ready when the line is back`

---

### Task 8: Two hundred rooms

**Files:** Create `scripts/site-load.ts`.

**Interfaces:** `node --experimental-transform-types --no-warnings scripts/site-load.ts [rooms=200] [with a friend's screen=50] [seconds=40]`. The server is a process of its own, on a free port, with an own address in the header for each room.

- [ ] **Step 1: Write it.** Each room: a page, two phones that send 20 messages a second and answer pings; in those with a screen the page sends 30 moments of 3 KB a second and the screen confirms them. It prints: rooms and connections made, the server's processor use (100% is one core), its memory, how late its timers are (middle, 99%), and how long a message from a phone to its page takes (middle, 99%, longest).
- [ ] **Step 2: Run it.** Expected, on this laptop: every room is made; processor below 60% of one core; memory below 500 MB; 99% of messages within 20 ms. When one is missed, find out why before anything is changed (superpowers:systematic-debugging).
- [ ] **Step 3: Then the edges**: the 201st room is `busy`, and after one ends it is made; a visitor who sends as fast as it can is cut off, and the others' 99% stays below 20 ms.
- [ ] **Step 4: Write the numbers** into the spec under Limits, with the size of server they ask for.
- [ ] **Step 5: Commit**: `test: two hundred rooms at once`

---

### Task 9: The trial

**Files:** Modify `scripts/site-trial.ts`, `README.md`.

- [ ] **Step 1: Everything at once**: the whole suite and the type check as in part 1, and the database tests with `DB_TESTS=1`. Report every failure with its output.
- [ ] **Step 2: `site-trial.ts`** against an open site that keeps matches in `game_test`: the eight tries of part 1 pass; each match is in the database afterwards, without the names `Ann` and `Budi` and their phone IDs; the busiest page with three friends' screens stays below `SITE.hostRate` (one short run on the graphics card, its memory looked at first).
- [ ] **Step 3: Home**: a match of tennis and badminton for two on one screen under `vite preview` on another port, and with two at the keyboard; Calibrate, Play online and the join page as before.
- [ ] **Step 4: README**: the settings, and what is kept.
- [ ] **Step 5: Commit**: `docs: a public site for everyone`
- [ ] **Step 6: Whole-branch review** (from `9e2983a`), and fix what it finds.
- [ ] **Step 7: Restart the user's private site** with the new build, still closed and keeping nothing. Check it from the internet address.
- [ ] **Step 8: Hand over and STOP.** The user decides whether and when to set `SITE_OPEN=yes`; the advice is to wait for the rented server. Ask where it will be, for part 3.
