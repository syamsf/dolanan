import { Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, mix } from '../ease.ts';
import { BODY } from './bones.ts';
import { CHANNELS, STAND, type Channels, type Part } from './channels.ts';
import { trunkOf } from './mover.ts';
import { TIMES, type Style, type SwingKind } from './swingTrack.ts';

export type Triple = readonly [number, number, number];
const N = CHANNELS.length;
/** Where in a pose the racket's turn is, a quaternion, and how far up the racket the left hand holds it, m. */
export const TURN = N;
const UP = N + 4;
/** ... and how high the racket hand is. */
export const HIGH = CHANNELS.indexOf('ry');
/**
 * A pose with a racket, as a list of numbers: those of the body (channels.ts), then the racket's turn and the left hand's place on it.
 * `rx`, `ry`, `rz` are where the hand holds the racket. Like the turn they go with the chest.
 */
export type Pose = number[];

const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);

/** The part of `v` at right angles to the unit vector `n`, as a unit vector; `other` if there is none. */
function across(v: Vector3, n: Vector3, other: Vector3): Vector3 {
  const out = v.clone().addScaledVector(n, -v.dot(n));
  if (out.lengthSq() < 1e-8) out.copy(other).addScaledVector(n, -other.dot(n));
  return out.normalize();
}
/** The racket's turn with its head in the direction `along` and its strings facing `face`. */
export function gripTurn(along: Vector3, face: Vector3): Quaternion {
  const y = along.clone().normalize();
  const x = across(face, y, Math.abs(y.x) < 0.9 ? X : Z);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
}

export const channelsOf = (p: Pose): Channels => Object.fromEntries(CHANNELS.map((n, i) => [n, p[i]!])) as Channels;
export const turnOf = (p: Pose): Quaternion => new Quaternion(p[TURN], p[TURN + 1], p[TURN + 2], p[TURN + 3]).normalize();
export const upOf = (p: Pose): number => p[UP]!;
export const poseOf = (c: Channels, turn: Quaternion, up: number): Pose => [...CHANNELS.map((n) => c[n]), turn.x, turn.y, turn.z, turn.w, up];

/** What a hand at `at` in the person's space is for the chest of `c`, as the channels have it. */
export function onto(c: Channels, at: Vector3): Vector3 {
  const { chest, high } = trunkOf(c);
  return at.clone().sub(chest).applyQuaternion(high.clone().invert()).add(new Vector3(0, BODY.chest, 0));
}

/**
 * `hand`, `along`, `face` and `free` are as the person sees them, and not as their chest does: the racket hand, the way to the racket's head,
 * the way its strings face, and the left hand. `up`: the left hand is on the racket too, this far up, m.
 */
export function makePose(body: Part, hand: Triple, along: Triple, face: Triple, free: Triple | null, up?: number): Pose {
  const c: Channels = { ...STAND, ...ARMED, ...body };
  const back = trunkOf(c).high.invert();
  const r = onto(c, new Vector3(...hand));
  [c.rx, c.ry, c.rz] = [r.x, r.y, r.z];
  if (free) {
    const l = onto(c, new Vector3(...free));
    [c.lx, c.ly, c.lz] = [l.x, l.y, l.z];
  }
  c.hook = up === undefined ? 0 : 1;
  if (up !== undefined) c.lg = 0.92;
  return poseOf(c, back.multiply(gripTurn(new Vector3(...along), new Vector3(...face))), up ?? 0.12);
}
/** The right hand is closed round the racket. */
const ARMED: Part = { rg: 0.92, lg: 0.25, rex: 0.6, rey: -0.85, rez: 0.4, lex: -0.7, ley: -0.75, lez: 0.3 };

