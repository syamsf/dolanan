# Polished look part 1: characters

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the four new players in archery, bowling and the sword duel, with today's rules, props and cameras.

**Architecture:** `core/render/person/` has the skeleton, the paint and the moves; `model.ts` and `clay.ts` there are only used by the
build, which writes a small file for each player and outfit. A sport fetches its files in `load`. Without files (tests in Node)
a `Person` has all its bones and no surface.

**Tech stack:** as before. The build makes surfaces lighter with `meshoptimizer`'s simplifier, which comes with three (`three/addons/libs`).

**Spec:** `docs/superpowers/specs/2026-12-26-console-look-design.md`, "Part 1", "Ground" of part 3, "Tests and checks".

**Order of work:** built in this session on `feat/console-look`; then one fresh reviewer over the whole branch.

## Global constraints

- Tennis and badminton: not one changed file of theirs, nor of `core/render/figure/`. `core` never imports `games`.
- At most 30 thousand points and 1 MB a file; 2 MB if a close-up needs it. Nothing is modelled in the browser.
- Arrow within 0.5 degrees of the aim, hands within 3 cm of the bow and the string. The ball within 6 cm of where the lane has it. The
  sword along the phone's direction in the same picture.
- 60 fps at 1080p with four; at most 450 draw calls, 200 meshes in archery. The number of lights stays.
- Matches, records and what is sent do not change: no change outside `render/`, `index.ts` (`load`), the build and the door's file types.

## Tasks

### 1. A surface, made by the build
Files: create `src/core/render/person/{clay,cast,bones,model,file}.ts`, `scripts/people-make.ts`, `server/people.ts`; change `vite.config.ts`,
`server/door.ts` (`.bin`, also sent packed); test `tests/core/person-model.test.ts`, `tests/server/people.test.ts`, `tests/server/door.test.ts`.
- `modelPerson(who: Who, kit: Kit): Shape` with `Shape { at, normal, part, shut, bones, weights, index }` as typed arrays.
- `lighter(shape, points)`; `pack(shape): Uint8Array`, `unpack(ArrayBuffer): Shape`; a file of another version or a cut one throws.
- `peoplePlugin()`: `virtual:people/<kit>` exports the addresses of the kit's files; made in parallel, kept in
  `node_modules/.cache/dolanan-people/` under a name with the hash of their sources, written whole or not at all; old ones are removed.
- [ ] Tests: pack and unpack give the same within 0.1 mm; weights of a point add up to 255; no hole (each edge has two sides) in what is modelled,
  before it is made lighter; at most 30 thousand points; the plugin makes a file once, again when its source changes, and never for tennis.

### 2. The person
Files: create `src/core/render/person/{people,paint,person,channels,mover,ground}.ts`; test `tests/core/person.test.ts`.
- `loadPeople(kit: Kit, slots: readonly number[]): Promise<void>`; `new Person(slot: number, kit: Kit)` with `group`, `bones`, `props` (a group in which
  1 is 1 m though the person is taller or smaller), `face`.
- `Mover`: `trunk(channels)`, `limbs(channels, dt, holds)`, `grip(side)`; `alive(channels, time, calm, seed)`.
- [ ] Tests: arms and legs of the right length at 30 and 144 fps; hands where they should be; a planted foot stays; a blink; a load that fails can be tried again.

### 3. Archer · 4. Bowler · 5. Fighter
Files: rewrite `archer.ts`, `bowler.ts`, `fighter.ts`; `load` in each `index.ts`. Their public names stay.
- [ ] Today's tests of each stay as they are, but for a toe, which is 2 cm above the floor.
- [ ] New: nothing jumps between pictures from any state to any other.
- [ ] Pictures of all four from the front, side, back and close, and in the game's own cameras.

### 6. Whole
- [ ] tsc, all tests, a build from an empty cache (time, sizes), speed at 1080p in the three sports, time to pick a sport, the online door.
- [ ] Fresh reviewer; fix; memory; ask the user to play.

## Review focus

- Picking another sport while the files are still coming, and picking the same one twice; a file that cannot be fetched.
- Two people starting the build at the same time, or it being stopped half way.
- A scene that is thrown away and made again: no memory is lost, and the surface is still there.
- A fighter falling into the water; two pictures side by side; the archer hidden from the camera; a player who leaves.
- Night in archery: faces neither black nor glowing.
