// How a boxer moves. A pose is made of layers: how they stand and cover, a punch that goes from the floor through the hips to the glove, and on top of it what blows do to a body on springs.
import { Euler, Group, Quaternion, SkinnedMesh, Vector3, type Material } from 'three';
import { glad, sad } from '../../../core/render/person/acts.ts';
import type { BoneName } from '../../../core/render/person/bones.ts';
import { alive, STAND, type Channels, type Part } from '../../../core/render/person/channels.ts';
import { Feet } from '../../../core/render/person/feet.ts';
import { Flow } from '../../../core/render/person/flow.ts';
import { Gaze } from '../../../core/render/person/gaze.ts';
import { Mover, trunkOf } from '../../../core/render/person/mover.ts';
import { Person } from '../../../core/render/person/person.ts';
import type { Foe } from '../foes.ts';
import type { BoxerView } from '../match.ts';
import { PUNCHES, RING, type Guard, type Hand, type Punch } from '../rules.ts';
import { drape, Rise, segOf } from './drape.ts';
import { hasPhysics, Ragdoll, type Seg } from './ragdoll.ts';
import type { Ball } from './ropes.ts';
import { Track, type Keys } from './track.ts';

type Nums = Record<string, number>;
const V = (x = 0, y = 0, z = 0): Vector3 => new Vector3(x, y, z);
const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
const smooth = (x: number): number => { const k = clamp(x); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const HANDS = ['R', 'L'] as const;

const FLIP = new Set(['hx', 'hyaw', 'htilt', 'cyaw', 'ctilt', 'nyaw', 'ntilt', 'rx', 'rex', 'lx', 'lex', 'Rx', 'Rw', 'Lx', 'Lw', 'gx']);
const OTHER: Readonly<Record<string, string>> = { r: 'l', l: 'r', R: 'L', L: 'R' };
/** The same with the other hand. */
function flipped(p: Nums): Nums {
  return Object.fromEntries(Object.entries(p).map(([n, v]) => [/^([rl](e?[xyz]|g)|[RL][xyzwh])$/.test(n) ? OTHER[n[0]!]! + n.slice(1) : n, FLIP.has(n) ? -v : v]));
}

/** Left foot ahead, side on, knees soft. */
const FEET: Part = { Rx: 0.2, Rz: 0.25, Rw: -0.75, Lx: -0.13, Lz: -0.25, Lw: -0.3 };
const BASE: Part = { ...FEET, hy: -0.1, hbend: 0.1, cbend: 0.2, hyaw: -0.5, cyaw: -0.36, nbend: 0.06, rg: 1, lg: 1, rex: 0.55, rey: -1, rez: 0.35, lex: -0.5, ley: -1, lez: 0.25, shrug: 0.03, smile: 0.1, focus: 0.55 };
const READY: Part = { ...BASE, rx: 0.13, ry: 1.46, rz: -0.24, lx: -0.13, ly: 1.44, lz: -0.42 };
const GUARD: Readonly<Record<Guard, Part>> = {
  tight: { ...BASE, hyaw: -0.28, cyaw: -0.12, cbend: 0.28, nbend: 0.14, rx: 0.09, ry: 1.57, rz: -0.33, lx: -0.09, ly: 1.57, lz: -0.35, rex: 0.35, lex: -0.35, shrug: 0.05 },
  wide: { ...BASE, hyaw: -0.28, cyaw: -0.1, cbend: 0.16, nbend: 0.1, rx: 0.275, ry: 1.56, rz: -0.07, lx: -0.275, ly: 1.56, lz: -0.1, rex: 1, rey: -0.35, rez: 0, lex: -1, ley: -0.35, lez: 0, shrug: 0.05 },
  low: { ...BASE, hyaw: -0.28, cyaw: -0.12, hy: -0.16, cbend: 0.32, nbend: -0.12, rx: 0.1, ry: 1.32, rz: -0.32, lx: -0.1, ly: 1.32, lz: -0.34, rex: 0.8, rey: -0.6, rez: 0.4, lex: -0.8, ley: -0.6, lez: 0.4 },
};
/** Dizzy, or just missed: the arms hang. */
const LOOSE: Part = { ...BASE, hyaw: -0.2, cyaw: 0, hy: -0.14, hbend: 0.02, cbend: 0.1, nbend: 0.16, rx: 0.27, ry: 0.98, rz: -0.14, lx: -0.27, ly: 0.98, lz: -0.16, rey: -0.4, ley: -0.4, rez: 0.8, lez: 0.8, shrug: -0.03, focus: 0, open: 0.45, brow: 0.7, smile: -0.2 };
const REST: Part = { hy: -0.03, cbend: 0.08, rx: 0.25, ry: 0.98, rz: -0.14, lx: -0.25, ly: 0.98, lz: -0.14, rg: 1, lg: 1, open: 0.3, Rx: 0.13, Lx: -0.13 };

// The four punches with the right hand, written as an animator would: -2 on guard, -1 wound up, 0 it lands, 1 on guard again. The hips go first, the chest follows, and the glove is last.
const pick = (...n: string[]): Nums => Object.fromEntries(n.map((k) => [k, (READY as Nums)[k] ?? 0]));
const HOME: Nums = {
  ...pick('hx', 'hz', 'hy', 'hyaw', 'hbend', 'htilt', 'cyaw', 'cbend', 'ctilt', 'nbend', 'ntilt', 'rx', 'ry', 'rz', 'rex', 'rey', 'rez', 'lx', 'ly', 'lz', 'lex', 'ley', 'lez', 'Rw', 'Rh', 'Lh', 'Lw'), open: 0, focus: 0.55,
};
const punch = (...mid: [number, Nums][]): Track => new Track([[-2, HOME], ...mid, [1, HOME]] satisfies Keys);
const COVER = { lx: -0.1, ly: 1.46, lz: -0.24 };
const MOVES: Readonly<Record<Punch, Track>> = {
  straight: punch(
    [-1, { hx: 0.05, hz: 0.07, hy: -0.16, hyaw: -0.85, hbend: 0.08, cyaw: -0.98, cbend: 0.14, ctilt: -0.05, nbend: 0.1, rx: 0.2, ry: 1.38, rz: -0.02, rex: 0.7, rey: -0.7, rez: 0.9, lx: -0.1, ly: 1.44, lz: -0.4, focus: 1, Rh: 0 }],
    [-0.45, { hyaw: -0.25, cyaw: -0.5, rz: -0.14, Rh: 0.45, Rw: -0.4 }],
    [0, { hx: -0.03, hz: -0.13, hy: -0.15, hyaw: 0.22, hbend: 0.16, cyaw: 0.62, cbend: 0.22, ctilt: 0.06, nbend: 0.02, rx: 0.06, ry: 1.43, rz: -0.56, rex: 0.9, rey: -0.35, rez: 0.1, ...COVER, Rh: 0.85, Rw: -0.05, open: 0.45 }],
    [0.16, { hyaw: 0.28, cyaw: 0.7, hz: -0.14, rz: -0.56 }], [0.55, { rx: 0.1, ry: 1.43, rz: -0.34, cyaw: 0.05, hyaw: -0.25 }]),
  hook: punch(
    [-1, { hx: 0.07, hz: 0.04, hy: -0.2, hyaw: -0.95, hbend: 0.1, cyaw: -1.12, cbend: 0.2, ctilt: -0.2, nbend: 0.08, rx: 0.36, ry: 1.33, rz: -0.08, rex: 1, rey: -0.25, rez: 0.55, lx: -0.08, ly: 1.47, lz: -0.34, focus: 1, Rh: 0.1 }],
    [-0.5, { hyaw: -0.25, cyaw: -0.75, rx: 0.45, ry: 1.4, rz: -0.16, rex: 1, rey: 0.15, rez: 0.3, Rh: 0.5 }],
    [0, { hx: -0.05, hz: -0.08, hy: -0.14, hyaw: 0.4, hbend: 0.1, cyaw: 0.55, cbend: 0.16, ctilt: 0.05, nbend: 0.04, rx: 0.24, ry: 1.42, rz: -0.45, rex: 1, rey: 0.25, rez: 0.15, ...COVER, Rh: 0.9, Rw: 0.15, open: 0.55 }],
    [0.24, { hyaw: 0.62, cyaw: 1.25, ctilt: 0.1, rx: 0.02, ry: 1.42, rz: -0.42, Rw: 0.3 }], [0.62, { cyaw: 0.25, hyaw: -0.1, rx: 0.04, ry: 1.38, rz: -0.32 }]),
  upper: punch(
    [-1, { hx: 0.08, hz: 0.02, hy: -0.33, hyaw: -0.8, hbend: 0.24, cyaw: -0.95, cbend: 0.36, ctilt: -0.3, nbend: -0.16, rx: 0.27, ry: 1.02, rz: -0.02, rex: 0.6, rey: -0.5, rez: 1, lx: -0.09, ly: 1.46, lz: -0.34, focus: 1, Rh: 0.15 }],
    [-0.5, { hy: -0.27, hyaw: -0.2, cyaw: -0.45, rx: 0.2, ry: 1.0, rz: -0.28, Rh: 0.5 }],
    [0, { hx: -0.04, hz: -0.12, hy: -0.03, hyaw: 0.34, hbend: 0, cyaw: 0.5, cbend: -0.06, ctilt: 0.1, nbend: -0.02, rx: 0.08, ry: 1.33, rz: -0.42, rex: 0.5, rey: -1, rez: 0, ...COVER, Rh: 1.05, Rw: 0.05, Lh: 0.3, open: 0.65 }],
    [0.26, { hy: 0.02, hyaw: 0.42, cyaw: 0.74, cbend: -0.2, hbend: -0.05, rx: 0.06, ry: 1.72, rz: -0.34, Lh: 0.45 }], [0.66, { hy: -0.08, cyaw: 0.05, cbend: 0.12, rx: 0.1, ry: 1.48, rz: -0.28, Lh: 0 }]),
  body: punch(
    [-1, { hx: 0.08, hz: 0.03, hy: -0.32, hyaw: -0.85, hbend: 0.3, cyaw: -1, cbend: 0.42, ctilt: -0.18, nbend: -0.24, rx: 0.26, ry: 1.2, rz: 0.0, rex: 0.8, rey: -0.5, rez: 0.8, lx: -0.08, ly: 1.46, lz: -0.34, focus: 1, Rh: 0.15 }],
    [-0.5, { hyaw: -0.25, cyaw: -0.5, rx: 0.24, ry: 1.17, rz: -0.18, Rh: 0.5 }],
    [0, { hx: -0.04, hz: -0.15, hy: -0.34, hyaw: 0.3, hbend: 0.36, cyaw: 0.56, cbend: 0.46, ctilt: -0.04, nbend: -0.42, rx: 0.08, ry: 1.22, rz: -0.54, rex: 0.9, rey: -0.4, rez: 0.3, ...COVER, Rh: 0.9, Rw: 0.05, open: 0.45 }],
    [0.18, { hyaw: 0.38, cyaw: 0.7, rz: -0.55 }], [0.6, { hy: -0.2, cyaw: 0.05, cbend: 0.28, rx: 0.1, ry: 1.36, rz: -0.32, nbend: -0.05 }]),
};
/** With the left hand, which is in front already, they stand as before: only what the feet and hips did is less turned over. */
function lead(p: Nums, u: number): Nums {
  const o = { ...p, Lh: Math.max(0, p.Lh ?? 0) * 0.7 };
  for (const n of ['Rw', 'Lw', 'Rh']) delete (o as Nums)[n];
  const w = smooth((u < -1 ? u + 2 : u < 0 ? 1 : 1 - u) * 1.6);
  return { ...o, hyaw: mix(READY.hyaw!, p.hyaw! * 0.5 - 0.25, w), cyaw: mix(READY.cyaw!, p.cyaw! * 0.85 - 0.18, w) };
}

/** One number on a spring. */
class Spring {
  x = 0;
  v = 0;
  constructor(private readonly w: number, private readonly d: number) {}
  step(dt: number): void {
    const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (-this.w * this.w * this.x - 2 * this.d * this.w * this.v) * h;
      this.x += this.v * h;
    }
  }
}
const SPRINGS = { nyaw: [13, 0.3], nbend: [13, 0.3], ntilt: [12, 0.3], cyaw: [10, 0.42], cbend: [10, 0.42], ctilt: [9.5, 0.42], hx: [8.5, 0.6], hz: [8.5, 0.6], hy: [11, 0.5], arms: [12, 0.34], push: [17, 0.45] } as const;
type Loose = keyof typeof SPRINGS;
/** What a blow with the right hand does, as speeds; the one it hits sees it come from their left. */
const KICK: Readonly<Record<Punch, Partial<Record<Loose, number>>>> = {
  straight: { nbend: -11, nyaw: -3, cbend: -5, cyaw: -2.4, hz: 1.1, arms: 2.4, hy: -0.5 }, hook: { nyaw: -15, ntilt: -7, nbend: -1.5, cyaw: -7, ctilt: -4, hx: 1.1, hz: 0.5, arms: 3, hy: -0.7 },
  upper: { nbend: -15, cbend: -6.5, hy: 1, hz: 0.9, arms: 3.2, ntilt: -1.5 }, body: { cbend: 8.5, nbend: 4, hz: 1.7, hy: -1.7, arms: -2.6, cyaw: -1.6 },
};
const SIDED = new Set(['nyaw', 'ntilt', 'cyaw', 'ctilt', 'hx']);
/** The way the glove goes as it lands, for the right hand. */
const WAY: Readonly<Record<Punch, readonly [number, number, number]>> = { straight: [-0.12, 0.05, -1], hook: [-0.9, 0.05, -0.5], upper: [-0.08, 0.86, -0.5], body: [-0.25, 0.02, -1] };
/** From the wrist to the front of the glove, m. */
const FIST = 0.175;
/** Whoever got up walks back to where the match has them, per second. */
const BACK = 3;
/** No part of whoever falls gets further out than this, m; nor, in a corner, where x and z together are more than that: there is the post. As high as the ropes they give so much more: one leans into them, and slides down. */
const INSIDE = RING.half - 0.24;
const GIVES = 0.24;
const CORNER = RING.half * 2 - 0.86;
/** The nearest place inside the ropes and clear of the posts. */
export function inRing(p: Vector3): Vector3 {
  const most = INSIDE + GIVES * smooth((p.y - 0.4) / 0.4);
  p.set(clamp(p.x, -most, most), p.y, clamp(p.z, -most, most));
  const over = (Math.abs(p.x) + Math.abs(p.z) - CORNER) / 2;
  if (over > 0) p.set(p.x - Math.sign(p.x) * over, p.y, p.z - Math.sign(p.z) * over);
  return p;
}

