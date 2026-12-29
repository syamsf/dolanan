# Title screen and game selector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A title screen with the game in full view, and a selector that works as well for 50 games as for today's six.

**Architecture:** What needs no page is pure and tested in Node: which tiles show (`core/wall.ts`), what the lobby remembers (`core/lobby.ts`), when a game is fetched (`core/picker.ts`). The views are built with `el()` as today: the
title in `core/title.ts`, the selector in `core/selector.ts`, its More card in `core/moreCard.ts`. `host/main.ts` separates the game that is *chosen* (`game`) from the one that is *built* (scene and session, always replaced together), and builds only at Start.

**Tech Stack:** TypeScript 7, Vite 8, Vitest 5, three.js; plain DOM and CSS. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-29-title-and-selector-design.md`. Mockup source and pictures: `../../.superpowers/sdd/2026-12-29-title-selector/` (`gen*.py`, `up/`), seen from this worktree.

## Global Constraints

- Work in `.worktrees/title-selector`, branch `feat/title-selector`. No merge, no push, nothing on a server without the user's word. No Claude attribution in commits. Never add `node_modules` or `dist-apk`.
- Every sentence in English and Indonesian, in `core/words.ts` or in the game itself. `tests/core/words.test.ts` finds English in the Indonesian page: extend it, never loosen it.
- The font is Figtree, the colours are the variables in `style.css`; the wall is `--blue`, the bar and the chosen tile `--yellow`. Text has a contrast of 4.5:1.
- Settle time 0.6 s; retry every 3 s; Played lately keeps 10; columns 3 up to 6 games, 4 up to 12, otherwise 5; a tile's picture at most 60 kB, a panel's 150 kB; drawn for 1600 by 900; no text under 14 px at 1280 by 720; under 1000 px wide, one below
  the other.
- `src/core` and `src/games` import nothing from `src/host`, and nothing that Node cannot load (no `.jpg` import): the scripts run them without Vite.
- Tests that open a browser draw with the processor. With the graphics card only one page at a time, with at least 1500 MB of its memory free.
- `localStorage` may throw: everything kept there is read and written through a `() => Storage` as in `host/best.ts`, and works without.

**Measured beforehand** (user's laptop, graphics card, today's lobby): building a scene halts the page for Badminton 209 ms, Bowling 52 to 98, Archery 172, Sword duel 111, Last Shell 382, Tennis 185. All far under the 3 s of the spec, so nothing has to be looked into.

## Review Focus

1. A phone leaves, or the only player's phone sleeps, between Start and the first picture: no match begins without its player; one is back in the selector with the reason. (Task 7)
2. Start is pressed and another game is wanted while the files are slow or cannot be fetched: there is a way back, and the old fetch does not start a match later. (Tasks 4, 7)
3. Browsing changes who sits where: after Tennis Doubles with four people, Sword duel, Tennis, all four sit as before, also when one left and one came meanwhile. (Task 3)
4. A name of 20 characters, four players, a bench, and Indonesian at 1280 by 720: nothing in the bar is covered or cut in the middle of a control. (Task 8)
5. Browser storage is forbidden or holds rubbish or a game that no longer exists: title and selector still open. (Task 2)

---

### Task 1: What a game brings, and its pictures

**Files:** Modify `src/core/game.ts`, `src/games/*/index.ts`, `server/built.ts`, `package.json`. Create `src/games/{tennis,badminton,bowling,archery,sword,shell}/{tile,panel}.jpg`, `src/host/pictures.ts`, `scripts/pictures.ts`. Test `tests/games/brings.test.ts`, and the server test that covers `builtPages`.

**Interfaces — produces:** in `Game`: `kind: Kind` with `export type Kind = 'sports' | 'traditional' | 'table'`; `line: string`; `indonesian.line: string`. `seatsOf(g: Pick<Game, 'two'>): 2 | 4` in `core/helpers.ts`. `pictureOf(id: string, size: 'tile' | 'panel'): string | null` in `host/pictures.ts`.

- [ ] **Step 1: Failing tests.** For every game of `GAMES`: `kind` is one of the three; `line` and `indonesian.line` are not empty, differ, and have at most 52 characters; `tile.jpg` is a JPEG of 640 by 480 and at most 60 000 bytes, `panel.jpg` 1120 by 630 and at most 150 000 (read the size from the
  file's SOF marker). Shell is `table`, the other five `sports`. `seatsOf(sword) === 2`, `seatsOf(tennis) === 4`. `builtPages` sends `/assets/x.jpg` as `image/jpeg`, not packed, and kept for a year.
- [ ] **Step 2:** `npx vitest run tests/games/brings.test.ts tests/server` — FAIL: no `kind`; the picture is not sent.
- [ ] **Step 3: The words**, exactly:

| Game | `line` | `indonesian.line` |
|---|---|---|
| tennis | Swing your phone like a racket. | Ayunkan ponselmu seperti raket. |
| badminton | Hard smashes and soft drops. | Smes keras dan drop shot halus. |
| bowling | Swing, let go, and curve the ball. | Ayunkan, lepaskan, dan belokkan bolanya. |
| archery | Pull the string and mind the wind. | Tarik talinya dan perhatikan anginnya. |
| sword | One against one, on a platform in the water. | Satu lawan satu, di panggung di atas air. |
| shell | A dark game of chance. Not for children. | Permainan nasib yang kelam. Bukan untuk anak-anak. |

- [ ] **Step 4: `scripts/pictures.ts`**, run by `npm run pictures -- <game>`: opens the built game (`openSite` on `dist`, as in `site-trial.ts`) at `?demo=<game>`, hides `#hud` and `#screen`, and writes 8 pictures, 1.5 s apart, at 2560 by 1440 into `.pictures/<game>/` (git-ignored). `npm run pictures -- <game> <file> <x> <y> <zoom> <x> <y> <zoom>`
  cuts tile and panel out of one of them (middle as a share of width and height), in a page's canvas, as JPEG, with the quality lowered from 0.88 in steps of 0.04 until it is small enough. `--gpu` draws with the card, after the check of its memory.
- [ ] **Step 5:** Make the twelve pictures of today's games from those in `up/` of the mockup (same crops). Look at all twelve.
- [ ] **Step 6: `host/pictures.ts`** by `import.meta.glob('../games/*/{tile,panel}.jpg', { eager: true, query: '?url', import: 'default' })`. `.jpg` into `TYPES` of `server/built.ts`.
- [ ] **Step 7:** Both tests PASS; `npx tsc --noEmit` clean; `npx vite build` puts twelve `.jpg` into `dist/assets`.
- [ ] **Step 8:** Commit `feat: each game brings its kind, a line and its pictures`.

