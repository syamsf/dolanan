/**
 * Small moving pictures of how to hold the phone and what to do with it. The laptop draws them as they are made here; the
 * phone app plays the same ones from android/app/src/main/res/raw/guide.json (npm run guide). Original line art.
 *
 * The figure is 1 tall and stands at the origin, facing -z, where the screen is; x is to its right and y is up.
 */

import {
  GUIDE_SIZE, PAINT, type Prim, type Clip, type V, add, dot, unit, cross, clamp, smooth, during, Pen, type Held, PHONE, axes, phone, racket, SHOULDER, inReach, arm, body, fist, buzz, through, type Move, heldIn, grasp, fromSide, holding, held, topEnd, arrow, flame, trail,
} from './pen.ts';
import { TWELVE_CLIPS } from './twelve.ts';

export { GUIDE_SIZE, KIND, PAINT } from './pen.ts';
export type { Clip, Prim } from './pen.ts';

/** One picture and what it says. */
export interface GuideStep { clip: ClipId; text: string }

export type ClipId = 'still' | 'grip' | 'sides' | 'forehand' | 'overhead' | 'bowl' | 'bow' | 'sword' | 'saw' | 'pump'
  | 'magnifier' | 'tea' | 'matches' | 'flame' | 'cuffs' | 'coin' | 'card' | 'glove' | 'remedy' | keyof typeof TWELVE_CLIPS;

const READY = { hand: [0.2, 0.64, -0.2], up: [0.15, 0.75, -0.65], face: [0, -0.65, -0.75] } as const satisfies Held;
const HIT_AT = 0.5;
const MOVES = {
  // Back on the right, level through the ball with the racket out to the side, and up over the left shoulder.
  forehand: [
    [0, READY], [0.12, READY],
    [0.36, { hand: [0.36, 0.72, 0.12], up: [0.75, 0.45, 0.5], face: [0.6, 0.1, -0.8] }],
    [HIT_AT, { hand: [0.35, 0.66, -0.17], up: [0.9, 0.08, -0.35], face: [0.3, 0, -0.95] }],
    [0.62, { hand: [-0.06, 0.86, -0.24], up: [-0.6, 0.65, -0.35], face: [-0.7, 0, -0.5] }],
    [0.78, { hand: [-0.08, 0.88, -0.2], up: [-0.7, 0.65, 0.05], face: [-0.5, 0, -0.8] }],
    [1, READY],
  ],
  // Down behind the back, up to the ball high overhead, and through to the left.
  overhead: [
    [0, READY], [0.12, READY],
    [0.36, { hand: [0.27, 0.96, 0.12], up: [0.05, -0.3, 0.9], face: [0, 0.9, 0.3] }],
    [HIT_AT, { hand: [0.19, 1.12, -0.09], up: [0.08, 0.95, -0.25], face: [0, -0.25, -0.95] }],
    [0.62, { hand: [0.02, 0.76, -0.3], up: [-0.35, -0.35, -0.85], face: [0, -0.9, 0.4] }],
    [0.78, { hand: [-0.04, 0.6, -0.22], up: [-0.6, -0.65, -0.4], face: [0, -0.5, 0.8] }],
    [1, READY],
  ],
  sword: [
    [0, { hand: [0.12, 0.7, -0.25], up: [-0.05, 0.4, -0.9], face: [0, 0.9, 0.4] }],
    [0.3, { hand: [0.12, 0.7, -0.25], up: [-0.05, 0.4, -0.9], face: [0, 0.9, 0.4] }],
    [0.46, { hand: [0.27, 0.98, 0.02], up: [0.45, 0.85, 0.25], face: [0, 0.3, 0.9] }],
    [0.56, { hand: [0.12, 0.74, -0.27], up: [0.05, 0.25, -0.95], face: [0, 0.9, 0.3] }],
    [0.64, { hand: [-0.08, 0.58, -0.2], up: [-0.75, -0.35, -0.5], face: [0, 0.8, -0.5] }],
    [0.8, { hand: [-0.08, 0.57, -0.19], up: [-0.8, -0.35, -0.45], face: [0, 0.8, -0.5] }],
    [1, { hand: [0.12, 0.7, -0.25], up: [-0.05, 0.4, -0.9], face: [0, 0.9, 0.4] }],
  ],
} satisfies Record<string, Move>;

