// From a body of solid parts to what one sees: every bone is put where its part is. And how they get up from wherever they lie.
import { Euler, Quaternion, Vector3 } from 'three';
import type { BoneName } from '../../../core/render/person/bones.ts';
import { STAND, type Channels, type Part as Some } from '../../../core/render/person/channels.ts';
import { trunkOf, type Mover } from '../../../core/render/person/mover.ts';
import type { Person } from '../../../core/render/person/person.ts';
import { lowest, PARTS, placed, V, type Part, type Seg } from './ragdoll.ts';

const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x)), smooth = (x: number): number => { const k = clamp(x); return k * k * (3 - 2 * k); };
const half = (a: Quaternion, b: Quaternion, k = 0.5): Quaternion => a.clone().slerp(b, k);

/** How the bones are now. */
export function segOf(who: Person): Seg { return { at: who.bones.pelvis.position.clone(), q: Object.fromEntries(PARTS.map((n) => [n, who.bones[n].quaternion.clone()])) as Record<Part, Quaternion> }; }
/** The bones of a written pose, without showing it. */
export function segFor(who: Person, mover: Mover, p: Channels): Seg { mover.lifted.R = mover.lifted.L = true; mover.trunk(p); for (const S of ['R', 'L'] as const) { mover.arm(S, p, undefined, 1); mover.leg(S, p); } return segOf(who); }
export function blend(a: Seg, b: Seg, k: number): Seg { return { at: a.at.clone().lerp(b.at, k), q: Object.fromEntries(PARTS.map((n) => [n, half(a.q[n], b.q[n], k)])) as Record<Part, Quaternion> }; }
/** Nothing of them is in the floor. */
export function onFloor(s: Seg, who: Person): Seg { const low = lowest(s, who.rest); if (low < 0) s.at.y -= low; return s; }

/** Puts all bones where the parts are; joints are turned half way, so that they keep their width. */
export function drape(who: Person, mover: Mover, s: Seg, face: Some, dt: number): void {
  const { rest, bones } = who, at = placed(s, rest), { q } = s, done = new Set<BoneName>(), put = (n: BoneName, p: Vector3, t: Quaternion): void => { bones[n].position.copy(p); bones[n].quaternion.copy(t); done.add(n); }, on = (n: BoneName, part: Part, t: Quaternion = q[part]): void => put(n, rest[n].clone().sub(rest[part]).applyQuaternion(q[part]).add(at[part]), t);
  on('pelvis', 'pelvis'); on('spine', 'spine'); on('chest', 'chest'); on('head', 'head'); put('neck', rest.neck.clone().sub(rest.chest).applyQuaternion(q.chest).add(at.chest).lerp(rest.neck.clone().sub(rest.head).applyQuaternion(q.head).add(at.head), 0.35), half(q.chest, q.head));
  for (const S of ['R', 'L'] as const) {
    const [u, f, t, k, o] = [`upper${S}`, `fore${S}`, `thigh${S}`, `shin${S}`, `foot${S}`] as [Part, Part, Part, Part, Part];
    on(`shoulder${S}`, u, half(q.chest, q[u])); on(`upper${S}`, u); on(`elbow${S}`, f, half(q[u], q[f])); on(`fore${S}`, f); on(`tw1${S}`, f); on(`tw2${S}`, f); on(`hand${S}`, f);
    on(`hip${S}`, t, half(q.pelvis, q[t])); on(`thigh${S}`, t); on(`knee${S}`, k, half(q[t], q[k])); on(`shin${S}`, k); on(`foot${S}`, o); on(`toe${S}`, o);
    mover.wrist[S].copy(bones[`hand${S}`].position); mover.hand[S].copy(q[f]); mover.fingers(S, 1);
  }
  mover.chest.at.copy(at.chest); mover.chest.turn.copy(q.chest); mover.loose.update(dt); tailUp(who);
  const p: Channels = { ...STAND, hx: s.at.x, hy: s.at.y - 0.888, hz: s.at.z, ...face }; for (const S of ['R', 'L'] as const) { const b = at[`foot${S}`]; p[`${S}x`] = b.x; p[`${S}z`] = b.z; p[`${S}y`] = Math.max(0, b.y - 0.06); } mover.shade.show(p); mover.look(p);
}
/** Hair does not hang through the floor. */
function tailUp(who: Person): void { if (who.who.style !== 'tail') return; for (const n of ['tail1', 'tail2', 'tail3'] as const) { const b = who.bones[n]; if (b.position.y < 0.035) b.position.y = 0.035; } }

