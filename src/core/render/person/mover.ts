import { Matrix4, Quaternion, Vector3 } from 'three';
import { BODY, SIDES, armRest, palmRest, signOf, type BoneName, type Side } from './bones.ts';
import type { Channels } from './channels.ts';
import { clamp, smooth } from './clay.ts';
import { Loose } from './loose.ts';
import { FootShade } from './footShade.ts';
import { palmAt, type Person } from './person.ts';

const [X, Y, Z] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
const AHEAD = new Vector3(0, 0, -1);
const about = (axis: Vector3, angle: number): Quaternion => new Quaternion().setFromAxisAngle(axis, angle);
/** A turn to the left, a bend ahead, a tilt to the left. */
const turned = (yaw: number, bend: number, tilt: number): Quaternion => about(Y, yaw).multiply(about(X, -bend)).multiply(about(Z, tilt));
const between = (a: Quaternion, b: Quaternion, k = 0.5): Quaternion => a.clone().slerp(b, k);
/** Axes with the first along `first`, and the second as near to `second` as can be. */
function axes(first: Vector3, second: Vector3): Quaternion {
  const a = first.clone().normalize();
  const b = second.clone().addScaledVector(a, -second.dot(a));
  if (b.lengthSq() < 1e-6) b.copy(AHEAD).addScaledVector(a, a.z);
  if (b.lengthSq() < 1e-6) b.copy(Y);
  b.normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(a, b, a.clone().cross(b)));
}

const ALONG: Record<Side, Vector3> = { R: new Vector3(...armRest(1)), L: new Vector3(...armRest(-1)) };
const PALM: Record<Side, Vector3> = { R: new Vector3(...palmRest(1)), L: new Vector3(...palmRest(-1)) };
/** Undoes how arms and legs are turned while the body is modelled. */
const ARM_BACK: Record<Side, Quaternion> = { R: axes(ALONG.R, AHEAD).invert(), L: axes(ALONG.L, AHEAD).invert() };
const LEG_BACK = axes(new Vector3(0, -1, 0), AHEAD).invert();

/** Two bones, `a` and `b` m long, from `from` towards `to`, with the joint out towards `out`. They never snap straight: the last bit is hard to reach. */
function reach(from: Vector3, to: Vector3, a: number, b: number, out: Vector3): { mid: Vector3; end: Vector3 } {
  const way = to.clone().sub(from);
  const far = way.length();
  if (far < 1e-5) way.set(0, -1, 0);
  way.normalize();
  const full = a + b;
  const soft = full * 0.96;
  const d = clamp(far > soft ? soft + (full * 0.9985 - soft) * (1 - Math.exp(-(far - soft) / (full * 0.04))) : far, Math.abs(a - b) + 0.07, full);
  const part = (a * a - b * b + d * d) / (2 * d);
  const o = out.clone().addScaledVector(way, -out.dot(way));
  if (o.lengthSq() < 1e-8) o.copy(Math.abs(way.y) < 0.9 ? Y : X).addScaledVector(way, -(Math.abs(way.y) < 0.9 ? way.y : way.x));
  return {
    mid: from.clone().addScaledVector(way, part).addScaledVector(o.normalize(), Math.sqrt(Math.max(0, a * a - part * part))),
    end: from.clone().addScaledVector(way, d),
  };
}

/**
 * Something in a hand: a rod with the thumb's side towards `thumb`. `at`: where the hand holds it; without it the hand stays where the
 * pose has it. `fingers`: the way they point; without it, on from the forearm. `k`: how much the hand minds all this, 0..1.
 */
export interface Hold { thumb: Vector3; k: number; at?: () => Vector3; fingers?: Vector3 }

/** How an arm is wanted: the wrist, the hand's turn and the way the elbow goes. */
interface Reach { to: Vector3; hand: Quaternion; out: Vector3 }
/** After a hand takes hold of something or lets go, the difference to where it was fades in this time, s. */
const SLIP_SEC = 0.25;
/** Another hold than a moment ago, not the same one a little firmer. */
const OTHER = 0.25;

