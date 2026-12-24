import { Matrix4, Quaternion, Vector3, type Bone } from 'three';
import type { Foot } from './stride.ts';
import { DIM, across, clamp, shoulderOf, smooth, turned, type Trunk } from './pose.ts';
import type { BoneName } from './skin.ts';

type Bones = Record<BoneName, Bone>;
const FORWARD = new Vector3(0, 0, -1);

function put(b: Bone, at: Vector3, turn: Quaternion): void {
  b.position.copy(at);
  b.quaternion.copy(turn);
}

/** The turn of a limb: its -y along `down`, its front towards `front`. */
function along(down: Vector3, front: Vector3): Quaternion {
  const y = down.clone().normalize().negate();
  const z = across(front, y, FORWARD).negate();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(y.clone().cross(z), y, z));
}

/** Two bones, `a` and `b` m long, from `from` towards `to`, with the joint between them out towards `out`. */
function bend(from: Vector3, to: Vector3, a: number, b: number, out: Vector3): { mid: Vector3; end: Vector3 } {
  const dir = to.clone().sub(from);
  const d = clamp(dir.length(), Math.abs(a - b) + 0.06, a + b - 0.004);
  if (dir.lengthSq() < 1e-8) dir.set(0, -1, 0);
  dir.normalize();
  const part = (a * a - b * b + d * d) / (2 * d);
  const side = Math.sqrt(Math.max(0, a * a - part * part));
  return {
    mid: from.clone().addScaledVector(dir, part).addScaledVector(across(out, dir, FORWARD), side),
    end: from.clone().addScaledVector(dir, d),
  };
}

export function setTrunk(bones: Bones, t: Trunk): void {
  put(bones.pelvis, t.pelvis, t.pelvisTurn);
  put(bones.chest, t.chest, t.chestTurn);
}

/** `turn`: the hand's own turn; without it the hand goes on from the forearm. */
export function setArm(bones: Bones, S: 'R' | 'L', t: Trunk, hand: Vector3, elbow: Vector3, turn?: Quaternion): void {
  const from = shoulderOf(t, S === 'R' ? 1 : -1);
  const { mid, end } = bend(from, hand, DIM.upperArm, DIM.foreArm, elbow);
  const front = elbow.clone().negate();
  const fore = along(end.clone().sub(mid), front);
  put(bones[`upper${S}`], from, along(mid.clone().sub(from), front));
  put(bones[`fore${S}`], mid, fore);
  put(bones[`hand${S}`], end, turn ?? fore);
}

/**
 * `foot`: as in the stride, but its place and turn as the figure sees them. `hop`: how high the feet are off the floor
 * though planted (a cheer), m. `jump`: how high in a leap for the ball, m. `run`: 0..1.
 */
export function setLeg(bones: Bones, i: 0 | 1, t: Trunk, foot: Foot, o: { hop: number; jump: number; run: number }): void {
  const [S, side] = i === 0 ? ['R', 1] as const : ['L', -1] as const;
  const hip = new Vector3(side * DIM.hip.x, DIM.hip.y, 0).applyQuaternion(t.pelvisTurn).add(t.pelvis);
  const yaw = foot.yaw - side * 0.16 * (1 - o.run); // toes a little out when standing
  const front = new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const ankle = new Vector3(foot.at.x, DIM.ankle + (foot.planted ? o.hop : foot.lift), foot.at.z);
  if (o.jump > 0) { // in the air the right leg folds back
    const fold = smooth(o.jump / 0.3) * (i === 0 ? 1 : 0.2);
    ankle.addScaledVector(front, -0.24 * fold);
    ankle.y += 0.2 * fold;
  }
  // The heel comes up behind the body, and when the leg is too short to reach the floor.
  const gap = ankle.clone().sub(hip);
  const ahead = gap.dot(front);
  const longest = DIM.thigh + DIM.shin - 0.006;
  const short = Math.max(0, gap.length() - longest);
  let toe = clamp(short * 5, 0, 0.9) * (ahead < 0 ? 1 : -0.5);
  if (short > 0) ankle.copy(hip).add(gap.setLength(longest));
  ankle.y = Math.max(ankle.y, DIM.ankle);
  if (!foot.planted) toe += clamp(-ahead * 1.7, -0.35, 0.95) * o.run;
  toe += 0.7 * smooth(Math.max(o.jump, o.hop) / 0.2);
  ankle.y += Math.max(0, toe) * 0.05;

  const knee = front.clone().add(new Vector3(side * 0.25 * (1 - o.run * 0.6), 0.15, 0));
  const { mid, end } = bend(hip, ankle, DIM.thigh, DIM.shin, knee);
  put(bones[`thigh${S}`], hip, along(mid.clone().sub(hip), knee));
  put(bones[`shin${S}`], mid, along(end.clone().sub(mid), knee));
  put(bones[`foot${S}`], end, turned(yaw, -toe));
}

/** `look`: the head's turn. `open`: how open the eyes are, 1 as usual. */
export function setHead(bones: Bones, t: Trunk, look: Quaternion, open: number): void {
  const neck = neckOf(t);
  put(bones.head, neck, look);
  put(bones.eyes, new Vector3(0, DIM.eyes - DIM.neck, -0.2).applyQuaternion(look).add(neck), look);
  bones.eyes.scale.y = open;
}
export const neckOf = (t: Trunk): Vector3 => new Vector3(0, DIM.neck - DIM.chest, 0).applyQuaternion(t.chestTurn).add(t.chest);
