import { Matrix4, Quaternion, Vector3 } from 'three';

/**
 * The figure's own space: the floor under its hips is the origin, forward is -z and its right is +x. In m.
 * Heights are those of the figure standing straight, as its skin is modelled.
 */
export const DIM = {
  pelvis: 0.86, chest: 1.08, neck: 1.47, eyes: 1.717,
  hip: { x: 0.1, y: -0.02 }, shoulder: { x: 0.232, y: 0.28 },
  upperArm: 0.27, foreArm: 0.27, thigh: 0.39, shin: 0.375, ankle: 0.085,
} as const;
/** How far a hand gets from its shoulder. */
export const ARM = DIM.upperArm + DIM.foreArm - 0.012;
/** The hips' height with the knees a little bent. */
const HIPS = 0.845;

/** Poses are lists of numbers, so that one can be blended into another. These are the places in the list. */
export const AT = {
  /** The trunk's turn to its left, bend forward and tilt to its left, rad. */
  yaw: 0, pitch: 1, roll: 2,
  /** How far the hips sink, and move over the feet. */
  drop: 3, x: 4, z: 5,
  /** The racket hand: its place, and the racket's turn (a quaternion). */
  hand: 6, turn: 9,
  /** The free hand's place. */
  free: 13,
} as const;
export type Pose = number[];
export type Triple = readonly [number, number, number];

const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);
const BACK = new Vector3(0, 0, 1);
const about = (axis: Vector3, angle: number): Quaternion => new Quaternion().setFromAxisAngle(axis, angle);
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
export const smooth = (x: number): number => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
/** The part of a gap closed in `dt` at `rate` per second. */
export const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
/** A turn to the left by `yaw`, then up by `pitch`, then a tilt to the left by `roll`. */
export const turned = (yaw: number, pitch: number, roll = 0): Quaternion => about(UP, yaw).multiply(about(RIGHT, pitch)).multiply(about(BACK, roll));

/** The part of `v` at right angles to the unit vector `n`, as a unit vector; `other` if there is none. */
export function across(v: Vector3, n: Vector3, other: Vector3): Vector3 {
  const out = v.clone().addScaledVector(n, -v.dot(n));
  if (out.lengthSq() < 1e-8) out.copy(other).addScaledVector(n, -other.dot(n));
  return out.normalize();
}

/** The racket's turn with its head in the direction `along` and its strings facing `face`. */
export function gripTurn(along: Vector3, face: Vector3): Quaternion {
  const y = along.clone().normalize();
  const x = across(face, y, Math.abs(y.x) < 0.9 ? RIGHT : BACK);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
}

export function makePose(trunk: { yaw: number; pitch: number; roll?: number; drop: number }, hand: Triple, along: Triple, face: Triple, free: Triple): Pose {
  const q = gripTurn(new Vector3(...along), new Vector3(...face));
  return [trunk.yaw, trunk.pitch, trunk.roll ?? 0, trunk.drop, 0, 0, ...hand, q.x, q.y, q.z, q.w, ...free];
}

/** `b` with its racket's turn written so that going there from `a` is the short way round. */
export function shortWay(a: Pose, b: Pose): Pose {
  let dot = 0;
  for (let i = AT.turn; i < AT.free; i++) dot += a[i]! * b[i]!;
  return dot >= 0 ? b : b.map((v, i) => (i >= AT.turn && i < AT.free ? -v : v));
}

export function blend(a: Pose, b: Pose, k: number): Pose {
  const to = shortWay(a, b);
  return a.map((v, i) => mix(v, to[i]!, k));
}

export function handOf(p: Pose): { at: Vector3; turn: Quaternion } {
  return {
    at: new Vector3(p[AT.hand], p[AT.hand + 1], p[AT.hand + 2]),
    turn: new Quaternion(p[AT.turn], p[AT.turn + 1], p[AT.turn + 2], p[AT.turn + 3]).normalize(),
  };
}
export const freeHandOf = (p: Pose): Vector3 => new Vector3(p[AT.free], p[AT.free + 1], p[AT.free + 2]);

export interface Trunk { pelvis: Vector3; pelvisTurn: Quaternion; chest: Vector3; chestTurn: Quaternion }

/** Where the pose has the hips and the chest, `lift` m higher than when standing. */
export function trunkOf(p: Pose, lift = 0): Trunk {
  const part = (yaw: number, k: number): Quaternion => turned(p[AT.yaw]! * yaw, -p[AT.pitch]! * k, p[AT.roll]! * k);
  const pelvis = new Vector3(p[AT.x], HIPS - p[AT.drop]! + lift, p[AT.z]);
  const chest = new Vector3(0, DIM.chest - DIM.pelvis, 0).applyQuaternion(part(0.7, 0.7)).add(pelvis);
  return { pelvis, pelvisTurn: part(0.5, 0.45), chest, chestTurn: part(1, 1) };
}

/** `side`: 1 for the right, -1 for the left. */
export const shoulderOf = (t: Trunk, side: 1 | -1): Vector3 =>
  new Vector3(side * DIM.shoulder.x, DIM.shoulder.y, 0).applyQuaternion(t.chestTurn).add(t.chest);

/** How far the racket hand is from its shoulder, `lift` m off the floor. */
export const reachOf = (p: Pose, lift = 0): number => handOf(p).at.distanceTo(shoulderOf(trunkOf(p, lift), 1));
