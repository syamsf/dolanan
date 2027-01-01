# Boxing step 1: the new rules and the phone

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the real boxing game plays by the rules of the mockup, with the phone, in today's ring and clothes, for the user to try before anything else is built.

**Architecture:** the rules are one pure class, `Bout`, the same for both corners (a person or the computer in each). `BoxMatch` turns what hands do into its input, and what happens in it into words, sounds, buzzes and stored moves. The scene only learns to show what is new.

**Tech stack:** TypeScript, three.js, vitest. No new package, no new app.

**Spec:** `docs/superpowers/specs/2027-01-01-boxing-better-design.md`; the rules as played: `.superpowers/sdd/2027-01-01-boxing/sim.ts`.

## Global constraints

- Today's looks: court people, daylight ring, today's falls. New bodies, ring and physics are steps 2 and 3.
- Two people on one screen and a friend's screen go on working: the rules are the same from both corners, the view is plain JSON.
- The app 1.26 on the phone has to be enough: only `blade`, `choose` with `hold`, `hows` and `pads`.
- Every word of a stored move is in `MOVE_WORDS`, every number in `MOVE_MORE`.
- Nothing is committed or pushed without the user's word.

## Values fitted to the five stored matches

- Swings: strength 0.14 is the weakest (power 0.25), 0.58 the strongest (power 1). Pushes: 0.20 and 0.95. Keys: held 0.09 s is 0.25, 0.51 s is 1.
- A punch every 0.94 s in the middle, 0.38 s at the quickest, so to get up takes 6 punches the first time and 8 the second.

## Review focus

- A phone that is held tilted all the time: it must not dodge everything. After 1.3 s over to a side they come upright again, until the phone has been upright.
- A thumb that never lets go of Duck: no breath comes back, and the computer goes for the low punches.
- Someone leaves while winding up, ducking or lying down: the computer takes over and the match goes on.
- A pause while a key or the thumb is held: let go in the pause is let go.
- Both fall behind in the same moment, or the time runs out in a count: one winner, no standstill.

## Tasks

### Task 1: the rules
Files: `src/games/boxing/rules.ts` (numbers, guards, levels, `powerOf`), `src/games/boxing/bout.ts` (`Bout`), `tests/games/boxing/bout.test.ts`.
Produces: `class Bout { constructor(level: Level, rounds: number, rng: Rng); readonly two: [Boxer, Boxer]; step(real: number, hands: readonly [Input | null, Input | null]): BoutEvent[]; opens(i: 0 | 1): Opening | null }`, null for the computer.
- [ ] Tests: strength counts (a full hook hurts 1.5 to 2 times a soft one); each guard stops its own punches and no others; doing nothing stops a light punch and not a heavy one; slip, duck and what each does not help against; a late dodge opens for 1.5 s; out of breath is weak until 45; dizzy, then a hard punch knocks down; three falls end it; getting up; the same seed gives the same match; the five of the review focus.
- [ ] `Bout`, until they pass.

### Task 2: the match and the hands
Files: `src/games/boxing/match.ts`, `blend.ts`, `index.ts`, `play.ts`, `src/core/keyboard.ts`, `src/core/game.ts`, `src/core/stage/hand.ts`, `src/shared/matchData.ts`, `tests/games/boxing/{match.test,play}.ts`, `tests/core/keyboard.test.ts`.
- [ ] Tests: a swing, a push, a push that goes down; the held thumb ducks and its punches go low; tilt slips; a punch too soon waits 0.28 s; keys wind up while held (`moves.winds`); stored moves are taken by `parseSaveMatch`.
- [ ] `BoxMatch` on `Bout`; the phone's words and its one button.

### Task 3: the picture
Files: `src/games/boxing/render/{scene,strokes}.ts`, `src/core/words.ts`.
- [ ] Three guards, duck, slip, dizzy, winding up, the glove that follows the hand; the ring and arrow only for what goes through the guard; the word where they are open. Looked at frame by frame.

### Task 4: levels and the real app
- [ ] `scripts/boxBalance.ts`: the usual pretend player (0.7 punches a second, as in the stored matches: 0.4 to 1.0) wins nearly always on easy, about 70 % on normal and 35 % on hard; idle never.
- [ ] Whole suite, types, build. A match by the real app in the emulator. Then the user plays it.
