// A body that nobody holds up any more. Fourteen solid parts with real weights, in the physics engine that bowling uses already: knees and elbows that bend one way only,
// a back, a neck, and muscles that first still hold and then let go. Everything is in the person's own space (ahead -z, right +x), where the floor is y = 0.
import { Quaternion, Vector3 } from 'three';
import type { Collider, ImpulseJoint, RigidBody, World } from '@dimforge/rapier3d-deterministic-compat';
import { BODY, armRest, type BoneName } from '../../../core/render/person/bones.ts';
import type { Hand, Punch } from '../rules.ts';

type Physics = typeof import('@dimforge/rapier3d-deterministic-compat');
let physics: Physics | null = null;
/** Must be done before anyone falls. */
export async function loadPhysics(): Promise<void> {
  if (physics) return;
  const engine = await import('@dimforge/rapier3d-deterministic-compat');
  await engine.init();
  physics = engine;
}

export const hasPhysics = (): boolean => physics !== null;
export const V = (x = 0, y = 0, z = 0): Vector3 => new Vector3(x, y, z);
const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x)), smooth = (x: number): number => { const k = clamp(x); return k * k * (3 - 2 * k); };
const X = V(1), Y = V(0, 1), Z = V(0, 0, 1);
/** A bend ahead of the trunk, or back of a leg, is minus; a turn to the left is plus; a tilt to the left is plus. */
const turned = (x: number, y = 0, z = 0): Quaternion => new Quaternion().setFromAxisAngle(Y, y).multiply(new Quaternion().setFromAxisAngle(X, x)).multiply(new Quaternion().setFromAxisAngle(Z, z));