/** A swing at a ball that comes in and goes back, with the racket drawn on the phone. */
function hitting(move: Move, scale: number): (t: number) => Prim[] {
  const struck = heldIn(move, HIT_AT);
  const meet = add(struck.hand, axes(struck).up, 0.55);
  return (t) => {
    const pen = new Pen(24, scale, [92, 152]);
    const h = heldIn(move, t);
    body(pen);
    arm(pen, 'left', [-0.24, 0.6, -0.18]);
    // Where the racket's head has been.
    const trail = Array.from({ length: 9 }, (_, i) => clamp(t - i * 0.012, 0.36, 0.7));
    trail.slice(1).forEach((s, i) => {
      const [a, b] = [heldIn(move, trail[i]!), heldIn(move, s)].map((q) => add(q.hand, axes(q).up, 0.62));
      pen.line(PAINT.hit, 4, [a!, b!], during(t, 0.38, 0.72, 0.03) * 0.6 * (1 - i / 8));
    });
    arm(pen, 'right', h.hand);
    racket(pen, h);
    phone(pen, h);
    fist(pen, h.hand);
    const u = (t - HIT_AT) / 0.22;
    pen.dot(PAINT.hit, add(meet, [0.35 * u * (u > 0 ? -0.6 : 0.3), 0.3 * Math.abs(u), -1.1 * Math.abs(u)]), 0.035, during(t, 0.29, 0.71));
    return pen.prims;
  };
}

/**
 * As the player sees it: the phone upright in front of the big screen. At first they look at its screen, as always; then it is turned
 * over, so that the camera looks at them and its screen at the big one, and kept still until it buzzes.
 */
function still(t: number): Prim[] {
  const pen = new Pen(0, 178, [108, 134]);
  const over = smooth((t - 0.16) / 0.2) * smooth((1 - t) / 0.1);
  const r = Math.PI * over;
  const big = (by: number): V[] => [[-0.42 + by, 0.17 + by, 0], [0.42 - by, 0.17 + by, 0], [0.42 - by, 0.72 - by, 0], [-0.42 + by, 0.72 - by, 0]];
  pen.line(PAINT.ink, 5, [[-0.14, 0.09, 0], [0.14, 0.09, 0]], 0.5);
  pen.line(PAINT.ink, 5, [[0, 0.09, 0], [0, 0.17, 0]], 0.5);
  pen.shape(PAINT.phone, big(0), 1, 3);
  pen.shape(PAINT.screen, big(0.03));
  // The court, so that it is known for the game.
  pen.shape(PAINT.shirt, [[-0.3, 0.24, 0], [0.3, 0.24, 0], [0.17, 0.52, 0], [-0.17, 0.52, 0]], 0.55, 2);
  pen.line(PAINT.ink, 3, [[-0.27, 0.42, 0], [0.27, 0.42, 0]], 0.7);
  const h: Held = { hand: [0, 0, 0], up: [0, 1, 0], face: [Math.sin(r), 0, Math.cos(r)] };
  grasp(pen, h, [0, 1, 0], [1, 0, 0], 1.45);
  buzz(pen, { ...h, hand: [0, 0.07, 0] }, during(t, 0.64, 0.88), t);
  return pen.prims;
}

/** The hand and the phone alone, large, with the racket it stands for. `turn`: how far it is turned over, degrees. */
function close(shown: number, turn: number, buzzing: number, t: number): Prim[] {
  const pen = new Pen(0, 178, [84, 128]);
  const r = ((turn + 14) * Math.PI) / 180;
  const up = unit([0.42, 1, 0]);
  const flat = cross(up, [0, 0, 1]);
  const h: Held = { hand: [0, 0, 0], up, face: [flat[0] * Math.sin(r), flat[1] * Math.sin(r), Math.cos(r)] };
  racket(pen, h, 0.85 * shown);
  grasp(pen, h, up, flat);
  buzz(pen, h, buzzing, t);
  return pen.prims;
}

/** The arm swings like a pendulum: the angle from straight down, forward of it above 0. */
function bowl(t: number): Prim[] {
  const pen = new Pen(-72, 118, [72, 150]);
  const deg = through([[0, { a: [28, 0, 0] }], [0.16, { a: [28, 0, 0] }], [0.42, { a: [-68, 0, 0] }], [0.56, { a: [0, 0, 0] }], [0.68, { a: [105, 0, 0] }], [0.82, { a: [112, 0, 0] }], [1, { a: [28, 0, 0] }]] as const, t).a[0];
  const r = (deg * Math.PI) / 180;
  const out: V = [0, -Math.cos(r), -Math.sin(r)];
  const h: Held = { hand: add(SHOULDER.right, out, 0.335), up: out, face: [0, Math.sin(r), -Math.cos(r)] };
  const u = clamp((t - 0.56) / 0.36);
  pen.line(PAINT.ink, 2, [[0.12, 0, -0.3], [0.12, 0, -1.2]], 0.3);
  arm(pen, 'left', [-0.24, 0.55, 0.02]);
  body(pen);
  pen.dot(PAINT.hit, [0.12, Math.max(0.055, 0.24 - 2.2 * u), -0.1 - 1.1 * u], 0.055, during(t, 0.55, 0.94, 0.02));
  arm(pen, 'right', h.hand);
  phone(pen, h);
  fist(pen, h.hand);
  return pen.prims;
}