/** `b` written so that going there from `a` is the short way round. A racket has two sides that are the same. */
export function nearest(a: Quaternion, b: Quaternion): Quaternion {
  const other = new Quaternion(-b.z, b.w, b.x, -b.y);
  const [d, e] = [a.dot(b), a.dot(other)];
  const to = Math.abs(e) > Math.abs(d) ? other : b;
  return (to === b ? d : e) < 0 ? new Quaternion(-to.x, -to.y, -to.z, -to.w) : to;
}
const rawTurn = (p: Pose): Quaternion => new Quaternion(p[TURN], p[TURN + 1], p[TURN + 2], p[TURN + 3]);
/** Which side of the racket was taken where, for as long as one swing lasts: chosen anew in every picture, it would turn over when both are about as near. */
export type Sides = Map<string, Quaternion>;
/** The same for a whole pose. */
function shortWay(a: Pose, b: Pose, sides?: Sides, key = ''): Pose {
  const to = nearest(sides?.get(key) ?? rawTurn(a), rawTurn(b));
  sides?.set(key, to);
  const { x, y, z, w } = to;
  const out = [...b];
  [out[TURN], out[TURN + 1], out[TURN + 2], out[TURN + 3]] = [x, y, z, w];
  return out;
}
export function blend(a: Pose, b: Pose, k: number, sides?: Sides, key?: string): Pose {
  if (k <= 0) return [...a];
  const to = shortWay(a, b, sides, key);
  const out = a.map((v, i) => mix(v, to[i]!, k));
  const { x, y, z, w } = along(rawTurn(a).normalize(), rawTurn(to).normalize(), k);
  [out[TURN], out[TURN + 1], out[TURN + 2], out[TURN + 3]] = [x, y, z, w];
  return out;
}
/** `k` of the way from `a` to `b`, evenly, and also when that is not the short way round. */
function along(a: Quaternion, b: Quaternion, k: number): Quaternion {
  const angle = Math.acos(clamp(a.dot(b), -1, 1));
  const s = Math.sin(angle);
  const [p, q] = s < 1e-3 ? [1 - k, k] : [Math.sin((1 - k) * angle) / s, Math.sin(k * angle) / s];
  return new Quaternion(a.x * p + b.x * q, a.y * p + b.y * q, a.z * p + b.z * q, a.w * p + b.w * q).normalize();
}

interface Swing {
  /** The wind-up, the racket trailing behind the hand, and two of the follow-through; their times are TIMES. */
  keys: readonly [Pose, Pose, Pose, Pose];
  /** The hit: the body, which way the wrist breaks, where the strings face, the left hand or how far up the racket it is, and the way the elbow goes. */
  hit: { body: Part; bend: Triple; face: Triple; free: Triple | null; up?: number };
  /** The feet, right and left: to the right of the hips and behind them, m; and the way they point, rad. */
  feet: { R: readonly [number, number]; L: readonly [number, number]; yaw: number };
}

/** On the toes, ready to go either way. */
export const READY: Record<Style, Pose> = {
  tennis: makePose({ hy: -0.075, hbend: 0.1, cbend: 0.24, nbend: -0.08, rex: 0.7, rey: -0.9, rez: 0.3, lex: -0.8, ley: -0.8, lez: 0.3, focus: 0.35, smile: 0.2 }, [0.12, 1.02, -0.4], [-0.45, 0.62, -0.42], [-0.7, 0, 0.7], null, 0.25),
  badminton: makePose({ hy: -0.075, hyaw: 0.08, cyaw: 0.12, hbend: 0.1, cbend: 0.22, nbend: -0.08, focus: 0.35, smile: 0.2 }, [0.26, 1.12, -0.42], [-0.4, 0.85, -0.42], [-0.3, 0.2, -1], [-0.27, 1.16, -0.38]),
};
/** Before the serve of tennis: side on, with the ball and the racket together in front. */
const ADDRESS = makePose({ hyaw: -0.6, cyaw: -0.75, hy: -0.03, cbend: 0.12, focus: 0.3, smile: 0.2 }, [0.24, 1.02, -0.38], [-0.25, 0.3, -0.9], [-1, 0.2, 0], [-0.02, 1.1, -0.46]);

const EFFORT: Part = { focus: 0.8, open: 0.25, smile: 0, low: 0.3 };
const LOOSE: Part = { focus: 0.4, open: 0.1, smile: 0.2 };

