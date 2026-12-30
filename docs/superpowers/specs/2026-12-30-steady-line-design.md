# A steady line: keep the Wi-Fi awake, say who is slow, and why

## Why

On 2026-12-30 two players on the public site saw pings of 191 and 223 ms. Finding the causes took a terminal and an hour:
the laptop's Wi-Fi power saving was on again (to the server: median 76 ms, worst tenth 118; with the radio kept awake 31 and 33),
one phone had app 1.19 (no direct line), and the laptop changed Wi-Fi in the middle, which broke the other phone's direct line.
The game showed one number for each phone and no reason. Players cannot fix what they are not told, and most cannot use a terminal.

Large online games measure every part of a connection all the time, mend what they can by themselves and name the cause of the rest.
This design does the same at our size.

## Goals

1. A laptop whose Wi-Fi dozes plays as if it did not, without its owner doing anything.
2. The game knows which part is slow: this computer's way to the server, or a phone's.
3. A player is told the cause in plain words, with what helps, in the lobby and (short) at the label in a match.
4. Each stored match says enough that the cause can be read from the database later.
5. After some real matches, numbers decide whether a relay (part 4) is worth building.

## Not goals

- Play at home (`npm start`): the server is the computer itself there. Nothing changes.
- Hiding delay inside the games (the "stands" rule, swing timestamps): untouched.
- The Android app: no change, no new version.
- The relay itself. Only the numbers that decide on it.
- A second server in another city.

## What would make it a failure

- A warning on a good line, or one that covers the match or comes back after it was read.
- The keep-awake costing the server so much that fewer games fit (see Limits).
- A phone's label showing a different number than today for the same line: people have learnt to read it.

## Ways considered

- **A. Measure, mend, tell (chosen by the user 2026-12-30).** Parts 1 to 3 below, the relay decided later by stored numbers.
  Small, all in the page and the server we have, no new app.
- **B. Relay first (TURN on the server, UDP for every phone and friend).** Helps a phone on another Wi-Fi and friends whose homes
  cannot reach each other; but it would not have helped the dozing laptop, costs open ports and likely a new app, and nobody
  knows yet how often it would be used. Kept as part 4.
- **C. Only tell (no keep-awake).** Safe, but leaves the largest gain to a terminal command most players cannot run.

## Step 0: does a page keep the radio awake? (first of all, needs no new server)

The test of 2026-12-30 pinged the router every 20 ms from a terminal. A page can only speak by its WebSocket. So first:

- `scripts/awake-check.ts`: a hidden Chrome opens the live site as the page of a match would (it makes a real room, as anyone may),
  and sends a message the server of today already takes and drops, every N ms (N = none, 100, 50, 20):
  `toPhone` to a phone that does not exist (`server/relay.ts`, `toPhone`). Beside it the script measures the laptop's way as on 2026-12-30:
  the time to connect to the site, and a ping to 1.1.1.1. 25 s each, twice over, interleaved; the room is left at the end.
- It needs Wi-Fi power saving ON on the user's laptop for those 4 minutes (they switch it on and off; it is off since 2026-12-30),
  and once more a run with it off, as the figure to reach.
- **Pass:** with some N, the worst tenth of the connect time is within 15 ms of the figure with power saving off. The largest N that passes is used.
- **Fail** (no N passes): part 1 is not built; parts 2 and 3 are, and the help card of part 3 tells how to turn power saving off.

## Part 2: this computer's own way (built first)

- New message page -> server `{type:'echo', t}`; the server answers `{type:'echo', t}` at once, in `server/relay.ts` where the messages
  of a page of a match and of a friend's screen are read, and not through the slowed line that tests use. It counts against the sender's budget like any other.
- The server says that it knows these messages in the first thing it tells a page or a screen (`speaks: ['echo','awake']`).
  A page sends neither until it has seen that: an older server answers an unknown message of a screen with an error that ends its game.
- The page of a match and a friend's screen send one a second, in the lobby and in a match, while the page is visible.
  Kept: the last 30 answers. From them: `median` and `high` (worst tenth).