### Task 2: The wall's rules, and what was played lately

**Files:** Create `src/core/wall.ts`, `src/host/lately.ts`. Test `tests/core/wall.test.ts`, `tests/host/lately.test.ts`.

**Interfaces — produces:**
```ts
export type Filter = 'all' | 'lately' | Kind;
export function filtersOf(games: readonly Pick<Game, 'id' | 'kind'>[], lately: readonly string[]): Filter[];
export function shownIn<G extends Pick<Game, 'id' | 'kind'>>(filter: Filter, games: readonly G[], lately: readonly string[]): G[];
export function columnsFor(games: number): 3 | 4 | 5;
export function stepTo(from: number, key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End', count: number, columns: number): number;
export function firstGame<G extends Pick<Game, 'id' | 'warning'>>(games: readonly G[], lately: readonly string[]): G;
// host/lately.ts
export class Lately { constructor(store: () => Storage); readonly ids: readonly string[]; played(id: string): void }
```

- [ ] **Step 1: Failing tests.** `filtersOf`: today's six and nothing played → `['all', 'sports', 'table']`; with one played `lately` is second; ids that are no game do not count. `shownIn('lately')`: newest first, without unknown ids. `columnsFor`: 1, 6 → 3; 7, 12 → 4; 13, 50 → 5. `stepTo` with 7 tiles in rows of 3: right from 2 → 3,
  right from 6 → 6, down from 3 → 6, down from 5 → 6 (the last row is shorter), up from 1 → 1, Home → 0, End → 6. `firstGame`: `lately[0]` when it has no `warning`; shell played last → tennis, not the one before it; nothing played → the first. `Lately`: a game played again moves to the front; the 11th drops the oldest; a storage that throws, `'{'`,
  `'5'` and `'[1,null,"tennis"]'` give a list that works (the last one: `['tennis']`), and `played` still counts for this visit.
- [ ] **Step 2:** `npx vitest run tests/core/wall.test.ts tests/host/lately.test.ts` — FAIL: not there.
- [ ] **Step 3:** Implement. Storage key `lately`.
- [ ] **Step 4:** PASS. **Step 5:** Commit `feat: the rules of a wall of games`.