const BOTH: Record<'under' | 'lowBack' | 'serve' | 'toss' | 'volley' | 'backVolley', Swing> = {
  under: {
    keys: [
      makePose({ hyaw: -0.35, cyaw: -0.7, hy: -0.13, hbend: 0.12, cbend: 0.25 }, [0.5, 0.92, 0.12], [0.3, -0.12, 0.95], [-0.2, 1, 0.1], [-0.36, 1.2, -0.34]),
      makePose({ hyaw: -0.1, cyaw: -0.4, hy: -0.22, hz: -0.08, hbend: 0.24, cbend: 0.42, ...EFFORT }, [0.44, 0.76, -0.12], [0.25, -0.7, 0.65], [0, 0.6, 0.8], [-0.46, 1.14, 0.02]),
      makePose({ hyaw: 0.05, cyaw: 0.14, hy: -0.18, hz: -0.08, hbend: 0.16, cbend: 0.28, ...LOOSE }, [0.22, 1.16, -0.64], [-0.05, 0.7, -0.7], [0, 0.7, 0.7], [-0.5, 1.14, 0.16]),
      makePose({ hyaw: 0.1, cyaw: 0.36, hy: -0.1, cbend: 0.1, ...LOOSE }, [0, 1.5, -0.46], [-0.3, 0.92, 0.2], [0, 0.2, -1], [-0.46, 1.04, 0.12]),
    ],
    hit: { body: { hyaw: 0, cyaw: -0.1, hy: -0.24, hz: -0.1, hbend: 0.26, cbend: 0.46, ...EFFORT, rex: 0.4, rey: -0.3, rez: 0.9 }, bend: [0.1, 0.2, 1], face: [0, 0.75, -0.7], free: [-0.52, 1.12, 0.2] },
    feet: { R: [0.16, -0.5], L: [-0.14, 0.3], yaw: -0.05 },
  },
  lowBack: {
    keys: [
      makePose({ hyaw: 0.45, cyaw: 0.9, hy: -0.13, hbend: 0.12, cbend: 0.26, rex: 0.5, rey: -0.4, rez: -0.6 }, [-0.3, 1.04, -0.22], [-0.45, 0.5, 0.7], [-0.8, 0.4, -0.4], [-0.42, 1.14, 0.06]),
      makePose({ hyaw: 0.4, cyaw: 0.75, hy: -0.22, hz: -0.08, hbend: 0.24, cbend: 0.42, ...EFFORT, rex: 0.5, rey: -0.4, rez: -0.5 }, [-0.3, 0.78, -0.34], [-0.7, -0.5, 0.5], [-0.4, 0.5, -0.75], [-0.48, 1.04, 0.2]),
      makePose({ hyaw: 0.25, cyaw: 0.15, hy: -0.18, hz: -0.08, hbend: 0.16, cbend: 0.28, ...LOOSE }, [0.18, 1.12, -0.6], [0.35, 0.65, -0.65], [0.3, 0.6, 0.7], [-0.5, 1.1, 0.2]),
      makePose({ hyaw: 0.05, cyaw: -0.25, hy: -0.1, cbend: 0.1, ...LOOSE }, [0.48, 1.4, -0.34], [0.55, 0.85, 0.1], [0.2, 0, 1], [-0.46, 1.06, 0.12]),
    ],
    hit: { body: { hyaw: 0.4, cyaw: 0.5, hy: -0.24, hz: -0.1, hbend: 0.26, cbend: 0.46, ...EFFORT, rex: 0.4, rey: -0.4, rez: -0.3 }, bend: [-0.1, 0.2, 1], face: [0, 0.7, -0.7], free: [-0.5, 1.02, 0.24] },
    feet: { R: [0, -0.5], L: [-0.16, 0.3], yaw: 0.35 },
  },
  serve: {
    keys: [
      makePose({ hyaw: -0.2, cyaw: -0.42, hy: -0.04, cbend: 0.14, nbend: 0.1 }, [0.44, 1, 0.1], [0.3, -0.3, 0.9], [0, 0.9, 0.3], [-0.2, 1.12, -0.42]),
      makePose({ hyaw: -0.08, cyaw: -0.24, hy: -0.05, cbend: 0.16, nbend: 0.1 }, [0.38, 0.84, -0.06], [0.15, -0.85, 0.4], [0, 0.4, 0.9], [-0.2, 1.12, -0.4]),
      makePose({ hyaw: 0.12, cyaw: 0.2, hy: -0.03, cbend: 0.1 }, [0.12, 1.22, -0.56], [-0.1, 0.7, -0.65], [0, 0.7, 0.7], [-0.42, 1.1, -0.1]),
      makePose({ hyaw: 0.2, cyaw: 0.4, hy: -0.02, cbend: 0.02 }, [-0.12, 1.48, -0.42], [-0.35, 0.9, 0.2], [0, 0.2, -1], [-0.42, 1.02, 0]),
    ],
    hit: { body: { hyaw: 0, cyaw: 0, hy: -0.04, cbend: 0.15, rex: 0.5, rey: -0.5, rez: 0.8 }, bend: [0.3, 0.3, 1], face: [0, 0.6, -0.8], free: [-0.34, 1.1, -0.3] },
    feet: { R: [0.16, 0.2], L: [-0.1, -0.2], yaw: -0.25 },
  },
  toss: {
    keys: [
      makePose({ hyaw: -0.75, cyaw: -1.05, hy: -0.16, hz: -0.05, hbend: -0.12, cbend: -0.22, ctilt: -0.2, nbend: -0.2, ...LOOSE, rex: 0.9, rey: 0, rez: 0.4, lex: -0.4, ley: -0.3, lez: 0.6, lg: 0.1 }, [0.42, 1.5, 0.22], [0.02, 0.95, -0.2], [-1, 0, -0.4], [-0.16, 1.92, -0.32]),
      makePose({ hyaw: -0.15, cyaw: -0.5, hy: 0, hz: -0.1, hbend: -0.05, cbend: -0.16, ctilt: 0.05, ...EFFORT, rex: 0.9, rey: 0.3, rez: 0.2 }, [0.38, 1.6, 0.12], [0.05, -0.75, 0.66], [-0.4, 0.8, 0.4], [-0.34, 1.5, -0.38]),
      makePose({ hyaw: 0.35, cyaw: 0.55, hy: -0.03, hz: -0.14, hbend: 0.16, cbend: 0.42, ctilt: 0.1, ...EFFORT }, [0.04, 1.26, -0.58], [-0.1, -0.45, -0.9], [0, -0.9, 0.35], [-0.32, 1.16, 0.02]),
      makePose({ hyaw: 0.45, cyaw: 0.85, hy: -0.08, hz: -0.14, hbend: 0.22, cbend: 0.5, ...LOOSE }, [-0.28, 0.94, -0.34], [-0.55, -0.72, 0.1], [0.7, -0.5, 0.4], [-0.36, 1.1, 0.12]),
    ],
    hit: { body: { hyaw: 0.2, cyaw: 0.08, hy: 0.03, hz: -0.12, hbend: 0.04, cbend: 0.1, ctilt: 0.24, ...EFFORT, open: 0.6, Rh: 0.6, Lh: 0.5, rex: 0.8, rey: -0.1, rez: 0.5 }, bend: [0.75, -0.25, 0.5], face: [0, -0.25, -1], free: [-0.26, 1.3, -0.22] },
    feet: { R: [0.12, 0.24], L: [-0.1, -0.24], yaw: -0.7 },
  },
  volley: {
    keys: [
      makePose({ hyaw: -0.3, cyaw: -0.5, hy: -0.1, cbend: 0.2 }, [0.42, 1.26, -0.26], [0.35, 0.92, 0.05], [-0.3, 0.1, -1], [-0.26, 1.24, -0.42]),
      makePose({ hyaw: -0.2, cyaw: -0.36, hy: -0.12, cbend: 0.22, ...EFFORT }, [0.44, 1.22, -0.26], [0.5, 0.8, 0.2], [-0.2, 0.1, -1], [-0.36, 1.2, -0.36]),
      makePose({ hyaw: 0, cyaw: 0, hy: -0.12, hz: -0.06, cbend: 0.24, ...LOOSE }, [0.3, 1.12, -0.6], [0.2, 0.75, -0.6], [0, 0.35, -1], [-0.44, 1.14, -0.14]),
      makePose({ hyaw: 0, cyaw: 0.05, hy: -0.1, cbend: 0.22, ...LOOSE }, [0.24, 1.08, -0.52], [0, 0.8, -0.55], [-0.1, 0.4, -1], [-0.36, 1.12, -0.26]),
    ],
    hit: { body: { hyaw: -0.05, cyaw: -0.12, hy: -0.13, hz: -0.06, cbend: 0.24, ...EFFORT, rex: 0.5, rey: -0.95, rez: 0.2 }, bend: [0.1, -1, 0.3], face: [0, 0.15, -1], free: [-0.42, 1.18, -0.22] },
    feet: { R: [0.2, 0.14], L: [-0.08, -0.3], yaw: -0.25 },
  },
  backVolley: {
    keys: [
      makePose({ hyaw: 0.35, cyaw: 0.65, hy: -0.1, cbend: 0.2, rex: 0.6, rey: -0.7, rez: -0.3 }, [-0.12, 1.24, -0.4], [-0.35, 0.92, 0.1], [0.3, 0.1, -1], null, 0.26),
      makePose({ hyaw: 0.3, cyaw: 0.55, hy: -0.12, cbend: 0.22, ...EFFORT, rex: 0.6, rey: -0.7, rez: -0.3 }, [-0.14, 1.2, -0.42], [-0.5, 0.8, 0.2], [0.2, 0.1, -1], [-0.4, 1.2, -0.16]),
      makePose({ hyaw: 0.15, cyaw: 0.2, hy: -0.12, hz: -0.06, cbend: 0.24, ...LOOSE }, [0.12, 1.12, -0.62], [-0.2, 0.75, -0.6], [0, 0.35, -1], [-0.46, 1.14, 0.06]),
      makePose({ hyaw: 0.1, cyaw: 0.05, hy: -0.1, cbend: 0.22, ...LOOSE }, [0.2, 1.08, -0.54], [-0.1, 0.8, -0.55], [0.1, 0.4, -1], [-0.42, 1.12, -0.06]),
    ],
    hit: { body: { hyaw: 0.25, cyaw: 0.4, hy: -0.13, hz: -0.06, cbend: 0.24, ...EFFORT, rex: 0.5, rey: -0.8, rez: -0.3 }, bend: [0, -1, 0.2], face: [0, 0.15, -1], free: [-0.48, 1.16, 0.06] },
    feet: { R: [0.08, -0.3], L: [-0.2, 0.14], yaw: 0.3 },
  },
};

