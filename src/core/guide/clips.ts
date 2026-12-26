/**
 * Small moving pictures of how to hold the phone and what to do with it. The laptop draws them as they are made here; the
 * phone app plays the same ones from android/app/src/main/res/raw/guide.json (npm run guide). Original line art.
 *
 * The figure is 1 tall and stands at the origin, facing -z, where the screen is; x is to its right and y is up.
 */

/** One picture and what it says. */
export interface GuideStep { clip: ClipId; text: string }

export type ClipId = 'still' | 'grip' | 'sides' | 'forehand' | 'overhead' | 'bowl' | 'bow' | 'sword';

export const GUIDE_SIZE = { w: 220, h: 170 } as const;
/** What the colour numbers stand for; whoever draws picks the colours. */
export const PAINT = { ink: 0, shirt: 1, skin: 2, phone: 3, screen: 4, ghost: 5, hit: 6, lens: 7 } as const;
/** What the kinds stand for: a line, a filled shape and a filled circle (x, y, r). */
export const KIND = { line: 0, shape: 1, dot: 2 } as const;
/** kind, colour, opacity, line width, then numbers for the kind. From picture to picture only the values change, never what is there. */
export type Prim = [kind: number, paint: number, alpha: number, width: number, ...at: number[]];
export interface Clip { /** how long it goes round, ms */ ms: number; /** the moment that says most, for a still picture */ best: number; at(t: number): Prim[] }

type V = readonly [number, number, number];
type Paint = (typeof PAINT)[keyof typeof PAINT];
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
const smooth = (u: number): number => { const c = clamp(u); return c * c * (3 - 2 * c); };
/** Up from 0 at `from` to 1, and down to 0 again at `to`, within `soft` of each. */
const during = (t: number, from: number, to: number, soft = 0.05): number => smooth((t - from) / soft) * smooth((to - t) / soft);

/** Collects the drawing of one picture, as seen from `turn` degrees around the figure (0: from behind it). */
class Pen {
  readonly prims: Prim[] = [];
  /** To the right in the picture. */
  readonly right: V;
  private readonly away: V;
  constructor(turn: number, private readonly scale: number, private readonly foot: readonly [number, number]) {
    const r = (turn * Math.PI) / 180;
    this.right = [Math.cos(r), 0, Math.sin(r)];
    this.away = [Math.sin(r), 0, -Math.cos(r)];
  }

  /** How much `n` faces the one who looks, 0 or less when turned away. */
  faces(n: V): number { return -dot(n, this.away); }

  private xy(p: V): [number, number] {
    const lift = p[1] + dot(p, this.away) * 0.18; // seen from a little above
    return [this.foot[0] + dot(p, this.right) * this.scale, this.foot[1] - lift * this.scale];
  }

  private put(kind: number, paint: Paint, alpha: number, width: number, at: number[]): void {
    this.prims.push([kind, paint, Math.round(clamp(alpha) * 100) / 100, width, ...at.map((v) => Math.round(v * 10) / 10)]);
  }
  line(paint: Paint, width: number, points: readonly V[], alpha = 1): void { this.put(KIND.line, paint, alpha, width, points.flatMap((p) => this.xy(p))); }
  shape(paint: Paint, points: readonly V[], alpha = 1, width = 0): void { this.put(KIND.shape, paint, alpha, width, points.flatMap((p) => this.xy(p))); }
  dot(paint: Paint, p: V, r: number, alpha = 1): void { this.put(KIND.dot, paint, alpha, 0, [...this.xy(p), r * this.scale]); }
}

/** A phone held at its lower end: `up` leads to its top edge, `face` is where the screen looks. */
interface Held { hand: V; up: V; face: V }
const PHONE = { long: 0.3, wide: 0.15, grip: 0.08 } as const;
/** `up` and `face` made square to each other, and what is to the side. */
function axes(h: Held): { up: V; face: V; side: V } {
  const up = unit(h.up);
  const face = unit(add(h.face, up, -dot(h.face, up)));
  return { up, face, side: cross(up, face) };
}

function phone(pen: Pen, h: Held, size = 1): void {
  const { up, face, side } = axes(h);
  const at = (u: number, s: number, f = 0): V => add(add(add(h.hand, up, (u * PHONE.long - PHONE.grip) * size), side, s * PHONE.wide * size), face, f * size);
  const plate = (f: number, by = 0): V[] => [at(by / 2, -0.5 + by, f), at(1 - by / 2, -0.5 + by, f), at(1 - by / 2, 0.5 - by, f), at(by / 2, 0.5 - by, f)];
  const seen = clamp(pen.faces(face) * 5);
  pen.shape(PAINT.phone, plate(-0.012), 1, 4);
  pen.shape(PAINT.phone, plate(0.012), 1, 4);
  pen.shape(PAINT.screen, plate(0.016, 0.1), seen);
  // The camera at the top of the back says which side and which end this is.
  pen.dot(PAINT.lens, at(0.86, -0.22, -0.016), 0.022 * size, clamp(-pen.faces(face) * 5));
  pen.dot(PAINT.lens, at(0.68, -0.22, -0.016), 0.022 * size, clamp(-pen.faces(face) * 5));
}