/** How wide they are round those bones, m. */
const BALLS: readonly (readonly [BoneName, number])[] = [['shinR', 0.11], ['shinL', 0.11], ['pelvis', 0.19], ['chest', 0.2], ['head', 0.2], ['handR', 0.1], ['handL', 0.1]];

export class Fighter {
  readonly group = new Group();
  readonly person: Person;
  readonly mover: Mover;
  fall: Ragdoll | null = null;
  private readonly flow = new Flow({ ...STAND, ...READY });
  private readonly feet = new Feet();
  private readonly gaze = new Gaze();
  private readonly springs = Object.fromEntries(Object.entries(SPRINGS).map(([n, [w, d]]) => [n, new Spring(w, d)])) as Record<Loose, Spring>;
  private readonly squash = { R: new Spring(26, 0.32), L: new Spring(26, 0.32) };
  private time: number;
  /** How far they are in their bobbing. */
  private bob = 0;
  /** The pose as it was, and the one they come from while that fades. */
  private was: Channels = { ...STAND, ...READY };
  private from: Channels | null = null;
  private fade = 1;
  private act: unknown = null;
  private rise: Rise | null = null;
  /** The last two pictures, for how fast each part was going. */
  private seen: [Seg, Seg] | null = null;
  private seenDt = 1 / 60;
  /** How far they are from where the match has them, since they lay. */
  private readonly off = { x: 0, z: 0, turn: 0 };