### Task 3: The lobby remembers, and Calibrate is no mode

**Files:** Modify `src/core/lobby.ts`, `src/core/helpers.ts`, `src/core/words.ts`. Test `tests/core/lobby.test.ts`, `tests/core/helpers.test.ts`.

**Interfaces — produces:** `Mode` without `'calibrate'`. `Lobby.setMode(m)` stays "the people chose this" and remembers mode and seats; `Lobby.pickTeam` remembers the seats. New `Lobby.fit(modeOf: (wanted: Mode) => Mode): void`: plays `modeOf(<remembered mode>)` without remembering it. `modeForGame(mode, hasPair, each?, two?)` loses `hasCalibration`.
`mayCalibrate(lobby: Lobby): { ok: true; who: LobbyPlayer } | { ok: false; reason: Say }` in `helpers.ts`.

- [ ] **Step 1: Failing tests.** With `fit((m) => modeForGame(m, …))` for each game in turn:
  - Versus, archery, tennis → Versus; Solo 2v2, bowling, badminton → Solo 2v2; Doubles with Ann 0, Ben 1, Cy 2, Di 3, then sword (Ann 0, Ben 2, two on the bench), then tennis → Doubles with the same four seats.
  - The same with Ben gone during sword and Ed come: Ann 0, Cy 2, Di 3, Ed 1. Seats that people changed with `pickTeam` before are the ones that come back.
  - `setMode('friends')` during archery, then tennis → Doubles (it was chosen).
  - `mayCalibrate`: nobody → `noOne`; Ann alone in seat 2 → Ann; Ann at another screen and Ben here → Ben; only Ann, elsewhere → `calibrateHere`; Ann not ready → `notReady` with her name; it changes no seat and no mode.
- [ ] **Step 2:** Run both files — FAIL. **Step 3:** Implement: a remembered `{ mode, seats: Map<clientId, slot> }`. `fit` calls today's seating for the new mode; when the mode is the remembered one, each remembered player who is there and whose seat may be used gets it, and the others the free ones in join order. Take out the `calibrate` branches of
  `lobby.ts` and `helpers.ts`, the word `calibrateP1`, and change the tests that used the mode to `mayCalibrate`.
- [ ] **Step 4:** Both PASS (`tsc` still fails in `ui.ts` and `main.ts`, which Tasks 6 and 7 replace: keep it compiling by dropping their `calibrate` cases, with Calibrate not to be reached until Task 7).
- [ ] **Step 5:** `npx tsc --noEmit` clean. Commit `feat: going past a game changes neither mode nor seats for good`.

### Task 4: A pick that counts at once, and a fetch that waits

**Files:** Rewrite `src/core/picker.ts`; reuse `untilFetched`. Test `tests/core/picker.test.ts`, `tests/core/fetching.test.ts`.

**Interfaces — produces:**
```ts
export class GamePicker<G extends { id: string; name: string; load?: () => Promise<void> }> {
  constructor(first: G, changed: () => void, times?: { settle?: number; retry?: number }); // 600, 3000
  readonly chosen: G;
  /** 'retrying' or 'getting' while it is not there, null once it is. */
  readonly note: Say | null;
  pick(g: G): void;
  /** Fetch now, without the pause. True once it is there; false as soon as another is picked or `letGo` was called. */
  whenHere(): Promise<boolean>;
  letGo(): void;
}
```

- [ ] **Step 1: Failing tests** (fake timers): `chosen` changes and `changed` is called in the same turn as `pick`; ten picks 100 ms apart call one `load`, that of the tenth, 600 ms after it; `whenHere` loads at once and only once although the pause ends later; a game without `load` is there at once; a `load` that fails is tried again after 3 s and the note is
  `retrying`, then null; picking another while `whenHere` waits gives false, and the old `load` finishing later changes nothing; picking the chosen one again changes nothing; `letGo` gives false and stops the retries, and the game stays chosen; picking a game that is there already gives note null at once.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. The page still needs the old class: it stays in `picker.ts` under the name `OldPicker`, without tests, until Task 7 takes it out.
- [ ] **Step 5:** Commit `feat: a picked game counts at once and is fetched when nobody clicks on`.

### Task 5: The title screen