/** The phone is the bow in the front hand; a finger draws the string down its screen and lets go. */
function bow(t: number): Prim[] {
  const pen = new Pen(-58, 112, [60, 150]);
  const pull = t < 0.62 ? smooth((t - 0.18) / 0.32) : 0;
  const front: V = inReach('left', [-0.03, 0.82, -0.36]);
  const h: Held = { hand: add(front, [0, -0.02, 0]), up: [0, 1, 0], face: [0, 0, 1] };
  const size = 1.35;
  const mid = add(h.hand, [0, 0.09, 0]);
  const limbs: V[] = Array.from({ length: 13 }, (_, i) => { const k = i / 6 - 1; return add(mid, [0, 0.4 * k, 0.16 * k * k]); });
  const nock = add(mid, [0, 0, 0.16 + 0.12 * pull]);
  // The target it all points at.
  for (const [ring, paint] of [[0.17, PAINT.ink], [0.12, PAINT.screen], [0.06, PAINT.hit]] as const) {
    pen.shape(paint, Array.from({ length: 20 }, (_, i): V => [mid[0] + ring * Math.sin((i * Math.PI) / 10), 0.86 + ring * Math.cos((i * Math.PI) / 10), -1.35]));
  }
  body(pen);
  pen.line(PAINT.ghost, 3, limbs, 0.8);
  pen.line(PAINT.ghost, 1.5, [limbs[0]!, nock, limbs[12]!], 0.8);
  const u = clamp((t - 0.62) / 0.12);
  const tail = t < 0.62 ? nock : add(nock, [0, 0, -0.86 * u]);
  pen.line(PAINT.hit, 3, [tail, add(tail, [0, 0, -0.34])], during(t, 0.1, 0.95));
  arm(pen, 'left', front);
  phone(pen, h, size);
  fist(pen, front);
  const finger = add(h.hand, [0.02, (0.2 - 0.17 * pull) * size, 0.03]);
  const hand = add(finger, [0.05, -0.04, 0.05]);
  arm(pen, 'right', inReach('right', hand));
  pen.line(PAINT.skin, 5, [inReach('right', hand), finger]);
  pen.dot(PAINT.hit, finger, 0.026, during(t, 0.12, 0.64));
  return pen.prims;
}

function sword(t: number): Prim[] {
  const pen = new Pen(32, 82, [118, 152]);
  const h = heldIn(MOVES.sword, t);
  const { up } = axes(h);
  body(pen);
  arm(pen, 'left', [-0.24, 0.58, -0.14]);
  const trail = Array.from({ length: 9 }, (_, i) => clamp(t - i * 0.01, 0.46, 0.7));
  trail.slice(1).forEach((s, i) => {
    const [a, b] = [heldIn(MOVES.sword, trail[i]!), heldIn(MOVES.sword, s)].map((q) => add(q.hand, axes(q).up, 0.72));
    pen.line(PAINT.hit, 4, [a!, b!], during(t, 0.47, 0.72, 0.03) * 0.6 * (1 - i / 8));
  });
  arm(pen, 'right', h.hand);
  pen.line(PAINT.ghost, 9, [add(h.hand, up, PHONE.long - PHONE.grip), add(h.hand, up, 0.78)], 0.8);
  phone(pen, h);
  fist(pen, h.hand);
  return pen.prims;
}

