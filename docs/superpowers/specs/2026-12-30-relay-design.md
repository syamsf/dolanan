# The relay: a UDP line through our server for whoever has no direct one

## Why

A phone on the laptop's Wi-Fi has a direct line (median 43 ms on 2026-12-29); every other phone, and a friend's screen whose home cannot be
reached, speaks by the server's WebSocket: TCP, where one lost packet holds up all behind it (115 ms and more, a friend's screen 300 ms late).
On 2026-12-30 the laptop changed Wi-Fi in a match and a phone with the newest app fell back to that way. The user asked for a relay as large
online games have, and made it the first thing to build (2026-12-30), before the measuring and warnings of `2026-12-30-steady-line-design.md`.

## Goals

1. Where no direct line comes up, the same WebRTC line goes through a relay on our server, by UDP, without anyone doing anything.
2. For friends' screens with no new app; for phones with app 1.24.
3. A phone on mobile data can have such a line too.
4. On the relayed way nobody learns anybody's address: both ends speak to our server only.
5. The label and the stored match say which way a phone had: `direct`, `relay` or the server.
6. Numbers before it is opened to everyone: how late a friend's screen and a phone's swing are by the relay, against the server's way.

## Not goals

- Play at home (`npm start`). Nothing changes.
- A relay in another city, or more than one.
- The server's WebSocket: it stays and does all it did. The relay is only ever a help, like the direct line.
- The steady-line design (own delay, keep-awake, causes): after this; its "part 4" is this document.

## What would make it a failure

- An open relay: strangers passing their own traffic through the user's server.
- The other things on ocilab1 (proxy, databases) disturbed, or their ports touched.
- A same-Wi-Fi direct line replaced by a slower relayed one.
- Anything that today works without the relay failing when the relay is down or its ports are shut.

## Ways considered

- **A. coturn (standard TURN) beside the game (chosen by the user 2026-12-30).** WebRTC falls back to it by itself; small change in pages and app.
- **B. Our own TURN in Node, like `server/stun.ts`.** A large protocol; a mistake makes an open relay. No.
- **C. The game server as the other end of every line.** One port and every leg measurable, but a rewrite of how messages pass, with
  encryption work on one shared core. Not now.

## How it works

```
phone (1.24) ──UDP──▶ coturn on the server ──UDP──▶ page of the match        (no direct line)
friend's screen ──UDP──▶ coturn ──UDP──▶ page of the match                   (homes cannot reach each other)
phone ◀──Wi-Fi──▶ page                                                      (direct line: as today, and preferred)
```

### The relay program

- `coturn/coturn`, a pinned version, as one more service in a new `deploy/relay.yaml`, added when `SITE_RELAY` is set (as `stun.yaml` is for `SITE_STUN`).
- Settings in `.env`: `SITE_RELAY=3479` (its UDP port), `SITE_RELAY_PORTS=49160-50159` (1000 ports: an end takes one as soon as it has a password, also when the direct line then wins).
  `SITE_RELAY_SECRET` is made on the server by `deploy/on-server.sh` when `secrets.env` has none, and added to that file (it belongs to the deploy user; `site.env` is written anew at every deploy). It is never printed.
- The addresses: public = what the first of `SITE_NAMES` resolves to (found by `deployPlan`, or set as `SITE_RELAY_IP`); private = the source address of the server's default route, found by `on-server.sh`. `site:check` asks the relay and says WRONG when its answer names another address.
- Host network (a published range of 1000 ports would start as many helper processes of Docker). It binds only those ports.
- Its settings: UDP only (`no-tcp`, `no-tls`, `no-tcp-relay`, no DTLS), `use-auth-secret` with `static-auth-secret`, `realm` = the site's name,
  `external-ip=<public>/<private>` (Oracle gives the machine a private address), `min-port`/`max-port`,
  `no-multicast-peers`, `denied-peer-ip=0.0.0.0-255.255.255.255` with `allowed-peer-ip=<public>` as the only exception (from relayed end to relayed end; an open site gives a password to anyone, who could else send through it to the whole internet), `no-cli`, log to stdout,
  `user-quota=64` (a name is one room for one half hour, see below), `total-quota=900`, `max-bps=150000`, `bps-capacity=4000000`. Memory limit 128 MB, half a core.
- `server/stun.ts` and port 3478 stay as they are.
- The firewall. `deploy` runs nothing as root, and on a server with other things on it (ocilab1) it must stay so. Whether the machine's own iptables stops these ports is found in step 0. If it does: `npm run deploy -- relay-rules` prints the two commands (allow, and keep over a restart) for the user to run or to allow once; nothing does it unasked. On a server of our own, `setup` adds them to ufw. At Oracle the user opens the same ports in the security list.

### Passwords

- TURN REST: name `<expiry in s>:<room>`, password `base64(HMAC-SHA1(secret, name))`, good for 2 hours. New `server/relayPass.ts` (pure, tested against a known value).
- The server tells it in a new message `{ type: 'relay', ip, port, user, pass }`, only to members of a room: to the page of a match and to a friend's screen when they join,
  and to a phone whose app says 1.24 or newer (`device.app` of its `join`; the comparison of versions moves from `directLines.ts` to `src/shared`); again every 30 minutes. Older pages and apps drop a message they do not know. `ip`: the public address (`SITE_RELAY_IP`, found by `deploy`), so that both ends know which address is the relay's.
- A page or app uses the newest it has when it opens a line. Without any: as today.

### The pages