  /** `foe`: one of FOES, who looks and moves like themselves. */
  constructor(readonly slot: number, color: string, private readonly foe: Foe | null = null) {
    this.person = new Person(foe?.body ?? slot, 'boxer', foe ? { ...foe.look, tall: foe.tall } : {});
    this.person.dye.set(color);
    this.mover = new Mover(this.person);
    this.mover.steady = true;
    this.time = slot * 1.7;
    this.group.add(this.person.group);
  }

  get tall(): number { return this.person.who.tall; }
  reset(): void {
    this.flow.put({ ...STAND, ...READY });
    for (const o of [this.feet, this.mover, this.gaze]) o.reset();
    this.ended();
    this.seen = this.from = null;
    this.fade = 1;
    Object.assign(this.off, { x: 0, z: 0, turn: 0 });
    for (const s of Object.values(this.springs)) s.x = s.v = 0;
  }

  private inside(p: Vector3): Vector3 { this.group.updateWorldMatrix(true, true); return this.person.group.worldToLocal(p.clone()); }
  private world(p: Vector3): Vector3 { this.group.updateWorldMatrix(true, true); return this.person.group.localToWorld(p.clone()); }
  bone(n: BoneName): Vector3 { this.group.updateWorldMatrix(true, true); return this.person.bones[n].getWorldPosition(V()); }
  /** What of them the ropes can meet; nothing far from all ropes. */
  get balls(): Ball[] {
    const { x, z } = this.group.position;
    if (!this.fall && Math.max(Math.abs(x), Math.abs(z)) < RING.half - 1.3) return [];
    this.group.updateWorldMatrix(true, true);
    return BALLS.map(([n, r]) => { const p = this.person.bones[n].getWorldPosition(V()); return { x: p.x, y: p.y, z: p.z, r: r * this.tall }; });
  }
  /** How often a foot came down. */
  get steps(): number { return this.feet.steps; }
  get head(): Vector3 { return this.bone('head').add(V(0, 0.15 * this.tall, 0)); }
  /** The middle of a glove. */
  glove(S: Hand): Vector3 { this.group.updateWorldMatrix(true, true); return this.person.bones[`hand${S}`].localToWorld(V(S === 'R' ? 0.055 : -0.055, -0.073, 0)); }

