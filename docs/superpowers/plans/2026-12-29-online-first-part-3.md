# Online First, Part 3: A Server That Is Always On — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The public site runs on one rented Linux server, is updated with one command from the user's laptop without cutting off running matches, and looks after itself.

**Architecture:** The server program is built into one file and runs in a container beside Postgres. Caddy runs on the host's own network in front of both: so it sees visitors' real addresses, IPv6 too, and the firewall holds for it. The laptop builds everything and sends it over SSH. All of it is rehearsed on a practice server, a container on the laptop, before anything is rented.

**Tech Stack:** Node 24, Vite 8 (server build), Docker with Compose, Caddy 2.11, Postgres 19, Debian 13 or Ubuntu 24.04, bash, systemd. No new npm dependency.

**Spec:** `docs/superpowers/specs/2026-12-29-online-first-design.md`. Part 3 of 3.

## Decided by the user (2026-12-29)

- The full version: running matches may finish before an update, an hourly count, and the end of "Play online" and the tunnel.
- No delay test on the real server. The one from the laptop (Jakarta best 18 ms, Singapore 30 ms) is enough, and nothing is built for it.
- Not decided yet: the provider. Jakarta is assumed; nothing in this plan depends on it.

## Global Constraints

- Work in `<project>/.worktrees/online-first`, branch `feat/online-first`. Do not touch the main checkout, other worktrees, servers on 5173, 5174 and 5180, the user's containers and databases, or `cloudflared`.
- **Nothing is done on a real server, to DNS or to the running tunnel before Task 10, and there only with the user's word for each step.** The practice server is a container of our own, named `dolanan-practice`, and is removed at the end.
- The site starts closed on the server. Only the user opens it.
- No secret in the repository, in an image, in a command's output or in a log: passwords and `SITE_PASS` are made on the server and stay there, in a file only its owner reads.
- Open to the internet: 22, 80 and 443 over TCP, and nothing else. SSH takes keys only, and never root.
- No visitor's address in any log, Caddy's error log included, and none on disk.
- The game and Caddy run without rights they do not need: a read-only file system, no added capabilities but Caddy's one for ports 80 and 443, a limit on memory.
- `npm start`, `npm run dev`, local play and split screen behave as today; "Play online" too, until Task 11.
- App 1.7 and newer work unchanged; `PROTOCOL_VERSION` stays 4. Texts in English and Indonesian.
- Image versions are pinned. Look up current docs (Context7) before writing Docker, Caddy, systemd or sshd configuration.
- Commit subjects as in the repository, no attribution lines. Do not push.

## Review Focus

1. The new version does not start: the site must be back with the old one by itself, not stay down. (Task 6)
2. The laptop's connection breaks in the middle of a deploy: what runs must go on running, and the next deploy must work. (Task 6)
3. SSH hardening before key login is proved would lock the user out of their own server. (Task 5)
4. The disk fills up with images, logs or copies after some months. (Tasks 4, 6, 7)
5. A match that never ends (an open page, a run in Last Shell) must not hold up an update for longer than 10 minutes. (Task 2)

## Files

| File | What it is for |
|---|---|
| `vite.site.config.ts` (new) | Builds `server/site-main.ts` with all it needs into `dist-site/site.js` |
| `server/ops.ts` (new) | What only the server itself may ask: health, counts, drain |
| `server/site.ts`, `site-main.ts`, `settings.ts`, `relay.ts`, `db.ts`; `src/host/main.ts`, `src/core/words.ts`, `src/shared/protocol.ts` | Running in a container; updates |
| `deploy/Dockerfile`, `deploy/compose.yaml`, `deploy/Caddyfile`, `deploy/soon.html` (new) | The three containers |
| `deploy/setup.sh`, `deploy/on-server.sh` (new) | The first set-up; what a deploy does there |
| `scripts/deploy.ts`, `scripts/site-check.ts` (new) | `npm run deploy`, `npm run site:check` |
| `deploy/practice/Dockerfile`, `scripts/practice.ts` (new) | The practice server |

---

### Task 1: The server as one file

**Files:** Create `vite.site.config.ts`. Modify `server/site-main.ts`, `server/settings.ts`, `server/db.ts`, `package.json`, `.gitignore`. Test `tests/server/settings.test.ts`, `tests/server/site-build.test.ts`.

**Interfaces:**
- `npm run build:site`: `dist-site/` with `site.js`, `dist/`, `dist-apk/dolanan.apk`, `version`. All packages are inside `site.js`; it needs Node only.
- Read from the environment before `.env`: `SITE_PASS`, `SITE_LISTEN` (default `127.0.0.1`), `SITE_PORT` (5180), `SITE_VERSION`, `DB_HOST` (default `127.0.0.1`), `POSTGRES_*`. With `SITE_PASS` in the environment nothing is written to disk.
- `dbConfig(env, database?)`: `host: env.DB_HOST ?? '127.0.0.1'`, port 5432 when `DB_HOST` is set and `DB_PORT` is not.

