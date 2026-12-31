import { Group, Mesh, MeshBasicMaterial, Object3D, Plane, Quaternion, RingGeometry, SkinnedMesh, Vector3, type Material } from 'three';
import { clamp, ease, mix, smooth } from '../ease.ts';
import { glad, sad } from './acts.ts';
import { alive, STAND, type Channels, type Part } from './channels.ts';
import { Flow } from './flow.ts';
import { Gaze } from './gaze.ts';
import { Mover, type Hold } from './mover.ts';
import { BIG, Person } from './person.ts';
import { Stride } from './stride.ts';
import type { ClipTime, PuppetView } from '../../stage/puppet.ts';
import { blend, channelsOf, makePose, nearest, poseOf, turnOf, TURN, type Pose, type Triple } from './strokes.ts';

/** The body, then where the right and the left hand are, as the player sees them (m; right, up, back), and for something in the right hand which way it points and faces. */
export const mk = (body: Part, R: Triple, L: Triple, along: Triple = [0, 0.9, -0.4], face: Triple = [0, 0, -1]): Pose => makePose({ rg: 0.2, lg: 0.2, ...body }, R, along, face, L);
const FLIP: readonly (keyof Channels)[] = ['hx', 'hyaw', 'htilt', 'cyaw', 'ctilt', 'nyaw', 'ntilt', 'rx', 'rex', 'lx', 'lex', 'Rx', 'Rw', 'Lx', 'Lw', 'gx'];
/** The same for a left-hander: every side changed. */
export function mirrored(p: Pose): Pose { const c = channelsOf(p), o = { ...c }; for (const [a, b] of [['r', 'l'], ['l', 'r']] as const) for (const n of ['x', 'y', 'z', 'ex', 'ey', 'ez', 'g']) (o as Record<string, number>)[a + n] = (c as Record<string, number>)[b + n]!; for (const [a, b] of [['R', 'L'], ['L', 'R']] as const) for (const n of ['x', 'y', 'z', 'w', 'h']) (o as Record<string, number>)[a + n] = (c as Record<string, number>)[b + n]!; for (const n of FLIP) o[n] = -o[n]; const q = turnOf(p); return poseOf(o, new Quaternion(q.x, -q.y, -q.z, q.w), 0.12); }
export interface Clip { /** seconds from the hit */ keys: readonly (readonly [at: number, Pose])[]; /** the feet, right and left, from the hips: to the right and behind, m; and how the hips are turned */ stance?: { R: readonly [number, number]; L: readonly [number, number]; yaw?: number }; /** which hand meets the ball, and how far from the hand along what it holds */ hand?: 'R' | 'L' | 'both'; tool?: number; /** a person's hit waits here, wound up, s before it */ wait?: number; /** between the hands, m */ apart?: number }
export const mirrorClip = (c: Clip): Clip => ({ ...c, keys: c.keys.map(([at, p]) => [at, mirrored(p)] as const), hand: c.hand === 'R' ? 'L' : c.hand === 'L' ? 'R' : c.hand, stance: c.stance && { R: [-c.stance.L[0], c.stance.L[1]], L: [-c.stance.R[0], c.stance.R[1]], yaw: -(c.stance.yaw ?? 0) } });
/** On a smooth path through the keys, quickest through the hit. */
function along(keys: Clip['keys'], u: number): Pose {
  let i = 0; while (i < keys.length - 2 && u > keys[i + 1]![0]) i++; const [a, b] = [keys[i]!, keys[i + 1]!], h = b[0] - a[0], t = clamp((u - a[0]) / h, 0, 1), near = nearest(new Quaternion(a[1][TURN], a[1][TURN + 1], a[1][TURN + 2], a[1][TURN + 3]), new Quaternion(b[1][TURN], b[1][TURN + 1], b[1][TURN + 2], b[1][TURN + 3])), to = [...b[1]]; [to[TURN], to[TURN + 1], to[TURN + 2], to[TURN + 3]] = [near.x, near.y, near.z, near.w];
  // A number that turns back at a key rests there: no arm swings through where it should stop.
  const slope = (j: number, n: number): number => { const [p, k, q] = [keys[j - 1], keys[j]!, keys[j + 1]]; if (!p || !q || (n >= TURN && n < TURN + 4)) return 0; const x = (k[1][n]! - p[1][n]!) / (k[0] - p[0]), y = (q[1][n]! - k[1][n]!) / (q[0] - k[0]); return x * y <= 0 ? 0 : (2 * x * y) / (x + y) * (k[0] === 0 ? 1.15 : 1); };
  const [t2, t3] = [t * t, t ** 3]; return a[1].map((v, n) => (2 * t3 - 3 * t2 + 1) * v + (t3 - 2 * t2 + t) * h * slope(i, n) + (3 * t2 - 2 * t3) * to[n]! + (t3 - t2) * h * slope(i + 1, n));
}
const UP = new Vector3(0, 1, 0);
/** How long a movement takes, for a match that knows nothing of its look. */
export const timeOf = (c: Clip): ClipTime => ({ from: c.keys[0]![0], wait: c.wait ?? -0.12, to: c.keys.at(-1)![0] });
export interface Look { /** what the eyes follow, in the world */ at?: Vector3 | null; /** where the ball is met, in the world, for the hand to be there */ meet?: Vector3 | null; /** more of the pose, on top */ add?: Part; calm?: number; /** one hand on something, such as a ball that is dribbled */ palm?: { S: 'R' | 'L'; at: Vector3; k: number } | null; /** a ball or so between both hands, in the world: they stay on it */ carry?: { at: Vector3; k: number; wide: number } | null; /** what each hand holds */ holds?: { R?: Grab; L?: Grab } }
/** One hand on a stick or on a table, in the world: where, which way the thumb's side is, and the fingers. */
export interface Grab { at: Vector3; thumb: Vector3; fingers?: Vector3; k: number }
export class Athlete {
  readonly group = new Group(); readonly person: Person; readonly mover: Mover; readonly stride = new Stride(); readonly tool = new Group(); private gaze = new Gaze(); private flow: Flow; private tq = new Quaternion(); private pose: Pose; private from: Pose; private fade = 1; private fadeSec = 0.14; clip: Clip | null = null; /** seconds from the hit */ u = 0; private at = { x: 0, z: 0 }; private time: number; turn: number; air = 0; private goal: { x: number; z: number } = { x: 0, z: 0 }; private soon: number | null = null; private spots = [{ x: 0.17, z: 0.03 }, { x: -0.17, z: -0.03 }]; private lean = 0; mood: 'glad' | 'sorry' | null = null; /** how the feet stand between the clips */ rest: { R: readonly [number, number]; L: readonly [number, number]; yaw?: number } | null = null; private moodAge = 0; private moodK = 0; private reach = new Vector3(); /** pushes the body off its pose, and springs back: x, z m, and a bend and a twist */ readonly jolt = { bend: 0, twist: 0, vb: 0, vt: 0 }; readonly mark: Mesh<RingGeometry, MeshBasicMaterial>; private skin: SkinnedMesh | null = null; private pre: SkinnedMesh | null = null;
  /** `clips`: the movements it knows, by name. */
  constructor(readonly slot: number, color: string, public ready: Pose, private readonly clips: Readonly<Record<string, Clip>> = {}, turn = 0) {
    this.person = new Person(slot, 'court'); this.person.dye.set(color); this.mover = new Mover(this.person); this.mover.steady = true; this.time = slot * 1.9; this.turn = turn; this.pose = [...ready]; this.from = [...ready]; this.flow = new Flow(channelsOf(ready)); this.tq.copy(turnOf(ready)); this.group.add(this.person.group); this.person.props.add(this.tool);
    this.mark = new Mesh(new RingGeometry(0.4, 0.5, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false })); this.mark.visible = false; this.person.group.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) this.skin = o as SkinnedMesh; });
  }
  get tall(): number { return this.person.who.tall; } get x(): number { return this.stride.root.x; } get z(): number { return this.stride.root.z; } get speed(): number { return Math.hypot(this.stride.velocity.x, this.stride.velocity.z); }
  /** See-through, for one's own player who stands before what one has to see; what is held stays solid. */
  ghost(k: number): void { const s = this.skin; if (!s) return; const m = s.material as Material; if (m.transparent !== k < 1) m.needsUpdate = true; if (k >= 1) { m.transparent = false; m.opacity = 1; s.renderOrder = 0; if (this.pre) this.pre.visible = false; return; } if (!this.pre) { this.pre = new SkinnedMesh(s.geometry, new MeshBasicMaterial({ colorWrite: false })); this.pre.bind(s.skeleton, s.bindMatrix); this.pre.frustumCulled = false; this.pre.renderOrder = 6; this.person.group.add(this.pre); } this.pre.visible = true; m.transparent = true; m.opacity = k; s.renderOrder = 7; }
  /** For one's own eyes: no head, and only what is on the plane's side of it and no higher than `top`; null: all of them. */
  cut(at: Plane | null, top = 1e3): void { const m = this.skin?.material as Material | undefined; for (const n of ['head', 'fringe', 'tail1', 'tail2', 'tail3'] as const) this.person.bones[n].scale.setScalar(at ? 1e-4 : BIG); if (!m) return; if (!m.clippingPlanes) { m.clippingPlanes = this.planes; m.needsUpdate = true; } if (at) this.planes[0]!.copy(at); else this.planes[0]!.set(UP, 1e3); this.planes[1]!.set(new Vector3(0, -1, 0), at ? top : 1e3); } private readonly planes = [new Plane(UP.clone(), 1e3), new Plane(new Vector3(0, -1, 0), 1e3)];
  private take(c: Clip | null): void { if (c === this.clip) return; this.from = [...this.pose]; this.fade = 0; this.fadeSec = c && this.u > -0.12 ? 0.07 : 0.15; this.clip = c; }
  /** What comes next has nothing to do with what was. */
  reset(): void { this.stride.reset(); this.clip = null; this.mood = null; this.moodK = 0; this.pose = [...this.ready]; this.fade = 1; this.flow.put(channelsOf(this.ready)); this.mover.reset(); this.gaze.reset(); }
  /** As the match has them now. */
  show(p: PuppetView, dt: number, look: Look = {}): void {
    const next = p.clip === null ? null : this.clips[p.clip] ?? null;
    this.at = { x: p.x, z: p.z };
    this.goal = { x: p.gx, z: p.gz };
    this.soon = p.soon;
    this.turn = p.turn;
    this.air = p.air;
    if (next && next === this.clip && p.u < this.u - 0.2) { this.from = [...this.pose]; this.fade = 0; this.fadeSec = 0.09; } // the same again
    this.u = p.u;
    this.take(next);
    this.feel(p.mood);
    this.update(dt, look);
  }
  private feel(m: 'glad' | 'sorry' | null): void { if (m === this.mood) return; this.mood = m; this.moodAge = 0; }
  shove(bend: number, twist = 0): void { this.jolt.vb += bend; this.jolt.vt += twist; }
  local(p: Vector3): Vector3 { const { x, z } = this.stride.root, c = Math.cos(this.turn), s = Math.sin(this.turn), dx = p.x - x, dz = p.z - z; return new Vector3(dx * c - dz * s, p.y, dx * s + dz * c).divideScalar(this.tall); }
  world(p: Vector3): Vector3 { const { x, z } = this.stride.root, c = Math.cos(this.turn), s = Math.sin(this.turn), a = p.x * this.tall, b = p.z * this.tall; return new Vector3(x + a * c + b * s, p.y * this.tall, z - a * s + b * c); }
  /** Where the hand is in the world. */
  hand(S: 'R' | 'L'): Vector3 { return this.world(this.mover.grip(S)); }
  private update(dt: number, look: Look): void {
    this.time += dt; const { stride, mover } = this, c0 = this.clip, u = this.u; this.moodK = clamp(this.moodK + (this.mood && !c0 && this.speed < 0.6 && this.air < 0.01 ? dt / 0.18 : -dt / 0.2), 0, 1); this.moodAge += this.moodK > 0 ? dt : 0;
    // The feet.
    const stance = c0?.stance && u > c0.keys[0]![0] && u < 0.32 ? c0.stance : this.moodK > 0 ? null : this.rest, rel = this.turnOf(stride.velocity), run = stride.run, way = this.speed > 0.6 ? clamp(rel, -1.2, 1.2) : 0; this.lean += (way * run * (stance ? 0.3 : 1) - this.lean) * ease(9, dt); const yaw = stance ? mix(stance.yaw ?? 0, this.lean * 0.8, run) : this.lean * 0.8, wide = mix(0.17, 0.1, run), near = c0 && u > -0.3 && u < 0.2 ? this.reach : null;
    this.spots.forEach((s, i) => { const side = i ? -1 : 1, [x, z] = stance ? (i ? stance.L : stance.R) : [side * wide * Math.cos(yaw), -side * wide * Math.sin(yaw) + side * 0.03], k = ease(15, dt); s.x = mix(s.x, x + (near ? near.x * 0.7 : 0), k); s.z = mix(s.z, z + (near ? near.z * 0.7 : 0), k); });
    const cs = Math.cos(this.turn), sn = Math.sin(this.turn), stride0 = { x: this.at.x, y: 0, z: this.at.z }; stride.update({ at: stride0, goal: { x: this.goal.x, y: 0, z: this.goal.z }, arriveIn: this.soon, yaw: this.turn + yaw, jump: this.air, home: (f, r) => { const s = this.spots[f]!, a = s.x * this.tall, b = s.z * this.tall; return { x: r.x + a * cs + b * sn, y: 0, z: r.z - a * sn + b * cs }; } }, dt); this.group.position.set(stride.root.x, 0, stride.root.z); this.person.group.rotation.y = this.turn; this.mark.position.set(stride.root.x, 0.014, stride.root.z);
    // The body between the clips.
    const base = channelsOf(this.ready), feels = this.moodK > 0 && this.mood, act = feels ? { ...STAND, ...(this.mood === 'glad' ? glad(this.slot, this.moodAge) : sad(this.slot, this.moodAge)) } : null, body = alive(act ? this.flow.act(act, this.moodAge, dt) : this.flow.step(base, dt), this.time, look.calm ?? 0.3, this.slot), beat = Math.sin(stride.phase * Math.PI * 2) * run * (1 - this.moodK), go = run * (1 - this.moodK);
    body.cyaw += this.lean * 0.35 + beat * 0.22; body.hyaw += this.lean * 0.8 - beat * 0.12; body.rx += 0.02 * go; body.rz += 0.1 * go - beat * 0.26; body.ry -= 0.03 * go; body.lz += 0.1 * go + beat * 0.26; body.ly -= 0.03 * go; this.tq.slerp(nearest(this.tq, turnOf(this.ready)), ease(11, dt)); let want = poseOf(body, this.tq, 0.12);
    if (c0) { const first = c0.keys[0]![0], last = c0.keys.at(-1)![0], k = Math.min(smooth((u - first + 0.02) / 0.16), 1 - smooth((u - last + 0.22) / 0.22)); want = blend(want, along(c0.keys, u), k); }
    this.fade = Math.min(1, this.fade + dt / this.fadeSec); this.pose = this.fade < 1 ? blend(this.from, want, smooth(this.fade)) : want; const c = channelsOf(this.pose); if (look.add) for (const [n, v] of Object.entries(look.add) as [keyof Channels, number][]) c[n] += v;
    // The run leans, the blow bends.
    const pl = this.rotate(stride.push.x, stride.push.z), loose = c0 ? smooth(Math.abs(u) / 0.14) : 1; c.cbend += clamp(-pl.z * 0.011, -0.2, 0.3) * loose + 0.07 * run; c.hbend += clamp(-pl.z * 0.006, -0.1, 0.16) * loose; c.ctilt += clamp(-pl.x * 0.011, -0.24, 0.24) * loose; c.htilt += clamp(-pl.x * 0.007, -0.16, 0.16) * loose; c.hy += (Math.cos(4 * Math.PI * (stride.phase - 0.16)) * -0.03 * run - run * 0.05) * loose + this.air / this.tall;
    const j = this.jolt, n = Math.max(1, Math.ceil(dt * 200)); for (let i = 0; i < n; i++) { const h = dt / n; j.vb += (-170 * j.bend - 15 * j.vb) * h; j.bend += j.vb * h; j.vt += (-170 * j.twist - 14 * j.vt) * h; j.twist += j.vt * h; } c.cbend -= j.bend; c.nbend -= j.bend * 0.9; c.hz += j.bend * 0.12; c.cyaw += j.twist * 0.6; c.nyaw += j.twist; c.ctilt += j.twist * 0.25;
    // To the ball: the hips give what the arm lacks.
    const meet = look.meet && c0?.hand ? this.local(look.meet) : null, w = meet ? smooth(1 - Math.abs(u) / 0.13) : 0, tool = c0?.tool ?? 0; this.reach.set(0, 0, 0); if (meet && u > -0.34 && u < 0.3) { const sh = new Vector3(c0!.hand === 'both' ? 0 : c0!.hand === 'L' ? -0.17 : 0.17, 1.38 + c.hy, 0), gap = meet.clone().sub(sh).sub(new Vector3(c.hx, 0, c.hz)), most = 0.5 + tool * 0.7, over = Math.max(0, gap.length() - most); if (over > 0) { gap.setLength(Math.min(0.42, over)); const q = smooth((u + 0.34) / 0.24) * (1 - smooth((u - 0.06) / 0.24)); this.reach.copy(gap).multiplyScalar(q); c.hx += this.reach.x; c.hz += this.reach.z; c.hy += clamp(this.reach.y, -0.24, 0.04); } }
    stride.feet.forEach((f, i) => { const s = this.local(new Vector3(f.at.x, 0, f.at.z)), lift = f.lift / this.tall, side = i ? -1 : 1, up = this.air > 0.02 ? 1 : 0; mover.lifted[i ? 'L' : 'R'] = !f.planted; const y = Math.atan2(Math.sin(f.yaw - this.turn), Math.cos(f.yaw - this.turn)) - side * 0.18 * (1 - run); if (i) Object.assign(c, { Lx: s.x, Lz: s.z + up * (c.Lz + 0.01), Ly: Math.max(0, c.Ly) + lift, Lw: y, Lh: f.roll + c.Lh * (1 - run) }); else Object.assign(c, { Rx: s.x, Rz: s.z + up * (c.Rz - 0.01), Ry: Math.max(0, c.Ry) + lift, Rw: y, Rh: f.roll + c.Rh * (1 - run) }); });
    const eyes = look.at && !feels ? this.local(look.at) : null; this.gaze.step(c, eyes && eyes.distanceTo(new Vector3(c.hx, 1.67 + c.hy, c.hz)) > 0.45 ? eyes : null, dt, 1); mover.over = 0; mover.shade.visible = this.air < 0.5; mover.trunk(c);
    const q = mover.chest.turn.clone().multiply(turnOf(this.pose)), dir = UP.clone().applyQuaternion(q), hands = { R: mover.onChest(c.rx, c.ry, c.rz), L: mover.onChest(c.lx, c.ly, c.lz) }, holds: { R?: Hold; L?: Hold } = {}, S = c0?.hand;
    if (this.tool.children.length) { const at = hands.R.clone(); if (meet && S === 'R') at.lerp(meet.clone().addScaledVector(dir, -tool), w); holds.R = { thumb: dir, k: 1, at: () => at.clone() }; }
    else if (meet && w > 0.01 && S) { for (const X of ['R', 'L'] as const) if (S === X || S === 'both') { const at = meet.clone(); if (S === 'both') at.x += (X === 'R' ? 1 : -1) * (c0!.apart ?? 0.1); else at.z += 0.06; c[X === 'R' ? 'rx' : 'lx'] = 0; const back = at.sub(mover.chest.at).applyQuaternion(mover.chest.turn.clone().invert()); const [nx, ny, nz] = X === 'R' ? (['rx', 'ry', 'rz'] as const) : (['lx', 'ly', 'lz'] as const), h = channelsOf(this.pose), low = 0.07; c[nx] = mix(h[nx], back.x, w); c[ny] = mix(h[ny], back.y + 1.16 - low, w); c[nz] = mix(h[nz], back.z, w); } }
    if (look.palm && look.palm.k > 0) { const X = look.palm.S, back = this.local(look.palm.at).sub(mover.chest.at).applyQuaternion(mover.chest.turn.clone().invert()), [nx, ny, nz] = X === 'R' ? (['rx', 'ry', 'rz'] as const) : (['lx', 'ly', 'lz'] as const), k = look.palm.k; c[nx] = mix(c[nx], back.x, k); c[ny] = mix(c[ny], back.y + 1.16, k); c[nz] = mix(c[nz], back.z + 0.05, k); }
    if (look.carry && look.carry.k > 0) { const b = this.local(look.carry.at); for (const X of ['R', 'L'] as const) { const s = X === 'R' ? 1 : -1, at = b.clone().add(new Vector3(s * look.carry.wide, -0.02, 0.02)); holds[X] = { thumb: new Vector3(s * 0.1, 0.55, 0.8), fingers: new Vector3(-s * 0.15, 0.5, -0.85), k: look.carry.k, at: () => at.clone() }; } }
    if (look.holds) for (const X of ['R', 'L'] as const) { const g = look.holds[X]; if (g && g.k > 0) { const at = this.local(g.at), way = (w: Vector3): Vector3 => { const o = this.rotate(w.x, w.z); return new Vector3(o.x, w.y, o.z); }; holds[X] = { thumb: way(g.thumb), ...(g.fingers ? { fingers: way(g.fingers) } : {}), k: g.k, at: () => at.clone() }; } }
    mover.limbs(c, dt, holds); this.tool.position.copy(this.person.outside(mover.grip('R'))); this.tool.quaternion.copy(q);
  }
  private rotate(x: number, z: number): { x: number; z: number } { const c = Math.cos(this.turn), s = Math.sin(this.turn); return { x: x * c - z * s, z: x * s + z * c }; }
  /** Which way they run against which way they look, rad, + = to the left; straight back counts as ahead. */
  private turnOf(v: { x: number; z: number }): number { const l = this.rotate(v.x, v.z), a = Math.atan2(-l.x, Math.abs(l.z)); return a; }
}