const SWINGS: Record<Style, Record<SwingKind, Swing>> = {
  badminton: {
    ...BOTH,
    // Side on, the elbow high, a whip of the wrist.
    over: {
      keys: [
        makePose({ hyaw: -0.8, cyaw: -1.05, hy: -0.1, hbend: -0.06, cbend: -0.16, ctilt: -0.14, ...LOOSE, rex: 0.95, rey: -0.1, rez: 0.35, lex: -0.5, ley: -0.4, lez: 0.5, lg: 0.1 }, [0.42, 1.52, 0.2], [-0.12, 0.85, 0.45], [-1, 0, -0.4], [-0.2, 1.82, -0.38]),
        makePose({ hyaw: -0.2, cyaw: -0.55, hy: -0.02, cbend: -0.14, ctilt: 0.06, ...EFFORT, rex: 0.9, rey: 0.35, rez: 0.1 }, [0.4, 1.66, 0.1], [0.12, -0.5, 0.86], [-0.4, 0.8, 0.4], [-0.34, 1.5, -0.36]),
        makePose({ hyaw: 0.35, cyaw: 0.5, hy: -0.04, hbend: 0.1, cbend: 0.36, ctilt: 0.1, ...EFFORT }, [0.02, 1.3, -0.56], [-0.2, -0.35, -0.9], [0, -0.9, 0.35], [-0.34, 1.16, 0.06]),
        makePose({ hyaw: 0.45, cyaw: 0.74, hy: -0.1, hbend: 0.14, cbend: 0.4, ...LOOSE }, [-0.24, 0.96, -0.36], [-0.5, -0.75, 0], [0.7, -0.5, 0.4], [-0.38, 1.1, 0.14]),
      ],
      hit: { body: { hyaw: 0.2, cyaw: 0.08, hy: 0.02, hbend: 0.03, cbend: 0.1, ctilt: 0.2, ...EFFORT, open: 0.55, Rh: 0.5, Lh: 0.4, rex: 0.8, rey: -0.1, rez: 0.5 }, bend: [0.75, -0.25, 0.5], face: [0, -0.25, -1], free: [-0.32, 1.26, -0.16] },
      feet: { R: [0.13, 0.26], L: [-0.12, -0.2], yaw: -0.6 },
    },
    // A short, quick swing of the forearm.
    fore: {
      keys: [
        makePose({ hyaw: -0.4, cyaw: -0.8, hy: -0.1, cbend: 0.12, rex: 0.8, rey: -0.6, rez: 0.5 }, [0.5, 1.28, 0.1], [0.2, 0.9, 0.35], [-0.9, 0.3, 0.2], [-0.2, 1.26, -0.44]),
        makePose({ hyaw: -0.1, cyaw: -0.45, hy: -0.12, cbend: 0.14, ...EFFORT, rex: 0.6, rey: -0.8, rez: 0.5 }, [0.52, 1.12, 0], [0.6, 0.15, 0.78], [0.7, 0, -0.6], [-0.36, 1.18, -0.36]),
        makePose({ hyaw: 0.15, cyaw: 0.42, hy: -0.08, cbend: 0.16, ...LOOSE }, [0.16, 1.24, -0.58], [-0.6, 0.35, -0.7], [-0.7, 0.1, 0.5], [-0.46, 1.1, -0.04]),
        makePose({ hyaw: 0.2, cyaw: 0.62, hy: -0.07, cbend: 0.1, ...LOOSE }, [-0.12, 1.34, -0.44], [-0.75, 0.55, 0.2], [-0.4, 0, -0.9], [-0.44, 1.02, 0.1]),
      ],
      hit: { body: { hyaw: 0.05, cyaw: 0.06, hy: -0.11, cbend: 0.17, ctilt: -0.05, ...EFFORT, rex: 0.5, rey: -0.9, rez: 0.5 }, bend: [0.1, -1, 0.3], face: [0, 0.05, -1], free: [-0.46, 1.14, -0.18] },
      feet: { R: [0.3, -0.18], L: [-0.16, 0.16], yaw: -0.35 },
    },
    // The elbow leads, and the back is nearly to the net.
    back: {
      keys: [
        makePose({ hyaw: 0.6, cyaw: 1.05, hy: -0.1, cbend: 0.12, rex: 0.5, rey: 0.1, rez: -0.9 }, [-0.24, 1.24, -0.24], [-0.35, 0.75, 0.55], [-0.9, 0.2, -0.4], [-0.4, 1.3, 0.06]),
        makePose({ hyaw: 0.45, cyaw: 0.8, hy: -0.12, cbend: 0.14, ...EFFORT, rex: 0.6, rey: 0.1, rez: -0.8 }, [-0.3, 1.14, -0.32], [-0.8, 0.1, 0.6], [-0.6, 0, -0.8], [-0.5, 1.16, 0.18]),
        makePose({ hyaw: 0.25, cyaw: 0.05, hy: -0.08, cbend: 0.14, ...LOOSE }, [0.26, 1.24, -0.54], [0.5, 0.5, -0.7], [0.8, 0, 0.6], [-0.5, 1.14, 0.18]),
        makePose({ hyaw: 0.1, cyaw: -0.25, hy: -0.07, cbend: 0.08, ...LOOSE }, [0.48, 1.32, -0.3], [0.7, 0.7, 0.05], [0.2, 0, 1], [-0.46, 1.08, 0.12]),
      ],
      hit: { body: { hyaw: 0.4, cyaw: 0.48, hy: -0.11, cbend: 0.17, ctilt: 0.05, ...EFFORT, rex: 0.6, rey: -0.4, rez: -0.6 }, bend: [0, -1, 0.2], face: [0, 0.05, -1], free: [-0.52, 1.14, 0.18] },
      feet: { R: [-0.08, -0.28], L: [-0.2, 0.18], yaw: 0.45 },
    },
  },
  tennis: {
    ...BOTH,
    over: { ...BOTH.toss },
    // The whole body turns: the hips first, the racket up over the other shoulder at the end.
    fore: {
      keys: [
        makePose({ hyaw: -0.8, cyaw: -1.25, hy: -0.12, hz: 0.05, cbend: 0.08, rex: 0.7, rey: -0.5, rez: 0.6, lex: -0.4, ley: -0.9, lez: 0.2 }, [0.42, 1.24, 0.36], [0.2, 0.85, 0.35], [-0.9, 0.3, 0.2], [0.06, 1.24, -0.54]),
        makePose({ hyaw: -0.12, cyaw: -0.66, hy: -0.15, hz: 0, cbend: 0.1, ...EFFORT, rex: 0.4, rey: -0.8, rez: 0.6 }, [0.54, 0.98, 0.12], [0.62, -0.12, 0.78], [0.7, 0, -0.6], [-0.3, 1.18, -0.44]),
        makePose({ hyaw: 0.38, cyaw: 0.62, hy: -0.07, hz: -0.08, cbend: 0.1, ...EFFORT }, [0.14, 1.28, -0.58], [-0.62, 0.35, -0.66], [-0.7, 0.1, 0.5], [-0.38, 1.18, -0.12]),
        makePose({ hyaw: 0.5, cyaw: 1.05, hy: -0.05, hz: -0.08, cbend: 0.06, ...LOOSE, rex: 0.3, rey: 0.4, rez: -0.9 }, [-0.2, 1.48, -0.34], [-0.6, 0.15, 0.8], [-0.4, 0, -0.9], [-0.3, 1.24, 0.1]),
      ],
      hit: { body: { hyaw: 0.22, cyaw: 0.08, hy: -0.12, hz: -0.05, cbend: 0.12, ctilt: -0.06, ...EFFORT, open: 0.4, rex: 0.5, rey: -0.9, rez: 0.5 }, bend: [0.1, -1, 0.3], face: [0, 0.05, -1], free: [-0.38, 1.2, -0.28] },
      feet: { R: [0.2, 0.22], L: [-0.14, -0.24], yaw: -0.45 },
    },
    // Both hands on the grip.
    back: {
      keys: [
        makePose({ hyaw: 0.75, cyaw: 1.2, hy: -0.12, hz: 0.04, cbend: 0.1, rex: 0.4, rey: -0.9, rez: -0.3 }, [-0.34, 1.1, 0], [-0.4, 0.75, 0.5], [-0.9, 0.2, -0.4], null, 0.1),
        makePose({ hyaw: 0.2, cyaw: 0.8, hy: -0.15, cbend: 0.12, ...EFFORT, rex: 0.4, rey: -0.9, rez: -0.3 }, [-0.34, 0.95, -0.2], [-0.72, -0.2, 0.66], [-0.6, 0, -0.8], null, 0.1),
        makePose({ hyaw: -0.2, cyaw: -0.2, hy: -0.07, hz: -0.08, cbend: 0.1, ...EFFORT }, [0.14, 1.22, -0.5], [0.45, 0.4, -0.75], [0.8, 0, 0.6], null, 0.1),
        makePose({ hyaw: -0.35, cyaw: -0.72, hy: -0.05, hz: -0.08, cbend: 0.06, ...LOOSE, rex: 0.9, rey: -0.4, rez: 0.2, lex: -0.4, ley: 0.3, lez: -0.9 }, [0.24, 1.46, -0.3], [0.6, 0.25, 0.75], [0.2, 0, 1], null, 0.1),
      ],
      hit: { body: { hyaw: 0, cyaw: 0.3, hy: -0.12, hz: -0.05, cbend: 0.13, ctilt: 0.05, ...EFFORT, open: 0.4, rex: 0.4, rey: -0.9, rez: -0.2 }, bend: [0.2, -1, 0.2], face: [0, 0.05, -1], free: null, up: 0.1 },
      feet: { R: [0.12, -0.26], L: [-0.18, 0.2], yaw: 0.45 },
    },
    under: { ...BOTH.under, feet: { R: [0.24, 0.24], L: [-0.1, -0.32], yaw: -0.3 } },
    lowBack: { ...BOTH.lowBack, feet: { R: [0.08, -0.32], L: [-0.2, 0.22], yaw: 0.35 } },
  },
};