**Files:** Create `src/core/title.ts`, `src/host/title.css`. Modify `src/core/ui.ts` (its `titleView` goes; `appLink`, `switcher`, `keptLink`, `button` are exported), `src/host/main.ts`, `src/host/friend.ts`, `src/host/style.css`. Test `tests/core/words.test.ts`.

**Interfaces — produces:** `titleView(onStart, o?: { kept?: boolean; phone?: boolean }, t?: Tongue): HTMLElement`, the same as today, from `core/title.ts`. Its root has the class `front`, covers the screen and lets clicks through where there is no band.

- [ ] **Step 1:** Change the import in `words.test.ts`; add: the start button has the class `go`; the band has the wordmark, the tagline, the app's link and, with `kept`, "What is kept"; the language button is outside the band; on a phone there is no `go`. Run — FAIL.
- [ ] **Step 2:** Implement after the mockup `Main.dc.html`: band 224 of 900 high, wordmark 136 px, Start 400 wide in `--orange` over the band's whole height. All lengths in `--s` = `min(100vw / 1600, 100vh / 900)`. Under 1000 px wide: wordmark, line, Start as a full-width button, links, one below the other.
- [ ] **Step 3:** In `main.ts` the first game is `firstGame(GAMES, lately.ids)` (demo mode as before). `messageView` keeps the class `panel title`.
- [ ] **Step 4:** PASS, `tsc` clean. Look at it with `openPage` at 1600 by 900, 1280 by 720, 3840 by 2160 and 420 by 800, in both languages, and as a phone on the site.
- [ ] **Step 5:** Commit `feat: a title screen with the game in full view`.

### Task 6: The selector

**Files:** Create `src/core/selector.ts`, `src/core/moreCard.ts`, `src/host/selector.css`. Modify `src/core/ui.ts` (its `lobbyView`, `lobbyControls`, `LobbyModel`, `LobbyHandlers` go; `segmented`, `delayField`, `onlineField`, `lobbyPanel` for friends stay), `src/core/words.ts`, `src/core/guide/view.ts` if needed. Test `tests/core/selector.test.ts`, `tests/core/words.test.ts`, and `tests/games/shell/page.ts` (what the pretend page lacks: `focus`, `scrollIntoView`,
key events).

**Interfaces**
- Consumes: Tasks 1 to 3.
- Produces:
```ts
export interface SelectorModel { // LobbyModel as it was, with these changes
  // gone: gameId, calibrate (a boolean), and `sport` now is always the chosen game
  lately: readonly string[];
  /** Null for a game without calibration. */
  calibrate: { ok: boolean; reason?: Say; who?: string } | null;
  /** Somebody at this screen is still setting up their phone. */
  settingUp: boolean;
}
export interface SelectorHandlers { onGame(id: string): void; onMode(m: Mode): void; onDifficulty(d: Difficulty): void; onLength(n: number): void; onSpecial(on: Special): void; onScreenDelay(ms: number): void; onMeasure(): void; onStart(): void; onOnline(on: boolean): void; onCalibrate(): void }
export function selectorView(h: SelectorHandlers, picture: (id: string, size: 'tile' | 'panel') => string | null, t?: Tongue): { root: HTMLElement; update(m: SelectorModel): void; /** It is on the page: the chosen tile is in sight and has the focus. */ shown(): void };
export function moreCard(…): { root: HTMLElement; update(m: SelectorModel): void; open(): void; close(): void; readonly isOpen: boolean };
/** The picture, the name and a line below; with `guide` also how to hold the phone, and Go. */
export function readyView(o: { game: Sport; picture: string | null; guide: boolean; onGo(): void; onBack(): void }, t?: Tongue): { root: HTMLElement; note(what: Say | null): void };
```

New words, exactly (English / Indonesian): `all` All / Semua; `lately` Played lately / Terakhir dimainkan; `sports` Sports / Olahraga; `traditional` Traditional / Tradisional; `table` Table / Meja; `upTo` 1 to {n} players / 1 sampai {n} pemain; `free` Free / Kosong; `more` More / Lainnya; `close` Close / Tutup; `copyFriends` Copy link for friends / Salin tautan untuk teman;
`teach` Teach {game} how you swing. Uses {name}’s phone. / Ajari {game} cara kamu mengayun. Memakai ponsel {name}.; `delay` Screen delay / Jeda layar; `delayWhy` For a TV that shows the picture late. / Untuk TV yang gambarnya telat.; `showMe` Show me / Tunjukkan; `noPhone` No phone? / Tanpa ponsel?; `otherScreen` Another screen / Layar lain; `go` Go / Ayo; `being` {game}, being played /
{game} sedang dimainkan. `setUp` takes the first sentence of tennis's guide in both languages; tennis and badminton use it from there.