- [ ] **Step 1: Failing tests**: the settings above; the built file, copied alone with a small `dist` into an empty folder without `node_modules` that is read-only, serves `/` and gives a room for the pass from its environment, and the folder has no new file.
- [ ] **Step 2: Run** `npx vitest run tests/server/settings.test.ts tests/server/site-build.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `ssr: { noExternal: true }`; `pg`'s optional `pg-native` and `ws`'s optional parts stay out.
- [ ] **Step 4: Run** them, `npx vitest run tests/server` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: the public site's server as one file`

---

### Task 2: An update lets matches finish

**Files:** Modify `src/shared/protocol.ts`, `server/relay.ts`, `server/site.ts`, `src/host/main.ts`, `src/core/words.ts`. Test `tests/server/relay.test.ts`, `tests/shared/protocol.test.ts`, `tests/core/words.test.ts`.

**Interfaces:**
- `HostMsg` `playing` gets `on?: false`: the match is over. `ServerToHost` gets `{ type: 'updating' }`; `refused.why` gets `'updating'`.
- `Relay.drain(): void`: no new rooms (`refused: updating`), every page is told `updating`, pages that come back to their own room still may. `Relay.counts(): { rooms: number; matches: number; phones: number; screens: number }`; a room has a match on when its page said `playing` in the last 90 s and not `on: false` since. `Relay.finish(): void`: every page still there gets `refused: updating`.
- `openSite` returns also `counts()`, `drain()`, `finish()`.

- [ ] **Step 1: Failing tests** for each line above, with the relay's clock; a page that falls silent stops counting after 90 s; at home none of it is known.
- [ ] **Step 2: Run** `npx vitest run tests/server/relay.test.ts tests/shared tests/core/words.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The page says `playing` with `on: false` when a match ends or is left. Told `updating`, a page in its lobby shows the word and cannot start; one in a match plays on and sees it in the lobby afterwards. When it is refused so, a run in Last Shell is kept as for `gone`, and the button loads the page again.

```ts
updating: ['Dolanan is being updated. Come back in a few minutes.', 'Dolanan sedang diperbarui. Kembali lagi beberapa menit lagi.'],
```

- [ ] **Step 4: Run** `npx vitest run tests/server tests/core tests/host tests/shared` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: an update waits for the matches that are on`

---

### Task 3: Health, and a count each hour

**Files:** Create `server/ops.ts`. Modify `server/site-main.ts`, `server/site.ts`, `server/visitors.ts`. Test `tests/server/ops.test.ts`.

**Interfaces:**
- `openOps(o: { port: number; site: SiteHandle; store?: Store }): Promise<{ close(): void }>`, on `127.0.0.1` only (5181): `GET /health` (200 `ok`, 503 when the site does not answer itself), `GET /counts`, `POST /drain`, `POST /finish`.
- `node site.js ask health|counts|drain|finish`: asks it, prints the answer, ends with 1 when it is not good. This is the container's health check and what a deploy uses.
- Each hour one line: `[site] rooms 12 (most 18), matches 5, phones 21, screens 3; refused: busy 0, full 2, flood 1; kept 34 matches`. Counted since the last line; no address, name or room code.

- [ ] **Step 1: Failing tests**: each address; nothing of it on the public port; the line for made-up counts, and after a flood in the tests of `site.test.ts` it says `flood 1` and holds no address.
- [ ] **Step 2: Run** `npx vitest run tests/server/ops.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** A database that is down does not make the site unhealthy: the game goes on without it.
- [ ] **Step 4: Run** `npx vitest run tests/server` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: health and an hourly count for the site`

---

### Task 4: Three containers

**Files:** Create `deploy/Dockerfile`, `deploy/compose.yaml`, `deploy/Caddyfile`, `deploy/soon.html`. Test `scripts/compose-check.sh`.