/** The phone is the handle of a saw: forward and back over a barrel, which it goes deeper into. */
function saw(t: number): Prim[] {
  const pen = new Pen(-72, 118, [66, 150]);
  const deep = 0.035 * smooth(t / 0.8) * smooth((1 - t) / 0.1);
  const h: Held = { hand: [0.12, 0.66 - deep, -0.2 + 0.09 * Math.cos(8 * Math.PI * t)], up: [0, -0.12, -1], face: [0, 1, -0.12] };
  const { up } = axes(h);
  const barrel: V = [0.12, 0.555, -0.62];
  // The table, and the barrel on it, seen from its end.
  pen.line(PAINT.ink, 4, [[0.12, 0.46, -0.42], [0.12, 0.46, -1.05]], 0.5);
  pen.line(PAINT.ink, 4, [[0.12, 0.46, -0.95], [0.12, 0, -0.95]], 0.5);
  pen.line(PAINT.ink, 6, [add(barrel, [0, -0.06, -0.06]), add(barrel, [0, -0.06, 0.06])], 0.5);
  pen.dot(PAINT.ink, barrel, 0.055);
  pen.dot(PAINT.screen, barrel, 0.032);
  arm(pen, 'left', [-0.2, 0.6, -0.2]);
  body(pen);
  // Its blade, with teeth below.
  const from = add(h.hand, up, PHONE.long - PHONE.grip);
  const teeth: V[] = Array.from({ length: 17 }, (_, i) => add(add(from, up, 0.42 * (i / 16)), [0, i % 2 ? -0.055 : -0.03, 0]));
  pen.shape(PAINT.ghost, [from, add(from, up, 0.42), ...teeth.reverse()], 0.8, 2);
  // What falls from the cut.
  for (const k of [0, 1, 2]) {
    const u = (t * 4 + k / 3) % 1;
    pen.dot(PAINT.hit, add(barrel, [0, -0.02 - 0.3 * u * u, 0.03 + (0.04 + 0.03 * k) * u]), 0.012, during(u, 0.02, 0.98, 0.15) * during(t, 0.03, 0.9));
  }
  arm(pen, 'right', h.hand);
  phone(pen, h);
  fist(pen, h.hand);
  return pen.prims;
}

/** The phone is the grip under the barrel of the gun: back once, and forward again. The empty shell flies out when it is back. */
function pump(t: number): Prim[] {
  const pen = new Pen(-72, 118, [66, 150]);
  const back = smooth((t - 0.2) / 0.2) * smooth((0.72 - t) / 0.2);
  const h: Held = { hand: [0.06, 0.7, -0.32 + 0.17 * back], up: [0, 0, -1], face: [0, -1, 0] };
  const y = 0.755;
  arm(pen, 'left', [0, 0.72, -0.06]);
  body(pen);
  // The gun: its stock at the shoulder, the barrel to the front.
  pen.shape(PAINT.ghost, [[0.1, 0.82, 0.02], [0.1, 0.7, 0.02], [0.1, y - 0.03, -0.14], [0.1, y + 0.03, -0.14]], 0.8, 3);
  pen.line(PAINT.ghost, 8, [[0.1, y, -0.14], [0.1, y, -0.34]], 0.8);
  pen.line(PAINT.ghost, 5, [[0.1, y + 0.012, -0.34], [0.1, y + 0.012, -0.98]], 0.8);
  const u = clamp((t - 0.38) / 0.34);
  const shell: V = [0.1, y + 0.05 + 0.75 * u - 1.35 * u * u, -0.24 + 0.2 * u];
  const lean: V = [0, 0.035 * Math.cos(9 * u), -0.035 * Math.sin(9 * u) - 0.001];
  pen.line(PAINT.hit, 6, [add(shell, lean, -1), add(shell, lean)], during(t, 0.37, 0.72, 0.04));
  arm(pen, 'right', h.hand);
  phone(pen, h);
  fist(pen, h.hand);
  // The way it goes now.
  for (const [way, from, to] of [[1, 0.16, 0.42], [-1, 0.5, 0.76]] as const) {
    const mid: V = [0.1, 0.5, -0.36];
    pen.line(PAINT.hit, 4, [add(mid, [0, 0, -0.13 * way]), add(mid, [0, 0, 0.13 * way])], during(t, from, to));
    pen.line(PAINT.hit, 4, [add(mid, [0, 0.045, 0.08 * way]), add(mid, [0, 0, 0.13 * way]), add(mid, [0, -0.045, 0.08 * way])], during(t, from, to));
  }
  return pen.prims;
}

