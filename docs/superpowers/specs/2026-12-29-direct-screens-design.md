# A direct line to a friend's screen

Asked for 2026-12-29. Follows `2026-12-29-direct-line-design.md` (phones on the same Wi-Fi).

**Why.** A friend at another screen saw the match 0.3 s late, the most there may be. The picture is held back by the latest 1 of 100 messages, and on the server's line one lost packet holds up all that follow.

**How.**

- The page of the match offers a WebRTC data channel to each other screen, through the relay (`{ type: 'direct', id, sdp }`), and the screen answers. Tries, waits and limits are those of the phones' lines (one class for both).
- Everything goes on by the server. Beside that, moments, events and clocks go directly: whichever copy is first counts. A moment is known by its time, and so are the events of one picture.
  When the line breaks there is no gap. While it lives the server gets a third of the moments, as a reserve.
- Each way has its own `got`, so a slow server does not hold back the direct line, nor the other way round.
- Two homes find each other by a small helper of our own (STUN: "from where do you see me?"), in the game's server, on UDP `SITE_STUN` (3478). No service of anybody else. No TURN: where two networks
  cannot reach each other the server's line does it, as now. Without `SITE_STUN` only screens on one network find each other.
- **Privacy.** The two computers learn each other's internet address. "What is kept" says so, and there is a switch, on at first, under More and in the friend's lobby; off at either side means none.
- The friend's fps label says `direct` while the line lives.

**Not in it.** Phones at the friend's screen: their swings go by the server. "Play online" at home, which has no helper.