  /** A glove gives, as it hits something or is hit. */
  squeeze(S: Hand, k: number): void { this.squash[S].v += 9 * k; }
  /** They are hit: the harder, the further everything goes. */
  blow(kind: Punch, hand: Hand, power: number, was: 'hit' | 'guard' | 'broken'): void {
    const s = hand === 'R' ? 1 : -1, k = 0.35 + power * 1.25, { springs } = this;
    if (was === 'guard') {
      springs.push.v += 2.2 * k;
      springs.hz.v += 0.7 * k;
      springs.cbend.v -= 1.6 * k;
      for (const S of HANDS) this.squeeze(S, 0.6 * k);
      return;
    }
    for (const [n, v] of Object.entries(KICK[kind]) as [Loose, number][]) springs[n].v += v * k * (SIDED.has(n) ? s : 1) * (was === 'broken' ? 0.8 : 1);
    if (was === 'broken') springs.arms.v += 6;
  }

  /** `o`: as the match has them; `foe`: the other one as drawn; `hitAt`: where their punch lands. */
  show(o: BoxerView, dt: number, foe: Fighter | null, mood: 'glad' | 'sorry' | null, resting: boolean, hitAt: Vector3 | null): void {
    this.time += dt;
    this.bob += dt * (this.foe?.pace ?? 1) * (1.6 + Math.hypot(o.vx, o.vz) * 0.5);
    for (const s of [...Object.values(this.springs), ...Object.values(this.squash)]) s.step(dt);
    for (const S of HANDS) {
      const q = clamp(this.squash[S].x, -0.3, 0.34);
      this.person.bones[`hand${S}`].scale.set(1 + q * 0.32, 1 - q * 0.5, 1 + q * 0.32);
    }
    if (this.fall && (o.state === 'down' || o.state === 'rise')) return this.lies(o, dt, foe);
    this.stands(o, dt);

    const p = o.punch, l = o.load, S = (p ?? l)?.hand ?? 'R', c = this.posture(o, dt, mood, resting);
    const act = p ? `${p.kind}${p.hand}${p.wind}` : l ? 'load' : null;
    if (act !== this.act || (p && this.lastT > p.t + 0.05)) { // another punch, or the same one again
      this.from = { ...this.was };
      this.fade = 0;
      this.act = act;
    }
    this.lastT = p ? p.t : -9;
    const u = p ? this.along(p) : l ? -2 + smooth(l.k * 1.25) : -2;
    let out = p || l ? this.punches(c, (p ?? l)!.kind, S, u, p ? 0.72 + 0.28 * p.power : 1) : c;
    this.fade = Math.min(1, this.fade + dt / 0.075);
    if (this.from && this.fade < 1) {
      const q = smooth(this.fade), b = { ...out };
      for (const n of Object.keys(b) as (keyof Channels)[]) if (!/^[RL][xyzwh]$/.test(n)) b[n] = mix(this.from[n], out[n], q);
      out = b;
    }
    this.was = { ...out };
    const sore = this.feels(out, o.hurt);
    // The feet step after the body, the eyes stay on the other one, and the glove goes to where it lands.
    const { group, mover } = this;
    this.feet.step(out, { x: group.position.x, z: group.position.z, turn: group.rotation.y, tall: this.tall }, dt * 1.5);
    this.gaze.step(out, foe && !mood && !sore && o.state === 'up' ? this.inside(foe.head) : null, dt, 0.9);
    if (p && hitAt && !p.feint) this.meets(out, p.kind, S, hitAt, smooth(1 - Math.abs(u < 0 ? u * 1.15 : u * 3.2)));
    mover.lifted.R = mover.lifted.L = false;
    mover.over = 0;
    mover.trunk(out);
    mover.limbs(out, dt);
    if (dt > 1e-3) {
      const now = segOf(this.person);
      this.seen = [this.seen?.[1] ?? now, now];
      this.seenDt = dt;
    }
  }
  private lastT = -9;