const LAP = { hand: [0.1, 0.62, -0.24], up: [0, 0.3, -0.95], face: [0, 0.95, 0.3] } as const satisfies Held;
const AT_TABLE = {
  // Up before the eyes, and kept there.
  magnifier: [
    [0, LAP], [0.1, LAP],
    [0.32, { hand: [0.06, 0.84, -0.27], up: [0, 1, -0.05], face: [0, 0.05, 1] }],
    [0.86, { hand: [0.06, 0.84, -0.27], up: [0, 1, -0.05], face: [0, 0.05, 1] }],
    [1, LAP],
  ],
  // Its top end is the rim of a glass, which comes to the mouth.
  tea: [
    [0, { hand: [0.1, 0.62, -0.26], up: [0, 1, -0.05], face: [0, 0.05, 1] }], [0.1, { hand: [0.1, 0.62, -0.26], up: [0, 1, -0.05], face: [0, 0.05, 1] }],
    [0.34, { hand: [0.05, 0.78, -0.3], up: [0, 0.62, 0.78], face: [0, 0.78, -0.62] }],
    [0.82, { hand: [0.05, 0.87, -0.32], up: [0, 0.1, 1], face: [0, 1, -0.1] }],
    [1, { hand: [0.1, 0.62, -0.26], up: [0, 1, -0.05], face: [0, 0.05, 1] }],
  ],
  // Seen from the front.
  matches: [
    [0, { hand: [-0.04, 0.55, -0.27], up: [-0.1, 0.9, -0.4], face: [0, 0.4, 0.9] }], [0.3, { hand: [-0.04, 0.55, -0.27], up: [-0.1, 0.9, -0.4], face: [0, 0.4, 0.9] }],
    [0.42, { hand: [0.33, 0.62, -0.2], up: [0.15, 0.9, -0.4], face: [0, 0.4, 0.9] }],
    [0.84, { hand: [0.33, 0.62, -0.2], up: [0.15, 0.9, -0.4], face: [0, 0.4, 0.9] }],
    [1, { hand: [-0.04, 0.55, -0.27], up: [-0.1, 0.9, -0.4], face: [0, 0.4, 0.9] }],
  ],
  flame: [
    [0, { hand: [0.12, 0.72, -0.28], up: [0, 0.5, -0.86], face: [0, 0.86, 0.5] }], [0.14, { hand: [0.12, 0.72, -0.28], up: [0, 0.5, -0.86], face: [0, 0.86, 0.5] }],
    [0.6, { hand: [0.12, 0.68, -0.28], up: [0, -0.3, -0.95], face: [0, 0.95, -0.3] }],
    [0.88, { hand: [0.12, 0.68, -0.28], up: [0, -0.3, -0.95], face: [0, 0.95, -0.3] }],
    [1, { hand: [0.12, 0.72, -0.28], up: [0, 0.5, -0.86], face: [0, 0.86, 0.5] }],
  ],
  cuffs: [
    [0, { hand: [0.12, 0.72, -0.24], up: [0, 0.85, -0.5], face: [0, 0.5, 0.85] }], [0.14, { hand: [0.12, 0.72, -0.24], up: [0, 0.85, -0.5], face: [0, 0.5, 0.85] }],
    [0.24, { hand: [0.12, 0.65, -0.28], up: [0, -0.1, -1], face: [0, 1, -0.1] }],
    [0.36, { hand: [0.12, 0.65, -0.28], up: [0, -0.1, -1], face: [0, 1, -0.1] }],
    [0.52, { hand: [0.12, 0.72, -0.24], up: [0, 0.85, -0.5], face: [0, 0.5, 0.85] }],
    [0.62, { hand: [0.12, 0.65, -0.28], up: [0, -0.1, -1], face: [0, 1, -0.1] }],
    [0.84, { hand: [0.12, 0.65, -0.28], up: [0, -0.1, -1], face: [0, 1, -0.1] }],
    [1, { hand: [0.12, 0.72, -0.24], up: [0, 0.85, -0.5], face: [0, 0.5, 0.85] }],
  ],
  coin: [
    [0, { hand: [0.12, 0.62, -0.26], up: [0, 0, -1], face: [0, 1, 0] }], [0.24, { hand: [0.12, 0.62, -0.26], up: [0, -0.12, -1], face: [0, 1, -0.12] }],
    [0.34, { hand: [0.12, 0.7, -0.25], up: [0, 0.85, -0.5], face: [0, 0.5, 0.85] }],
    [0.7, { hand: [0.12, 0.7, -0.25], up: [0, 0.8, -0.6], face: [0, 0.6, 0.8] }],
    [1, { hand: [0.12, 0.62, -0.26], up: [0, 0, -1], face: [0, 1, 0] }],
  ],
  glove: [
    [0, { hand: [0.12, 0.68, -0.1], up: [0, 0, -1], face: [0, 1, 0] }], [0.12, { hand: [0.12, 0.68, -0.1], up: [0, 0, -1], face: [0, 1, 0] }],
    [0.42, { hand: [0.1, 0.7, -0.33], up: [0, 0, -1], face: [0, 1, 0] }],
    [0.5, { hand: [0.1, 0.7, -0.33], up: [0, 0, -1], face: [0, 1, 0] }],
    [0.62, { hand: [0.12, 0.68, -0.08], up: [0, 0.05, -1], face: [0, 1, 0.05] }],
    [1, { hand: [0.12, 0.68, -0.1], up: [0, 0, -1], face: [0, 1, 0] }],
  ],
} satisfies Record<string, Move>;

