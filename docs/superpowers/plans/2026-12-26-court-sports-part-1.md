# Tennis and badminton part 1: fairer play

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** people get back the shots they have a fair chance at, and Easy, Normal and Hard are what they promise.

**Architecture:** only numbers of the two matches and their computer players change, and the simulated player that measures them. No drawing, no phone, no protocol.

**Tech stack:** as before, nothing new.

**Spec:** `docs/superpowers/specs/2026-12-26-court-sports-design.md`, "Part 1".

**Order of work:** built in this session on `feat/fairer-courts`; then one fresh reviewer over the branch.

## Global constraints

- Badminton: every path as before, 1/√0.7 = 1.195 times as long. Windows for perfect and good, and `BMOVE`, stay.
- Badminton, share of points over 48 matches or more: usual player Easy 60–68%, Normal 45–50%, Hard 10–16%; quick, steady player on Hard 40–65%.
- Tennis serve, into the middle of its box, at 60% and full power: perfect ≥ 0.65 s to answer, good ≥ 0.75 s, weak longer than good. Not answered by the
  computer at most: perfect 60 / 35 / 20%, good 25 / 10 / 5% (Easy / Normal / Hard).
- Tennis Normal 45–50% of points for the usual player; Easy and Hard within 5 points out of 100 of before: measured before anything changes.
- Same seed, same match. Stored matches are only read.

## Tasks

### 1. The usual player
Files: `scripts/simPlayer.ts`, `scripts/balance.ts`, `scripts/report.ts` if it names the player; test `tests/games/badminton/levels.test.ts`.
- [x] `USUAL: SimPlayer` replaces `RECORDED`, fitted to what came back in the stored matches by time to react (25, 49 to 56, 78, 90%). `npm run balance -- … usual`; `recorded` still works as a word for it.
- [x] Balance also prints the share of points. Tennis before the change, usual player: Easy 71%, Normal 34%, Hard 18% (2v2: 54, 27, 22%).

### 2. The lighter shuttle and the later moment
Files: `src/games/badminton/{shuttle,shots,players,index}.ts`; tests `shuttle`, `shots`, `players`.
- `SHUTTLE.ease = Math.sqrt(0.7)`: `g = 9.81 * 0.7`, `vt = 6.8 * ease`, `k` as before; each `CAP` × `ease`. `COMFORT` is exported, `time: 0.65`.
- [x] Tests: for all seven shots the path is the old one within 5 cm at 1.195 times the time, against numbers written down from before; a drive to the middle asks for a hit
  after 0.6 s or more; a smash is never asked for below 0.5 m when it can be met higher.
- [x] `tuning` gets `flight: { g, k }` and `comfort`, so new matches have settings of their own.

### 3. Badminton levels
Files: `src/games/badminton/ai.ts`, `AI_AIM` in `match.ts`; test `levels.test.ts`.
- [x] Find numbers that meet the targets; `levels.test.ts` holds them with room for chance, and also plays the quick, steady player on Hard.

### 4. Tennis serve and Normal
Files: `src/games/tennis/{shot,ai,match,index}.ts`; test `tests/games/tennis/shot.test.ts`, new `tests/games/tennis/serve.test.ts`, new `tests/games/tennis/levels.test.ts`.
- [x] Tests first: time to answer for each kind of serve, both boxes and both teams; how many the computer answers on each level.
- [x] A serve too quick for the top of its bounce is met where it passes nearest (`predictContact` with `noVolley`, `SERVE_RUN` = 6 m): the game asked for the
  first moment possible, a run of nearly 4 m in 0.45 s. This was most of the problem.
- [x] `SERVE_TIERS` lower caps and higher over the net; `AI[..].serveReaction`: how soon the computer sets off for a serve. Then `AI.normal` for the target.

### 5. Whole
- [x] tsc, all tests, `npm run balance` for all levels of both sports and tennis 2v2, a match of each by eye in the game, a fresh reviewer, memory, 5173, ask the user to play.

## Review focus

- A swing that arrives late (Wi-Fi) for the later moment: still judged by when it was made.
- An early swing before the later moment: someone who swings at 0.4 s must hear "early", not "nothing".
- Drops, "off balance" and the fooled computer depend on time to run: do they still happen about as often?
- Solo 2v2 and doubles; a serve in tennis that is so slow that it hits the net or lands long.
- Another screen: the shuttle between two moments that were sent.

## What came out

Share of the points in 64 matches, before → after:

| Usual player | Easy | Normal | Hard |
|---|---|---|---|
| Badminton | 56 → 65% | 32 → 49% | 6 → 12% |
| Tennis | 71 → 73% | 34 → 48% | 18 → 18% |
| Tennis 2v2 | 54 → 53% | 27 → 28% | 22 → 18% |

A quick, steady player on Hard badminton: 11 → 52%. The split-screen cameras changed a little, because some balls are now met further to the side.

Tennis serves, singles and doubles, at any power from 60 to 100%: a perfect one leaves 0.65 s or more (0.26 to 0.39 s before) and a good one 0.74 s or more.
Not answered by the computer, at 60% and full power: within the targets above. At 80%, not one of the targets, a good one gets past it more often (Easy 28 to 30%, Normal up to 18%).

Found by the review and mended:
- A serve swung with less than full power is held a moment, as it may be a wind-up, and was then back-dated: that came out of the receiver's time. It now leaves when it is let go.
- In doubles the player at the net took serves right after the bounce. The player at the back takes them now, and the receiving pair changes sides for a serve to the other one.
- With the slower shuttle, fooling the computer with a drop no longer won points: it now sets off 0.55 s late (0.35). Fooled or not, on Easy 68 / 27% of drops win outright, on Normal 34 / 25%.

Left as it was: a rally shot that is held as a possible wind-up is still back-dated, which costs the other person a moment when two people play each other.
