# Online first: a public site anyone can play on

Date: 2026-12-29. Status: approved by the user on 2026-12-29, Last Shell with a warning included. Branch `feat/online-first`, from `master` 6131f27
(brought up to date on 2026-12-29, with all of Last Shell stage 5).

Follows `2026-12-24-online-play-design.md`, whose friend's screens, playback, waiting ball and per-player timing stay as they are.

## Intent

The user: "i'm planning to make the online is becoming main feature, meanwhile the local is kinda side feature, because it's tricky
to turn off the wifi power saving, whitelist firewall."

Someone opens `play.example.com` on a computer or TV, scans the code with their Android phone, and plays. Nobody runs a server,
opens a firewall or changes a Wi-Fi setting. The user's laptop may be off.

## Decided by the user

- The game lives on a server that is always on, not on the laptop.
- Anyone who opens the site can start a game.
- It is one rented server (not Cloudflare Workers with Durable Objects, which was recommended).
- Matches are stored **without names or a lasting phone ID**.
- For now people download the Android app from the site themselves. Playing in the phone's browser is a possible later project.

Everything else here is a proposal of the builder's, marked *(my call)* where it could well have gone another way.

## Goals

1. From opening the site to playing: press Play, scan, join. The app is installed once.
2. It works with the firewall closed and Wi-Fi power saving on. In a ten-minute tennis match on a normal home connection at most 1 swing in
   100 is called "lag" *(my call)*.
3. A friend elsewhere joins by a link, as today, and sees their own side.
4. A stranger cannot enter, watch or disturb somebody else's game, and cannot make the server unusable for others with one computer.
5. A short loss of connection does not end a match.
6. `npm start` still gives play over one's own network, without the internet, with everything stored as today.

7. All six games are on the public site. Last Shell, which is about a shotgun, shows a short warning when it is picked (confirmed by the user).

## Non-goals

- Accounts, finding strangers to play with, chat, voice, leaderboards, player history.
- iPhones and playing in the phone's browser.
- A direct line between a phone and a screen on the same Wi-Fi. A good next step for speed; nothing here should prevent it.
- More than one server, or servers in several places.
- New sports, or changes to how a sport plays.

## It would be a failure if

- the user's own phone still needed the home network to join;
- swings that were in time were often called late;
- names, phone IDs or internet addresses of strangers were on the server's disk;
- playing at home over one's own network got worse.

## Approaches

| Approach | For | Against |
|---|---|---|
| Laptop, always online through the tunnel | Smallest change | Only while the laptop is on; only the user can start a game |
| Cloudflare Workers with Durable Objects (recommended) | No server to look after; rooms start near the players | New home for match data; tied to Cloudflare |
| **One rented server (chosen by the user)** | Today's Node server and Postgres nearly as they are; full control; can be moved | Upkeep; far players have more delay; one crash affects everyone |

## What people see

    play.example.com, on a computer or TV

      Dolanan                         Scan with your phone      [QR]
      [ Play ]               ->       Get the app               [QR or link]
                                      Playing with someone elsewhere?
                                      https://play.example.com/?room=ABCD&key=...   [Copy]

- The lobby shows the code at once. There is no "Play online" button and no waiting for a link.
- **Opened on a phone**, the site says that the game needs a computer or TV, and offers the app *(my call)*. The scanned
  `/join` page works on a phone as today, but its line about
  what is kept (now "on your friend's computer, with your name") says what is true for the public site.
- **On an iPhone**, `/join` says that the app is for Android only for now, and that two people can play with one keyboard.
- **No room left:** "Many people are playing right now. Try again in a few minutes."
- A small line, "What is kept", leads to a short page in English and Indonesian (see Data).

## How it works

### Two ways to run the same game

| | Public site | At home (`npm start`, `npm run dev`) |
|---|---|---|
| Who can make a room | Anyone, within limits | Anyone on the home network, as today |
| Phones join by | The site's address with the room's key | The laptop's network address, as today |
| Another screen | By the link | By the link in the lobby, on the same network |
| Stored | Matches without identity | As today |
| Calibration files, aims, motion recordings | Never sent, and refused | As today |

The public server is its own program with its own short list of what it answers, built from what `server/door.ts` does now. It is
**not** Vite's preview server. It shares `Relay`, `Live` and the store with the home server. The page asks the server which of the two it is.

### Rooms and keys

- A connection to `/ws` **without** a key may only make a room, or take back its own with its tab's secret, as now.
- The server makes a key for each room and sends it with `roomCreated`. A connection **with** a key is a guest of the room with that key
  and of no other. It can only be a phone or a screen. This is today's door, for many rooms in place of one.
- The host's page builds the QR code from the site's address, room and key, so the user's own phone comes by the internet too.
- The key ends with the room. Wrong keys are only refused.
- The links look as they do now (`/join?room=..&key=..`, `/?room=..&key=..`, `/ws?key=..`), so **app 1.7 and newer works unchanged**. This
  project needs no new app version.

### When the host's line drops

Today the page that runs the match does not reconnect, since its server is on the same computer. On the public site:

- The match stands still and the page says "Connection lost. Trying again...". It tries every second and takes its room back with its secret.
- The server keeps every public room for 60 s without its host, with its phones and screens. Friends see "Waiting for the host".
- Back in time, the match goes on from where it stood. Nobody is counted as having left.
- After 60 s the room has ended; the page offers a new game. Reloading the page still loses the match, as today, but not the room.

### Timing

Swings are judged at the moment they were made, by the phones' clocks, so an even delay does not make them wrong. (The clocks assume that a
message takes as long there as back; a lasting difference shifts every swing by half of it. Part 1 looks for that.) Delay hurts in two more ways:

1. A swing that is on its way longer than allowed is called lag. For players at the host's screen that is 0.15 s, growing to at most 0.3 only
   after slow swings have been seen.
2. The match does not wait for them, so a late hit makes the ball jump, and the rival loses that time.

On the public site, for players at the host's screen in tennis and badminton *(my call)*:

- **The allowance is 0.25 s from the first ball**, and up to 0.3 when their round trip or their slow swings ask for more. The formula for a friend's
  phone would give only 0.15 on a good line, and by our one measurement about 1 swing in 20 could then come too late. At most 1 in 100 is the goal that counts.
- **The match stands still** while a swing may be on its way **only when a person is on the other side**. Against the computer nobody loses time, so there
  the ball goes on, as at home today.
- How late they *see* the match stays the Screen setting, as they look at the page that runs it.

This is kept apart from "plays at another screen", which also changes how archery and bowling judge and marks a match as `online` in the report. Neither may
happen to somebody at the host's own screen. Archery, bowling and the sword duel keep their present rules there; the sword duel has its own watch for late news. At home
nothing changes.

**Part 1 ends with a stop.** The user plays all of this through the tunnel, with the stand-still on and off, against the computer and a person. The page counts late
swings and shows the share. If it does not feel right, or more than 1 in 100 are late, nothing further is built until the user has chosen
what to do. The first candidate is then the direct line between phone and screen, which is a project of its own.

**Wi-Fi power saving** cannot be switched off by a web page. It is measured: the round trip and the late swings during a match, with it on and off (one-way times by our clocks would hide a delay in one direction). If it
adds more than 30 ms to the round trip at the 95% mark, the page and server exchange a tiny message often enough to keep the card awake during a match, and it is measured again *(my call)*.

### Limits

Starting values, all settable without a new build *(my call)*:

| | Limit |
|---|---|
| Rooms on the server | 200 |
| Rooms per internet address | 5 (a home or school shares one) |
| Connections per internet address | 40 |
| In one room | 4 phones, 3 other screens, as today |
| Messages from a guest | 4 KB, 200 a second, as today |
| Messages from a host | As much as the busiest real match needs, measured, and half as much again |
| Room with nobody connected but its page, and no match for 30 min (its page says once a minute when one is on) | Ends; the page offers a new game |

IPv6 addresses count by their /64. Addresses are kept in memory only.

A test with 200 pretend rooms, 50 of them with a friend's screen, shows what size of server is needed. By the known sizes (1.7 KB, 30 times a second)
that is about 20 Mbit/s each way, and up to twice that if they all play Last Shell with four (3.1 KB).

Measured on 2026-12-29 on the user's laptop with `scripts/site-load.ts` (200 rooms, 400 phones with 20 messages a second each, 50 other screens): 43% of one processor core, 130 MB of
memory, 99% of a phone's messages at the page within 2 ms of the server's part of the way. One who sends as fast as it can, and comes back each time, changes nothing of that: it is cut off, shut
out for 10 s, and may make only 4 new connections a second. So the smallest rented server will do (1 or 2 slower cores, 2 GB with the database); the line is what to look at: about 40 Mbit/s each way
when all is full.

### Data

Kept for each match on the public site: sport, mode, level, scores, timing and shots, screen delay, frame rate, the phone's model and the
app's version, and how the level felt. Names are written as "Player 1" and so on; phone IDs and the Android version are left out.

- The page does not send them **and** the server removes them. Phone IDs still pass through the server's memory, so that a phone gets its place back.
- Learned aim is kept in the browser of the screen that runs the game, by phone, for phones at that screen.
- No motion recordings. No access logs with addresses; errors are logged without names or addresses.
- The phone's model is stored today only with the player, by phone ID. It gets a place of its own with the match.
- Last Shell matches are recorded since its stage 5: shots, things used, and how each run stands (`shells`, `shell_runs`). Those rows name nobody, only seats. They follow the same rules.
- At most 50,000 matches; the oldest go first *(my call)*. A visitor can store only what passes today's checks, one match at a time for each room.
- `npm run report` works on the server's data. Players there are one group, "everyone", by sport and level.
- The "What is kept" page says all this, and that the server passes on names and swings during a game.

The public database is a new one. The user's own stays on the laptop, and nothing is copied between them.

### The server

Any Linux server with Docker, 2 GB of memory to start with *(my call)*. Three parts in one compose file: the game, Postgres (reachable only from the
game), and Caddy, which gets and renews the HTTPS certificate.