/** The phone is a lens before the eyes: what it shows there is only for them. */
function magnifier(t: number): Prim[] {
  const pen = fromSide();
  const h = held(AT_TABLE.magnifier, t);
  const eye: V = [0.03, 0.95, -0.09];
  const seen = during(t, 0.34, 0.86, 0.08);
  for (const y of [-0.06, 0.06]) pen.line(PAINT.hit, 2, [eye, add(add(h.hand, axes(h).up, 0.07 + y), [0, 0, 0.02])], seen * 0.9);
  // The gun it is looked at in, on the table.
  pen.line(PAINT.ink, 4, [[0.12, 0.46, -0.42], [0.12, 0.46, -1.1]], 0.5);
  pen.line(PAINT.ink, 4, [[0.12, 0.46, -1], [0.12, 0, -1]], 0.5);
  pen.line(PAINT.ghost, 8, [[0.12, 0.52, -0.48], [0.12, 0.52, -1.04]], 0.8);
  holding(pen, h);
  pen.dot(PAINT.ink, eye, 0.014);
  buzz(pen, h, during(t, 0.66, 0.84), t);
  return pen.prims;
}

/** The phone is the glass: what is in it runs out as it is tipped. */
function tea(t: number): Prim[] {
  const pen = fromSide();
  const h = held(AT_TABLE.tea, t);
  const { up, face } = axes(h);
  const at = (u: number, f: number): V => add(add(h.hand, up, u), face, f);
  const full = 1 - smooth((t - 0.32) / 0.48) * smooth((1 - t) / 0.1);
  holding(pen, h);
  pen.line(PAINT.ghost, 3, [at(0.27, -0.1), at(-0.1, -0.075), at(-0.1, 0.075), at(0.27, 0.1)], 0.85);
  pen.line(PAINT.hit, 5, [at(-0.075, 0.055), at(-0.075 + 0.3 * full, 0.055 + 0.025 * full)], 0.9);
  pen.line(PAINT.hit, 5, [at(-0.075, -0.055), at(-0.075 + 0.3 * full, -0.055 - 0.025 * full)], 0.9);
  return pen.prims;
}

/** Seen from the front: one stroke to the side along the box, and it burns. */
function matches(t: number): Prim[] {
  const pen = new Pen(-166, 122, [112, 156]);
  const h = held(AT_TABLE.matches, t);
  body(pen);
  arm(pen, 'left', [-0.16, 0.68, -0.24]);
  pen.shape(PAINT.ghost, [[-0.15, 0.66, -0.27], [0.15, 0.68, -0.27], [0.15, 0.78, -0.27], [-0.15, 0.76, -0.27]], 1, 4);
  fist(pen, [-0.15, 0.7, -0.27]);
  arm(pen, 'right', h.hand);
  phone(pen, h);
  fist(pen, h.hand);
  trail(pen, AT_TABLE.matches, t, 0.31, 0.44);
  flame(pen, topEnd(h, 0.01), t, during(t, 0.39, 0.92, 0.04), 1.3);
  arrow(pen, [-0.1, 0.34, -0.4], [0.3, 0.34, -0.4], during(t, 0.24, 0.5));
  return pen.prims;
}

/** The flame at the phone's end goes down to the wick of a lamp, not fast. */
function lower(t: number): Prim[] {
  const pen = fromSide();
  const h = held(AT_TABLE.flame, t);
  const lamp: V = [0.12, 0.5, -0.56];
  pen.line(PAINT.ink, 4, [[0.12, 0.46, -0.36], [0.12, 0.46, -1]], 0.5);
  pen.line(PAINT.ink, 4, [[0.12, 0.46, -0.9], [0.12, 0, -0.9]], 0.5);
  pen.shape(PAINT.ghost, [add(lamp, [0, 0.03, 0.09]), add(lamp, [0, 0.03, -0.11]), add(lamp, [0, -0.03, -0.05]), add(lamp, [0, -0.03, 0.04])], 0.9, 3);
  flame(pen, add(lamp, [0, 0.035, -0.05]), t + 0.3, during(t, 0.7, 0.96), 1.5);
  holding(pen, h);
  flame(pen, topEnd(h, 0.01), t, during(t, 0.02, 0.9));
  arrow(pen, [0.12, 0.98, -0.62], [0.12, 0.76, -0.62], during(t, 0.14, 0.6));
  return pen.prims;
}