- `src/host/rtc.ts` `connection()`: beside the helper, `{ urls: 'turn:<ip>:<port>?transport=udp', username, credential }`. No forced policy: host and reflexive pairs keep their priority, the relay is the fallback.
- All three kinds of line get it: page ↔ phone (`directLines.ts`), friend's screen ↔ its phones (`phonePipes.ts`), page ↔ friend's screen (`screenLines.ts`, `friendLine.ts`).
- `homeOnly` (page) also lets through a candidate `typ relay` at the relay's own address; `raddr`/`rport` are cut from every relay candidate in both directions (they hold the sender's own address).
- Page ↔ friend's screen keeps what it has (they tell each other their addresses when the switch "direct line to friends" is on); the relay is added as a last pair. With that switch off there is no line, as today.
- The page's own offers to phones (today sent as the browser made them) lose `raddr`/`rport` too, for every app.
- `Rtc` gains `kind(): 'direct' | 'relay' | null` from the chosen pair (`getStats`), asked once a second.
- `isQuick` (main.ts) already keeps one-way messages on the server when a line is more than 30 ms slower than it: that holds for a relayed line too.

### The app, 1.24

- `RtcDirect`: the relay as ICE server when the server gave one; mobile data no longer ignored (`networkIgnoreMask` without `CELLULAR`).
- `withoutStrangers`/`homeOnly` (Direct.kt): as on the page: relay candidates at the relay's address pass, `raddr`/`rport` cut; all else as now.
- Protocol: the phone's welcome gains the optional `relay`; fixtures in `protocol-fixtures` for both.
- Older apps (1.20 to 1.23) are never sent it and behave as today.

### What is shown and stored

- Label: `43 ms direct` as now; `95 ms relay` for a relayed line; nothing for the server.
- `match_players.line`: `direct`, `relay`, `server` (looked at once a second in a match, the most frequent one; keyboard: null). In `WORDS` of `server/siteStore.ts`. One line in `npm run report`: matches and median delay by `line`.

## Step 0: try it on the real server before anything is built

Needs the user: UDP 3479 and 49160-50159 opened at Oracle.

1. coturn started by hand on ocilab1 with the settings above and a secret for the trial; stopped again afterwards.
2. `scripts/relay-check.ts` (after `friend-check.ts`): two hidden Chromes on the laptop, each forced to the relay, open a line through it. It says:
   whether the ports arrive at all (or the machine's own firewall stops them); whether relay-to-relay works on Oracle (both ends reach the machine's public address from itself: the one thing in doubt);
   round trip by the relay against the WebSocket, 200 messages each, also with 2% loss made on the laptop.
3. An address that is not allowed (`10.0.0.1`, the proxy's port) is refused; a wrong or old password is refused.
4. **Report to the user and STOP.** If relay-to-relay fails: the design changes (one end's outside address would have to cross) and comes back to them.
   If the relay is not faster than the WebSocket under loss, they decide whether to go on.

## Order

1. Step 0.
2. Server: passwords, settings, `deploy/relay.yaml`, firewall, `site:check` asks the relay, rehearsed with `npm run practice`.
3. Pages: friends' screens by the relay. Live use without any app; `friend-check` with direct lines blocked.
4. App 1.24 and the phones' lines; tried in the emulator on another network than the page.
5. Label, stored `line`, report.
6. Deploy, tag v1.24, push: each on the user's word. Then a real match with a phone on mobile data.

## Limits

- 900 ends with a password at once; a room 64 in a half hour. Beyond: no relay for that line, the server's way as today.
- coturn under the heaviest thing we send (a sword at 100 a second from 4 phones, moments to 3 screens) in 20 rooms: under 30% of the core, measured in practice.

## Tests

- `relayPass`: known value, expiry; given only to members, never to an app below 1.24.
- SDP filters on page and app: relay at the relay's address passes without `raddr`; a relay elsewhere, reflexive and public host candidates do not (for phones).
- `deployPlan`: the new settings, wrong ones stopped; taking `SITE_RELAY` out removes service and rules.
- Old page with new server, new page with a server without relay: lines as today.
- `relay-check`, `friend-check`, `direct-check`, `site-trial` pass; whole suite and tsc.

## My calls (not asked)

- coturn on its own port 3479 with the host's network; our helper on 3478 untouched.
- 1000 ports, 2-hour passwords named by room, the quotas above.
- The firewall of the server is never changed by a deploy: commands are printed for the user.
- The secret lives in `secrets.env`; the addresses are found, and checked by `site:check`.
- Mobile data allowed for the app's line.
- Step 0 before any code, with a stop.

## After step 0 (2026-12-30)

- Relay-to-relay works on Oracle; one way about 31 ms, as by the WebSocket on a clean line. The gain under loss is not measured. The user, told both: "build it now".
- With one end by the relay and the other by its own outside address 35 of 200 were lost. So only relay-to-relay pairs may come about: the relay refuses all other peers, and phones are never told an outside address.
- A page's own offer to a phone loses its outside address (`typ srflx`) too: with a relay the browser learns it, which it did not before.
- The phone answers after 2 s with what it has: a relay that is down must not cost it the direct line (a page gives a line up after 8 s).
- coturn sets `max-bps` aside for each end out of `bps-capacity`: with the numbers above it was full after 26 ends. Now `user-quota=40`, `total-quota=300`, `bps-capacity=45000000`, held by `relay-check` with 240 ends of ten rooms.
- The one address over the list (`c=`, `m=`) is blanked for phones, both ways. Its log is `/dev/null` with `simple-log`.
- The relay is fetched and started by itself: when that fails the game still runs.
- `match_players.line` is stored; `no-dtls` is unknown to coturn 4.7.0 and left out.
