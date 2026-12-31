// Where a player stands for a shot at pool, and how the hands are on the cue. The cue leads: the feet go beside its line, the left hand makes a bridge for it on the table, the right one has it by the butt.
import { CylinderGeometry, Group, Mesh, Quaternion, TorusGeometry, Vector3 } from 'three';
import { matte } from '../../../core/render/kit.ts';
import { BODY } from '../../../core/render/person/bones.ts';
import { STAND, type Channels, type Part } from '../../../core/render/person/channels.ts';
import { trunkOf } from '../../../core/render/person/mover.ts';
import type { Pose } from '../../../core/render/person/strokes.ts';
import { mk, type Athlete, type Grab } from '../../../core/render/person/athlete.ts';
import { clamp, mix as lerp, smooth } from '../../../core/render/ease.ts';
import { T } from '../rules.ts';
import { wayOf as way } from '../sim.ts';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** The cue is this long, m, and the dark part begins here. */
export const CUE = { long: 1.35, butt: 0.92 } as const;
const RAIL = { from: 0.03, to: 0.24, high: 0.062 } as const, UP = v(0, 1, 0);
export function makeCue(butt: string): Group { const g = new Group(), n = CUE.long - CUE.butt, r = (k: number): number => lerp(0.0085, 0.018, k / CUE.long), rod = (a: number, b: number, c: string, s: number, k = 1): Mesh => { const o = new Mesh(new CylinderGeometry(r(a) * k, r(b) * k, b - a, 18).rotateX(Math.PI / 2).translate(0, 0, (a + b) / 2), matte(c, s));
o.castShadow = true;
return o;
};
g.add(rod(0, CUE.butt, '#e9c48c', 0.35), rod(CUE.butt, CUE.butt + n - 0.03, butt, 0.3), rod(CUE.butt - 0.014, CUE.butt + 0.014, '#fff4dc', 0.3, 1.06), rod(CUE.long - 0.034, CUE.long, '#20222a', 0.6, 1.1), rod(-0.004, 0.022, '#fff4dc', 0.3, 1.04), rod(-0.014, -0.002, '#2f86ff', 0.8, 1.04));
return g;
}
/** The long stick with a little arch at its end, for a white ball no hand can get to. Its head is the origin and it goes along +z. */
export function makeRest(): Group { const g = new Group(), rod = new Mesh(new CylinderGeometry(0.0085, 0.012, 1.5, 14).rotateX(Math.PI / 2).translate(0, 0.012, 0.76), matte('#c98d4e', 0.35)), arch = new Mesh(new TorusGeometry(0.034, 0.0075, 10, 24, Math.PI).translate(0, 0.024, 0), matte('#d9b15c', 0.3));
for (const s of [-1, 1]) { const leg = new Mesh(new CylinderGeometry(0.0075, 0.0095, 0.026, 10).translate(s * 0.034, 0.012, 0), matte('#d9b15c', 0.3));
g.add(leg);
} g.add(rod, arch);
g.traverse((o) => { o.castShadow = true; });
return g;
}