/** Down with a snap, twice: the first ring shuts, then the other. */
function cuffs(t: number): Prim[] {
  const pen = fromSide();
  const h = held(AT_TABLE.cuffs, t);
  const ring = (z: number, shut: number): V[] => Array.from({ length: 17 }, (_, i): V => {
    const a = 0.55 * (1 - shut) + (i / 16) * (2 * Math.PI - 0.9 * (1 - shut));
    return [0.12, 0.5 + 0.075 * Math.cos(a), z - 0.075 * Math.sin(a)];
  });
  const open = smooth((1 - t) / 0.1);
  pen.line(PAINT.ghost, 5, ring(-0.62, smooth((t - 0.21) / 0.03) * open), 0.9);
  pen.line(PAINT.ghost, 5, ring(-0.84, smooth((t - 0.59) / 0.03) * open), 0.9);
  pen.line(PAINT.ghost, 3, [[0.12, 0.5, -0.695], [0.12, 0.5, -0.765]], 0.9);
  holding(pen, h);
  trail(pen, AT_TABLE.cuffs, t, 0.15, 0.26);
  trail(pen, AT_TABLE.cuffs, t, 0.53, 0.64);
  arrow(pen, [0.12, 0.98, -0.72], [0.12, 0.72, -0.72], Math.max(during(t, 0.08, 0.34), during(t, 0.46, 0.74)));
  return pen.prims;
}

/** A flick of the wrist, and the coin flies up from the phone's end. */
function coin(t: number): Prim[] {
  const pen = fromSide();
  const h = held(AT_TABLE.coin, t);
  const u = clamp((t - 0.3) / 0.44);
  const from: V = [0.12, 0.72, -0.5];
  const at: V = t < 0.3 ? topEnd(h, -0.03) : add(from, [0, 1.75 * u * (1 - u) - 0.2 * u, -0.22 * u]);
  holding(pen, h);
  trail(pen, AT_TABLE.coin, t, 0.25, 0.36);
  const turn = Math.abs(Math.cos(t < 0.3 ? 1.35 : 1.35 + 22 * u));
  pen.shape(PAINT.hit, Array.from({ length: 16 }, (_, i): V => add(add(at, pen.right, 0.05 * Math.cos((i * Math.PI) / 8)), [0, 0.05 * turn * Math.sin((i * Math.PI) / 8) + (t < 0.3 ? 0.03 : 0), 0])), during(t, 0.03, 0.74), 2);
  arrow(pen, [0.12, 0.3, -0.56], [0.12, 0.54, -0.56], during(t, 0.2, 0.46));
  return pen.prims;
}

/** The hand and the phone alone: over, so that its back is up, and back again. */
function card(t: number): Prim[] {
  const pen = new Pen(0, 190, [100, 128]);
  const over = smooth((t - 0.14) / 0.24) * smooth((0.86 - t) / 0.24);
  const r = Math.PI * over;
  const up = unit([0.25, 1, 0]);
  const flat = cross(up, [0, 0, 1]);
  const h: Held = { hand: [0, 0, 0], up, face: [flat[0] * Math.sin(r), flat[1] * Math.sin(r), Math.cos(r)] };
  grasp(pen, h, up, flat, 1.35);
  // The way it turns, around its long side.
  const round = (way: number): V[] => Array.from({ length: 13 }, (_, i): V => {
    const a = (0.15 + 0.7 * (i / 12)) * Math.PI * way;
    return add(add([0, 0, 0], up, 0.44 + 0.035 * Math.sin(Math.abs(a))), flat, 0.16 * Math.cos(a) * way);
  });
  for (const [way, from, to] of [[1, 0.1, 0.4], [-1, 0.6, 0.88]] as const) {
    const at = round(way);
    const end = at[12]!;
    pen.line(PAINT.hit, 4, at, during(t, from, to));
    pen.line(PAINT.hit, 4, [add(add(end, flat, 0.05 * way), up, 0.035), end, add(add(end, flat, 0.055 * way), up, -0.03)], during(t, from, to));
  }
  return pen.prims;
}

/** Out to a thing on the other side of the table, and back with it. */
function glove(t: number): Prim[] {
  const pen = fromSide();
  const h = held(AT_TABLE.glove, t);
  const reach = topEnd(held(AT_TABLE.glove, 0.45), 0.1);
  const thing = t < 0.46 ? reach : topEnd(h, 0.1);
  pen.line(PAINT.ink, 4, [[0.12, 0.46, -0.4], [0.12, 0.46, -1.1]], 0.5);
  pen.line(PAINT.ink, 4, [[0.12, 0.46, -1], [0.12, 0, -1]], 0.5);
  const box = ([[-0.05, -0.05], [-0.05, 0.05], [0.05, 0.05], [0.05, -0.05]] as const).map(([y, z]) => add(thing, [0, y, z]));
  pen.shape(PAINT.hit, box, during(t, 0.02, 0.92, 0.06), 3);
  holding(pen, h);
  arrow(pen, [0.1, 0.9, -0.42], [0.1, 0.9, -0.7], during(t, 0.12, 0.44));
  arrow(pen, [0.1, 0.9, -0.7], [0.1, 0.9, -0.42], during(t, 0.46, 0.72));
  return pen.prims;
}

