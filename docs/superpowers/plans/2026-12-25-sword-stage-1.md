# Sword duel stage 1: playable on the big screen

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a full sword duel against the computer on the big screen, played with the keyboard.

**Architecture:** a new game in `src/games/sword/`. The rules are small functions of angles and numbers; the match steps at 120 Hz and decides everything; the computer player is a part of the match with numbers per level; the scene only draws. Core gains a sport played with a sword and a sport for two.

**Tech stack:** TypeScript, three 0.187, Vitest. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-25-sword-duel-design.md`. Figure and moves to port from the test: `spikes/sword/fighter.ts`, `spikes/sword/main.ts`.

**Order of work:** as for archery: built in this session, one fresh reviewer at the end of the feature. Stage 2 (phone, app 1.8) and stage 3 (two people, online, stored strikes, report) get their own plans.

## Global constraints

- Original look only: nothing from Nintendo. The boards say DOLANAN SWORD.
- At most 450 draw calls and 60 fps at 1920x1080.
- `core` never imports `games`; games never import each other. The other four sports play and look as before.
- Same seed and inputs give the same result at any frame rate. Drawing never reaches back into a match.
- Everything still loads in Node without a canvas. `PROTOCOL_VERSION` stays 4.
- First to 2 rounds (usual) or 3. Each stands 1.05 m from the middle between them; the deck reaches 3.5 m; the middle drifts back at 5% a second.
- Angle to the guard: to 35 degrees a hit, square by the nearest of four lines a block, else a glance (0.45). Less than 0.35 of the sword across is no guard.
- Push 0.45 to 1.2 m by strength; counter and stab 1.5 times; stunned 0.9 s; guard again 0.2 s after a hit; a clash is within 0.15 s.
- From 45 s a ring of the deck falls every 8 s, with a warning of 3 s; the smallest deck reaches 2.35 m.
- Computer (Easy/Normal/Hard): warning 1.2/0.9/0.65 s; sees the open side 0.5/0.75/0.9; holds a guard 1.6-2.8/1.1-2.2/0.7-1.5 s; guards against the favourite swing 0/0.3/0.5; help lines on Easy and Normal only, never between two people.
- A pretend player like the user's recordings wins 75/50/25 of 100, each within 7.
- Commits are made only when the user asks. So tasks end with green tests, not a commit.

## Decisions the design leaves open

- **Both falling at once cannot happen:** the two are always 2.1 m apart, and the smallest deck is 4.7 m wide. So there is no round to replay.
- **Two people and one keyboard:** arrows hold both swords, Space and Enter swing, S stabs for the first. Good for trying, not for playing; a proper view for each comes in stage 3.
- **No arrow held:** the sword points ahead, which is no guard. Space then cuts downwards.
- **Quick cut at a stunned player:** 0.7 of the level's warning.
- **For stage 2, not now:** in the recordings five real guards stood 30 to 43 degrees off the yellow line and counted as blocks in the test. By the table they would be glances. A keyboard holds exact lines, so it does not matter yet.

## Review focus

1. Space pressed again and again as fast as possible: one swing at a time, the rest are dropped, and it does not win against Normal. (Tasks 3, 4)
2. The page loses the keyboard with an arrow held: the sword goes back to pointing ahead instead of guarding forever. (Task 1)
3. A swing on the very frame a round begins or ends: no push, no second fall, no point counted twice. (Task 3)
4. The deck's edge falls away under someone who has just been pushed, or while both stand still: exactly one falls, and the round ends once. (Task 3)
5. The lobby goes from Doubles or Friends to sword and back: always a mode that sport has; an old app in a seat is told to update. (Task 1)

## Tasks

### Task 1: core

**Files:** modify `src/core/game.ts`, `keyboard.ts`, `helpers.ts`, `ui.ts`, `audio.ts`, `callouts.ts`, `src/host/main.ts`, `src/host/display.ts`; create `src/core/plainRecorder.ts`. Tests: `tests/core/keyboard.test.ts`, `helpers.test.ts`, `callouts.test.ts`.

**Produces:**
```ts
// game.ts
export type SwordInput =
  /** How the sword is held: how far its tip is to the right of and above the hand, for a length of 1. Goes on until the next one. */
  | { kind: 'hold'; x: number; y: number }
  /** A swing: the way the tip goes. */
  | { kind: 'cut'; x: number; y: number; strength: number }
  | { kind: 'stab'; strength: number };