/** How high the table is there, m, or null beside it. */
const top = (x: number, z: number): number | null => { const o = Math.max(Math.abs(x) - T.x, Math.abs(z) - T.z);
return o > RAIL.to ? null : T.high + (o > -RAIL.from ? RAIL.high : 0);
};
export interface Stance { x: number;
z: number;
/** which way they look */ face: number;
/** from the white ball back to the bridge, and to the right hand */ b: number;
g: number;
/** the cue goes up to the back by so much */ slope: number;
/** the table under the bridge */ y: number;
/** a rest does what the hand cannot, and the left hand has it here */ rest: Vector3 | null;
pose: Pose }
const body = (bend: number, far: boolean, yaw = 0): Part => ({ hy: -0.05, hz: 0.05, hbend: bend * 0.72, cbend: bend, hyaw: far ? -0.1 + yaw * 0.5 : -0.35, cyaw: far ? -0.05 + yaw : -0.32, ctilt: -0.1, nbend: 0, focus: 0.7, smile: 0.1, rg: 0.92, ...(far ? { rex: 1.2, rey: 0, rez: 0.45 } : { rex: 0.5, rey: -0.35, rez: 1 }), lex: -0.7, ley: -0.2, lez: -0.25 });
/** How deep a place, in the person's own space, is in their body: 0 outside, 1 in the middle. */
export function inBody(c: Channels | ReturnType<typeof trunkOf>, at: Vector3, wide: number): number { const { hips, chest, low, high } = 'low' in c && typeof c.low !== 'number' ? (c as ReturnType<typeof trunkOf>) : trunkOf(c as Channels), k = (q: Vector3, x: number, z: number): number => Math.max(0, 1 - Math.hypot(q.x / x, q.z / z)), up = at.clone().sub(chest).applyQuaternion(high.clone().invert()), down = at.clone().sub(hips).applyQuaternion(low.clone().invert());
return Math.max(up.y > -0.1 && up.y < 0.25 ? k(up, wide * 1.12, 0.135) : 0, down.y > -0.1 && down.y < 0.2 ? k(down, wide * 1.12, 0.145) : 0);
}
/** From the ball to where the hand lies, m: on the cloth or on the rail, not half on each. */
function bridge(c: { x: number; z: number }, d: { x: number; z: number }, want: number): { b: number;
y: number } { let best = { b: want, y: T.high as number }, least = Infinity;
for (let b = 0.2; b <= 0.46; b += 0.01) { const a = [b - 0.07, b, b + 0.06].map((q) => top(c.x - d.x * q, c.z - d.z * q)), y = Math.max(...a.map((q) => q ?? 0)), cost = Math.abs(b - want) + (a[0] !== a[1] ? 0.12 : 0) + (a[1] !== a[2] && a[2] !== null ? 0.06 : 0) + (a[1] === null ? 1 : 0);
if (cost < least) { least = cost;
best = { b, y: y || T.high };
} } return best;
}
const slopeAt = (y: number, b: number): number => Math.max(0.07, Math.atan2(y + (y > T.high ? 0.046 : 0.056) - (T.high + T.r + 0.012), b + T.r));
/** `free`: only the arms are seen, so the table is not in the way of the feet. */
export function stanceFor(c: { x: number; z: number }, turn: number, tall: number, shoulders: number, free = false): Stance {
  if (free) return attempt(c, turn, tall, shoulders, 0.1, true)!.st;
let best: { st: Stance;
bad: number } | null = null;
const take = (o: { st: Stance; bad: number } | null): void => { if (o && (!best || o.bad < best.bad - 0.004)) best = o;
}, all = (): { st: Stance;
bad: number } | null => best;
  for (let side = 0.22; side < 0.4; side += 0.02) take(attempt(c, turn, tall, shoulders, side, false));
if ((all()?.bad ?? 1) < 0.02) return all()!.st;
  for (const g of [1.2, 1.05, 0.92]) for (const behind of [0.26, 0.1, 0.42]) for (const side of [0.24, 0.32, 0.4]) { take(attempt(c, turn, tall, shoulders, side, false, { g, behind }));
if ((all()?.bad ?? 1) < 0.004) return all()!.st;
}
  // The hard ones: from any side of the table.
  if (all()!.bad > 0.02) for (const edge of [0, 1, 2, 3]) for (const g of [1.2, 1, 0.8]) for (const behind of [0.3, 0.05, -0.2]) for (const side of [0.24, 0.4]) take(attempt(c, turn, tall, shoulders, side, false, { g, behind, edge }));
return all()!.st;
}
/** With the feet this far to the left of the line; `bad`: how far the hands fall short, and how much of the cue is in the body. */
function attempt(c: { x: number; z: number }, turn: number, tall: number, shoulders: number, side: number, free: boolean, far?: { g: number; behind: number; edge?: number }): { st: Stance;
bad: number } | null {
  const d = way(turn), r = { x: -d.z, z: d.x }, X = T.x + RAIL.to + 0.15, Z = T.z + RAIL.to + 0.15, out = (x: number, z: number): boolean => Math.abs(x) >= X || Math.abs(z) >= Z, at = (s: number): { x: number;
z: number } => ({ x: c.x - d.x * s - r.x * side, z: c.z - d.z * s - r.z * side });
  let s = free ? 1.24 : 1.1;
if (!free) while (s < 1.46 && !out(at(s).x, at(s).z)) s += 0.02;
const near = !far;
if (near && !free && !out(at(s).x, at(s).z)) return null;
const { b, y } = bridge(c, d, free ? 0.21 : near ? clamp(s - 0.84, 0.25, 0.44) : 0.3);
let p = at(s), face = turn, g = Math.min(1.2, s - 0.12), rest: Vector3 | null = null;
  if (far) {
    // Beside the table, as near as may be to where the right hand wants to be.
    g = far.g;
const t = { x: c.x - d.x * (g + far.behind) - r.x * side, z: c.z - d.z * (g + far.behind) - r.z * side };
if (out(t.x, t.z)) p = t;
else { const [ex, ez] = [X - Math.abs(t.x), Z - Math.abs(t.z)];
p = far.edge !== undefined ? (far.edge < 2 ? { x: (far.edge * 2 - 1) * X, z: t.z } : { x: t.x, z: (far.edge * 2 - 5) * Z }) : ex < ez ? { x: Math.sign(t.x || -r.x) * X, z: t.z } : { x: t.x, z: Math.sign(t.z || 1) * Z };
}
    const m = { x: c.x - d.x * 0.5 - p.x, z: c.z - d.z * 0.5 - p.z }, l = Math.hypot(m.x, m.z), k = 0.55;
face = Math.atan2(d.x * (1 - k) + (m.x / l) * k, -(d.z * (1 - k) + (m.z / l) * k));
  }
  const f = way(face), q = { x: -f.z, z: f.x }, slope = slopeAt(y, b), local = (w: Vector3): Vector3 => { const x = w.x - p.x, z = w.z - p.z;
return v(x * q.x + z * q.z, w.y, -(x * f.x + z * f.z)).divideScalar(tall);
}, on = (u: number): Vector3 => v(c.x - d.x * (T.r + u), T.high + T.r + 0.012 + Math.tan(slope) * u, c.z - d.z * (T.r + u));
  if (!near) { const h = v(p.x + f.x * 0.5 - q.x * 0.24, 0, p.z + f.z * 0.5 - q.z * 0.24);
h.y = (top(h.x, h.z) ?? T.high + RAIL.high) + 0.025;
rest = h;
}
  // Bend down as little as gets both hands there and the body off the cue.
  const R = local(on(g)).add(v(0, 0.075, 0)), L = rest ? local(rest).add(v(0, 0.05, 0.05)) : local(v(c.x - d.x * (b + 0.08) - r.x * 0.03, y + 0.03, c.z - d.z * (b + 0.08) - r.z * 0.03)), stick = [...Array(20)].map((_, i) => local(on(0.4 + ((CUE.long - 0.14) * i) / 19)));
let pose = body(1, !near), least = Infinity;
  for (const yaw of near ? [0] : [0, 0.35, 0.7]) for (let bend = 0.86; bend <= 1.46; bend += 0.05) { const o = body(bend, !near, yaw), ch = { ...STAND, ...o } as Channels, tr = trunkOf(ch), { chest, high } = tr, arm = (S: number, w: Vector3): number => v(S * shoulders, BODY.shoulder - BODY.chest, 0).applyQuaternion(high).add(chest).distanceTo(w), over = Math.max(0, arm(1, R) - 0.485) + Math.max(0, arm(-1, L) - 0.5) + (free ? 0 : Math.max(...stick.map((w) => inBody(tr, w, shoulders))) * 0.35);
if (over < least - 1e-3) { least = over;
pose = o;
} }
  return { bad: least, st: { x: p.x, z: p.z, face: -face, b, g, slope, y, rest, pose: mk({ ...pose, lg: rest ? 0.85 : 0.04 }, [R.x, R.y, R.z], [L.x, L.y, L.z], [0, 0.06, -1], [0, 1, 0]) } };
}