export const PARTS = ['pelvis', 'spine', 'chest', 'head', 'upperR', 'foreR', 'upperL', 'foreL', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL'] as const;
export type Part = (typeof PARTS)[number];
/** A whole pose: where the hips are, and how every part is turned in the person's space. Lengths follow from the bones, so nothing can stretch. */
export interface Seg { at: Vector3; q: Record<Part, Quaternion> }
export type Rest = Record<BoneName | 'tail4', Vector3>;
export const PARENT: Partial<Record<Part, Part>> = { spine: 'pelvis', chest: 'spine', head: 'chest', upperR: 'chest', upperL: 'chest', foreR: 'upperR', foreL: 'upperL', thighR: 'pelvis', thighL: 'pelvis', shinR: 'thighR', shinL: 'thighL', footR: 'shinR', footL: 'shinL' };
/** Where a part hangs on the one before it, while the body is modelled. */
const hang = (rest: Rest, n: Part): Vector3 => (n === 'head' ? V(0, 1.47, 0) : rest[n]);
/** Where every part is in a pose. */
export function placed(s: Seg, rest: Rest): Record<Part, Vector3> {
  const out = { pelvis: s.at.clone() } as Record<Part, Vector3>;
  for (const n of PARTS) { const p = PARENT[n]; if (!p) continue; const j = hang(rest, n); out[n] = out[p].clone().add(j.clone().sub(rest[p]).applyQuaternion(s.q[p])).add(rest[n].clone().sub(j).applyQuaternion(s.q[n])); }
  return out;
}
/** Balls that stand for the outside of the body: a pose is lifted until none of them is in the floor. */
const OUTSIDE: [Part, (r: Rest) => Vector3, number][] = [['pelvis', () => V(0, 0.9, 0.02), 0.11], ['chest', () => V(0, 1.28, 0), 0.11], ['head', () => V(0, 1.7, 0.012), 0.19], ...(['R', 'L'] as const).flatMap((S): [Part, (r: Rest) => Vector3, number][] => [[`shin${S}`, (r) => r[`shin${S}`], 0.055], [`foot${S}`, (r) => r[`foot${S}`], 0.05]])];
export function lowest(s: Seg, rest: Rest): number { const at = placed(s, rest); return Math.min(...OUTSIDE.map(([n, p, r]) => at[n].y + p(rest).clone().sub(rest[n]).applyQuaternion(s.q[n]).y - r)); }

/** kg */
const KG: Record<string, number> = { pelvis: 11, spine: 9, chest: 16, head: 5, upper: 2.2, fore: 1.9, thigh: 8, shin: 3.4, foot: 1.2 };
/** Small parts turn a little harder than their size says, kg m2: otherwise the strong muscles on them make them tremble. */
const HEAVY: Record<string, number> = { foot: 0.03, fore: 0.014, upper: 0.01, head: 0.03, shin: 0.02 };
/** What the muscles at a joint can do at full strength: N m for each rad away, N m for each rad/s, and at most; `flesh`: what even a limp one slows down. */
const MUSCLE: Record<string, { k: number; c: number; most: number; flesh: number }> = {
  spine: { k: 420, c: 26, most: 260, flesh: 7 }, chest: { k: 420, c: 26, most: 260, flesh: 7 }, head: { k: 45, c: 3, most: 45, flesh: 1.1 }, upper: { k: 40, c: 3, most: 45, flesh: 0.7 }, fore: { k: 24, c: 1.3, most: 30, flesh: 0.35 },
  thigh: { k: 380, c: 22, most: 260, flesh: 3 }, shin: { k: 380, c: 15, most: 240, flesh: 1.4 }, foot: { k: 70, c: 1.8, most: 80, flesh: 0.35 },
};
/** How far a joint goes: the middle of it, and how far to both sides about x, y and z; for the left side y and z are the other way round. */
const JOINT: Record<string, { mid: [number, number, number]; most: [number, number, number] }> = {
  spine: { mid: [-0.2, 0, 0], most: [0.42, 0.3, 0.28] }, chest: { mid: [-0.2, 0, 0], most: [0.42, 0.32, 0.28] }, head: { mid: [-0.05, 0, 0], most: [0.72, 1.15, 0.55] },
  upper: { mid: [0.75, 0, 0.15], most: [1.3, 0.95, 1.05] }, thigh: { mid: [0.85, -0.1, 0.25], most: [1.15, 0.6, 0.5] }, foot: { mid: [-0.3, 0, 0], most: [0.6, 0.25, 0.25] },
};
const HINGE = { fore: [0.04, 2.55], shin: [-2.5, -0.03] } as const;
const kindOf = (n: Part): string => n.replace(/[RL]$/, ''), sideOf = (n: Part): 1 | -1 | 0 => (n.endsWith('R') ? 1 : n.endsWith('L') ? -1 : 0);

/** How they would like to lie or fold up, joint by joint: a bend (trunk: - ahead; thigh, upper arm: + ahead; shin: - back; forearm: + bent), a turn, a tilt outwards. */
type Shape = Partial<Record<Part, readonly [number, number?, number?]>>;
const LIMP: Shape = { spine: [-0.06], chest: [-0.06], head: [-0.05], upperR: [0.35, 0, 0.35], upperL: [0.1, 0, 0.6], foreR: [0.7], foreL: [0.45], thighR: [0.5, -0.25, 0.25], thighL: [0.16, -0.2, 0.14], shinR: [-0.95], shinL: [-0.28], footR: [-0.45], footL: [-0.5] };
/** A stomach that was hit: folded up, with both gloves on it. */
const CURL: Shape = { spine: [-0.5, 0, 0.05], chest: [-0.5, 0, 0.05], head: [-0.45], upperR: [0.25, 0.5, -0.5], upperL: [0.3, 0.5, -0.5], foreR: [1.75], foreL: [1.6], thighR: [1.5, 0, 0.08], thighL: [1.15, 0, 0.05], shinR: [-1.9], shinL: [-1.6], footR: [-0.5], footL: [-0.55] };
/** Blown over: the arms come off the guard and the back is arched. */
const OPEN: Shape = { spine: [0.1], chest: [0.12], head: [0.35], upperR: [0.9, 0, 0.75], upperL: [0.7, 0, 0.9], foreR: [0.6], foreL: [0.5], thighR: [0.12, 0, 0.16], thighL: [0.3, 0, 0.1], shinR: [-0.25], shinL: [-0.5], footR: [-0.4], footL: [-0.3] };
/** The knees give way, one before the other, and the seat goes down first. */
const BUCKLE: Shape = { ...OPEN, spine: [-0.1], chest: [-0.05], thighR: [0.85, -0.2, 0.3], thighL: [0.35, 0, 0.12], shinR: [-1.5], shinL: [-1.15], footR: [-0.1], footL: [0.05] };
/** Onto the knees, with the gloves on the stomach. */
const KNEES: Shape = { ...CURL, thighR: [0.75, 0, 0.12], thighL: [0.55, 0, 0.1], shinR: [-2.1], shinL: [-1.9], footR: [-0.7], footL: [-0.7] };
/** Flat out: legs and arms apart, and the feet fall outwards. */
const SPREAD: Shape = { ...LIMP, upperR: [0.3, 0, 0.7], upperL: [0.5, 0, 0.95], foreR: [0.9], foreL: [0.35], thighR: [0.15, -0.5, 0.32], thighL: [0.45, 0.1, 0.3], shinR: [-0.2], shinL: [-0.9] };
/** Lifted off the floor: one leg kicks, the other trails. */
const KICK: Shape = { ...OPEN, thighR: [0.1, -0.45, 0.42], shinR: [-0.35], thighL: [0.72, 0.1, 0.25], shinL: [-1] };
type Group = 'trunk' | 'neck' | 'arms' | 'legs';
/** From full strength to `to` between `from` and `till`, s. */
interface Let { from: number; till: number; to: number }
/**
 * Every blow puts one down in another way. `shove`: m/s for each part, own right (for a right hand), up and back. `spin`: about the upright, 1/s. `first`, `then`: what they still try to do, and when the one becomes the other.
 */
const PLAN: Record<Punch, { shove: Partial<Record<'head' | 'chest' | 'spine' | 'pelvis', readonly [number, number, number]>>; spin: number; first: Shape; then: Shape; turnsAt: number; lets: Record<Group, Let> }> = {
  straight: { shove: { head: [0.5, 0.1, 4.8], chest: [0.15, 0, 1.6], spine: [0, 0, 0.9], pelvis: [0, 0, 0.6] }, spin: 2.2, first: BUCKLE, then: LIMP, turnsAt: 0.75, lets: { trunk: { from: 0.1, till: 0.7, to: 0.08 }, neck: { from: 0, till: 0.05, to: 0.1 }, arms: { from: 0, till: 0.2, to: 0.1 }, legs: { from: 0.02, till: 0.4, to: 0.07 } } },
  hook: { shove: { head: [6.5, 0, 0.6], chest: [2.6, 0, 0.3], spine: [1.3, 0, 0.1], pelvis: [0.6, 0, 0] }, spin: 9, first: LIMP, then: LIMP, turnsAt: 0.5, lets: { trunk: { from: 0.05, till: 0.55, to: 0.07 }, neck: { from: 0, till: 0.04, to: 0.08 }, arms: { from: 0, till: 0.12, to: 0.05 }, legs: { from: 0, till: 0.32, to: 0.03 } } },
  upper: { shove: { head: [0.3, 3.4, 4.2], chest: [0.1, 2.4, 2.3], spine: [0, 2.1, 1.6], pelvis: [0, 1.9, 1.2] }, spin: 1.6, first: KICK, then: SPREAD, turnsAt: 0.75, lets: { trunk: { from: 0.3, till: 0.8, to: 0.08 }, neck: { from: 0, till: 0.05, to: 0.1 }, arms: { from: 0, till: 0.15, to: 0.12 }, legs: { from: 0.25, till: 0.8, to: 0.07 } } },
  body: { shove: { head: [0.5, -0.5, -3], chest: [0.3, -0.3, -2], spine: [0.2, 0.2, 0.3], pelvis: [0.1, 0, -0.5] }, spin: 1.5, first: KNEES, then: CURL, turnsAt: 0.8, lets: { trunk: { from: 0.8, till: 1.7, to: 0.12 }, neck: { from: 0.5, till: 1.4, to: 0.2 }, arms: { from: 1, till: 2, to: 0.25 }, legs: { from: 0, till: 0.5, to: 0.08 } } },
};
const groupOf = (n: Part): Group => (n === 'spine' || n === 'chest' ? 'trunk' : n === 'head' ? 'neck' : /^(upper|fore)/.test(n) ? 'arms' : 'legs');
const H = 1 / 240;
/** What turns `a` into `b`, as one vector in the space both are given in, rad. */
function between(a: Quaternion, b: Quaternion): Vector3 { const d = b.clone().multiply(a.clone().invert()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w); const s = Math.hypot(d.x, d.y, d.z); return s < 1e-6 ? V() : V(d.x, d.y, d.z).multiplyScalar((2 * Math.atan2(s, d.w)) / s); }

/** What the engine can do with a joint that turns every way, but does not offer by name: limits and motors for each axis (3, 4 and 5 are the turns about x, y and z). */
interface Raw { jointSetLimits(h: number, axis: number, a: number, b: number): void; jointConfigureMotorModel(h: number, axis: number, model: number): void; jointConfigureMotorVelocity(h: number, axis: number, speed: number, factor: number): void }
const rawOf = (j: ImpulseJoint): Raw => (j as unknown as { rawSet: Raw }).rawSet;

export class Ragdoll {
  private readonly world: World; readonly body = {} as Record<Part, RigidBody>; private readonly joints: { n: Part; to: Part; /** what slows it down; the engine works that out itself, as a force of ours would overshoot on a small part and shake it */ drag: (c: number) => void; was: Quaternion; first: Quaternion; then: Quaternion }[] = [];
  private t = 0; private ticks = -1; private left = 0; private still = 0; private readonly foe: RigidBody; private foeAt: Vector3 | null = null; private look: 1 | -1 | 0 = 0;
  /** How hard parts just came down on the floor, m/s: whoever shows it takes them out. */
  readonly thuds: { part: Part; speed: number }[] = []; private readonly fell: Partial<Record<Part, number>> = {};
  /** It lies still. */ rests = false;
  /** `from`, `before`: the pose now and `dt` s ago. `push`: how far a place has to be moved to be inside the ring. */
  constructor(private readonly rest: Rest, from: Seg, before: Seg | null, dt: number, kind: Punch, side: Hand, power: number, drift: Vector3, private readonly push: (v: Vector3) => Vector3 = () => V(), tall = 1) {
    const P = physics!; if (!P) throw new Error('loadPhysics() has not finished'); const s = side === 'R' ? 1 : -1, plan = PLAN[kind], k = 0.72 + 0.34 * power; this.plan = plan; this.side = s;
    const w = this.world = new P.World({ x: 0, y: -9.81 / tall, z: 0 }); w.timestep = H; w.numSolverIterations = 12;
    w.createCollider(P.ColliderDesc.cuboid(20, 1, 20).setTranslation(0, -1, 0).setFriction(0.9).setRestitution(0.05));
    this.foe = w.createRigidBody(P.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0, -50)); w.createCollider(P.ColliderDesc.capsule(0.6, 0.15).setTranslation(0, 0.78, 0).setFriction(0.2), this.foe);
    const at = placed(from, rest), old = before && dt > 1e-4 ? placed(before, rest) : null, mid = at.chest;
    for (const n of PARTS) {
      const q = from.q[n], b = this.body[n] = w.createRigidBody(P.RigidBodyDesc.dynamic().setTranslation(at[n].x, at[n].y, at[n].z).setRotation(q).setAngularDamping(0.25).setLinearDamping(0.02).setCcdEnabled(n === 'head'));
      this.shape(P, n, b); const more = HEAVY[kindOf(n)]; if (more) b.setAdditionalMassProperties(0.001, V(), V(more, more, more), { x: 0, y: 0, z: 0, w: 1 }, true);
      const v = old ? at[n].clone().sub(old[n]).divideScalar(dt).clampLength(0, 2.5).multiplyScalar(0.6) : V(), r = before && dt > 1e-4 ? between(before.q[n], q).divideScalar(dt).clampLength(0, 8).multiplyScalar(0.5) : V(), foot = n.startsWith('foot') || n.startsWith('shin');
      if (!foot) { v.add(drift); const high = clamp((at[n].y - 0.45) / 0.9), arm = at[n].clone().sub(mid).setY(0), turn = -plan.spin * s * k * high; v.add(V(0, turn, 0).cross(arm)); r.y += turn; }
      b.setLinvel(v, true); b.setAngvel(r, true);
    }
    for (const n of PARTS) { const to = PARENT[n]; if (!to) continue; const kd = kindOf(n), S = sideOf(n) || 1, j = hang(rest, n), a1 = j.clone().sub(rest[to]), a2 = j.clone().sub(rest[n]); let joint: ImpulseJoint;
      if (kd === 'fore' || kd === 'shin') { const [lo, hi] = HINGE[kd]; joint = w.createImpulseJoint(P.JointData.revolute(a1, a2, this.axis(n)), this.body[to], this.body[n], true); (joint as unknown as { setLimits(a: number, b: number): void }).setLimits(lo, hi); }
      else { const { mid: m, most } = JOINT[kd]!; joint = w.createImpulseJoint(P.JointData.spherical(a1, a2), this.body[to], this.body[n], true); joint.setFrameX1(turned(m[0], m[1] * S, m[2] * S)); most.forEach((x, i) => rawOf(joint).jointSetLimits(joint.handle, 3 + i, -x, x)); }
      joint.setContactsEnabled(false); const raw = rawOf(joint), axes = kd === 'fore' || kd === 'shin' ? [3] : [3, 4, 5]; for (const x of axes) raw.jointConfigureMotorModel(joint.handle, x, P.MotorModel.ForceBased); const drag = (c: number): void => { for (const x of axes) raw.jointConfigureMotorVelocity(joint.handle, x, 0, c); }; this.joints.push({ n, to, drag, was: from.q[to].clone().invert().multiply(from.q[n]), first: this.wish(n, plan.first, s), then: this.wish(n, plan.then, s) }); }
    for (const [n, v] of Object.entries(plan.shove) as [Part, readonly [number, number, number]][]) { const m = this.body[n].mass() * k; this.body[n].applyImpulse(V(v[0] * s * m, v[1] * m, v[2] * m), true); }
  }
  private readonly plan: (typeof PLAN)[Punch]; private readonly side: number;
  /** The hinge of a knee or an elbow. */
  private axis(n: Part): Vector3 { if (kindOf(n) === 'shin') return V(1); const s = sideOf(n) as 1 | -1, a = armRest(s); return V(-a[1], a[0], 0).normalize(); }
  private wish(n: Part, shape: Shape, s: number): Quaternion { // for a left hand it is all the other way round
    const own = (s > 0 || !sideOf(n) ? n : n.replace(/[RL]$/, (c) => (c === 'R' ? 'L' : 'R'))) as Part, [a, b = 0, c = 0] = shape[own] ?? [0], S = sideOf(n) || s, kd = kindOf(n); return kd === 'fore' || kd === 'shin' ? new Quaternion().setFromAxisAngle(this.axis(n), a) : turned(a, b * S, c * S);
  }
  private shape(P: Physics, n: Part, b: RigidBody): void {
    const { rest } = this, kd = kindOf(n), o = rest[n], s = sideOf(n) || 1, add = (d: InstanceType<Physics['ColliderDesc']>, at: Vector3, kg: number, grip = 0.75): Collider => this.world.createCollider(d.setTranslation(at.x - o.x, at.y - o.y, at.z - o.z).setMass(kg).setFriction(grip).setRestitution(0.04), b), along = new Quaternion().setFromUnitVectors(Y, V(...armRest(s))), flat = new Quaternion().setFromAxisAngle(Z, Math.PI / 2), m = KG[kd]!;
    if (kd === 'pelvis') add(P.ColliderDesc.capsule(0.06, 0.108).setRotation(flat), V(0, 0.9, 0.01), m); else if (kd === 'spine') add(P.ColliderDesc.capsule(0.05, 0.1).setRotation(flat), V(0, 1.07, 0), m); else if (kd === 'chest') add(P.ColliderDesc.capsule(0.075, 0.108).setRotation(flat), V(0, 1.27, 0), m);
    else if (kd === 'head') add(P.ColliderDesc.ball(0.192), V(0, 1.7, 0.012), m, 0.6); else if (kd === 'upper') add(P.ColliderDesc.capsule(0.085, 0.052).setRotation(along), o.clone().addScaledVector(V(...armRest(s)), 0.14), m);
    else if (kd === 'fore') { add(P.ColliderDesc.capsule(0.075, 0.047).setRotation(along), o.clone().addScaledVector(V(...armRest(s)), 0.12), m * 0.6); add(P.ColliderDesc.ball(0.083), o.clone().addScaledVector(V(...armRest(s)), BODY.fore + 0.075), m * 0.4, 0.55); }
    else if (kd === 'thigh') add(P.ColliderDesc.capsule(0.12, 0.074), V(o.x, o.y - BODY.thigh / 2, 0), m); else if (kd === 'shin') add(P.ColliderDesc.capsule(0.13, 0.058), V(o.x, o.y - BODY.shin / 2, 0), m); else add(P.ColliderDesc.roundCuboid(0.03, 0.02, 0.085, 0.022), V(o.x, 0.042, -0.045), m, 0.95);
  }
  foeTo(at: Vector3 | null): void { this.foeAt = at; }
  step(dt: number): void { if (this.rests) return; this.left += Math.min(dt, 0.1); while (this.left >= H) { this.left -= H; this.tick(); } }
  private tick(): void {
    this.t += H; this.ticks++; const { body, t, plan } = this, rot = (n: Part): Quaternion => { const q = body[n].rotation(); return new Quaternion(q.x, q.y, q.z, q.w); };
    if (this.foeAt) this.foe.setNextKinematicTranslation(this.foeAt);
    const calm = 1 + 3 * smooth((t - 1.2) / 0.8), to = smooth(t / 0.28), turns = smooth((t - plan.turnsAt) / 0.45), chest = rot('chest'), down = V(0, 0, -1).applyQuaternion(chest).y;
    if (down < -0.15 && body.chest.translation().y < 0.6) { const up = (side: number): number => V(0, 0, -1).applyQuaternion(chest.clone().multiply(turned(0, 1.1 * side))).y, d = up(1) - up(-1); if (!this.look || Math.abs(d) > 0.3) { const own = chest.clone().invert().multiply(rot('head')); this.look = Math.abs(d) > 0.2 ? (d > 0 ? 1 : -1) : V(0, 0, -1).applyQuaternion(own).x > 0 ? -1 : 1; } } else if (down > 0.1) this.look = 0;
    // A stomach that hurts: from the knees they roll onto the side they were hit to, and stay curled up.
    if (plan === PLAN.body && t > 0.5 && t < 2.6) for (const n of ['chest', 'pelvis'] as const) { const side = V(this.side).applyQuaternion(rot(n)), k = smooth((t - 0.5) / 0.35) * (1 - smooth((t - 2) / 0.6)); body[n].applyTorqueImpulse(side.cross(V(0, -1, 0)).multiplyScalar(42 * k * H), true); if (body.chest.translation().y > 0.32) body[n].applyImpulse(V(body[n].mass() * 3.8 * this.side * H * k, 0, 0), true); }
    for (const j of this.joints) {
      const m = MUSCLE[kindOf(j.n)]!, l = plan.lets[groupOf(j.n)], own = rot(j.to); let tone = 1 + (l.to - 1) * smooth((t - l.from) / (l.till - l.from)); const wish = j.was.clone().slerp(j.first, to).slerp(j.then, turns);
      if (j.n === 'head' && this.look) { wish.copy(turned(0.25, 1.15 * this.look, 0)); tone = Math.max(tone, 0.9); } // nobody lies with the nose in the floor
      if (this.ticks % 4 === 0) j.drag(m.c * Math.sqrt(tone) + m.flesh * calm); const pull = between(rot(j.n), own.multiply(wish)).multiplyScalar(m.k * tone).clampLength(0, m.most * Math.max(0.15, tone)).multiplyScalar(H);
      body[j.n].applyTorqueImpulse(pull, true); body[j.to].applyTorqueImpulse(pull.negate(), true);
    }
    // The ropes give, and push back.
    for (const n of PARTS) { const b = body[n], p = b.translation(), d = this.push(V(p.x, p.y, p.z)); if (d.lengthSq() < 1e-8) continue; const v = b.linvel(), away = d.clone().normalize(), out = v.x * away.x + v.z * away.z, f = b.mass() * H * (260 * d.length() - 14 * Math.min(0, out)); b.applyImpulse(away.multiplyScalar(f), true); }
    const was = Object.fromEntries((['pelvis', 'chest', 'head', 'footR', 'footL', 'foreR', 'foreL'] as const).map((n) => [n, body[n].linvel().y])) as Record<Part, number>; this.world.step();
    for (const n of ['pelvis', 'chest', 'head'] as const) { const lost = body[n].linvel().y - was[n], y = body[n].translation().y; if (lost > 0.7 && y < 0.34 && t - (this.fell[n] ?? -9) > 0.25) { this.fell[n] = t; this.thuds.push({ part: n, speed: -was[n] }); } }
    if (t > 1.5) for (const n of PARTS) { const b = body[n], v = b.linvel(), a = b.angvel(); b.setLinvel({ x: v.x * 0.99, y: v.y * 0.998, z: v.z * 0.99 }, true); b.setAngvel({ x: a.x * 0.985, y: a.y * 0.985, z: a.z * 0.985 }, true); }
    const fast = Math.max(...PARTS.map((n) => { const v = body[n].linvel(), a = body[n].angvel(); return Math.hypot(v.x, v.y, v.z) + 0.15 * Math.hypot(a.x, a.y, a.z); })); this.still = fast < 0.06 ? this.still + H : 0; if (this.still > 0.25 || t > 4) this.rests = true;
  }
  /** Where they are now. */
  get seg(): Seg { const p = this.body.pelvis.translation(); return { at: V(p.x, p.y, p.z), q: Object.fromEntries(PARTS.map((n) => { const q = this.body[n].rotation(); return [n, new Quaternion(q.x, q.y, q.z, q.w)]; })) as Record<Part, Quaternion> }; }
  free(): void { this.world.free(); }
}
