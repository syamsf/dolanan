import { Matrix4, Vector3, type Object3D } from 'three';
import type { Side } from '../../../core/render/person/bones.ts';
import { EDGE } from './loose.ts';
import { SEAT, type Sitter } from './sitter.ts';
import { grasp } from './things.ts';

/**
 * A place at the table. 0: the one whose eyes the picture is seen with, at +z; 1: the other one, turned round. Between two friends Dalang sits at the
 * left of 0, which is 2, or at the right, which is 3. All above are at the larger table, for three and four: see seatsOf.
 */
export type Who = number;
/** Those who play. */
export type Player = Who;
/** `angle`: how far it is turned about the middle of the table, rad; `far`: from there, m; `first`: whoever sits there is at the front of the picture; `no`: which of the players that is, -1 for Dalang; `free`: on which side of their things nobody has any, 1 at their right. */
interface Place { angle: number; far: number; first: boolean; no: number; free: 1 | -1 }

/** The table for three and four is so much larger, and so much further out they sit, m. */
export const LARGER = 1.3;
const FAR = SEAT + EDGE * (LARGER - 1);
const DEG = Math.PI / 180;
/** So far from Dalang, to his right and to his left, everyone sits with their face to the picture from the side: from the left end of it to the right one. */
const ROUND = [103, 52, -52, -103] as const;
/** With three the place at the back left is free. */
const OF: Record<3 | 4, readonly number[]> = { 3: [0, 2, 3], 4: [0, 1, 2, 3] };
/** From the side Dalang is at the back of the picture, which is this way. */
const BACK = -90;

const PLACES: Place[] = [
  { angle: 0, far: SEAT, first: true, no: 0, free: 1 }, { angle: Math.PI, far: SEAT, first: false, no: 1, free: 1 },
  { angle: -Math.PI / 2, far: SEAT, first: false, no: -1, free: 1 }, { angle: Math.PI / 2, far: SEAT, first: false, no: -1, free: 1 },
];
/** Who sits where, by the order in which they are drawn: whoever looks is the first one. `table`: how large it is. */
export interface Seats { players: readonly Who[]; dalang: Who; table: number }
const add = (p: Place): Who => PLACES.push(p) - 1;
/** `eyes`: which of them the picture is seen with, by the order of their slots; null: from the side. */
function larger(n: 3 | 4, eyes: number | null): Seats {
  const at = OF[n].map((i) => BACK + ROUND[i]!);
  /** Those at the ends towards the picture, the others towards Dalang. */
  const free = OF[n].map((i) => (i % 2 ? -1 : 1) as 1 | -1);
  const front = eyes === null ? 0 : at[eyes]!;
  const place = (angle: number, no: number, side: 1 | -1 = 1): Who => add({ angle: ((((angle - front) % 360) + 540) % 360 - 180) * DEG, far: FAR, first: no === 0 && eyes !== null, no, free: side });
  const from = eyes ?? 0;
  return { players: at.map((_, i) => place(at[(i + from) % n]!, i, free[(i + from) % n]!)), dalang: place(BACK, -1), table: LARGER };
}
const ALL = new Map<string, Seats>();
for (const n of [3, 4] as const) for (const eyes of [null, ...OF[n].keys()]) ALL.set(`${n} ${eyes}`, larger(n, eyes));
const ALONE: Seats = { players: [0, 1], dalang: 1, table: 1 };
const TWO = [{ players: [0, 1], dalang: 2, table: 1 }, { players: [0, 1], dalang: 3, table: 1 }] as const satisfies readonly Seats[];
/** For so many friends, or against Dalang (1). */
export const seatsOf = (n: number, eyes: number | null): Seats => (n < 2 ? ALONE : n === 2 ? TWO[eyes === 1 ? 1 : 0] : ALL.get(`${n} ${eyes}`)!);