- [ ] **Step 1: Failing tests** in `selector.test.ts` (pretend page), each condition by itself:
  - tiles: the six in order, the chosen one `aria-pressed`; class `cols-3`; with 13 pretend games `cols-5`, also under a filter; a click calls `onGame` once; a click on a filter changes the tiles and calls nothing; `update` with the same model makes no element anew;
  - the panel: name, line, "1 to 2 players" for sword; rows Mode, AI, length, own choice under exactly today's conditions (take them over from `lobbyControls`: AI not with friends; no length while the special way has its own; ways by `waysOf`); Mode never offers Calibrate; class `four` with four rows;
  - Start: disabled with the reason; not disabled while `note` says that it is being fetched, and the note is read;
  - the picture: the large one, with the tile's behind it until it has loaded; none → the blades; `settingUp` → the guide with only `setUp`; the corner button shows the game's guide and, once more, the picture;
  - the bar: seats of the mode with name, dot, "Setting up…", "At another screen", "Screen gone", AI, Free; bench; at home the address is read, on the site not; "Copy link for friends" on the site only, and when copying is refused the link stands there to be selected;
  - More: opens, closes by Close, by Esc and by a click beside it, and gives the focus back to the button; Calibrate calls `onCalibrate` or stands grey with its reason, and is missing for bowling; delay missing for `untimed`; Play online only without `link`; the address for another screen (at home) and how many there are; the app's link, and What is kept with `kept`; Esc in More does nothing else;
  - keys: arrows move the focus by `stepTo` and prevent scrolling; Enter is the browser's;
  - the language button changes all of it and keeps filter, More, scroll and focus.
  - In `words.test.ts` the lobby's tests run against `selectorView` (More open too) and `readyView`, for every game, mode and number of people as today.
- [ ] **Step 2:** Run both — FAIL. **Step 3:** Implement after `D-six.dc.html` and `D-more.dc.html` (made by `gen3.py`), lengths in `--s` as in Task 5. Pictures: `loading="lazy"`, `decoding="async"`. The blades: `BLADE` of `shared/logo.ts` on one of six colours by the game's place.
- [ ] **Step 4:** PASS. `main.ts` calls `selectorView` in place of `lobbyView` with the old picker, so that the page works after this task. `tsc` clean; `npx vitest run tests/core tests/host tests/games/shell` PASS.
- [ ] **Step 5:** Commit `feat: a wall of games in place of the form`.

### Task 7: Chosen and built, on the host's page and the friend's

**Files:** Modify `src/host/main.ts`, `src/host/friend.ts`, `src/core/keyboard.ts`. Create `src/host/known.ts` (`isKnown(store, id)`, `nowKnown(store, id)`: whether this game was started here before). Test `tests/core/keyboard.test.ts`, `tests/host/known.test.ts`, `tests/host/friendPause.test.ts`.

**Interfaces:** Consumes everything above. Produces `ScreenName` with `'ready'`; `class FriendPause` in `src/host/friendPause.ts` for the friend's page: `told(game: string, stage: About['stage'], now: number): 'fetch' | 'wait' | 'none'`, so that the pause can be tested.

- [ ] **Step 1: Failing tests.** Keyboard: K on a focused button adds a player, Space on it does not swing, K with Ctrl does nothing. `known`: per game, and without storage for this visit. `FriendPause`: ten games told 100 ms apart in the lobby → one `fetch`, of the tenth, 600 ms later; `stage: 'match'` → `fetch` at once.
- [ ] **Step 2:** FAIL. **Step 3: `main.ts`:**
  - `game` is `picker.chosen`. `built: string | null` is the id of the game whose scene stands in `display`, and `session` always belongs to it. One function `build(g)` changes both (`display.setGame` only when it is another one), and nothing else does. `openFirst` becomes: fetch, `build`, for the title.
  - `pickGame`: warning as today; then `picker.pick`, `lobby.setGame`, `lobby.fit`, `loadAims`, `changed`. `about(id).game` is `game.id` at once.
  - `frame`: on `'lobby'` neither steps nor draws. `showLobby` does not build.
  - Start: `screen = 'ready'` with `readyView`; `guide` when the game is not known here and a phone plays at this screen. `whenHere()`, one picture later `build`, then Go if asked for, then **`mayStart` again**: if not, back to the selector, which says why. "Another game" and Esc: `picker.letGo()`, back. A second press on Start does nothing. `lately.played` and `nowKnown` when the match begins.
  - Calibrate the same way, with `mayCalibrate(lobby).who`; `cal.clientId` decides whose swings count, whose leaving pauses it and which phone shows it, no longer slot 0.
  - `'ready'` counts as the lobby wherever `screen === 'lobby'` is asked (phones that leave, pushed states, dots, K): go through every one of them, and through every use of `open` and `picker.loading`.
