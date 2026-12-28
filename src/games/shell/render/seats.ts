import { Matrix4, Vector3, type Object3D } from 'three';
import type { Side } from '../../../core/render/person/bones.ts';
import { SEAT, type Sitter } from './sitter.ts';
import { grasp } from './things.ts';

/** 0: the one whose eyes the picture is seen with, at +z; 1: the other one, turned round. */
export type Who = 0 | 1;

/** A way as seen from a seat, in the room, and back. */
export const turned = (w: Who, v: Vector3): Vector3 => (w ? new Vector3(-v.x, v.y, -v.z) : v.clone());
/** A place as seen from a seat (x to the right, y up from the floor, z negative ahead), in the room. */
export const world = (w: Who, v: Vector3): Vector3 => turned(w, v).add(new Vector3(0, 0, w ? -SEAT : SEAT));
/** And back. */
export const local = (w: Who, v: Vector3): Vector3 => turned(w, v.clone().sub(new Vector3(0, 0, w ? -SEAT : SEAT)));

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