  /** Where the match has them, or on their way back there from where they lay. */
  private stands(o: BoxerView, dt: number): void {
    const { group, off } = this;
    if (this.fall) {
      if (this.rise) Object.assign(off, { x: group.position.x - o.x, z: group.position.z - o.z, turn: wrap(group.rotation.y - o.turn) });
      this.ended();
      this.seen = null;
      this.feet.reset();
    }
    const k = Math.exp(-BACK * dt);
    off.x *= k;
    off.z *= k;
    off.turn *= k;
    group.position.set(o.x + off.x, 0, o.z + off.z);
    group.rotation.y = o.turn + off.turn;
  }

  /** How they stand, cover, bob, slip, duck and sway. */
  private posture(o: BoxerView, dt: number, mood: 'glad' | 'sorry' | null, resting: boolean): Channels {
    const t = this.time, base: Part = mood ? { ...STAND, ...(mood === 'glad' ? glad(this.slot, t % 60) : sad(this.slot, t % 60)), rg: 1, lg: 1 }
      : o.state === 'stagger' || (o.open > 0.25 && !o.punch) ? LOOSE : resting ? REST : o.duck > 0.02 || o.covers ? GUARD[o.guard] : READY;
    const c = alive(this.flow.step({ ...STAND, ...base }, dt), t, mood ? 0.1 : 0.12, this.slot * 1.7);
    if (mood || resting) return c;
    // On the balls of the feet: the weight goes from one to the other.
    const tired = o.tired ? 1 : clamp((0.45 - o.breath) / 0.45), a = this.bob * Math.PI * 2 * 0.92, sway = Math.sin(a), up = Math.abs(sway) * (1 - tired * 0.6);
    c.hy += 0.024 * up - 0.012;
    c.hx += sway * 0.022;
    c.htilt += sway * 0.03;
    c.ctilt -= sway * 0.035;
    c.ry += 0.014 * Math.sin(a * 2 + 0.6) - tired * 0.07;
    c.ly += 0.014 * Math.sin(a * 2 + 1.1) - tired * 0.07;
    c.Rh += 0.2 + 0.12 * up;
    c.cbend += tired * 0.12;
    c.open = Math.max(c.open, tired * 0.5 * (0.6 + 0.4 * Math.sin(t * 7)));
    const e = o.slip, d = o.duck;
    c.hx += e * 0.22;
    c.ctilt -= e * 0.5;
    c.htilt -= e * 0.16;
    c.ntilt += e * 0.22;
    c.cyaw -= e * 0.22;
    c.hy -= Math.abs(e) * 0.09 + d * 0.3;
    c.hbend += d * 0.26;
    c.cbend += d * 0.34;
    c.nbend -= d * 0.42;
    c.hz += d * 0.04;
    // The gloves go where the hand is that holds the phone.
    c.cyaw -= o.hand.x * 0.16;
    for (const n of ['r', 'l'] as const) { c[`${n}x`] += o.hand.x * 0.07; c[`${n}y`] += o.hand.y * 0.06; }
    if (o.state === 'stagger') {
      const s = o.since, k = smooth(s / 0.2);
      c.hx += Math.sin(s * 4.3) * 0.13 * k;
      c.hz += Math.cos(s * 3.1) * 0.07 * k;
      c.hy -= (0.07 + 0.05 * Math.sin(s * 8.6)) * k;
      c.ctilt += Math.sin(s * 4.3 + 0.9) * 0.24 * k;
      c.cbend += Math.sin(s * 3.1) * 0.16 * k;
      c.nyaw += Math.sin(s * 5.2) * 0.4 * k;
      c.ntilt += Math.cos(s * 4.4) * 0.3 * k;
      c.gx = Math.sin(s * 11);
      c.gy = Math.cos(s * 11);
      c.eye = 0.75;
    }
    return c;
  }

