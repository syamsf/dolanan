# Tennis and badminton part 2: new players

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the four people of the other sports play tennis and badminton, with finer rackets and moves of their own for each sport.

**Architecture:** `CourtPlayer` in `core/render/person/` takes the place of `PlayerMesh` and is asked for the same things. What decides *when* a player swings and
runs (`SwingTrack`, `Stride`) stays, and moves there; *how* it looks is new: strokes for each sport, as poses of the new skeleton. The fourth outfit, `court`,
is made by the build like the others.

**Spec:** `docs/superpowers/specs/2026-12-26-court-sports-design.md`, "Part 2", "Tests and checks".

**Order of work:** built in this session on `feat/court-players`; then one fresh reviewer over the branch.

## Global constraints

- The match does not change: no file of a match, a rule or a message is touched. Same seed, same match.
- The racket's middle within 5 cm of the ball in the picture of the hit, for every height, side, slot and stumble, at 30, 60 and 144 fps; a person's swing is
  there within 0.08 s; a planned miss passes the ball by 0.3 m or more; a fooled computer stands still first; the ball to serve is in the free hand.
- Planted feet slide less than 1 cm; no bone jumps from one picture to the next.
- At most 30 thousand points and 1 MB a file, 450 draw calls and 200 meshes a view, 60 fps at 1080p with two views.
- Archery, bowling and the sword duel look as before.

## Tasks

### 1. The outfit
Files: `cast.ts` (kit `court`), `model.ts`, `paint.ts`, `people.ts`, `person.ts` (colour by team); tests `person-model.test.ts`, `person.test.ts`.
- [x] Shirt with a number, shorts for 0 and 2, a skirt for 1 and 3, headband for 0 and 3, visor for 1, wristbands, shoes; 2 has a headband under the curls.
- [x] The surface is closed and within the limits; pictures of all four from the front, side and back.

### 2. Rackets
Files: `core/render/racket.ts`, both `render/racket.ts`; test: `userData.middle`, at most 3 meshes each.
- [x] A frame with depth, strings that can be seen, a wrapped grip. The place of the middle stays.

### 3. Strokes
Files: create `core/render/person/{strokes,swingTrack}.ts`, move `stride.ts`; delete `figure/swings.ts` at the end. Tests `figure-swings` and `figure-stride` move along with their limits.
- `Style = 'tennis' | 'badminton'`, given by the scene (`CourtScene.style`).
- Kinds: `over`, `fore`, `back`, `under`, `lowBack`, `serve` (from the hand), `toss` (tennis serve), and near the net in tennis `volley`, `backVolley`. What was hit
  (smash, drop, slice …) is only known at the hit, so it changes the way the swing ends and not how it begins.
- A serve in badminton begins the same for short and long, for the same reason: the way it ends tells them apart.

### 4. The player
Files: create `core/render/person/courtPlayer.ts`; `core/render/player.ts` keeps the colours, `moodAfter` and `nextHit`; `core/render/scene.ts`. Test `court-player.test.ts` from `render-player.test.ts`.
- [x] Runs with the hips turned the way they go, the chest less and the eyes on the ball; leans into the start and the brake; split step; habits, joy and sorrow with a racket in the hand.
- [x] Partners meet and tap rackets after a won point, if there is time.
- [x] Whole matches in both sports, singles and doubles: feet, jumps of bones and racket, at 30, 60 and 144 fps.

### 5. Around it
- [x] The shuttle is out of sight until the server has it in the hand.
- [x] `load` for both sports. A page starts with tennis: the title at once, the court and Start when the files are there; if they do not come it says so and tries again by itself.
- [x] `core/render/figure/` and the old player are gone; the small sums others use from there move to `core/render/ease.ts`.

### 6. Whole
- [x] tsc, all tests, build, pictures, speed at 1080p with two views, time to the first court.
- [x] Fresh reviewer; fix; memory; ask the user to play.

## Review focus

- A swing that begins while the one before is still going through (fast exchanges at the net).
- A player hidden, a cut to another match, a slot that changes from computer to person in the middle of a rally.
- Balls out of reach, right above the head, at the feet, behind the player; a very small or very large frame time.
- Files that come late, or not at all, at the first page and at another screen.
- Night and other light do not exist here, but the old, plain light of these courts does: skin neither grey nor glowing.

## What came out

- Files 25 to 29 thousand points and under 1 MB; 287 to 306 draw calls with two views, 60 fps at 1080p, about 3 ms of processor a picture.
- In whole matches of computers: feet that stand slide less than 1 cm, the racket no longer turns over in one picture, and archery, bowling and the sword duel are the
  same as before, bone for bone.
- The shuttle of a serve is drawn from the hand to the racket and then joins the way the match has it on, in 0.2 s; its trail begins at the racket.
- Known and left: about 3 hits of computers in 1000 are more than 5 cm off (the figure ran ahead and the match changed its mind, or a "miss" at the net that hits after all);
  about 2 planned misses in 100 pass at 0.16 to 0.3 m; in a hard backhand of tennis an elbow can be very fast for one picture.
- Tennis partners stand about 8 m apart after a point, so they cheer where they are; badminton partners tap rackets, when both are free.
- Short and long serves of badminton share one stance and one beginning.
