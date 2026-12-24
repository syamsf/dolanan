# Bowling stage 3: friends, stored throws, the report

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** two to four people bowl against each other with a phone each, every throw is stored, and `npm run report` has a bowling part.

**Architecture:** the match and the scene already take four players. New is a lobby mode, `friends`, that seats people in slots 0 to 3 and plays only the seats taken. A throw is reported by the match as a `thrown` event; a recorder turns it into a row that goes to the server the way a point does. In a sport played each for themselves a stored player's `team` is their slot, so "winner = team" keeps meaning "won".

**Tech stack:** as before. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-24-bowling-design.md`: "How it fits the code", "Data", stage 3.

**Order of work:** built in this session on `feat/bowling`, then one fresh reviewer over the whole branch.

## Global constraints

- `PROTOCOL_VERSION` stays 4. Tennis and badminton play, store and report as before.
- Drawing and recording never change a match: the same seed and inputs give the same pins with and without a record.
- The database only grows: a new table and a column that may be null. No new view on top of `player_matches`: the game as it is on master drops and remakes that view, which would then fail.
- Real matches in the player's database are never touched by tests or checks.
- Commits only when the user asks, with no Claude attribution.

## Decisions

- **Friends has no computer players.** Two to four people; the computer only stands in for one whose phone is gone.
- **A stored winner** is the slot; null in a finished match is a draw.
- **The phone shows its own total** when more than two play, and its place at the end; four totals do not fit.
- **App 1.5** only tidies the phone's lobby (no teams where there are none). 1.4 keeps working.

## Review focus

1. Someone leaves in the lobby, or the seats have a gap (0 and 2 taken): the game starts with those who are there. (Task 1)
2. A phone drops out in the middle of a turn and comes back; or never does. (Tasks 1, 2)
3. A tie for first between two of four. (Task 1)
4. A game closed half way: its throws are stored, and it does not count as won, lost or in the average. (Tasks 2, 3)
5. Going back to the code on master with the new database: matches still save. (Task 3)

## Tasks

### Task 1: friends

**Files:** `src/core/{game,lobby,helpers,session,ui}.ts`, `src/games/bowling/{match,index}.ts`, `src/host/{main.ts,style.css}`; tests `tests/core/{lobby,helpers,session}.test.ts`, `tests/games/bowling/match.test.ts`.

**Produces:**
```ts
type Mode = 'solo' | 'solo2' | 'versus' | 'doubles' | 'friends' | 'calibrate';
GameConfig.slots?: readonly number[];              // who plays, when that is not every seat of `mode`
slotsOf(cfg: Pick<GameConfig, 'mode' | 'slots'>): readonly number[];
GameView.totals?: ReadonlyMap<number, number>;     // each player's score, in a sport played each for themselves
Game.colors?: readonly string[];                   // each player's own colour, by slot
MatchSession.standings(): { slot: number; name: string; total: number; place: number }[]; // best first, equal totals share a place
```

- [ ] Failing tests, then implement: friends seats four in slots 0 to 3 and benches a fifth; only taken seats play; needs two; a sport that is not `each` turns friends into doubles, one that is turns versus and doubles into friends; three play a whole game in turn; shared first place is named; the phone of a waiting player says whose turn it is, and at the end its place; a computer-only opponent is asked about (`ask`) in bowling too.
- [ ] Failing test, then fix: a gutter ball and then all ten is a spare, also for the "in a row" count.

### Task 2: the record of a throw

**Files:** new `src/core/tally.ts` (what `MatchRecorder` and the new recorder share: clock, pauses, frames, players, `head()`), `src/core/throwRecorder.ts`; `src/core/recorder.ts`, `src/core/game.ts`, `src/shared/matchData.ts`, `src/host/{matchSaver,phoneInput,main}.ts`, `src/games/bowling/match.ts`; tests beside each.

**Produces:**
```ts
// GameEvent gets { type: 'thrown'; throw: ThrowFacts }, sent when the pins are counted
interface ThrowFacts { slot; ai; frame; ball; fresh; x; angle; aimed: number | null; speed; curve; gutter; stood: boolean[]; left: boolean[]; phone: { dps; twist; dir?; ageSec } | null }
// matchData.ts: PLAYER.total 'int?'; the table's columns:
THROW = { no, slot, by_ai, frame, ball, fresh, at_s, place_m, aimed_deg?, angle_deg, speed_kmh, curve, gutter, stood, remained, felled, dps?, twist_deg?, heading_deg?, delay_ms? }
type MatchRecord = PointRecord | { throw: ThrowRow };  recordNo(r?: MatchRecord): number | null
```
`frame` and `ball` count from 1. `stood` and `remained`: ten 0s and 1s, pin 1 first. `fresh`: the first ball at a full rack.

- [ ] Failing tests, then implement: a game's rows add up to the score sheet; the record changes nothing in the match; keyboard and computer throws have no measurements; the saver sends throws one at a time; bad rows are refused.
- [ ] With more than one phone the practice throws are saved one after another, not refused for coming too fast.

### Task 3: the database and the report

**Files:** `server/{matches,relay,report}.ts`, new `server/report-bowling.ts`, `server/share.ts`; tests `tests/server/{db,relay}.test.ts`.

- [ ] Failing tests, then implement: every column comes back as sent; a repeated throw is stored once; a database from before gets the column and the table; the code's old schema still applies on top; forgetting a phone and the cap take the throws along.
- [ ] Report: average and best (finished games, by length and settings), won and drawn, strikes, spares, first-ball pins, gutters; the spread of place, direction, speed and curve; the arm's speed and wrist against `FIT`; delay; the computer's average by level. Matches of other sports read as before.

### Task 4: the phone's lobby (app 1.5)

**Files:** `android/.../ui/WaitingScreen.kt`, `android/app/build.gradle.kts`, `src/core/helpers.ts` (`lobbyState` sends no team in a sport without them).

- [ ] No team name and no team buttons when the state has a place but no team; build the APK.

### Task 5: look at it, README

- [ ] In a real browser: the lobby with four, a game of three phones to the end with one dropping out, the sheet with four rows of ten frames, the results; tennis after it. README.