Game.sword?: true;  Game.two?: true;
GameEvent toast: { type: 'toast'; text: string; team?: 0 | 1 };   // whose good news it is
SoundCue += 'foam' | 'clack' | 'splash' | { whoosh: number };
// keyboard.ts
bindKeyboard(onInput, onAddPlayer?, bow?, sword?: () => boolean)
// helpers.ts
modeForGame(mode, hasCalibration, hasPair, each?, two?)
NEEDS_APP.sword = [1, 8]
// plainRecorder.ts: a match kept as a whole
export class PlainRecorder extends Tally { frame(view, dt, frameMs, isHuman): null }
```

- [x] Failing tests. Keyboard with a sword: ArrowUp down gives `hold 0,1` to slots 0 and 2, with ArrowRight as well `hold 0.707,0.707`; released `hold 0,0`; blur gives `hold 0,0`; Space gives slot 0 `cut` against the held way (`0,-1` when nothing is held) and no `swing`; Enter the same for slot 2; S gives slot 0 `stab`, once a press. Without a sword nothing changes.
- [x] Failing tests. `modeForGame('doubles' | 'friends' | 'solo2' | 'calibrate', false, false, false, true)` is `versus`, `versus`, `solo`, `solo`; from `versus` to a sport for two stays. `mayStart` with an app 1.7 in a seat says "needs the new app (1.8 or later)". A toast with a `team` keeps it in the callout.
- [x] Implement; the lobby shows only Solo and Versus for a sport for two, and no screen delay for a sport with a sword. `attract` plays `singles` in a sport for two. `npx vitest run tests/core` and `npx tsc --noEmit` pass.

### Task 2: rules and the computer's choices

**Files:** create `src/games/sword/rules.ts`, `ai.ts`. Tests: `tests/games/sword/rules.test.ts`, `ai.test.ts`.

**Produces:**
```ts
// rules.ts. A line: degrees from 0 to 180, 0 level, 90 upright, 45 up to the right, as its own fighter sees it
export const DECK, PUSH, STUN, AFTER_HIT, CLASH_SEC, COUNTER, GLANCE, SHRINK;
export const lineOf = (x: number, y: number): number;
export const facing = (line: number): number;               // the same line as the other one sees it
export const cross = (a: number, b: number): number;         // 0 to 90
export const snap = (line: number): number;                  // 0, 45, 90, 135
export const guardOf = (x: number, y: number): number | null;
export type Judged = 'hit' | 'glance' | 'blocked';
export const judge = (swing: number, guard: number | null): Judged;  // guard as the one who swings sees it
export const pushOf = (strength: number, times?: number): number;
export const halfAt = (clock: number): number;               // how far the deck reaches, s into a round
export const looseAt = (clock: number): number | null;       // until the next ring falls, during its warning
// ai.ts
export interface Skill { warn: number; sees: number; holds: readonly [number, number]; learns: number; attacks: number; strength: number }
export const SWORD_AI: Record<Difficulty, Skill>;
export const nextGuard = (now: number, habit: readonly number[], skill: Skill, rng: Rng): number;
export const nextCut = (guard: number | null, skill: Skill, rng: Rng): { x: number; y: number };
```

- [x] Failing tests: all 16 pairs of line and guard; the edges 35/36 and square; mirror image (`judge(facing(a), facing(b)) === judge(a, b)`); no guard is a hit; pushes 0.45, 1.2, times 1.5; the deck at 44.9, 45, 53, 61 and 500 s; every cut has a guard that blocks it (the yellow line); `nextGuard` never repeats and with a habit answers it about as often as `learns`; `nextCut` past an upright guard about as often as `sees` plus chance.
- [x] Implement and pass.

### Task 3: the match

**Files:** create `src/games/sword/match.ts`, `blend.ts`, `index.ts` (rules without the scene). Modify `tests/games/sent.test.ts`. Test: `tests/games/sword/match.test.ts`.

**Produces:**
```ts
export type Phase = 'salute' | 'fight' | 'fall' | 'over';
export interface FighterView { slot; human; pos: Vec3; way: Vec3; guard: number | null; fast: number; stab: number; stun: number; hurt: number; fallen: boolean }
export interface SwordView { phase; t; clock; round; won: readonly [number, number]; need; half; loose: number | null; fighters: readonly [FighterView, FighterView]; help: { side: 0 | 1; open: number | null; cover: number | null; near: number } | null; winner: 0 | 1 | null }
export class SwordMatch implements GameMatch
export const swordRules: GameRules  // id 'sword', name 'Sword duel', lengths 2 and 3, sword, two
```

- [x] Failing tests, one for each line of the design's Rules, and: the mirror image of a fight between two people gives the mirror result; the same at 30, 60 and 144 fps; following the yellow line blocks every cut at each level; three quick swings never end a round; a swing during the computer's warning glances and the cut still comes; a stab then stops it; pause; a player taken over by the computer and back; `doubles` with four slots uses 0 and 2; and review focus 1, 3, 4.
- [x] Implement and pass, with `sent.test.ts` (below 4 KB a moment, nothing made up in between).

### Task 4: balance

**Files:** create `tests/games/sword/players.ts` (pretend players), `scripts/swordBalance.ts`; modify `package.json` (`balance:sword`), `ai.ts`. Test: `tests/games/sword/balance.test.ts`.

- [x] A pretend player with the user's numbers: sees a new guard after about 0.35 s, swings 0.35 to 0.7 s apart in combos, angle error, strength 0.2 to 1, tries to follow the yellow line, stabs into openings.
- [x] Tune only what the design leaves free (`attacks`, `strength`) until 200 matches a level give 75/50/25, each within 7.
- [x] Tests: only stabbing, only guarding, only swinging from side to side and only hammering Space each lose most matches against Normal; rounds last 8 to 75 s.

### Task 5: the picture

**Files:** create `src/games/sword/render/{deck,sword,fighter,camera,sparks,scene}.ts`, `board.ts`; modify `src/games/index.ts`, `index.ts`, `src/host/style.css`. Tests: `tests/games/sword/{scene,board}.test.ts`; `render-stands.test.ts` covers it by itself.

**Produces:** `createSwordScene(): OwnScene`, `createSwordBoard(): GameBoard`.

- [x] Failing tests: both fighters and both swords in the picture through whole matches; no camera under the deck; at most 200 meshes; help lines only when the match gives them, at the slope it gives; whoever falls ends in the water; a sound for each fx; the board shows names, dots won and the time.
- [x] Implement. Look at it in the real browser at 1920x1080: lobby, salute, guard with green line, warning with yellow line, hit, block, stunned, falling, shrinking deck, results. 60 fps, at most 450 draw calls.

### Task 6: words and whole check

- [x] README: the sport, its modes, its keys, `?demo=sword`, `balance:sword`.
- [x] `npx tsc --noEmit`, all tests, the build. Memory notes brought up to date.
