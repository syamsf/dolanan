# Tennis and badminton, part 4: big moments

**Goal:** a smash and a perfect hit can be felt, and the end of a great point is shown once more.
**Spec:** `docs/superpowers/specs/2026-12-26-court-sports-design.md`, part 4. It binds; this only says where things go.
**Branch:** `feat/court-moments`, from the working copy of `feat/court-aim`, which is not committed yet.

## Limits

- The ball never stops or slows. The matches play as before: no random number is drawn earlier, later or more often.
- `core` never imports `games`. At most 450 draw calls a picture, 60 fps at 1920×1080, less than 4 KB a moment for another screen.
- Nothing of a replay is stored, counted or sent to a phone.

## 1. The hits

- `core/render/swoosh.ts`: `Swoosh`, a ribbon through the last places of a racket's head. `CourtPlayer.edge()` gives the two ends of the head during a swing.
- `core/render/effects.ts`: a ring for a hard hit, a small ring and six sparks for a perfect one. With reduced motion no star.
- `core/audio.ts`: a hard hit gets a deep thump, a perfect one a short clear note.
- `games/tennis/render/dust.ts`: `Dust`, a puff and a mark where a hard hit first comes down.
- `games/badminton/render/feathers.ts`: `Feathers`, three of them float down after a smash.

Tests: a ribbon only after a hard or perfect hit, as long at 30 as at 144 fps, gone after it; no star with reduced motion; dust only for a hard hit, once, and gone at a cut; three feathers that reach the floor and go.

## 2. When there is a replay, in the match

- `core/replay.ts`: `REPLAY`, `replayClock(flight)` (which moment is shown when: never back, slowest at the hit and the landing, at most 3 s) and `Replays`, which both matches own: `begin()`, `hit()`, `landed()`, `over()`, `view()`, `skip()`.
- `GameView` gets `clock` (match time) and `replay`: `{ clock, hit: { slot, clock, pos }, down: { clock, pos } }`, or null.
- Only with a person in the match, as in the sword duel: the matches of computers behind the title have none.
- Tennis starts a toss at any flick, so after a replay it waits 0.3 s first, as badminton always does.

Tests, both sports: a winning smash, a long rally, the last point, three points apart; not for a fault, a net, a ball out or an ordinary winner; the pause is longer by just the replay; a swing before 0.3 s does nothing, one after it ends it, one that comes late is no serve; a pause holds it; someone who leaves; simulated matches give the same points as before.

## 3. How it is shown

- `core/render/tape.ts`: `Tape` keeps what this screen has seen since shortly before the last hit, and what it has heard. `Tape.cut()` makes a `Reel` of it, in which the last hit and the landing are at their real moment and place, also when a swing came late.
- `core/render/again.ts`: the camera, low beside the court and behind the landing, towards whoever hit it. With reduced motion it stands still and has both in the picture.
- `core/render/scene.ts`: in a replay one picture over the whole canvas; the figures run in from a second before it. `render` returns what happens again, for its sound. Without a reel the court stays.
- `core/online/blend.ts`: `clock` and `replay.clock` run on between two moments. `host/display.ts`, `core/ui.ts`, `style.css`: the word "Replay".

Tests: the reel meets the ball at the hit also after a late swing; racket on the ball in the picture of the hit; one whole picture in split screen, and both again after it; a new match in the middle; another screen that saw it, and one that came too late; the camera sees hitter and landing, for smashes and long rallies in both sports.

## 4. Checks

All tests, `tsc`, one small guarded browser for the pictures in both sports, the speed at 1920×1080, a fresh reviewer, then 5173 again.

## What came out

- Seen in a small browser: both sports, singles and doubles, split screen, reduced motion, the real page. 60 fps at 1920×1080, at most 350 draw calls. A replay takes
  1 to 12 ms to begin.
- The first smash of a sport took 20 ms to draw. Everything of a sport, also what is hidden, is now drawn once into one pixel when it is picked (0.1 s): 2.5 ms.
- The replay camera takes the side of the court where fewer players hide the hit and the landing.
- The score counts from the end of the pause, as before, but a replay already shows the new one.
- After a replay the phone is asked to serve only once a serve counts (`serveLater`), 0.3 s later. A toss before that was lost, and the phone tosses only once.
- From a review of the phone aiming: an overhead goes where its tip travels, as the side it passes the racket on is chance (13 of 20 such practice swings
  went to a sideline, now 2). Tennis keeps the headings in its record. A swing that came too late is always told so.
