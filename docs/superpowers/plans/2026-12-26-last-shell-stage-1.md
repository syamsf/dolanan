# Last Shell stage 1: against the dealer, by keyboard

> **Out of date (2026-12-26):** written for the first version of the design. The design now begins with one finished turn; a new plan follows once it is approved. Do not build from this one.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a full match of Last Shell against the dealer on the big screen, played with the keyboard: three rounds, nine items, three levels.

**Architecture:** a new game in `src/games/shell/`. `rules.ts` is the table as plain data: one function says what is allowed, one does it. `match.ts` puts time around it (120 steps a second) and
makes the view. The dealer is given only what a player in his seat could know (`Seen`), never the table. The scene draws; its physics is for looks only.

**Tech stack:** TypeScript, three 0.187, rapier (`@dimforge/rapier3d-deterministic-compat`, already here), Vitest. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-26-last-shell-design.md`.

**Order of work:** as for the sword duel: built in this session, in this worktree and branch. Stage 2 (the challenge, phone, app 1.9) and stage 3 (friends, online, stored matches, report) get their own plans.

## Global constraints

- Own look, names, texts and sounds: nothing from the original game. No blood; no money.
- `core` never imports `games`; games never import each other. The five sports play and look as before.
- Same seed and choices give the same match at any frame rate. Drawing never reaches back into a match.
- **The order of the shells is never in the view, an event or a log line.** Nor is what somebody else looked at.
- Everything loads in Node without a canvas. `PROTOCOL_VERSION` stays 4.
- A load: 2 to 8 shells, at least one of each kind, shown 4 s. Round 1: 1 live 2 blank, then 3 and 2. Round 2: first 1 and 1. The rest by chance, about half and half.
- Lamps 2, 4, 4 and the dark. Items a load 0, 2, 4; at most 8 before each, at most 2 of a kind in one hand-out. Items 6 to 9 only in round 3.
- The player begins every load. Round 3 decides. Points: 1000, less 60 a round lost, 7 an iced tea, 3 a box of matches; none for losing round 3.
- Glove: 10 s to choose. Idle: asked after 45 s, played by the computer 15 s later.
- The dealer remembers 0.6 / 0.9 / 1 of what was fired. A pretend player who counts wins 70/50/35 of 100, each within 7.
- 60 fps at 1920x1080, at most 450 draw calls. With reduced motion no shaking and no flash.
- Test browsers draw on the processor; on the graphics card one short run at a time, its memory looked at before and after.
- Commits only when the user asks. So tasks end with green tests, not a commit.

## Decisions the design leaves open

- **The bell** needs three players: it is in `rules.ts` with its tests, and is never handed out in this stage.
- **Two people** cannot play yet: the lobby offers Solo only until stage 3.
- **Not stored yet:** a match of Last Shell leaves no record until stage 3. `record` stays null.
- **Lengths:** 3 "Three rounds" (usual) and 1 "Last round only". `1` starts at round 3.
- **A shot takes** 0.6 s of holding the trigger; letting go sooner puts the gun down again.
- **A rope** stays on through a new load until it has cost a turn.

## Review focus

1. Space held or hammered while something else is still going on (loading, the dealer's turn, a shot): nothing is used or shot, and nothing is kept for later. (Task 3)
2. The page loses the keyboard with the trigger half held: the gun goes down, no shot. (Task 1)
3. The glove runs out, or there is nothing to take: the turn goes on, and with nothing to take the glove cannot be used at all. (Tasks 2, 3)
4. The last shell is tipped out or fired in the same moment as a round ends: one new round, no load in between, no items twice. (Tasks 2, 3)
5. The player walks away in the middle of holding, choosing or the glove, and the computer takes over, then gives back: the match goes on, and nothing they knew is lost. (Task 3)

## Tasks

### Task 1: core

**Files:** modify `src/core/game.ts`, `keyboard.ts`, `helpers.ts`, `src/host/main.ts`, `src/core/ui.ts`, `audio.ts`. Tests: `tests/core/keyboard.test.ts`, `helpers.test.ts`, `audio.test.ts`.

**Produces:**
```ts
// game.ts
export type TableInput =
  /** Step to the next thing to choose. */
  | { kind: 'step'; by: -1 | 1 }
  /** Between the items and the gun. */
  | { kind: 'other' }
  /** The trigger, or the item that is chosen; `held` false: let go. */
  | { kind: 'press'; held: boolean };