/** The phone is the bottle: up and down four times, and it foams. */
function remedy(t: number): Prim[] {
  const pen = fromSide();
  const going = during(t, 0.04, 0.76, 0.05);
  const h: Held = { hand: [0.1, 0.7 + 0.085 * going * Math.sin((t - 0.04) * (4 / 0.72) * 2 * Math.PI), -0.26], up: [0, 1, -0.12], face: [0, 0.12, 1] };
  const { up, face } = axes(h);
  const at = (u: number, f: number): V => add(add(h.hand, up, u), face, f);
  holding(pen, h);
  pen.line(PAINT.ghost, 3, [at(0.31, -0.035), at(0.25, -0.035), at(0.19, -0.085), at(-0.1, -0.085), at(-0.1, 0.085), at(0.19, 0.085), at(0.25, 0.035), at(0.31, 0.035)], 0.85);
  const foam = smooth((t - 0.1) / 0.6) * smooth((1 - t) / 0.1);
  for (const k of [0, 1, 2, 3]) {
    const u = (t * 3 + k / 4) % 1;
    pen.dot(PAINT.hit, at(0.31 + 0.16 * u, 0.05 * Math.sin(k * 2.3 + 3 * u) - 0.01), 0.016 + 0.008 * (k % 2), foam * during(u, 0, 1, 0.2));
  }
  arrow(pen, [0.1, 0.72, -0.56], [0.1, 0.9, -0.56], during(t, 0.04, 0.78));
  arrow(pen, [0.1, 0.68, -0.56], [0.1, 0.5, -0.56], during(t, 0.04, 0.78));
  return pen.prims;
}

export const CLIPS: Record<ClipId, Clip> = {
  still: { ms: 4400, best: 0.75, at: still },
  grip: { ms: 3000, best: 0.75, at: (t) => close(0.35 + 0.65 * during(t, 0.05, 0.98, 0.15), 0, during(t, 0.62, 0.88), t) },
  sides: { ms: 4200, best: 0.1, at: (t) => close(1, 180 * (smooth((t - 0.25) / 0.2) + smooth((t - 0.75) / 0.2)), 0, t) },
  forehand: { ms: 2600, best: HIT_AT, at: hitting(MOVES.forehand, 100) },
  overhead: { ms: 2600, best: HIT_AT, at: hitting(MOVES.overhead, 70) },
  bowl: { ms: 3000, best: 0.62, at: bowl },
  bow: { ms: 3600, best: 0.55, at: bow },
  sword: { ms: 3200, best: 0.1, at: sword },
  saw: { ms: 3200, best: 0.375, at: saw },
  pump: { ms: 2600, best: 0.44, at: pump },
  magnifier: { ms: 3400, best: 0.6, at: magnifier },
  tea: { ms: 3600, best: 0.55, at: tea },
  matches: { ms: 2800, best: 0.42, at: matches },
  flame: { ms: 3600, best: 0.5, at: lower },
  cuffs: { ms: 3200, best: 0.23, at: cuffs },
  coin: { ms: 2800, best: 0.42, at: coin },
  card: { ms: 3600, best: 0.27, at: card },
  glove: { ms: 2800, best: 0.38, at: glove },
  remedy: { ms: 3200, best: 0.4, at: remedy },
  ...TWELVE_CLIPS,
};

/** The ones the phone app shows, and how many pictures it gets of each; it fills in between them. */
export const PHONE_CLIPS = [
  'still', 'grip', 'forehand', 'saw', 'pump', 'magnifier', 'tea', 'matches', 'flame', 'cuffs', 'coin', 'card', 'glove', 'remedy',
  'mirror', 'cracker', 'driver', 'shaker', 'spare', 'oil', 'dice', 'bag', 'carbon', 'chili', 'doll', 'chalk', 'bell',
] as const satisfies readonly ClipId[];
const PER_SEC = 16;

/** The file for the phone app: for each clip its pictures, evenly over one round. */
export function guideFile(): string {
  const clips = PHONE_CLIPS.map((id) => {
    const { ms, best, at } = CLIPS[id];
    const n = Math.round((ms / 1000) * PER_SEC);
    return [id, { ms, best, frames: Array.from({ length: n }, (_, i) => at(i / n)) }] as const;
  });
  return `${JSON.stringify({ ...GUIDE_SIZE, clips: Object.fromEntries(clips) })}\n`;
}