/** The racket that the phone is the handle of. */
function racket(pen: Pen, h: Held, alpha = 0.75): void {
  const { up, side } = axes(h);
  const mid = add(h.hand, up, 0.55);
  const ring: V[] = Array.from({ length: 21 }, (_, i) => add(add(mid, up, 0.17 * Math.cos((i * Math.PI) / 10)), side, 0.13 * Math.sin((i * Math.PI) / 10)));
  pen.line(PAINT.ghost, 3, [add(h.hand, up, PHONE.long - PHONE.grip), add(h.hand, up, 0.38)], alpha);
  pen.line(PAINT.ghost, 3, ring, alpha);
  for (const k of [-0.06, 0, 0.06]) {
    pen.line(PAINT.ghost, 1, [add(add(mid, side, k), up, -0.14), add(add(mid, side, k), up, 0.14)], alpha * 0.7);
    pen.line(PAINT.ghost, 1, [add(add(mid, up, k * 1.3), side, -0.11), add(add(mid, up, k * 1.3), side, 0.11)], alpha * 0.7);
  }
}

const SHOULDER = { left: [-0.12, 0.8, 0], right: [0.12, 0.8, 0] } as const satisfies Record<string, V>;
const ARM = { upper: 0.18, fore: 0.17 } as const;
/** `hand` no further from the shoulder than the arm is long. */
function inReach(side: keyof typeof SHOULDER, hand: V): V {
  const s = SHOULDER[side];
  const to = add(hand, s, -1);
  const d = Math.hypot(...to);
  const most = ARM.upper + ARM.fore - 0.005;
  return d <= most ? hand : add(s, to, most / d);
}
function arm(pen: Pen, side: keyof typeof SHOULDER, hand: V): void {
  const s = SHOULDER[side];
  const to = add(hand, s, -1);
  const d = clamp(Math.hypot(...to), 0.05, ARM.upper + ARM.fore - 0.004);
  const along = unit(to);
  const a = (ARM.upper ** 2 - ARM.fore ** 2 + d * d) / (2 * d);
  const hint: V = [side === 'right' ? 0.5 : -0.5, -1, 0.3];
  const out = unit(add(hint, along, -dot(hint, along)));
  const elbow = add(add(s, along, a), out, Math.sqrt(Math.max(0, ARM.upper ** 2 - a * a)));
  pen.line(PAINT.shirt, 9, [s, elbow]);
  pen.line(PAINT.skin, 7, [elbow, hand]);
}
function body(pen: Pen): void {
  pen.line(PAINT.ink, 2, [[-0.3, 0, 0], [0.3, 0, 0]], 0.3);
  for (const x of [-1, 1]) pen.line(PAINT.ink, 8, [[x * 0.05, 0.47, 0], [x * 0.08, 0.25, -0.02], [x * 0.1, 0.01, 0]]);
  pen.shape(PAINT.shirt, [SHOULDER.left, SHOULDER.right, [0.07, 0.48, 0], [-0.07, 0.48, 0]], 1, 9);
  pen.dot(PAINT.skin, [0, 0.94, 0], 0.085);
}
const fist = (pen: Pen, hand: V, r = 0.035): void => pen.dot(PAINT.skin, hand, r);

/** Two short waves on either side of the phone: it buzzes. */
function buzz(pen: Pen, h: Held, alpha: number, t: number): void {
  const { up } = axes(h);
  const across = unit(add(pen.right, up, -dot(pen.right, up)));
  const mid = add(h.hand, up, PHONE.long / 2 - PHONE.grip + 0.02 + 0.006 * Math.sin(t * 150));
  for (const s of [-1, 1]) for (const out of [0.13, 0.17]) {
    pen.line(PAINT.hit, 3, [-1, -0.5, 0, 0.5, 1].map((k) => add(add(mid, up, k * 0.06), across, s * (out - 0.03 * k * k))), alpha);
  }
}

/** A curve through the keys, each a time and what is there then. */
function through<K extends string>(keys: readonly (readonly [number, Record<K, V>])[], t: number): Record<K, V> {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1]![0]) i++;
  const [t0, a] = keys[i]!;
  const [t1, b] = keys[i + 1]!;
  const before = keys[Math.max(0, i - 1)]!;
  const after = keys[Math.min(keys.length - 1, i + 2)]!;
  const u = clamp((t - t0) / (t1 - t0));
  const span = t1 - t0;
  const out = {} as Record<K, V>;
  for (const k of Object.keys(a) as K[]) {
    out[k] = [0, 1, 2].map((c) => {
      const p = a[k][c]!;
      const q = b[k][c]!;
      // Flat where it rests, else the slope of the neighbours.
      const m0 = i === 0 || p === before[1][k][c] ? 0 : ((q - before[1][k][c]!) / (t1 - before[0])) * span;
      const m1 = i === keys.length - 2 || q === after[1][k][c] ? 0 : ((after[1][k][c]! - p) / (after[0] - t0)) * span;
      return (2 * u ** 3 - 3 * u * u + 1) * p + (u ** 3 - 2 * u * u + u) * m0 + (-2 * u ** 3 + 3 * u * u) * q + (u ** 3 - u * u) * m1;
    }) as unknown as V;
  }
  return out;
}

