# A direct line between a phone and the screen

Approved in chat 2026-12-29.

**Why.** On the public site a swing goes from the phone to Singapore and back to a screen in the same room: about 115 ms, 1 in 20 over 210 ms. On the same Wi-Fi it need not.

**Goals.** Joining stays as it is. A phone on the same Wi-Fi as the screen of the match then also talks to it directly (WebRTC data channel). The server stays the way in and the
backup: nothing that works today may stop working when there is no direct line, or when it breaks in the middle of a rally.

**Not in it.** Friends elsewhere, and phones that joined at another screen: they go by the server. No STUN, no TURN, no service of anybody else. No direct line at home (`npm start`), where the laptop is the server.

**Checked first.** Chrome 159 connects from the public site to an address on the home network without asking (265 ms). Chrome plans a permission for it: whoever refuses stays on the server.

**How.**

- The page offers, the phone answers; both go through the relay as `{ type: 'direct', id, sdp }`, once each, with all addresses in them. The phone gives only its private IPv4
  addresses, and both sides throw away all others that they are given: else a stranger could learn where the other one is on the internet. The page's own address is hidden by the browser; the phone learns it from the first packet.
- One channel, unordered and without repeats: a repeat comes too late for a game.
- Every message of a phone that has (had) a direct line has a number `n`. What counts once (swing, throw, serveReady, loose, choose, ready...) goes both ways; the first copy counts.
  What streams (draw, blade) goes one way: directly as long as the page has said in the last 1.5 s that it hears the phone there, otherwise by the server. Of what says how something is until the
  next one (aim, arm, slide, draw, blade) an older one than the last of its kind is dropped.
- `hit` goes both ways too, with a number. `state` only by the server.
- The page pings directly every 400 ms, and by the server once a second as before. The ping that is shown is that of the direct line while it lives; the label then says `direct`.
- A line that fails or ends is offered again after 5, 15, 30 and 60 s, then no more until the phone joins again.
- App 1.20 and newer. Older apps are never offered a line.
- "What is kept" says that the phone's address at home goes to that screen, and is not kept.

**Size.** `io.github.webrtc-sdk:android-prefixed-stripped`, arm only: about 6 to 7 MB more.