/** Puts a person's bones where a pose wants them. First `trunk`, then `limbs`: what is held may depend on where the chest is. */
export class Mover {
  /** The wrists and hands as they are now. */
  readonly wrist: Record<Side, Vector3> = { R: new Vector3(), L: new Vector3() };
  readonly hand: Record<Side, Quaternion> = { R: new Quaternion(), L: new Quaternion() };
  readonly chest = { at: new Vector3(), turn: new Quaternion() };
  readonly shade: FootShade;
  private readonly fore: Record<Side, Vector3> = { R: new Vector3(0, -1, 0), L: new Vector3(0, -1, 0) };
  private readonly loose: Loose;
  /** Per arm: how firm its hold was, the arm as it was shown last, and what is left of the difference since the hold changed. */
  private readonly held: Record<Side, { turn: number; at: number }> = { R: { turn: 0, at: 0 }, L: { turn: 0, at: 0 } };
  private readonly shown: Record<Side, Reach | null> = { R: null, L: null };
  private readonly slip: Record<Side, (Reach & { t: number }) | null> = { R: null, L: null };

  constructor(private readonly who: Person) {
    this.loose = new Loose(who);
    this.shade = new FootShade(who.group);
  }

  /** What comes next has nothing to do with what was: hair and clothes hang still, and no hand is on its way. */
  reset(): void {
    this.loose.reset();
    for (const S of SIDES) this.shown[S] = this.slip[S] = null;
  }

  private put(n: BoneName, at: Vector3, turn: Quaternion): void {
    const b = this.who.bones[n];
    b.position.copy(at);
    b.quaternion.copy(turn);
  }

  /** From one bone to another, while the body is modelled. */
  private from(a: BoneName, b: BoneName): Vector3 { return this.who.rest[b].clone().sub(this.who.rest[a]); }

  /** Where a place given for an upright chest is now. */
  onChest(x: number, y: number, z: number): Vector3 { return new Vector3(x, y - BODY.chest, z).applyQuaternion(this.chest.turn).add(this.chest.at); }

  trunk(p: Channels): void {
    const hips = new Vector3(p.hx, BODY.pelvis - 0.012 + p.hy, p.hz);
    const [low, high] = [turned(p.hyaw, p.hbend, p.htilt), turned(p.cyaw, p.cbend, p.ctilt)];
    const waist = between(low, high);
    const spine = hips.clone().add(this.from('pelvis', 'spine').applyQuaternion(between(low, waist)));
    const chest = spine.clone().add(this.from('spine', 'chest').applyQuaternion(waist));
    this.put('pelvis', hips, low);
    this.put('spine', spine, waist);
    this.put('chest', chest, high);
    this.chest.at.copy(chest);
    this.chest.turn.copy(high);
    // The head stays more upright than the chest.
    const head = turned(p.cyaw, p.cbend * 0.35, p.ctilt * 0.4).multiply(turned(p.nyaw, p.nbend, p.ntilt));
    const neck = chest.clone().add(this.from('chest', 'neck').applyQuaternion(high));
    this.put('neck', neck, between(high, head));
    this.put('head', neck.clone().add(this.from('neck', 'head').applyQuaternion(between(high, head))), head);
  }

  /** `order`: which hand first, as the other one may hold something of it. */
  limbs(p: Channels, dt: number, holds: { R?: Hold; L?: Hold } = {}, order: readonly Side[] = SIDES): void {
    for (const S of order) this.arm(S, p, holds[S], dt);
    for (const S of SIDES) this.leg(S, p);
    this.loose.update(dt);
    this.shade.show(p);
    this.look(p);
  }