  /** How far a punch is: -2 on guard, -1 wound up, 0 it lands, 1 on guard again. */
  private along(p: NonNullable<BoxerView['punch']>): number {
    const P = PUNCHES[p.kind];
    if (p.t >= 0) return Math.min(1, p.t / P.back);
    const wound = p.wind - P.strike, t = p.t + p.wind;
    if (p.feint) return -2 + 0.85 * smooth(t / (p.wind * 0.6));
    return clamp(t < wound ? mix(Math.max(-2 + p.from, wound < 0.12 ? -1.7 : -2), -1, smooth(t / wound)) : -((-p.t / P.strike) ** 0.72), -2, 0);
  }
  private punches(c: Channels, kind: Punch, S: Hand, u: number, hard: number): Channels {
    const k = smooth((u + 2) / 0.35) * (u > 0.45 ? 1 - smooth((u - 0.45) / 0.55) : 1), raw = MOVES[kind].at(u), m = (S === 'R' ? raw : lead(flipped(raw), u)) as Part, out = { ...c };
    for (const n of Object.keys(m) as (keyof Channels)[]) out[n] = mix(out[n], (n === 'cyaw' || n === 'hyaw') && u < 0 ? mix(READY[n] ?? 0, m[n]!, hard) : m[n]!, k);
    return out;
  }