- [ ] **Step 4: `friend.ts`:** the lobby's words follow at once; the fetch goes by `FriendPause`; until the scene is there the lobby stands before what was there last.
- [ ] **Step 5:** All tests of the task PASS, `tsc` clean.
- [ ] **Step 6: Try it** (`npx vite preview` on a free port, two pretend phones as in `site-trial.ts`), as a script in the scratchpad: Start and the phone goes before the scene is there → selector with the reason, no match; Start with a `load` held back by the test's proxy, "Another game", another chosen, the first one's files arrive → no match begins; Tennis Versus →
  Archery → Tennis is Versus; Calibrate with the phone in seat 2; first Start shows the guide and Go, the second does not.
- [ ] **Step 7:** Commit `feat: only the game that is started is built`.

### Task 8: Seen in a real browser

**Files:** Create `tests/pages/wall.html`, `tests/pages/wall.ts` (the selector with 6 or 32 pretend games, by `?games=`, `?lang=`, `?people=`, `?long`), `scripts/wall-check.ts`. Modify `package.json` (`wall:check`), `src/host/selector.css`, `src/host/title.css`.

- [ ] **Step 1:** `wall-check.ts` serves the page with Vite's `createServer` on 127.0.0.1 and, four pages at a time, for 1280x720, 1600x900, 1920x1080, 3840x2160 and 900x700, with 6 and 32 games, in both languages, with 0, 2 and 4 people, a bench and names of 20 characters, fails on: an element wider than its box, text under 14 px, a control covered
  at its middle (`elementFromPoint`) or outside the window, a page that scrolls sideways, a chosen tile out of sight after `shown()`; and writes a picture of each into a folder.
- [ ] **Step 2:** Run it, fix what it finds, look at the pictures of 6 and 32 games in both languages at 1280x720 and 1920x1080, and compare with the mockup.
- [ ] **Step 3: Quick clicks,** on the graphics card with the real page: click through all six within 2 s; `longtask` over 50 ms → none; one game's files fetched after the last click; and from Start to the first picture for each game. Write the numbers into this plan.
  Measured 2026-12-29 (graphics card, 1600 by 900): going past nine games in 2 s, no halt over 50 ms and one game fetched. From Start to the first picture: Tennis 87 ms (built already), Sword duel 245, Badminton 372, Archery 430, Bowling 506, Last Shell 532.
- [ ] **Step 4:** Commit `test: the wall in a real browser, with few games and many`.

### Task 9: The trials, the words about it, and everything once more

**Files:** Modify `scripts/site-trial.ts`, `README.md`, other scripts that press the old lobby's buttons (`grep -rn "\.panel button\|input.link\|\.sports" scripts`).

- [ ] **Step 1:** `site-trial.ts`: Start is `.front .go`; the link comes from the room code and key (read from "Copy link for friends" with a pretend clipboard); Go after Start the first time. `npm run build && node --experimental-transform-types --no-warnings scripts/site-trial.ts` → 8 of 8 `ok`.
- [ ] **Step 2:** Local play: `vite preview`, two pretend phones, split screen in tennis and badminton, one keyboard player in each of the six games, Play online in More, a friend's screen. Pictures looked at.
- [ ] **Step 3:** README: the lobby's description, `npm run pictures`, what a new game has to bring.
- [ ] **Step 4:** The whole suite in parts beside each other (`all-tests.sh` of the main folder, with this folder as its place) and `tsc`: all green. `npm run build:site` works and `dist-site` has the pictures.
- [ ] **Step 5:** Commit `docs: the new title and selector`. Then the final review by a fresh reviewer, its fixes, and the whole suite again. **Stop: the user looks at it before anything goes into `master`.**