  private arm(S: Side, p: Channels, hold: Hold | undefined, dt: number): void {
    const { chest } = this;
    const firm = { turn: hold?.k ?? 0, at: hold?.at ? hold.k : 0 };
    const [held, shown] = [this.held[S], this.shown[S]];
    let slip = this.slip[S];
    if (slip && (slip.t += dt) >= SLIP_SEC) slip = null;
    if (shown && Math.max(Math.abs(firm.turn - held.turn), Math.abs(firm.at - held.at)) > OTHER) {
      const { to, hand, out } = this.solve(S, p, hold, null);
      slip = { t: dt, to: shown.to.clone().sub(to), hand: shown.hand.clone().multiply(hand.invert()), out: shown.out.clone().sub(out) };
    }
    this.held[S] = firm;
    this.slip[S] = slip;
    const { to, hand, out, shoulder, arm, fore } = this.solve(S, p, hold, slip);
    this.shown[S] = { to: arm.end.clone(), hand: hand.clone(), out };
    const front = out.clone().negate();
    const upper = axes(arm.mid.clone().sub(shoulder), front).multiply(ARM_BACK[S]);
    const lower = axes(fore, front).multiply(ARM_BACK[S]);
    // The forearm twists along its length to the hand.
    const twisted = axes(fore, AHEAD.clone().applyQuaternion(hand)).multiply(ARM_BACK[S]);
    const on = (n: BoneName): Vector3 => arm.mid.clone().addScaledVector(fore, this.from(`elbow${S}`, n).length());
    this.put(`shoulder${S}`, shoulder, between(chest.turn, upper));
    this.put(`upper${S}`, shoulder, upper);
    this.put(`elbow${S}`, arm.mid, between(upper, lower));
    this.put(`fore${S}`, arm.mid, lower);
    this.put(`tw1${S}`, on(`tw1${S}`), between(lower, twisted));
    this.put(`tw2${S}`, on(`tw2${S}`), between(lower, twisted, 0.9));
    this.put(`hand${S}`, arm.end, hand);
    this.wrist[S].copy(arm.end);
    this.hand[S].copy(hand);
    this.fore[S].copy(fore);
    this.fingers(S, S === 'R' ? p.rg : p.lg);
  }

  /** Where an arm goes for a pose and a hold, with what is left of `slip`. */
  private solve(S: Side, p: Channels, hold: Hold | undefined, slip: (Reach & { t: number }) | null): Reach & { shoulder: Vector3; arm: { mid: Vector3; end: Vector3 }; fore: Vector3 } {
    const s = signOf(S);
    const sx = this.who.shoulders;
    const { chest } = this;
    const left = slip ? 1 - smooth(0, SLIP_SEC, slip.t) : 0;
    const [x, y, z, ex, ey, ez] = S === 'R' ? [p.rx, p.ry, p.rz, p.rex, p.rey, p.rez] : [p.lx, p.ly, p.lz, p.lex, p.ley, p.lez];
    const free = this.onChest(x, y, z);
    const out = new Vector3(ex, ey, ez).applyQuaternion(chest.turn);
    if (slip) out.addScaledVector(slip.out, left);
    const upright = chest.turn.clone().invert();
    let [to, hand, fore] = [free, new Quaternion(), this.fore[S].clone()];
    let shoulder = new Vector3();
    let arm = { mid: new Vector3(), end: new Vector3() };
    // The shoulder goes along with the hand, and the hand's place depends on how the forearm lies: a few times over is near enough.
    for (let i = 0; i < 3; i++) {
      if (hold) {
        const thumb = hold.thumb.clone().normalize();
        const fingers = (hold.fingers ?? fore).clone();
        fingers.addScaledVector(thumb, -fingers.dot(thumb));
        if (fingers.lengthSq() < 0.01) fingers.copy(this.fore[S]).addScaledVector(thumb, -this.fore[S].dot(thumb));
        hand = axes(fingers, thumb).multiply(ARM_BACK[S]);
        if (hold.at) to = free.clone().lerp(hold.at().sub(palmAt(S).applyQuaternion(hand)), hold.k);
      }
      const goal = slip ? to.clone().addScaledVector(slip.to, left) : to;
      const way = goal.clone().sub(this.onChest(s * sx, BODY.shoulder, 0)).applyQuaternion(upright).divideScalar(BODY.upper + BODY.fore);
      const [up, across] = [smooth(-0.1, 1, way.y), smooth(0.1, -0.9, way.x * s)];
      shoulder = this.onChest(s * (sx - 0.022 * up - 0.01 * across), BODY.shoulder + 0.045 * up + p.shrug, -0.035 * smooth(0.2, 1, -way.z) - 0.02 * across);
      arm = reach(shoulder, goal, BODY.upper, BODY.fore, out);
      fore = arm.end.clone().sub(arm.mid).normalize();
    }
    const lower = axes(fore, out.clone().negate()).multiply(ARM_BACK[S]);
    hand = hold ? between(lower, hand, hold.k) : lower;
    if (slip) hand.premultiply(new Quaternion().slerp(slip.hand, left));
    return { to: arm.end, hand, out, shoulder, arm, fore };
  }