  /** What blows do to the pose. */
  private feels(c: Channels, hurt: number): number {
    const s = this.springs, a = s.arms.x;
    for (const n of ['nyaw', 'nbend', 'ntilt', 'cyaw', 'cbend', 'ctilt', 'hx', 'hz'] as const) c[n] += s[n].x;
    c.hy += clamp(s.hy.x, -0.16, 0.06);
    c.ry -= a * 0.5;
    c.ly -= a * 0.6;
    c.rx += a * 0.35;
    c.lx -= a * 0.35;
    c.rz += s.push.x * 0.55 - a * 0.1;
    c.lz += s.push.x * 0.55 - a * 0.1;
    const sore = hurt < 0.45 ? 1 - hurt / 0.45 : 0;
    if (sore) {
      c.eye *= 1 - 0.95 * smooth(sore * 1.6);
      c.open = Math.max(c.open, 0.75 * sore);
      c.brow += 0.4 * sore;
      c.focus = 0;
    }
    return sore;
  }

  /** The front of the glove is at `at` as it lands: the hips and the chest give what the arm lacks. */
  private meets(c: Channels, kind: Punch, S: Hand, at: Vector3, w: number): void {
    if (w <= 0) return;
    const s = S === 'R' ? 1 : -1, n = S === 'R' ? 'r' : 'l', [dx, dy, dz] = WAY[kind], wrist = this.inside(at).addScaledVector(V(dx * s, dy, dz).normalize(), -FIST);
    for (let i = 0; i < 2; i++) {
      const { chest, high } = trunkOf(c), gap = wrist.clone().sub(V(s * 0.17, 0.215, 0).applyQuaternion(high).add(chest)), over = gap.length() - 0.47;
      if (over <= 0) break;
      gap.setLength(Math.min(0.24, over) * w);
      c.hx += gap.x;
      c.hz += gap.z;
      c.hy += clamp(gap.y, -0.16, 0.05);
    }
    const { chest, high } = trunkOf(c), to = wrist.sub(chest).applyQuaternion(high.clone().invert());
    c[`${n}x`] = mix(c[`${n}x`], to.x, w);
    c[`${n}y`] = mix(c[`${n}y`], to.y + 1.16, w);
    c[`${n}z`] = mix(c[`${n}z`], to.z, w);
  }