**What is fixed:**
- `game`: `node:24.21-trixie-slim`, user `node`, read-only, `cap_drop: [ALL]`, `no-new-privileges`, 512 MB, port 5180 published on `127.0.0.1` only, `SITE_LISTEN=0.0.0.0`, `SITE_ADDRESS_HEADER=x-real-ip`, `SITE_DB=site`, health check by `ask health`. Image `dolanan:${VERSION}`.
- `db`: `postgres:19.0-trixie`, 768 MB, no published port, on an `internal` network with `game`, its data in a volume.
- `caddy`: `caddy:2.11.9-alpine`, `network_mode: host`, read-only but for its data volume, `cap_drop: [ALL]` with `NET_BIND_SERVICE`, 256 MB. HTTP/3 off, as UDP is closed. `reverse_proxy 127.0.0.1:5180` with `header_up X-Real-IP {remote_host}`, which writes over what a visitor sends. `handle_errors 502 503` answers with `soon.html`, in both languages, status 503, which loads itself again after 20 s. The administration address stays on localhost. Names come from `SITE_NAMES`.
- Every container: `restart: unless-stopped`, logs of at most 3 files of 10 MB. In Caddy's log `request>remote_ip`, `request>client_ip`, `request>uri` (it can hold a key) and the headers are deleted.

- [ ] **Step 1: Write `scripts/compose-check.sh`**, which starts all three on this laptop under the project name `dolanan-check` with other ports and Caddy's own certificates, and says of each line whether it holds: the page over HTTPS and from HTTP led to it; a room by `wss`; a visitor who sends `X-Real-IP` and `CF-Connecting-IP` themselves still counts by the address they come from; two addresses count apart; nothing but Caddy's ports answers from outside the containers; the game stopped: `soon.html` with 503; the database stopped: a match goes on; the logs after all this hold no address, no key and no secret; `docker inspect` shows the limits and rights above.
- [ ] **Step 2: Run it.** Expected: FAIL, no compose file.
- [ ] **Step 3: Write the files**, until every line holds. It removes its containers and volumes at the end, and only those.
- [ ] **Step 4: Commit**: `feat: the site, its database and HTTPS in containers`

---

### Task 5: Setting up a fresh server

**Files:** Create `deploy/setup.sh`, `deploy/practice/Dockerfile`, `scripts/practice.ts`.

**Interfaces:**
- `npm run practice -- up|down|ssh`: a Debian 13 container `dolanan-practice` with systemd, SSH and its own network, that takes the laptop's test key made for it, as a rented server would.
- `npm run deploy -- setup root@<address>`: copies `setup.sh` there and runs it in two halves. First half: updates; Docker from Docker's own package source; a user `dolanan` with the key; 1 GB of swap; `ufw` with 22, 80 and 443; security updates by themselves; `/srv/dolanan` with `secrets.env` (mode 600; database password and `SITE_PASS` made there). **Then the laptop logs in as `dolanan` over a new connection. Only when that works**, the second half: SSH without passwords and without root.
- Safe to run again: it changes nothing that is already so, and never makes a secret anew.

- [ ] **Step 1: Write the check** (`scripts/practice.ts check`): root and passwords are refused; the key works; `ufw status` has exactly the three; security updates are on; `secrets.env` is 600 and its content is nowhere in what the setup printed; a second run changes no file's time and no secret; with a key that does not work the second half does not happen, and root can still log in.
- [ ] **Step 2: Run it** on a fresh practice server. Expected: FAIL.
- [ ] **Step 3: Write `setup.sh`** until all hold, on Debian 13 and once with the Ubuntu 24.04 image.
- [ ] **Step 4: Commit**: `feat: a fresh server made ready with one command`

---

### Task 6: One command to update, and one to go back

**Files:** Create `scripts/deploy.ts`, `deploy/on-server.sh`. Modify `package.json`. Test `tests/scripts/deploy.test.ts`, the practice server.

**Interfaces** (the server's name stands in `.env` as `DEPLOY_TO=dolanan@<address>`, the site's as `SITE_NAMES`):
- `npm run deploy`: refuses with uncommitted changes, a failed type check or no signed app; builds; sends to `/srv/dolanan/releases/<version>` with `rsync`; there `on-server.sh update <version>`: makes the image, drains, waits until no match is on or 10 minutes are over (it says how many are left every 30 s), `finish`, starts the new one, asks its health for 60 s, and **goes back to the version before by itself when that is not good**.
- `npm run deploy -- back`: the version before. `-- status`: version, health, counts, disk, last copy. `-- now`: does not wait. `-- open` and `-- close`: `SITE_OPEN` there; `open` asks once more. `-- link`: the user's own link, while it is closed.
- `on-server.sh` runs by itself on the server (`systemd-run`), so that a lost connection does not stop it half way; the laptop only follows its log. A lock lets one update run at a time.
- The last 3 versions stay, older images and releases go; never a volume.

- [ ] **Step 1: Failing tests**: reading the arguments and settings; each refusal; that no command line or printed line holds a secret. On the practice server (`scripts/practice.ts deploy-check`): a first deploy; an update while a pretend match runs waits for it and tells a lobby; one with a match that never ends goes on after the wait (shortened by a setting); a version that does not start is undone and the site answers again; the connection cut in the middle: the update is finished all the same, and the next one works; `back`; after 5 updates 3 versions are there.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** until all hold.
- [ ] **Step 4: Commit**: `feat: npm run deploy`

