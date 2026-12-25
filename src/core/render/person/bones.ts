import type { V3 } from './clay.ts';
import type { Who } from './cast.ts';

/** Where the arms are while the body is modelled: this far from hanging straight down, rad. */
const OUT = (37 * Math.PI) / 180;

/**
 * The person's own space: the floor under the hips is the origin, forward is -z and its right is +x. In m, for someone of the usual
 * height. The bones are not in a chain: each is placed in that space, and none is turned while the body is modelled.
 */
export const BODY = {
  pelvis: 0.9, spine: 1.02, chest: 1.16, neck: 1.425, head: 1.505,
  /** The middle of the skull. */
  skull: 1.67,
  hip: 0.875, hipX: 0.092, thigh: 0.4, shin: 0.385, ankle: 0.09, ball: -0.105,
  shoulder: 1.375, upper: 0.265, fore: 0.25,
  /** What a hand holds goes through here: from the wrist along the hand, and out of the palm. */
  grip: { along: 0.075, out: 0.024 },
} as const;
/** From the shoulder to the wrist. */
export const ARM = BODY.upper + BODY.fore;
/** The middle of what is seen of the skull. */
export const SKULL: V3 = [0, BODY.skull + 0.018, 0.012];

export type Side = 'R' | 'L';
export const SIDES: readonly Side[] = ['R', 'L'];
/** 1 for the right, -1 for the left. */
export const signOf = (S: Side): 1 | -1 => (S === 'R' ? 1 : -1);

const LIMBS = ['shoulder', 'upper', 'elbow', 'fore', 'tw1', 'tw2', 'hand', 'f1', 'f2', 'thumb', 'hip', 'thigh', 'knee', 'shin', 'foot', 'toe'] as const;
const TRUNK = ['pelvis', 'hem', 'spine', 'chest', 'neck', 'head', 'fringe', 'tail1', 'tail2', 'tail3'] as const;
export type BoneName = (typeof TRUNK)[number] | `${(typeof LIMBS)[number]}${Side}`;
/** `shoulder`, `elbow`, `hip` and `knee` turn half way, so that a bent joint keeps its width; `tw1` and `tw2` twist the forearm. */
export const BONES: readonly BoneName[] = [...TRUNK, ...SIDES.flatMap((S) => LIMBS.map((b) => `${b}${S}` as const))];

export const shouldersOf = (who: Who): number => 0.168 * who.shoulders;
/** Along the arm, and out of the palm, while the body is modelled. */
export const armRest = (s: number): V3 => [s * Math.sin(OUT), -Math.cos(OUT), 0];
export const palmRest = (s: number): V3 => [-s * Math.cos(OUT), -Math.sin(OUT), 0];

const TIED = (40 * Math.PI) / 180;
/** Where a tail of hair starts, at the back of the head. */
export const CROWN: V3 = [0, SKULL[1] + Math.sin(TIED) * 0.208, SKULL[2] + Math.cos(TIED) * 0.208];

/** Where each bone is while the body is modelled, and the end of the tail of hair. */
export function restOf(who: Who): Record<BoneName | 'tail4', V3> {
  const [, y, z] = CROWN;
  const all: Partial<Record<BoneName | 'tail4', V3>> = {
    pelvis: [0, BODY.pelvis, 0], hem: [0, 1, 0], spine: [0, BODY.spine, 0], chest: [0, BODY.chest, 0], neck: [0, BODY.neck, 0], head: [0, BODY.head, 0],
    fringe: [0, BODY.skull + 0.13, 0], tail1: [0, y, z], tail2: [0, y - 0.05, z + 0.1], tail3: [0, y - 0.18, z + 0.11], tail4: [0, y - 0.34, z + 0.086],
  };
  for (const S of SIDES) {
    const s = signOf(S);
    const a = armRest(s);
    const arm = (u: number, depth = 0): V3 => [s * shouldersOf(who) + a[0] * u, BODY.shoulder + a[1] * u, depth];
    const leg = (at: number, depth = 0): V3 => [s * BODY.hipX, at, depth];
    Object.assign(all, {
      [`shoulder${S}`]: arm(0), [`upper${S}`]: arm(0), [`elbow${S}`]: arm(BODY.upper), [`fore${S}`]: arm(BODY.upper), [`tw1${S}`]: arm(BODY.upper + 0.12), [`tw2${S}`]: arm(BODY.upper + 0.2),
      [`hand${S}`]: arm(ARM), [`f1${S}`]: arm(ARM + 0.086), [`f2${S}`]: arm(ARM + 0.12), [`thumb${S}`]: arm(ARM + 0.02, -0.03),
      [`hip${S}`]: leg(BODY.hip), [`thigh${S}`]: leg(BODY.hip), [`knee${S}`]: leg(BODY.hip - BODY.thigh), [`shin${S}`]: leg(BODY.hip - BODY.thigh),
      [`foot${S}`]: leg(BODY.ankle), [`toe${S}`]: leg(0.02, BODY.ball),
    });
  }
  return all as Record<BoneName | 'tail4', V3>;
}