- **Address:** `play.example.com` leads straight to the server, not through Cloudflare's proxy *(my call)*: from Indonesia the proxy goes by way of
  Singapore, a detour for a server in Jakarta. Files whose names change with each build are kept by browsers for a year, so a visitor downloads the game once. If downloads or
  attacks become a problem, Cloudflare can be put in front later.
- **Place:** Jakarta is assumed (measured from the user's laptop on 2026-12-29: best 18 ms, Singapore 30 ms). The user wants no delay test on the real server.
- **How the game gets there** *(my call)*: `npm run deploy` on the user's laptop builds the page, and sends it over SSH with the server's code, the signed app and the
  version. Nothing has to be pushed to the public repository, and GitHub holds no key to the server. The version before is kept, and one command goes back to it.
- **Updating** is that same command. The server takes no new rooms, tells open lobbies, waits for running matches at most 10 minutes, then restarts. Meanwhile the
  site says it will be back in a few minutes.
- **Watching:** a health address for the container, and a count of rooms, connections and refusals each hour in the log. A nightly copy of the database, kept for 7 days.
- Passwords are made on the server and are never in the repository, which is public.

**As built** (part 3, rehearsed on a virtual machine with 2 cores and 2 GB on 2026-12-29): Caddy runs on the server's own network, so that it sees visitors' addresses (IPv6 too) and the firewall holds
for it; it asks the game straight at an address inside, and neither the game nor the database has a port. The server's program is one built file; nothing is installed for it there. A deploy goes on when
the laptop is gone, and a version that does not come up is undone by itself. 200 games at once: 99% of a phone's messages at the page within 16 ms. A restart of the whole server: back in 14 s.

### Firewall and safety

| Where | What has to be open |
|---|---|
| Players' phones, computers and routers | Nothing. Every connection goes out from them, to port 443, as for any website |
| The user's laptop | Nothing for the public site, also in part 1: the tunnel goes out from it. The rule for 5173 is only for playing at home |
| The rented server | 443 (the game), 80 (leads to 443, and for the certificate), and 22 (SSH) for the user |

- The database has no port outside its own container network. Docker's published ports go past `ufw`, so none is published: only Caddy answers, on the server's own network. The provider's own
  firewall, where there is one, is set to the same three.
- SSH takes keys only, no passwords and no login as root. The server installs security updates by itself.
- The game runs as a user without rights over the server, with a limit on its memory, and starts again by itself.
- A check from outside, after setting up and part of the deploy, says which ports answer.

### At home

`npm start` and `npm run dev` go on as now, without "Play online". The tunnel (`server/tunnel.ts`, `server/online.ts`, `ONLINE_URL`) goes, but only once the
public site works. The README begins with the public site; playing over one's own network, the firewall and power saving move to a later part.

## Built in three parts, each playable

1. **Every phone by the internet.** The public server, rooms with keys, the host's reconnecting, timing. It runs on the laptop on port 5180, where the user's
   own tunnel already leads, so `play.example.com` can be played with a real phone before anything is rented. It is **not open to strangers yet**: only a page
   opened with the user's own secret can make a room, and nothing at all is stored.
2. **Ready for strangers.** Anyone can make a room. Limits, data without identity, the pages for phones, iPhones and "What is kept", the test with 200 rooms.
3. **The real server.** The compose file, updating, copies, the delay test, the README, and the end of the tunnel.

## What only the user can do

- Rent the server, and point `play.example.com` to it. Until then a second name is used for trying it out.
- Register the app and its developer with Google: $25 and an identity check. From January 2027 Google widens its check over some months to apps from every
  source, in every country. An unregistered app then only installs through Google's longer "advanced flow". This does not hold up parts 1 to 3.

## Tests

- A key opens its own room only; without a key nobody becomes a phone or a screen; a guest cannot make a room, save, or read.
- The public server answers "not found" to everything not on its list: `/package.json`, `/src/...`, `/docker/.env`, `/api/info`, paths with `..`.
- Every limit holds, and lets go again when rooms and connections end.
- The host's line cut for 5 s in a match of each sport: the match goes on with the same score and players. For 70 s: it has ended everywhere.
- What is written to the public database holds no name and no phone ID, also when a page sends them.
- In tennis and badminton a swing that arrives 0.24 s after it was made counts at the host's screen on the public site, from the first ball. Against a person the time to
  the next contact is as at home; against the computer the match never stands still.
- A match with everyone at the host's screen is not marked as `online`.
- At home: the present tests pass, apart from those of the removed tunnel.
- By hand: a match in each sport over the internet, firewall closed and power saving on, with a real phone; then with a real friend elsewhere.

## Left to the builder

- How the page learns which of the two servers it talks to, and how the code is divided.
- Texts and looks, in both languages, within the present style.
- Whether the server runs its TypeScript directly or from a build.

## To watch

Last Shell is finished and in `master`, and this branch stands on it. The user has not played its stage 5 yet; fixes from that will touch the host page, the session and the lobby too. This
branch takes in `master` before each part.