type Move = readonly (readonly [number, { hand: V; up: V; face: V }])[];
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

function heldIn(move: Move, t: number): Held {
  const k = through(move, t);
  return { ...k, hand: inReach('right', k.hand) };
}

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

const laptop = (pen: Pen, z: number): void => {
  const y = 0.5;
  pen.line(PAINT.ink, 4, [[-0.34, y - 0.02, z], [0.34, y - 0.02, z]], 0.5);
  pen.line(PAINT.ink, 4, [[0, y - 0.02, z], [0, 0, z]], 0.5);
  pen.shape(PAINT.phone, [[-0.22, y, z + 0.18], [0.22, y, z + 0.18], [0.22, y, z - 0.08], [-0.22, y, z - 0.08]], 1, 3);
  pen.shape(PAINT.phone, [[-0.22, y, z - 0.08], [0.22, y, z - 0.08], [0.22, y + 0.3, z - 0.14], [-0.22, y + 0.3, z - 0.14]], 1, 3);
  pen.shape(PAINT.screen, [[-0.19, y + 0.03, z - 0.08], [0.19, y + 0.03, z - 0.08], [0.19, y + 0.27, z - 0.13], [-0.19, y + 0.27, z - 0.13]], clamp(pen.faces([0, 0.2, 1]) * 5));
};

/** The phone upright and still, its screen towards the laptop, until it buzzes. */
function still(t: number): Prim[] {
  const pen = new Pen(-124, 118, [52, 146]);
  const settle = smooth(t / 0.22) * smooth((1 - t) / 0.06);
  const h: Held = { hand: inReach('right', [0.12, 0.6 + 0.16 * settle, -0.2 - 0.1 * settle]), up: [0, 0.25 + settle, -0.9 * (1 - settle)], face: [0, -0.9 * (1 - settle), -1] };
  laptop(pen, -1.12);
  body(pen);
  arm(pen, 'left', [-0.17, 0.48, -0.03]);
  for (const x of [-0.05, 0, 0.05]) {
    const from: V = [h.hand[0] + x, h.hand[1] + 0.08, h.hand[2] - 0.05];
    const to: V = [x * 3, 0.68, -1.15];
    for (let i = 0; i < 4; i++) {
      const k = (i / 4 + t * 1.5) % 1;
      const at = (u: number): V => add(from, add(to, from, -1), clamp(u));
      pen.line(PAINT.hit, 2, [at(k), at(k + 0.1)], 0.8 * during(t, 0.24, 0.92) * during(k, 0, 0.95, 0.15));
    }
  }
  arm(pen, 'right', h.hand);
  phone(pen, h, 1.15);
  fist(pen, h.hand);
  buzz(pen, { ...h, hand: add(h.hand, [0, 0.03, 0]) }, during(t, 0.66, 0.9), t);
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
  pen.line(PAINT.shirt, 26, [[-0.32, -0.26, 0], [-0.2, -0.17, 0]]);
  pen.line(PAINT.skin, 20, [[-0.18, -0.15, 0], [-0.02, -0.03, 0]]);
  phone(pen, h);
  // Fingers around the lower end.
  for (const k of [-0.05, -0.015, 0.02, 0.055]) pen.line(PAINT.skin, 6.5, [add(add([0, 0, 0.05], up, k), flat, -0.085), add(add([0, 0, 0.05], up, k + 0.004), flat, 0.075)]);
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

export const CLIPS: Record<ClipId, Clip> = {
  still: { ms: 3600, best: 0.75, at: still },
  grip: { ms: 3000, best: 0.75, at: (t) => close(0.35 + 0.65 * during(t, 0.05, 0.98, 0.15), 0, during(t, 0.62, 0.88), t) },
  sides: { ms: 4200, best: 0.1, at: (t) => close(1, 180 * (smooth((t - 0.25) / 0.2) + smooth((t - 0.75) / 0.2)), 0, t) },
  forehand: { ms: 2600, best: HIT_AT, at: hitting(MOVES.forehand, 100) },
  overhead: { ms: 2600, best: HIT_AT, at: hitting(MOVES.overhead, 70) },
  bowl: { ms: 3000, best: 0.62, at: bowl },
  bow: { ms: 3600, best: 0.55, at: bow },
  sword: { ms: 3200, best: 0.1, at: sword },
};

/** The ones the phone app shows, and how many pictures it gets of each; it fills in between them. */
export const PHONE_CLIPS = ['still', 'grip', 'forehand'] as const satisfies readonly ClipId[];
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
