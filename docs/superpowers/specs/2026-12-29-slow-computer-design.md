# A slow computer, and fps and ping

**Why.** On 2026-12-29 a sword match ran at 5 pictures a second and an archery match at 8, both hosted by one Windows browser that most likely drew
without its graphics card. Nothing told the players, and the game could not help: it never drew fewer pixels than 1920 x 1080 has.
Each step of a match is at most 0.05 s, so below 20 pictures a second the match itself runs in slow motion.

**What** (mockups approved 2026-12-29):

- Lobby: a word beside the filters and a card with what helps. `card`: the processor draws, by the name of the WebGL renderer. `match`: the last match
  of 10 s or more had under 25 pictures a second (a browser that saves power has 30). Each card opens by itself once: `card` at Start, `match` back in the lobby.
- Match: fps and everyone's ping in the corner of every game, on at first, a switch under More and in the lobby of another screen.
- A simpler picture when it is slow: pixels down to those of 960 x 540, then no shadows. Taken back after two steps that do not help. The players are told
  once it has helped, and only below 1920 x 1080.

**Not in it.** Nothing about the computer is sent or stored. Dropping shadows never changes a material: all shaders would be made anew in the middle of a match.

**Approaches.** Warn only: does nothing for weak cards. Lighter pictures only: without a card even a quarter of the pixels and no shadows gave 7 to 10 a second.
Both, as built.