  /** `bent`: 0 flat, 1 a fist. */
  private fingers(S: Side, bent: number): void {
    const [at, hand] = [this.wrist[S], this.hand[S]];
    const curl = ALONG[S].clone().cross(PALM[S]).normalize();
    const over = AHEAD.clone().cross(PALM[S]).normalize();
    const first = hand.clone().multiply(about(curl, 1.35 * bent));
    const knuckle = this.from(`hand${S}`, `f1${S}`).applyQuaternion(hand).add(at);
    this.put(`f1${S}`, knuckle, first);
    this.put(`f2${S}`, this.from(`f1${S}`, `f2${S}`).applyQuaternion(first).add(knuckle), first.clone().multiply(about(curl, 1.65 * bent)));
    this.put(`thumb${S}`, this.from(`hand${S}`, `thumb${S}`).applyQuaternion(hand).add(at), hand.clone().multiply(about(over, 0.75 * bent)).multiply(about(curl, 0.35 * bent)));
  }

  private leg(S: Side, p: Channels): void {
    const s = signOf(S);
    const [x, y, z, yaw, lift] = S === 'R' ? [p.Rx, p.Ry, p.Rz, p.Rw, p.Rh] : [p.Lx, p.Ly, p.Lz, p.Lw, p.Lh];
    const pelvis = this.who.bones.pelvis;
    const hip = new Vector3(s * BODY.hipX, BODY.hip - BODY.pelvis, 0).applyQuaternion(pelvis.quaternion).add(pelvis.position);
    const flat = about(Y, yaw);
    let [heel, foot, ankle] = [lift, flat, new Vector3()];
    for (let i = 0; i < 26; i++) { // the heel comes up when the leg is too short
      foot = flat.clone().multiply(about(X, -heel));
      const pivot = new Vector3(0, 0, heel > 0 ? BODY.ball : 0.05);
      ankle = new Vector3(0, BODY.ankle, 0).sub(pivot).applyQuaternion(foot).add(pivot.applyQuaternion(flat)).add(new Vector3(x, y, z));
      if (ankle.distanceTo(hip) < (BODY.thigh + BODY.shin) * 0.994 || heel >= 1.2) break;
      heel = Math.max(heel, 0) + 0.05;
    }
    const ahead = AHEAD.clone().applyQuaternion(flat).lerp(AHEAD.clone().applyQuaternion(pelvis.quaternion), 0.4).add(new Vector3(s * 0.12, 0.2, 0));
    const { mid, end } = reach(hip, ankle, BODY.thigh, BODY.shin, ahead);
    const thigh = axes(mid.clone().sub(hip), ahead).multiply(LEG_BACK);
    const shin = axes(end.clone().sub(mid), ahead).multiply(LEG_BACK);
    this.put(`hip${S}`, hip, between(pelvis.quaternion, thigh));
    this.put(`thigh${S}`, hip, thigh);
    this.put(`knee${S}`, mid, between(thigh, shin));
    this.put(`shin${S}`, mid, shin);
    this.put(`foot${S}`, end, foot);
    this.put(`toe${S}`, this.from(`foot${S}`, `toe${S}`).applyQuaternion(foot).add(end), heel > 0 && y < 0.03 ? flat : between(foot, flat, 0.35));
  }

  private look(p: Channels): void {
    const { uEye, uLid, uBrow, uLook, uMouth } = this.who.face;
    uEye.value.set(clamp(p.eye * 0.87, 0, 1), clamp(p.arc, 0, 1));
    uLid.value.set(clamp(p.focus - p.sad, -1, 1), clamp(p.low, 0, 1));
    uBrow.value.set(p.brow, p.focus * 0.8 - p.sad);
    uLook.value.set(clamp(p.gx, -1, 1), clamp(p.gy, -1, 1));
    uMouth.value.set(clamp(p.smile, -1, 1), clamp(p.open, 0, 1));
  }

  /** Where the hand holds things now. */
  grip(S: Side): Vector3 { return palmAt(S).applyQuaternion(this.hand[S]).add(this.wrist[S]); }
}