export const feetOf = (style: Style, kind: SwingKind): Swing['feet'] => SWINGS[style][kind].feet;
/** Ready, or before the serve of tennis, with the ball in the hand. */
export const restOf = (style: Style, holding: boolean): Pose => (holding && style === 'tennis' ? ADDRESS : READY[style]);

/** How far the hips go to a ball out of reach, in the person's own m. */
const STRETCH = { x: 0.4, z: 0.45, up: 0.05, down: 0.36 } as const;
/** From the shoulder to what the hand holds: at the most, and as the arm likes it. */
export const GRASP = { most: 0.52, usual: 0.45 } as const;

export interface Contact { pose: Pose; /** how far the hips went to the ball */ x: number; z: number }

/** The hit at `ball`, with the middle of the racket on it, `racket` from the hand. If the arm is too short, the body goes to it. `up`: how far they have jumped. All in the person's own m. */
export function contactOf(style: Style, kind: SwingKind, ball: Vector3, racket: number, shoulders: number, up: number): Contact {
  const { hit } = SWINGS[style][kind];
  const c: Channels = { ...STAND, ...ARMED, ...hit.body };
  const [x0, z0] = [c.hx, c.hz];
  const reach = GRASP.usual + racket - 0.015;
  const shoulder = (): Vector3 => {
    const { chest, high } = trunkOf(c);
    const lifted = ball.y - up > BODY.shoulder ? 1 : 0; // it goes along with a raised arm
    const at = new Vector3(shoulders - 0.02 * lifted, BODY.shoulder - BODY.chest + 0.035 * lifted, -0.01).applyQuaternion(high).add(chest);
    return at.setY(at.y + up);
  };
  for (let i = 0; i < 4; i++) {
    const gap = ball.clone().sub(shoulder());
    const short = gap.length() - reach;
    if (short <= 0) break;
    gap.setLength(short);
    c.hx = clamp(c.hx + gap.x, -STRETCH.x, STRETCH.x);
    c.hz = clamp(c.hz + gap.z, -STRETCH.z, STRETCH.z);
    c.hy = clamp(c.hy + gap.y, -STRETCH.down, Math.max(c.hy, STRETCH.up));
  }
  // The arm and the racket are two sides of a triangle from the shoulder to the ball.
  const from = shoulder();
  const to = ball.clone().sub(from);
  const d = clamp(to.length(), 0.25, GRASP.most + racket - 0.005);
  const dir = to.lengthSq() > 1e-6 ? to.normalize() : new Vector3(0, 0, -1);
  const arm = clamp(d < 0.75 ? racket - d * 0.35 : 0.42, Math.abs(d - racket) + 0.004, GRASP.most);
  const along = (arm ** 2 - racket ** 2 + d ** 2) / (2 * d);
  const out = Math.sqrt(Math.max(0, arm ** 2 - along ** 2));
  const hand = from.addScaledVector(dir, along).addScaledVector(across(new Vector3(...hit.bend), dir, X), out);
  const turn = gripTurn(ball.clone().sub(hand), new Vector3(...hit.face));
  const { high } = trunkOf(c);
  const r = onto(c, hand.setY(hand.y - up));
  [c.rx, c.ry, c.rz] = [r.x, r.y, r.z];
  if (hit.free) {
    const l = onto(c, new Vector3(...hit.free).add(new Vector3(c.hx - x0, 0, c.hz - z0)));
    [c.lx, c.ly, c.lz] = [l.x, l.y, l.z];
  }
  c.hook = hit.up === undefined ? 0 : 1;
  if (hit.up !== undefined) c.lg = 0.92;
  return { pose: poseOf(c, high.invert().multiply(turn), hit.up ?? 0.12), x: c.hx - x0, z: c.hz - z0 };
}