---

### Task 7: A copy every night

**Files:** Modify `deploy/setup.sh`, `deploy/on-server.sh`, `scripts/deploy.ts`. Test the practice server.

- `dolanan-copy.timer` each night at 03:30 server time: `pg_dump` of `site`, packed, to `/srv/dolanan/copies/<date>.dump`, mode 600, under another name until it is whole; the last 7 stay. It fails loudly in `status` when the last one is older than 26 hours.
- `npm run deploy -- copy`: one now, and brings it to `copies/` on the laptop (ignored by git). `-- restore <file>`: asks first, makes a copy of what is there, then puts it back.

- [ ] **Step 1: Write the check**: matches stored, copied, deleted, restored: the same rows; 9 nights leave 7 files; a full disk leaves the last good copy as it is.
- [ ] **Step 2: Run it.** Expected: FAIL. **Step 3: Implement** until it holds.
- [ ] **Step 4: Commit**: `feat: nightly copies of the site's matches`

---

### Task 8: A look from outside

**Files:** Create `scripts/site-check.ts`. Modify `scripts/deploy.ts` (it runs after each deploy).

`npm run site:check [name]` says of each whether it holds: 22, 80 and 443 answer, and 5432, 5180, 5181, 2019, 2375 and 2376 do not; HTTP leads to HTTPS; the certificate is good for 14 days more; the part 2 list of private paths is 404; `/kept` says what the server really does; without a pass there is no room while it is closed; a made-up address in a header changes nothing; root and passwords are refused by SSH.

- [ ] **Step 1: Write it, and run it** against the practice server with one thing at a time made wrong on purpose (a port opened, SSH passwords on, the header trusted): it finds each. Then with all as it should be: all hold.
- [ ] **Step 2: Commit**: `feat: npm run site:check`

---

### Task 9: The rehearsal

- [ ] **Step 1: Everything at once**: the whole suite, the type check, the database tests, as in part 2.
- [ ] **Step 2: From nothing to a running site** on a fresh practice server, by the commands of the README only, noting how long each step takes. Then `scripts/site-trial.ts` in every game against it, an update during a match, `back`, a copy and its restoring, a restart of the whole server.
- [ ] **Step 3: 200 games** by `scripts/site-load.ts` against the practice server held to 2 cores and 2 GB: 99% of messages within 20 ms, nothing killed for memory.
- [ ] **Step 4: Home**: as in part 2, Task 9.
- [ ] **Step 5: README**: "Your own public server", so that anyone with the code can follow it. The spec: what changed (Caddy on the host's network, the ports, no delay test).
- [ ] **Step 6: Commit**, then **whole-branch review** (from the end of part 2), and fix what it finds. Remove the practice server and its images.
- [ ] **Step 7: Hand over and STOP.** The user rents the server (Debian 13 or Ubuntu 24.04, 2 cores, 2 GB, 40 GB, their public SSH key given when ordering) and makes a second name, `try.play.example.com`, lead to it (in Cloudflare: A record, "DNS only").

---

### Task 10: The real server (with the user, each step on their word)

- [ ] **Step 1:** `setup`, the first `deploy`, `site:check`, all under the second name, closed.
- [ ] **Step 2:** The user plays there with their own phone, by its own mobile data too.
- [ ] **Step 3:** On their word `play.example.com` leads to the server; they change it in Cloudflare. The private site on the laptop is stopped. The tunnel itself is the user's, and stays as it is.
- [ ] **Step 4:** The user opens it: `npm run deploy -- open`. The day after: `status`, the hourly lines, the first copy.

---

### Task 11: The end of "Play online" (once the site has run well, on the user's word)

**Files:** Delete `server/online.ts`, `server/door.ts`, `server/tunnel.ts` and their tests. Modify `server/plugin.ts`, `server/relay.ts`, `server/join-page.ts`, `src/shared/protocol.ts`, `src/core/ui.ts`, `src/core/words.ts`, `src/host/main.ts`, `README.md`, tests.

- [ ] **Step 1:** Out go: the button and its words, `online` in the protocol, `goOnline` in the relay, `ONLINE_URL`. The lobby at home says instead where to play with friends elsewhere: the site's address. `fromHome`, other screens on the same network and everything else of home stay.
- [ ] **Step 2:** The present tests of home, other than those of what is gone, pass unchanged; local play and split screen as in Task 9.
- [ ] **Step 3: Commit**: `feat: playing online is the public site`