/** A place for a wrist, as the numbers of a pose have it. */
function hand(c: Channels, S: 'R' | 'L', x: number, y: number, z: number, ex: number, ey: number, ez: number): void { const { chest, high } = trunkOf(c), h = V(x, y, z).sub(chest).applyQuaternion(high.clone().invert()), e = V(ex, ey, ez).applyQuaternion(high.clone().invert()), n = S === 'R' ? 'r' : 'l', k = c as unknown as Record<string, number>; k[`${n}x`] = h.x; k[`${n}y`] = h.y + 1.16; k[`${n}z`] = h.z; k[`${n}ex`] = e.x; k[`${n}ey`] = e.y; k[`${n}ez`] = e.z; }
const pose = (o: Some, r: [number, number, number, number, number, number], l: [number, number, number, number, number, number]): Channels => { const c = { ...STAND, rg: 1, lg: 1, ...o } as Channels; hand(c, 'R', ...r); hand(c, 'L', ...l); return c; };
// From the back: they come up on one arm, get the feet under them, and push off. The hips are at z = 0 as they sit, and the feet are ahead.
const SIT = pose({ hy: -0.765, hbend: -0.3, cbend: 0.12, htilt: -0.08, ctilt: -0.14, hyaw: -0.12, cyaw: -0.25, nbend: 0.3, Rx: 0.17, Rz: -0.5, Rw: -0.25, Lx: -0.15, Lz: -0.62, Lw: 0.3, Lh: -0.25 }, [0.34, 0.13, 0.3, 0.3, 0, 1], [-0.24, 0.42, -0.36, -1, 0, 0.2]);
const SQUAT = pose({ hz: -0.3, hy: -0.52, hbend: 0.55, cbend: 0.8, hyaw: -0.1, cyaw: -0.1, nbend: -0.25, Rx: 0.17, Rz: -0.38, Rw: -0.25, Rh: 0.3, Lx: -0.15, Lz: -0.5, Lw: 0.25 }, [0.3, 0.14, -0.6, 1, 0.2, 0.3], [-0.2, 0.56, -0.62, -1, 0, 0.1]);
// From the belly: the arms push the chest up, one foot comes ahead, and they push off the knee.
const PUSH = pose({ hz: 0.12, hy: -0.47, hbend: 1.12, cbend: 1.02, nbend: -0.45, Rx: 0.14, Rz: 0.62, Rh: 1.2, Lx: -0.14, Lz: 0.6, Lh: 1.2 }, [0.24, 0.14, -0.4, 1, 0.3, 0.5], [-0.24, 0.14, -0.4, -1, 0.3, 0.5]);
const KNEEL = pose({ hz: 0, hy: -0.43, hbend: 0.3, cbend: 0.5, hyaw: -0.1, cyaw: 0.05, nbend: -0.1, Rx: 0.13, Rz: 0.42, Rh: 1.15, Lx: -0.13, Lz: -0.3, Lw: 0.15 }, [0.28, 0.14, -0.3, 1, 0.1, 0.4], [-0.15, 0.58, -0.34, -1, 0.1, 0.2]);