/** The pose at `u` s from the hit. `rest`: what they come from and go back to. `far`: how much of the follow-through, 1 for all of it. */
export function strokeAt(style: Style, kind: SwingKind, contact: Pose, u: number, rest: Pose, far: number, sides?: Sides): Pose {
  const [windUp, trail, after, through] = SWINGS[style][kind].keys;
  const end = (p: Pose, name: string): Pose => (far === 1 ? p : blend(contact, p, far, sides, name));
  const keys = [
    { at: TIMES.start, p: rest }, { at: TIMES.windUp, p: windUp }, { at: TIMES.trail, p: trail },
    { at: 0, p: contact }, { at: TIMES.after, p: end(after, 'after') }, { at: TIMES.through, p: end(through, 'through') }, { at: TIMES.end, p: READY[style] },
  ];
  for (let i = 1; i < keys.length; i++) keys[i]!.p = shortWay(keys[i - 1]!.p, keys[i]!.p, sides, `key ${i}`);
  return between(keys, u);
}

/** The pose at `u` on a smooth path through `keys`, which it passes without stopping. */
function between(keys: { at: number; p: Pose }[], u: number): Pose {
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1]!.at) i++;
  const [a, b] = [keys[i]!, keys[i + 1]!];
  const h = b.at - a.at;
  const t = clamp((u - a.at) / h, 0, 1);
  /** How fast number `n` changes at key `j`; at its fastest through the ball. */
  const slope = (j: number, n: number): number => {
    const [p, q] = [keys[j - 1], keys[j + 1]];
    return p && q ? ((q.p[n]! - p.p[n]!) / (q.at - p.at)) * (keys[j]!.at === 0 ? 1 : 0.7) : 0;
  };
  const [t2, t3] = [t * t, t ** 3];
  return a.p.map((v, n) =>
    (2 * t3 - 3 * t2 + 1) * v + (t3 - 2 * t2 + t) * h * slope(i, n) + (3 * t2 - 2 * t3) * b.p[n]! + (t3 - t2) * h * slope(i + 1, n));
}
