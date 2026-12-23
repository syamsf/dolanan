# Match data: plan

**Goal:** store every match with a human, point by point, and report on it. **Spec:** `docs/superpowers/specs/2026-12-23-match-data-design.md`.

**Architecture:** both matches report facts to an optional `MatchLog` in their config; it never changes play. A recorder in `core` turns facts into rows. The host sends each finished point to the relay, which checks it and writes to Postgres. One column list (`src/shared/matchData.ts`) drives the checks, the tables and the types.

**Constraints:** a match with the log plays exactly like one without. No database work during a rally. `PROTOCOL_VERSION` stays 4. Only phones that joined the room are linked. SQL is fixed text with parameters. Database on 127.0.0.1 only.

**Review focus:** the page closing mid-match; the database going down and coming back mid-match; two phones with one name; a phone that leaves before the match ends; a swing that arrives after the point; a net-cord changing who plays the ball.

- [x] 1. `matchData.ts`: columns, types, `parseSaveMatch`.
- [x] 2. `core/matchlog.ts`, `core/recorder.ts`; hooks in both matches; seeded matches identical with and without the log.
- [x] 3. `server/db.ts` tables, `saveMatch`, `forgetPhone`; relay `saveMatch`, phone details; tests against `game_test`.
- [x] 4. `host/matchSaver.ts` and wiring; note on the results screen when not saved.
- [x] 5. Phone: model, Android and app version on join; the question on the results screen. App version 1.1.
- [x] 6. `npm run report`, `npm run data:forget`; README; full check, play a real match into the database, review.