Game.table?: true;     // played at a table, by choosing (TableInput)
Game.alone?: true;     // Solo only, for now
SoundCue += 'pump' | 'click' | 'bang' | 'shell' | 'match' | 'saw' | 'coin' | 'heart'
// keyboard.ts
bindKeyboard(onInput, onAddPlayer?, bow?, sword?, table?: () => boolean)
// helpers.ts
modeForGame(mode, hasCalibration, hasPair, each?, two?, alone?)   // alone: always 'solo'
```

- [ ] Failing tests. Keyboard at a table: ArrowLeft/Right give slot 0 `step -1/+1`, once a press; Tab gives `other` and is kept from the browser; Space down `press true`, up `press false`, repeats nothing; blur while held gives `press false`; Enter does nothing; no `swing` is sent. Without a table every key does as before.
- [ ] Failing tests. `modeForGame(m, false, false, true, false, true)` is `'solo'` for every mode; from there to tennis any mode is offered again. Each new cue plays without throwing and with the sound off does nothing.
- [ ] Implement. Solo only in the lobby for `alone`; no record for `table`. `npx vitest run tests/core` and `npx tsc --noEmit` pass.

### Task 2: the table

**Files:** create `src/games/shell/rules.ts`. Test: `tests/games/shell/rules.test.ts`.

**Produces:**
```ts
export type Shell = 'live' | 'blank';
export const ITEMS = ['magnifier', 'tea', 'matches', 'saw', 'rope', 'coin', 'card', 'glove', 'remedy', 'bell'] as const;
export type Item = (typeof ITEMS)[number];
export interface Seat { slot: number; lamps: number; dark: boolean; out: boolean; items: readonly Item[]; /** misses the next turn */ tied: boolean; /** has just missed one */ freed: boolean }
export interface Count { live: number; blank: number }
export interface Table {
  round: 1 | 2 | 3; load: number; seats: readonly Seat[]; up: number; way: 1 | -1; sawn: boolean;
  /** SECRET. As they were loaded, the next one first; `turned`: a coin was used on it. */
  shells: readonly { kind: Shell; turned: boolean }[];
  /** As told at the load, and what has come out since, by what they were loaded as. */
  loaded: Count; gone: Count;
  /** SECRET. What each has looked at: place in `shells`, by slot. */
  known: ReadonlyMap<number, ReadonlyMap<number, Shell>>;
}
export type Act = { do: 'shoot'; at: number } | { do: 'use'; item: Item; at?: number; /** by the glove */ take?: Item };
export type Came =
  | { type: 'shot'; by: number; at: number; live: boolean; lamps: number; dark: boolean; out: boolean }
  | { type: 'used'; by: number; item: Item; at: number | null; from: number | null }
  | { type: 'tipped'; live: boolean }
  | { type: 'told'; to: number; place: number; live: boolean }      // only for that player
  | { type: 'lamps'; slot: number; by: number }
  | { type: 'missed'; slot: number } | { type: 'turn'; slot: number } | { type: 'empty' } | { type: 'won'; slot: number };
