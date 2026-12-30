# A Steady Line Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The game knows which part of a line is slow, says so in plain words, and keeps a laptop's Wi-Fi awake if a page can.

**Architecture:** The page asks the server for an echo once a second; pure modules in `src/core` turn round trips into a number and a verdict; the slow-computer notice and card get a third reason, seats and labels a short word.

**Tech Stack:** TypeScript, vitest, Node 24.

**Spec:** `docs/superpowers/specs/2026-12-30-steady-line-design.md` (its last part goes first)

## Global Constraints

- Branch `feat/steady-line`, on top of the relay. Nothing merged, deployed, pushed or installed without the user's word. The app is not touched.
- Only on the public site; at home nothing changes. Words in English and Indonesian.
- An echo or an awake is only sent to a server that said `echoes: true`.
- Unsteady: at least 20 of the last 30 samples there, worst tenth - median >= 30 ms or median >= 120 ms, for 5 s; gone after 5 s.
- Phone: worst tenth of its last 20 - median >= 60 ms, and the computer not unsteady. Old app: below 1.24 and not direct. Other Wi-Fi: 1.24 or newer, 15 s after joining, not direct.

## Review Focus

- A slow computer at 5 fps: no word about its Wi-Fi.
- The line is lost and comes back: the old samples do not count, and no echo is kept to be sent later.
- The page was in the background for a while: no false verdict on return.
- A phone changes from the server to a direct line: its old samples do not count against it.
- A page that was open before a deploy: no echo, no word, no error.

### Task 1: The echo

**Files:** `src/shared/protocol.ts`, `server/relay.ts`; tests `tests/server/site.test.ts`
**Produces:** `interface Echo { type: 'echo'; t: number }`, `{ type: 'awake' }` in `HostMsg` and what a screen may say; `echoes?: true` on `roomCreated` and `screenJoined`

- [ ] Test: page and screen of the site hear `echoes`, get their echo back alone, `awake` brings nothing and reaches nobody; at home there is no `echoes`; then code, commit

### Task 2: Numbers and verdicts

**Files:** create `src/core/ownLine.ts`, `src/core/phoneLines.ts`; tests beside
**Produces:** `class Trips { add(ms); clear(); readonly n; median(): number | null; high(): number | null }`, `class Held<T> { constructor(first: T); tell(want: T, now: number): T }`, `class OwnLine { frame(now); fair(since, now): boolean; answered(t, now): number | null; clear(); readonly ms: number | null; readonly high: number | null; unsteady(now): boolean }`, `type PhoneWhy = 'oldApp' | 'otherWifi' | 'phoneUnsteady'`, `class PhoneLines { joined(id, app, now); left(id); trip(id, ms, way); why(id, way, ownUnsteady, now): PhoneWhy | null }`

- [ ] Tests: each rule at and beside its number, the 5 s, busy pages, a changed way; then code, commit

### Task 3: Shown and stored

**Files:** `src/core/{ui,helpers,selector,slowCard,switches,words,tally}.ts`, `src/shared/matchData.ts`, `server/{matches,report}.ts`, `src/host/{main,friend,display}.ts`, `src/host/selector.css`; tests `hud`, `selector`, `helpers`, `recorder`, `db`
**Produces:** `Hud.setFps(fps, o?: { way?: LineWay; ms?: number; unsteady?: boolean })`, `Slow` gains `{ why: 'line'; ms: number; ask: boolean }`, `SlotCard.why?: PhoneWhy`, `Chip.hint?: string`, `MATCH.host_ms_median`, `MATCH.host_ms_high`, `Tally.own(ms)`, switch `lineTold`

- [ ] Tests, code, a look at it in a real page, commit

### Task 4: Does a page keep the radio awake?

- [ ] `scripts/awake-check.ts` against the live site; the user turns power saving on and off; report
- [ ] If it passes: `KeepAwake`, the switch "Keep the Wi-Fi awake" under More, server load; if not, only the card says it

### Task 5: Whole

- [ ] README, whole suite, `site-trial`, fresh reviewer, fixes; stop before any release