/** Getting up: made once for how they lie. `yaw`: how much the way they will face differs from the person's space they fell in. */
export class Rise {
  static readonly sec = 2.1; readonly yaw: number; readonly hip: Vector3; readonly prone: boolean; private readonly lay: Seg; private readonly first: Channels; private readonly second: Channels;
  constructor(lay: Seg) {
    const up = V(0, 1, 0).applyQuaternion(lay.q.chest), front = V(0, 0, -1).applyQuaternion(lay.q.chest); this.prone = front.y < -0.15; const way = up.setY(0).multiplyScalar(this.prone ? 1 : -1); this.yaw = way.lengthSq() > 0.02 ? Math.atan2(-way.x, -way.z) : 0;
    this.hip = lay.at.clone().setY(0); const back = new Quaternion().setFromEuler(new Euler(0, -this.yaw, 0)); this.lay = { at: lay.at.clone().sub(this.hip).applyQuaternion(back), q: Object.fromEntries(PARTS.map((n) => [n, back.clone().multiply(lay.q[n])])) as Record<Part, Quaternion> }; [this.first, this.second] = this.prone ? [PUSH, KNEEL] : [SIT, SQUAT];
  }
  /** The arms on the way up: the gloves go straight to where they are wanted, over the floor and not through it. */
  private arms(s: Seg, k: number, who: Person, mover: Mover, end: Seg): Seg {
    const { rest } = who, now = placed(s, rest), was = placed(this.lay, rest), to = placed(end, rest), w = smooth(k * 3); mover.chest.at.copy(now.chest); mover.chest.turn.copy(s.q.chest); const c = { ...STAND } as Channels, up = s.q.chest.clone().invert();
    for (const S of ['R', 'L'] as const) {
      const f = `fore${S}` as Part, u = `upper${S}` as Part, wrist = (x: Seg, at: Record<Part, Vector3>): Vector3 => rest[`hand${S}`].clone().sub(rest[f]).applyQuaternion(x.q[f]).add(at[f]), out = (x: Seg, at: Record<Part, Vector3>): Vector3 => at[f].clone().sub(at[u].clone().lerp(wrist(x, at), 0.5)).normalize(), h = wrist(this.lay, was).lerp(wrist(end, to), k), e = out(this.lay, was).lerp(out(end, to), k); h.y = Math.max(0.1, h.y + Math.sin(k * Math.PI) * 0.06); e.y += 0.25 * Math.sin(k * Math.PI);
      const l = h.sub(now.chest).applyQuaternion(up); e.applyQuaternion(up); const n = S === 'R' ? 'r' : 'l', o = c as unknown as Record<string, number>; o[`${n}x`] = l.x; o[`${n}y`] = l.y + 1.16; o[`${n}z`] = l.z; o[`${n}ex`] = e.x; o[`${n}ey`] = e.y; o[`${n}ez`] = e.z;
      mover.arm(S, c, undefined, 1); for (const p of [u, f]) s.q[p].slerp(who.bones[p].quaternion, w);
    } return s;
  }
  /** `t`: s since they began; `to`: how they will stand. */
  at(t: number, who: Person, mover: Mover, to: Channels): Seg {
    const { first, second } = this; if (t < 0.8) { const k = smooth(t / 0.8), end = segFor(who, mover, first); return this.arms(onFloor(blend(this.lay, end, k), who), k, who, mover, end); }
    const mix = (a: Channels, b: Channels, k: number, step: number): Channels => { const c = { ...a }; for (const n of Object.keys(c) as (keyof Channels)[]) c[n] = a[n] + (b[n] - a[n]) * k; for (const S of ['R', 'L'] as const) c[`${S}y`] += Math.sin(k * Math.PI) * step * Math.min(1, Math.hypot(a[`${S}x`] - b[`${S}x`], a[`${S}z`] - b[`${S}z`]) * 3); return c; };
    return segFor(who, mover, t < 1.4 ? mix(first, second, smooth((t - 0.86) / 0.54), 0.07) : mix(second, to, smooth((t - 1.44) / 0.62), 0.05));
  }
}