- New small module `src/core/ownLine.ts` (pure: samples in, median/high/verdict out), tested by itself.
- Shown, when "Show fps and ping" is on: the fps label becomes `60 fps · 31 ms` (the page's own way there and back).
  A friend's screen shows its own. The phones' labels are unchanged.
- A phone's own part = its ping minus this computer's median, when its messages come by the server; with a direct line the ping is its own part already.
- Stored with a match (all nullable, null at home):
  - `matches.host_ms_median`, `matches.host_ms_high`: this computer's way, over the match.
  - `match_players.direct_share`: of this phone's answers in the match, the share of its answers to pings (`pong`) that came by the direct line (0 to 1).
  - `match_players.line`: `direct`, `server-old-app`, `server-no-line`, `server`, or `far` for a phone at a friend's screen (keyboard: null). These words go into `WORDS` of `server/siteStore.ts`.
  - `npm run report` gains one line: matches by `line`, and median delay for each.

## Part 1: keep the radio awake (only if step 0 passes)

- While a match runs and the page is visible, the page of the match and each friend's screen send `{type:'awake'}` every N ms
  (N from step 0, never below 20). The server drops it in `server/relay.ts`; it answers nothing.
- Only on the site. Not in the lobby, not on results.
- New switch under More, on at first: "Keep the Wi-Fi awake" (`keepAwake`), with one line of why. Off: nothing is sent.
- Going over a budget ends the line (page of a match 450 messages a second, others 200): awake and echo together stay under a quarter of the sender's budget. A test holds that.

## Part 3: say the cause

Verdicts, each from numbers the game has (thresholds are first guesses, in one place, `ownLine.ts`):

| Verdict | Rule | Words (English; Indonesian beside, as everywhere) |
|---|---|---|
| This computer unsteady | own way: high - median >= 40 ms, or median >= 120 ms, over at least 20 answers | "This computer's connection is unsteady" |
| Old app | on the site, phone at this screen, app older than 1.20 | "Old app: update for a faster line" |
| No direct line | app 1.20 or newer, at this screen, no line alive 15 s after joining | "Not on this computer's Wi-Fi: slower" |
| Phone unsteady | phone's own part: worst of the last 20 minus their median >= 60 ms, and the computer is not unsteady | "Slow Wi-Fi: move closer to the router" (the words the sword duel has) |

Where:
- **Lobby:** the computer's verdict is a notice like the slow-computer one, with a help card ("What helps"): closer to the router or a cable;
  stop downloads and video on this network; on a laptop, turn off Wi-Fi power saving (one line each for Windows, Mac, Linux);
  and that the game already tries to keep it awake. The card opens by itself once (`lineTold` switch, like `slowCard`), then only by its button.
  A phone's verdict stands in that player's seat, as "at another screen" does today.
- **Match:** only the short note behind a label (the `note` a chip already has). Nothing else appears during play.
  At most one note a label; order: old app, no direct line, phone unsteady. The computer's verdict colours the fps label's dot.
- Old app, no direct line and phone unsteady are only said of phones at this screen. A phone at a friend's screen gets none of them in this version: its ping holds the friend's way too.
- The phone's own part needs its last 20 round trips: a new small store beside `PhoneClocks` (which keeps 5 and feeds the label, unchanged).
- A verdict needs to hold for 5 s before it shows and to be gone 5 s before it leaves, so nothing flickers.
- Friends' screens show their own computer's verdict the same way; phones at a friend's screen get their notes from the page of the match as now.

## Part 4: the relay, decided by numbers

Not designed here. After at least 10 real matches on the site with the new columns, look at `npm run report`:
build the design for a relay if a quarter or more of phones with app 1.20+ had `direct_share` below 0.5,
or a friend's screen was seen 250 ms late or more. Else leave it.

## Limits

- With part 1 on, `scripts/site-load.ts` at `SITE_ROOMS` rooms, each with one page and one friend's screen sending every N ms,
  must stay under 60% of one core (today: 200 games at 44%). If not: larger N, or awake only from the page of the match.
- Old pages and new server: nothing new is sent to them unasked. New pages and old server: nothing new is sent (`speaks`). Checked by tests.

## Tests

- `ownLine.ts`: median, high, each verdict at and beside its threshold, the 5 s hold.
- Server: echo answered, awake dropped, both counted against the budget, neither reaches the relay.
- Match data: the four new fields, null at home; the site stores `line` as its own word, not `other`.
- The lobby notice and card, the notes at labels, in both languages; the card opens by itself once only.
- `scripts/site-trial.ts` still passes; one real match on the site at the end, on the user's word.

## Order

1. Step 0 with the user (about 6 minutes, 4 of them with power saving on).
2. Part 2 (echo, own way, label, stored fields, report line).
3. Part 1, if step 0 passed.
4. Part 3.
5. Deploy on the user's word; part 4 waits for matches.

## My calls (not asked)

- The keep-awake goes to the server by the WebSocket, not to a phone by its direct line: one way for every case.
- A friend's screen keeps its own way to itself; only the page of the match's is stored.
- Thresholds above; they can move after real matches.
- Names: `ownLine.ts`, switches `keepAwake`, `lineTold`; branch `feat/steady-line`, worktree `.worktrees/steady`.
- Step 0 uses a message of today's server instead of the echo, so it can run before anything is built or deployed.
- The server tells what it speaks; the echo is answered in the relay, not in `live.ts`.
- Phones at a friend's screen: stored as `far`, no notes about them yet.

## Changes when it was built (after the relay, on the same branch, on the user's word "build that in this branch")

These go before what is said above.

- Part 4 is `2026-12-30-relay-design.md`, built. `match_players.line` is there already (`direct`, `relay`, `server`); with the stored app version it says why, so `direct_share` and more words are not needed.
- Old app: below **1.24** (1.20 to 1.23 answer the offer of a line only half of the time), and only while the phone has no direct line.
- "Not on this Wi-Fi" is a question, not a verdict: some networks keep devices apart, and by the relay the line may be a good one. Not in a match unless fps and ping are shown.
- Seats and labels have room for about 18 letters: short words there, the whole sentence as the seat's title.
- A sample does not count when the page was busy (more than 80 ms without a picture between question and answer): else a slow computer would be told that its Wi-Fi is bad.
- Unsteady from 30 ms between the median and the worst tenth (measured 2026-12-30: dozing 42, awake 2 to 9). A phone: 60 ms, of its last 20.
- The server says `echoes: true` with `roomCreated` and `screenJoined`, instead of a list. A line that is made slow for a trial also slows the echo.
- The help card opens by itself once, when one comes back to the lobby from a match; not while one is choosing.
- No word for a line that is only long (120 ms and more): nothing on the card helps there. The number beside the fps says it.
- **Part 1, measured in the evening on an uneven line**, usual / worst tenth: power saving on, nothing said 134/185; words 69/173; words that are answered, every 20 ms, 57/139; the router pinged 49/116; power saving off 43/75 to 119. It is the answer that wakes it, so the server answers `awake`. The bound of 15 ms was not met for the worst tenth; built all the same on the user's word, as the usual way is most of the way there.
- To spare the server only a page whose line wobbles (20 ms) says the words, and gives up for good when the usual and the worst tenth together do not fall to 80%. Also in the lobby. 60 such pages: 11% of one core of the laptop; the server's own core and the web server in front of it are not measured.