/** Upright beside them, the butt on the floor. */
export const WAITS = mk({ hy: -0.02, smile: 0.4, rg: 0.9, lg: 0.35, rex: 0.9, rey: -0.6 }, [0.3, 1.06, -0.24], [-0.27, 0.9, -0.08], [0.05, 1, -0.05]);
/** One player's cue: in the hand all the time, upright while they wait, and down on the line when they shoot. */
export class Cueing {
  readonly cue: Group;
readonly rest = makeRest();
/** 0 upright, 1 on the line */ k = 0;
private aimed = 0;
  constructor(readonly who: Athlete, butt: string) { this.cue = makeCue(butt);
this.rest.visible = false;
}
  /** `st`: how they stand for the shot, null when there is none. `back`: the cue drawn back, m; less than 0 is on through the ball. Gives what each hand holds. */
  update(dt: number, st: Stance | null, c: { x: number; z: number }, turn: number, back: number, side: number, high: number, now = false): { R: Grab;
L?: Grab } {
    const { who } = this, d = way(turn), r = v(-d.z, 0, d.x), on = st !== null;
this.aimed = now ? (on ? 1 : 0) : clamp(this.aimed + (on ? dt : -dt) / 0.45, 0, 1);
const k = this.k = smooth(this.aimed);
    const lift = 0.05 * clamp(who.speed, 0, 1), up = 0.99 * who.tall, stand = who.world(v(0.3, 0, -0.27)).setY(up + lift), eUp = v(0, -1, 0).add(who.world(v(0, 0, 1)).sub(who.world(v(0, 0, 0))).multiplyScalar(-0.06)).normalize(), gUp = CUE.long - up;
let grip = stand, e = eUp, g = gUp;
    if (st) this.last = { tip: v(c.x - d.x * (T.r + 0.016 + back), 0, c.z - d.z * (T.r + 0.016 + back)).addScaledVector(r, side * T.r * 0.6).setY(T.high + T.r + 0.012 + high * T.r * 0.55 + Math.tan(st.slope) * back), e: v(-d.x, Math.tan(st.slope) - (high * T.r * 0.55) / (st.b + T.r), -d.z).normalize(), st, d, r };
    const a = this.last;
if (a && k > 0) { grip = stand.clone().lerp(a.tip.clone().addScaledVector(a.e, a.st.g), k);
grip.y += 0.12 * Math.sin(Math.PI * k);
e = v(0, 0, 1).applyQuaternion(new Quaternion().setFromUnitVectors(v(0, 0, 1), eUp).slerp(new Quaternion().setFromUnitVectors(v(0, 0, 1), a.e), k));
g = lerp(gUp, a.st.g, k);
}
    this.cue.position.copy(grip).addScaledVector(e, -g);
this.cue.quaternion.setFromUnitVectors(v(0, 0, 1), e);
const holds: { R: Grab;
L?: Grab } = { R: { at: grip, thumb: e.clone().negate(), k: 1 } };
this.rest.visible = false;
    if (a && k > 0.35) { const w = smooth((k - 0.35) / 0.6), { st: t } = a;
      if (t.rest) { const head = v(c.x - a.d.x * (T.r + t.b), t.y, c.z - a.d.z * (T.r + t.b)), z = t.rest.clone().sub(head).normalize();
this.rest.visible = who.group.visible && k > 0.6 && on;
this.rest.position.copy(head);
this.rest.quaternion.setFromUnitVectors(v(0, 0, 1), z);
holds.L = { at: t.rest.clone().add(v(0, 0.012, 0)), thumb: z.clone().negate(), k: w };
}
      // Flat on the table, a little left of the cue: it runs between the thumb, which is up, and the first finger.
      else holds.L = { at: v(c.x - a.d.x * (T.r + t.b), t.y + 0.004, c.z - a.d.z * (T.r + t.b)).addScaledVector(a.r, -0.034 + side * T.r * 0.5), thumb: a.r.clone().addScaledVector(UP, 0.36), fingers: v(a.d.x, -0.1, a.d.z).addScaledVector(a.r, 0.12), k: w };
}
    return holds;
  }
  private last: { tip: Vector3;
e: Vector3;
st: Stance;
d: { x: number;
z: number };
r: Vector3 } | null = null;
}