/** They are at the front of the picture, which may be seen with their eyes. */
export const isFirst = (w: Who): boolean => PLACES[w]!.first;
/** Which of the players that is; -1: Dalang between friends. */
export const nth = (w: Who): number => PLACES[w]!.no;
/** At their right (1) or left there is nobody close: a trap and a doll wait there. */
export const freeSide = (w: Who): 1 | -1 => PLACES[w]!.free;
export const angleOf = (w: Who): number => PLACES[w]!.angle;
/** So far from the middle of the table they sit, m. */
export const farOf = (w: Who): number => PLACES[w]!.far;

const spun = (angle: number, v: Vector3): Vector3 => {
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  return new Vector3(v.x * c + v.z * s, v.y, v.z * c - v.x * s);
};
/** A way as seen from a seat, in the room, and back. */
export const turned = (w: Who, v: Vector3): Vector3 => (w === 0 ? v.clone() : w === 1 ? new Vector3(-v.x, v.y, -v.z) : w === 2 ? new Vector3(-v.z, v.y, v.x) : w === 3 ? new Vector3(v.z, v.y, -v.x) : spun(angleOf(w), v));
/** A way in the room, as seen from a seat. */
export const seen = (w: Who, v: Vector3): Vector3 => (w > 3 ? spun(-angleOf(w), v) : turned(w === 2 ? 3 : w === 3 ? 2 : w, v));
/** A place as seen from a seat (x to the right, y up from the floor, z negative ahead), in the room. */
export const world = (w: Who, v: Vector3): Vector3 => turned(w, v.clone().add(new Vector3(0, 0, farOf(w))));
/** And back. */
export const local = (w: Who, v: Vector3): Vector3 => seen(w, v).sub(new Vector3(0, 0, farOf(w)));

/** The same for whoever has turned on their stool: a place or a way as seen from where they face now, in the room, and back. */
export const worldOf = (a: Sitter, w: Who, v: Vector3): Vector3 => (a.turn === 0 && a.pushed === 0 ? world(w, v) : world(w, spun(a.turn, v.clone().add(new Vector3(0, 0, a.pushed)))));
export const localOf = (a: Sitter, w: Who, v: Vector3): Vector3 => (a.turn === 0 && a.pushed === 0 ? local(w, v) : spun(-a.turn, local(w, v)).sub(new Vector3(0, 0, a.pushed)));
export const seenOf = (a: Sitter, w: Who, v: Vector3): Vector3 => (a.turn === 0 ? seen(w, v) : spun(-a.turn, seen(w, v)));

/** How whoever sits at `w` turns on their stool to face `at`, rad, and how far they push it back for that, m: a gun is as long as the way to a neighbour. */
export function towards(w: Who, at: Who): { turn: number; back: number } {
  if (w === at) return { turn: 0, back: 0 };
  const p = local(w, world(at, new Vector3()));
  return { turn: Math.atan2(-p.x, -p.z), back: Math.max(0, REACHES - Math.hypot(p.x, p.z)) };
}
/** From the stool of whoever shoots to that of whoever is shot at, with a gun between them, m. */
const REACHES = 1.36;

/** Where the hollow of that hand has to be for something round and `r` thick to run through `at`, in the room, the way the hand is turned now. */
export function palmFor(a: Sitter, S: Side, at: Vector3, r: number): Vector3 {
  const { out, fingers } = a.palm(S);
  const g = grasp(r);
  return at.clone().addScaledVector(out, -g.out).addScaledVector(fingers, -g.on);
}

/** The middle of something round and `r` thick in that hand. */
export function heldIn(a: Sitter, S: Side, r: number): { at: Vector3; up: Vector3; out: Vector3 } {
  const { at, up, out, fingers } = a.palm(S);
  const g = grasp(r);
  return { at: at.addScaledVector(out, g.out).addScaledVector(fingers, g.on), up, out };
}

/** Puts `o` in that hand: its own y runs along the thumb's side, its x out of the palm, and the hand has it at that `y`. To be done after the figure has moved. */
export function putInHand(a: Sitter, S: Side, o: Object3D, r: number, y: number): void {
  const { at, up, out } = heldIn(a, S, r);
  o.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(out, up, out.clone().cross(up)));
  o.position.copy(at).addScaledVector(up, -y);
}
