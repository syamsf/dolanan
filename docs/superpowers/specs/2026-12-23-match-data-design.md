# Match data: what we store and why

Date: 2026-12-23. Status: approved.

## Why

Balance is tuned today against a simulated player with guessed habits: a timing error of 0.09 s and 0.5 s to
react. Real matches should replace those guesses, and show where the controls fail. Everything stored must
answer one of the questions below; anything else is left out.

| Question | Needs |
|---|---|
| Is each AI level fair, for this player? | result, score, AI settings used, game version |
| Why are points lost? | how each point ended, and the last shots before it |
| Do players have time to react? | time from the rival's hit to the contact, distance to run, shot faced |
| Are the controls accurate? | timing error, misses by reason, direction asked for and given, stray swings |
| Is it the player or the Wi-Fi? | delay of each swing, connection drops, frame rate |
| Is luck fair? | seed, and every random choice the AI made |
| Do the new rules work? | off balance, chances taken, drops, saves, fooled rivals |

## Who is who

- **The phone's ID is the identity, never the name.** The app makes a random ID on first start and already
  sends it when joining. Two phones both called "Sam" are two players.
- It survives app updates and a changed name. Uninstalling the app makes a new ID.
- New: the phone also sends its **model, Android version and app version**, so a report can tell the two apart
  ("Sam, Pixel 8" and "Sam, Pixel 9"). No serial number, advertising ID or account.
- Keyboard players and the AI have no ID and are marked as such, so they never mix with real players.

## Tables

`players` exists; it gains `model`, `android` and `app_version`.

### `matches`, one row per match
`id`, `started_at`, `ended_at`, `ended` (finished, or cut: the page was closed), `game`, `mode`, `length`, `difficulty`,
`seed`, `score`, `winner`, `game_version` (commit, and whether it had uncommitted changes), `rules` (JSON: the AI
settings and tuning numbers in force), `paused_s`, `fps_median`, `fps_low` (slowest 5%).

`rules` matters most: without it, results from before and after a balance change can't be told apart.

### `match_players`, one row per player in a match
`match_id`, `slot`, `team`, `kind` (phone, keyboard, ai), `phone_id`, `name` (as used then), `app_version`,
`aim` (their learned directions then, or none), `delay_ms_median`, `delay_ms_high` (95%), `disconnects`,
`ai_took_over_s`, `felt` (too easy, about right, too hard, or not answered).

### `points`, one row per point
`match_id`, `no`, `server_slot`, `winner_team`, `reason` (in, out, net, doubleFault, or dead for anything else),
`last_slot` (who hit last), `hits`, `seconds`, `score_after`.

### `shots`, one row per chance to hit, for people and the AI
- **Where:** `match_id`, `point_no`, `no`, `slot`, `by_ai` (the AI may be standing in), `serve`, `at_s`.
- **What they faced:** `faced` (shot type), `faced_kind` (smash, drop, save, off balance), `time_s` (from the
  rival's hit to the contact), `run_m`, `height_m`, `warned` (smash warning shown). A `faced_kind` of smash means
  they were under a smash; offBalance means "Chance! Smash it" was shown.
- **What they did:** `outcome` (hit, early, late, lag, missed: out of reach, none: no swing, stray), `timing_ms`
  (negative is early), `power`, `side`, `tip_deg`, `point_deg`, `drop_button`, `delay_ms`, `early_swings`,
  `extra_swings`.
- **What came of it:** `shot`, `kind`, `quality`, `lane` (the direction they asked for), `target_x`, `target_z`
  (where it was sent), `landed` (returned, in, out, net, fault, let).
- **AI's luck:** `ai` (JSON: planned timing error, chosen shot, fooled or not).

"No swing" is a shot the player never answered: too fast to react to, or a swing the phone did not notice.
"Stray" is a swing with nothing to hit.

## How

- The host page collects a point's rows and sends them to the game server when the point ends. Closing the
  page loses at most the point being played. Nothing is written during a rally, so play is not slowed.
- The server checks every field and writes to the existing Postgres on this laptop.
- If the database is off, the match plays as normal and the results screen says it was not saved.
- Not stored: demo matches, the match behind the menu, and matches with no human.
- About 300 rows a match. Kept up to 5,000 matches, then the oldest go first.
- A command deletes everything stored for one phone.

## Report

`npm run report` prints, per phone and per AI level:
1. Win rate and average score, split by `rules` version.
2. Real timing error and reaction time, next to the 0.09 s and 0.5 s the simulation assumes.
3. How points were won and lost.
4. Return rate by shot faced and by time to react.
5. Misses by reason, and how many were the Wi-Fi's fault.
6. Direction asked for against direction given; stray and missed swings.
7. Drops, chances and saves: how often, and how often they win the point.

Every share is shown with its count, and is marked "too few to say" under 30. The AI is never changed
automatically: the report suggests, a person decides.

## Left out

- **Raw motion data** (about 200 readings a second). It would help with swings the phone doesn't notice, but it
  needs a bigger phone change. Add it only if "no swing" turns out high for shots with plenty of time.
- Video, sound, location, contacts.

## Approaches considered

1. **Totals per match.** Smallest, but can't say why someone lost.
2. **One row per shot (chosen).** Answers every question above, and new ones without a new version.
3. **Record all inputs and replay the match.** Complete, but a replay breaks whenever the rules change.