  // ---- down, and up again

  private ended(): void {
    this.fall?.free();
    this.fall = this.rise = null;
  }
  drop(kind: Punch, hand: Hand, power: number, o: BoxerView): void {
    this.ended();
    const { group, person } = this, turn = new Quaternion().setFromEuler(new Euler(0, -group.rotation.y, 0)), drift = V(o.vx, 0, o.vz).applyQuaternion(turn).multiplyScalar(0.5 / this.tall);
    group.updateWorldMatrix(true, true);
    /** How far a place has to be moved to be inside the ropes. */
    const push = (p: Vector3): Vector3 => {
      const w = person.group.localToWorld(p.clone());
      return person.group.worldToLocal(inRing(w)).sub(p);
    };
    this.fall = new Ragdoll(person.rest, segOf(person), this.seen?.[0] ?? null, this.seenDt, kind, hand, power, drift, push, this.tall);
  }
  /** The first fall of all takes the engine a tenth of a second: better before the match than in it. */
  warm(): void {
    if (!hasPhysics()) return;
    const f = new Ragdoll(this.person.rest, segOf(this.person), null, 0, 'straight', 'R', 1, V(), undefined, this.tall);
    for (let i = 0; i < 20; i++) f.step(1 / 60);
    f.free();
  }
  /** They are not seen again. Their surface is everyone's (people.ts). */
  dispose(): void {
    this.ended();
    this.group.traverse((o) => { if (o instanceof SkinnedMesh) { o.skeleton.dispose(); (o.material as Material).dispose(); } });
  }
  /** How hard what just came down on the floor did so, m/s. */
  thud(): number { return Math.max(0, ...(this.fall?.thuds.splice(0) ?? []).map((x) => x.speed * (x.part === 'head' ? 0.7 : 1))); }

  private lies(o: BoxerView, dt: number, foe: Fighter | null): void {
    const f = this.fall!, { person, mover, group } = this;
    mover.shade.visible = true;
    if (o.state === 'down') {
      f.foeTo(foe ? this.inside(foe.group.position).setY(0) : null);
      f.step(dt);
      const s = f.seg, calm = smooth((o.since - 1.6) / 0.8);
      s.q.chest.multiply(new Quaternion().setFromAxisAngle(V(1), Math.sin(this.time * 2.3) * 0.03 * calm)); // the chest goes up and down
      drape(person, mover, s, { open: 0.4, eye: o.since > 1.6 ? 0.22 + 0.22 * Math.sin(this.time * 1.7) : 0.03, brow: 0.5, smile: -0.2, focus: 0 }, dt);
      return;
    }
    if (!this.rise) {
      this.rise = new Rise(f.seg);
      const w = this.world(this.rise.hip);
      group.position.set(w.x, 0, w.z);
      group.rotation.y += this.rise.yaw;
      mover.reset();
    }
    const u = clamp(o.since / Rise.sec), to: Channels = { ...STAND, ...READY };
    drape(person, mover, this.rise.at(o.since, person, mover, to), { open: 0.3 * (1 - u), focus: 0.5 * u, eye: 0.6 + 0.4 * u, smile: -0.1 }, dt);
    this.flow.put(to);
    this.was = to;
  }
}
