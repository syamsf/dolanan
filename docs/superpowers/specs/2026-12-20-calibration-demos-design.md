# Calibration swing demos — short design

Date: 2026-12-20. Branch: `calibration`. Extends `2026-12-20-calibration-mode-design.md`.

## Intent

In the first badminton calibration run, every underhand swing came in with the phone's top level
(tip −2…+10°), the same as a waist swing. The one-line instruction ("UNDERHAND · HARD") does not
show which motion is meant. Each calibration step gets a short looping animation of the swing, for
tennis and badminton, so the player copies a clear motion and the data means what the step says.

## Approaches

1. **A drawn figure in the panel (chosen).** One shared 2D animation, drawn in our own simple
   style. Every game reuses it, and it needs no 3D work.
2. **The 3D player on the court demonstrates the swing.** It matches the game's look, but every
   game's scene would need its own swing animations, and hard versus soft is hard to read.
   Rejected.
3. **Clips or GIFs taken from the web.** Rejected: licensing, mixed styles, and nothing to reuse.

The user allowed using samples from the web. Real technique is used as a *reference* for the
poses, and the art itself is original.

## Design

### Demo descriptor

- Each calibration step carries `demo: CalDemo`:
  - `motion` is one of:
    - `overhead`: racket over the head;
    - `sidearm`: a flat swing at the waist;
    - `underhand`: a low scoop up from below the waist;
    - `toss-serve`: the tennis toss and overhead serve;
    - `chop`: high to low, for the slice;
    - `brush`: low to high, for topspin;
  - `side`: `fore` | `back`;
  - `pace`: `hard` | `soft` | `normal`;
  - `aim?`: `left` | `middle` | `right`.
- Games only label their steps. The drawing lives in core and is game-neutral.

### Step labels

| Step | motion | side | pace | aim |
|---|---|---|---|---|
| badminton serve-short | underhand | fore | soft | – |
| badminton serve-long | underhand | fore | hard | – |
| badminton overhead-hard | overhead | fore | hard | – |
| badminton overhead-soft | overhead | fore | soft | – |
| badminton waist | sidearm | fore | normal | – |
| badminton underhand-hard | underhand | fore | hard | – |
| badminton underhand-soft | underhand | fore | soft | – |
| badminton aim-left / aim-middle / aim-right | sidearm | fore | hard | left / middle / right |
| tennis forehand | sidearm | fore | normal | – |
| tennis backhand | sidearm | back | normal | – |
| tennis lob | underhand | fore | normal | – |
| tennis slice | chop | fore | normal | – |
| tennis topspin | brush | fore | normal | – |
| tennis serve | toss-serve | fore | normal | – |
| tennis aim-left / aim-middle / aim-right | sidearm | fore | hard | left / middle / right |

### The figure and its loop

- The figure is seen from behind, as the player stands facing the TV, and holds the racket in the
  right hand.
- The loop is: wind-up, then the swing with a fading trail of the racket head's path, then a pause.
- **Hard** swings play fast, with speed lines at contact. **Soft** swings play slow and smooth.
  **Normal** swings play in between.
- The contact point is marked with a dot at its height: above the head, at the waist, or below the
  waist.
- The backhand swings across from the left side of the body.

### Aim steps

Aim steps add a small top view of the court. It shows the player and an arrow to the left, middle
or right target.

### In the panel

- The demo sits beside the instruction text. It changes when the step changes and keeps playing
  while the player swings.
- It is hidden on the summary screen.
- Under `prefers-reduced-motion` it shows the still contact pose instead.
- The instruction text adds "(mirror it if you're left-handed)" under the demo.

### Tests

- Every step of both games has a demo.
- A pure pose function returns finite joint angles for every motion and pace over t ∈ [0, 1].
- The racket head is above the head at contact for `overhead` and `toss-serve`, between hip and
  shoulder for `sidearm`, and below the hip for `underhand`.
- The aim arrow points the right way.
- The visual check is done by the user, since no browser is available here.

## Non-goals

- 3D player animation.
- Left-handed mirroring.
- Sound.
- Any change to the reads, thresholds or the protocol.

## Left to the builder

- The exact drawing: SVG or canvas, proportions, colours within the current panel style.
- The keyframes, timing values and file layout inside `src/core`.