export const newRound = (round: 1 | 2 | 3, slots: readonly number[], first: number): Table;   // no shells yet
export const reload = (t: Table, rng: Rng, first?: number): Table;       // shells and items; `first`: who begins this load
export const allowed = (t: Table, a: Act): boolean;
export const choices = (t: Table): readonly Act[];
export const act = (t: Table, a: Act, rng: Rng): { table: Table; came: readonly Came[] };   // throws when not allowed
/** All that the player in `slot` can know. */
export interface Seen extends Omit<Table, 'shells' | 'known'> { slot: number; left: number; turned: boolean; known: ReadonlyMap<number, Shell> }
export const seenBy = (t: Table, slot: number): Seen;
export const oddsLive = (s: Seen): number;    // of the shell in the chamber
```
`oddsLive`: known: 0 or 1 (`known` already holds what a coin made of it). Else the live ones neither gone nor known, among all neither gone nor known; `turned` makes it 1 less that. Known kinds count as loaded, so a coin never upsets the count.

- [ ] Failing tests: the shot table, four cases; the last lamp in round 3 gives `dark`, the next live shell `out`, a saw at one lamp gives only `dark`; matches and remedy in the dark light nothing; fixed loads of rounds 1 and 2; 5000 random loads keep to 2..8 and one of each; hand-outs keep to 8, to 2 of a kind, and to the first five before round 3.
- [ ] Failing tests, each item with a live and a blank shell, and: coin after magnifier (known turns too), saw then blank (saw gone), two saws (two lamps, not three), rope on someone tied or freed refused, a card with one shell left refused, a card never tells a place already known, a glove refused with nothing to take and for a glove or a rope on someone tied, tea on the last shell gives `empty`, the bell with two seats refused.
- [ ] Failing tests: `reload(t, rng, 0)` gives the turn to 0 and keeps ropes; without `first` the turn stays. 3000 random matches with every act from `choices`: all end, lamps never below 0 or above the round's, `loaded = gone + left`, no `won` twice and no `empty` with it.
- [ ] Failing test: `oddsLive` against counting all orders, for 500 random tables. `JSON.stringify(seenBy(t, s))` is the same for two tables that differ only in unknown shells.
- [ ] Implement and pass.

### Task 3: the match

**Files:** create `src/games/shell/match.ts`, `blend.ts`, `index.ts` (rules without the scene). Modify `tests/games/sent.test.ts`. Test: `tests/games/shell/match.test.ts`, `play.ts`.

**Produces:**
```ts
export type Phase = 'round' | 'show' | 'load' | 'deal' | 'turn' | 'use' | 'aim' | 'hush' | 'shot' | 'pump' | 'won' | 'over';
export const TIMES: Record<Exclude<Phase, 'turn' | 'over'>, number>;   // round 2.2, show 4, load 1.6, deal 1.2, use 1.5, aim 0.6, hush 1, shot 1.8, pump 0.6, won 3
export interface ShellView {
  phase: Phase; t: number; round: 1 | 2 | 3; seats: readonly Seat[]; full: number; up: number;
  /** The load while it is shown, in an order that says nothing: live ones first. */
  shown: Count | null; loaded: Count; /** on Easy only */ gone: Count | null; left: number;
  sawn: boolean; turned: boolean; /** the spent ones, oldest first */ spent: readonly Shell[];
  aim: { by: number; at: number; k: number } | null;
  last: Came | null;                       // never 'told'
  chosen: { act: Act; row: 'items' | 'gun' | 'glove' } | null; choices: readonly Act[]; glove: number | null;   // s left
  /** What the only player here has looked at in this load: place from the chamber, 0 first. Null with several. */
  mine: readonly { place: number; live: boolean }[] | null;
  points: number; stats: { shots: number; tipped: number; items: number };
}
export class ShellMatch implements GameMatch
export const shellRules: GameRules   // id 'shell', name 'Last Shell', lengths 3 and 1, each, table, alone, serve 'swing', load: loadLoose
```
Events: `fx` names `load`, `shell`, `pump`, `hush`, `click`, `bang`, `item` (data: which), `lamp`, `dark`, `heart`; `toast` for the call ("Blank!", "Live!", "You go on", "The dealer looks at the shell").

- [ ] Failing tests: a match through all phases with their times; the player begins every load; losing rounds 1 and 2 goes on, round 3 decides `winners`; points for a clean win 1000, with a round lost and one tea 933, for a loss 0; length 1 starts at round 3; same at 30, 60 and 144 fps; pause; `spent` and `last` never tell a shell before it is out.
- [ ] Failing tests for review focus 1, 3, 4 and 5; idle 45 s gives a toast, 60 s a move, and the next turn is theirs again.
- [ ] Failing test: view, events and `sent` messages of two matches that differ only in unknown shells are the same until one of those comes out.
- [ ] Implement and pass, with `sent.test.ts` (below 4 KB a moment, nothing made up in between).

### Task 4: the dealer

**Files:** create `src/games/shell/ai.ts`, `scripts/shellBalance.ts`, `tests/games/shell/players.ts`; modify `match.ts`, `package.json` (`balance:shell`). Tests: `tests/games/shell/ai.test.ts`, `balance.test.ts`.

**Produces:**
```ts
export interface Dealer { remembers: number; items: 'random' | 'clear' | 'ahead'; thinks: readonly [number, number] }   // s before each move
export const SHELL_AI: Record<Difficulty, Dealer>;    // thinks [1.2, 2.4], [1, 2.2], [0.8, 2]
/** `seen.gone` as he remembers it. */
export const decide = (seen: Seen, dealer: Dealer, rng: Rng): Act;
export const recall = (gone: Count, remembers: number, rng: Rng): Count;   // each spent shell once, not anew every move
```
`ahead`: the expected difference in lamps (the dark counts as one, a win as 10) over his next two acts, by `oddsLive`; an item kept is worth 0.3.

- [ ] Failing tests: known live goes to the other one, with the saw first; known blank to himself, or coin, saw, other one; rope at once with two shells left and not with one; matches only with a lamp out; remedy never at his last lamp; what he does is always allowed, over 3000 random tables a level; `decide` gets no `Table`.
- [ ] A pretend player in `players.ts`: counts, uses the clear items. `npm run balance:shell -- <level> <matches>` prints wins, minutes and moves a match; three levels side by side.
- [ ] Tune `items` weights, `remembers` staying as given, until 400 matches a level give 70/50/35, each within 7. If only luck decides and that cannot be reached, stop and tell the user the numbers instead of letting the dealer know more.
- [ ] Tests: always shooting the other one, and always oneself while blanks lead, each win fewer than the pretend player on Normal; the middle match takes 5 to 10 minutes. If not, round 2 gets 3 lamps, and the design is changed with it.

### Task 5: the picture

**Files:** create `src/games/shell/render/{place,gun,items,seated,loose,camera,scene}.ts`, `board.ts`; modify `index.ts`, `src/games/index.ts`, `src/host/style.css`. Tests: `tests/games/shell/{scene,board,loose}.test.ts`; `render-stands.test.ts` covers it by itself.

**Produces:** `createShellScene(): OwnScene`, `createShellBoard(): GameBoard`, `loadLoose(): Promise<void>` (rapier), `class Loose { constructor(); drop(kind: Shell, from: Vec3): void; jolt(): void; step(dt): void; readonly bodies; dispose(): void }`.

- `place`: table, hanging lamp that swings, the lit cloth behind the dealer with slow shadow figures, dark edges. `gun`: barrel, pump, stock; a sawn barrel grows back after the shot. `items`: nine shapes known by outline, eight places a side. `seated`: the figure of this branch in a sitting pose. `loose`: shells and jumping items. `camera`: from the player's seat; nearer while the gun points at them.

- [ ] Failing tests: through whole matches the gun, both players, every item and lit lamp are in the picture and nothing is below the table; the barrel points at whom the view says; at most 250 meshes; a live shot turns the light down and back within 1.5 s, with reduced motion without shake or flash; shells come to rest on the table within 3 s; a sound for each fx; after `cut()` nothing is left of the last match.
- [ ] Failing tests: the board shows round, both players' lamps, how many of each kind were loaded, on Easy what is gone, what the chosen item does in one line, what you looked at, and the glove's time.
- [ ] Implement. Look at it in the real browser at 1920x1080: lobby, load shown, choosing, each item, aim at the dealer and at oneself, blank, live, the dark, round won, results. 60 fps, at most 450 draw calls.

### Task 6: words and the whole check

- [ ] README: the game, its keys, `?demo=shell`, `balance:shell`. Results: points, shots, shells tipped out, items used.
- [ ] `npx tsc --noEmit`, all tests, the build, side by side. A fresh reviewer reads the whole stage once. Memory notes brought up to date.
