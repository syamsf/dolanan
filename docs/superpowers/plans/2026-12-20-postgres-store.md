# Postgres Store Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Keep players (by phone ID), each player's learned aim per game, and every calibration run in Postgres 19, run with Docker Compose from `docker/`; calibration JSON files are still written.

**Architecture:** Only the relay (Node, inside the Vite dev server) talks to Postgres, through `pg` on 127.0.0.1:55432. The host page asks the relay over its existing WebSocket with three new host-only messages (`loadAim`, `saveAim`, and `phoneId` on `saveCalibration`), each allowed only for a phone joined to that host's room. The relay applies an idempotent schema on first use. No database → files still save, aim falls back to timing, and the panel says the database is unavailable.

**Tech Stack:** postgres:19.0-trixie, Docker Compose, `pg` 8.23.1 (+ `@types/pg`), Vitest.

**Spec:** agreed in conversation on 2026-12-20: players by phone ID with their name; aim per game moves out of browser storage; calibration runs as rows plus the files; a per-swing view for analysis; safety measures as listed (localhost-only port, random password in git-ignored `docker/.env`, `docker/` denied by the dev server, fixed parameterised SQL, host-only + joined-phone checks, size and row caps).

## Global Constraints

- Port published as `127.0.0.1:55432:5432` only (5432 is taken by another project's container; never touch it).
- `docker/.env` is git-ignored, generated with a random password, never printed or committed; `vite.config.ts` denies `**/docker/**`.
- SQL is fixed text with `$n` parameters; the relay runs no SQL from messages.
- Database requests only from a host connection, only for a `phoneId` joined to its room; aim saves at most once per `SAVE_INTERVAL_MS` per connection.
- Caps: 5000 calibration runs, 1000 players; past a cap the row is not stored (the file still is).
- `src/core` never imports games; protocol stays v4 (host↔relay messages are not phone messages).
- Gates: `npm test && npm run typecheck && npm run build`.

## Review Focus

1. Database down or `docker/.env` missing: dev server starts, calibration files save, matches play with timing aim, no crash from pool errors.
2. A host asking about a phone not in its room gets nothing and changes nothing.
3. A keyboard player (host-made client id) never triggers database requests.
4. The aim a player saw learned is the aim saved (too-close clears, nothing-learned keeps).
5. The `calibration_swings` view returns one row per swing with side, power, read, ok, point.

---

### Task 1: docker/ and secrets
- `docker/Dockerfile` (`FROM postgres:19.0-trixie`, healthcheck), `docker/compose.yaml` (service `db`, env_file `.env`, port above, named volume at `/var/lib/postgresql`), `docker/.env.example`, `.gitignore` `docker/.env`, `scripts/db-env.mjs` (creates `docker/.env` with a random password if absent, prints no secret), npm scripts `db:up`, `db:down`, `db:psql`.
- `vite.config.ts` deny `**/docker/**`; test that it is listed and that `docker/.env` is 403.

### Task 2: server/db.ts
- `parseEnv(text): Record<string,string>`, `dbConfig(env): PoolConfig | null`, `SCHEMA` (players, aim_profiles, calibration_runs, view calibration_swings), `pgStore(pool): Store`.
- `Store`: `saveRun({game, phoneId, name, file, data}): Promise<boolean>`, `loadAim(game, phoneId): Promise<AimProfile|null>`, `saveAim(game, phoneId, name, profile|null): Promise<void>`.
- Unit tests for parseEnv/dbConfig; integration tests (skipped unless `TEST_DATABASE_URL`) for the store and the view.

### Task 3: protocol + relay
- HostMsg: `loadAim {game, phoneId}`, `saveAim {game, phoneId, name, profile|null}`, `saveCalibration.phoneId?`. ServerToHost: `aim {game, phoneId, profile|null}`, `aimSaved {game, phoneId, ok}`, `calibrationSaved.stored`.
- Relay with a fake Store: joined-phone check, host-only, rate limit, stored flag, store errors → ok false / stored false.

### Task 4: host wiring
- Aim cache per `game:phoneId` loaded on join / game change; matches use it; calibration end sends `saveAim` (profile / null / nothing); `saveCalibration` carries `phoneId`; panel texts for stored/unavailable. Remove the localStorage `AimStore` and `aimName`.
