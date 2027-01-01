import type { Rng } from '../../core/rng.ts';
import { G, GAPS, HOMES, KIND, POINTS, WINDING, type Charm, type Kind } from './rules.ts';

/** `thrown`: when it was, `well`: how good, 0..1; `spin`: 1 is the most; `crack`: at 100 it bursts; `fury`: at 100 the special move is there. `dash`, `fast`: s left of a lunge, and of the speed off the rail. `tx`, `tz`: where it leans. `by`: who hit it last, and when. */
export interface Top {
  slot: number; kind: Kind; charms: readonly Charm[]; wound: number; thrown: number | null; well: number;
  x: number; z: number; vx: number; vz: number; spin: number; crack: number; fury: number;
  out: number | null; how: 'stop' | 'gap' | 'burst' | null;
  rest: number; dash: number; fast: number; tx: number; tz: number; by: number | null; byAt: number; /** who put it out */ ended: number | null;
  ride: { a: number; w: number; t: number } | null; special: number; left: number; second: boolean; pts: number;
  /** For the computer: how far from the beat it throws, and what it is about. */
  plan: number; mood: number;
}
export type Happened = 'throw' | 'dash' | 'clash' | 'wall' | 'ride' | 'fling' | 'out' | 'stop' | 'burst' | 'special' | 'second' | 'orb' | 'finish';
export interface Ev { name: Happened; slot: number; k?: number; x?: number; z?: number; by?: number | null; pts?: number; kind?: string; /** how late the throw was, s; null: nobody threw it */ late?: number | null }
/** What a person does. `x`, `y`: where they lean, to the right and towards them; `dash`: a lunge that way, or where they lean when it is `here`; `turn`: how far their hand went round, rad; `tap`: a key; `throws`: how long ago, s. */
export interface In { x: number; y: number; dash: { x: number; y: number } | 'here' | null; power: boolean; turn: number; tap: number; throws: number | null }
export const IDLE: In = { x: 0, y: 0, dash: null, power: false, turn: 0, tap: 0, throws: null };

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const between = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Four tops in a bowl. They lean, lunge, ride the rail at the rim, crack and burst; charms and a special move change how. */
export class Bowl {
  t = 0;
  over = false;
  events: Ev[] = [];
  orbs: { x: number; z: number; kind: 'spin' | 'fury'; t: number }[] = [];
  readonly all: Top[];
  private end: number | null = null;
  private nextOrb = 9;

  /** `skill`: how good the hand of each is when the computer has it, 0..1. */
  constructor(kinds: readonly Kind[], charms: readonly (readonly Charm[])[], private readonly skill: readonly number[], private readonly rng: Rng) {
    this.all = [0, 1, 2, 3].map((slot) => ({
      slot, kind: kinds[slot]!, charms: [...(charms[slot] ?? [])], wound: 0, thrown: null, well: 0, x: HOMES[slot]![0] * 0.36, z: HOMES[slot]![1] * 0.36, vx: 0, vz: 0, spin: 0, crack: 0, fury: 0, out: null, how: null,
      rest: 0, dash: 0, fast: 0, tx: 0, tz: 0, by: null, byAt: -9, ended: null, ride: null, special: 0, left: 0, second: false, pts: 0, plan: (rng() - 0.5) * (1 - skill[slot]!) * 1.1, mood: slot * 1.9 + rng(),
    }));
  }

  /** How long after the last time the ring was closed, or before the next, s. */
  off(t = this.t): number { const k = (t - G.wind) / G.beat; return (k - Math.max(1, Math.round(k))) * G.beat; }
  spins(p: Top): boolean { return p.thrown !== null && this.t > p.thrown + G.air && p.out === null; }
  private foes(p: Top): Top[] { return this.all.filter((o) => o !== p && this.spins(o)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); }

  /** `hands`: what the people do, by slot; null is the computer. */
  step(dt: number, hands: readonly (In | null)[]): void {
    const n = Math.max(1, Math.round(dt * 240));
    for (let i = 0; i < n; i++) this.tick(dt / n, i === 0 ? hands : hands.map((h) => h && { ...h, dash: null, power: false, turn: 0, tap: 0, throws: null }));
  }

  private tick(dt: number, hands: readonly (In | null)[]): void {
    this.t += dt;
    if (this.t > this.nextOrb && this.orbs.length < 2 && this.all.some((p) => this.spins(p))) {
      this.nextOrb = this.t + 6 + this.rng() * 4;
      const [a, r] = [this.rng() * Math.PI * 2, 0.3 + this.rng() * 0.75];
      this.orbs.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, kind: this.rng() < 0.55 ? 'spin' : 'fury', t: 0 });
    }
    for (const o of this.orbs) o.t += dt;
    for (const p of this.all) this.one(p, dt, hands[p.slot] ?? null);
    this.orbs = this.orbs.filter((o) => o.t >= 0 && o.t < 9);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) this.meet(this.all[i]!, this.all[j]!);
    this.ends(hands);
  }

  // ---- before it spins

  private winds(p: Top, dt: number, h: In | null): void {
    p.wound = clamp(p.wound + (h ? h.tap * WINDING.key + Math.abs(h.turn) / (Math.PI * 2 * WINDING.circles) : (this.skill[p.slot]! * 1.12 * dt) / G.wind), 0, 1);
  }
  private throws(p: Top, h: In | null): void {
    if (this.t > G.wind + G.late) return this.goes(p, G.window, false);
    if (!h) { if (this.t >= G.wind + G.beat + p.plan) this.goes(p, p.plan); } else if (h.throws !== null && this.t > G.wind + 0.25) this.goes(p, this.off(this.t - h.throws));
  }
  private goes(p: Top, off: number, by = true): void {
    p.well = clamp(1 - Math.abs(off) / G.window, 0, 1);
    p.thrown = this.t;
    p.spin = 0.52 + 0.3 * p.wound + 0.18 * p.well;
    const a = Math.atan2(p.z, p.x) + 1.9;
    p.vx = Math.cos(a) * 1.6;
    p.vz = Math.sin(a) * 1.6;
    this.events.push({ name: 'throw', slot: p.slot, k: p.well, late: by ? off : null });
  }

  // ---- what the hands do

  private lunge(p: Top, x: number, z: number, k = 1): void {
    const l = Math.hypot(x, z) || 1;
    const d = G.dash * KIND[p.kind].dash * k;
    p.vx = p.vx * 0.35 + (x / l) * d;
    p.vz = p.vz * 0.35 + (z / l) * d;
    p.dash = 0.42;
    this.events.push({ name: 'dash', slot: p.slot, x: p.x, z: p.z });
  }
  private think(p: Top, dt: number): In {
    const foe = this.foes(p)[0];
    if (!foe) return { ...IDLE, x: -p.x, y: -p.z };
    const s = this.skill[p.slot]!;
    const often = dt * 240;
    const [dx, dz] = [foe.x - p.x, foe.z - p.z];
    const [d, r] = [Math.hypot(dx, dz) || 1, Math.hypot(p.x, p.z)];
    const orb = this.orbs.find((o) => o.t > 0 && Math.hypot(o.x - p.x, o.z - p.z) < 0.9);
    let [x, y] = [dx / d, dz / d];
    if (orb && this.rng() < 0.9) {
      const l = Math.hypot(orb.x - p.x, orb.z - p.z) || 1;
      [x, y] = [(orb.x - p.x) / l, (orb.z - p.z) / l];
    } else if (Math.sin(this.t * 0.8 + p.mood) < -0.2 + (p.spin < 0.3 ? 0.7 : 0)) [x, y] = [(-p.z / (r || 1)) * 0.6 - p.x * 0.7, (p.x / (r || 1)) * 0.6 - p.z * 0.7]; // round the others for a while
    if (r > 1.25) { x -= p.x * 0.9; y -= p.z * 0.9; }
    const dashes = (d < 0.95 && this.rng() < 0.022 * s * often) || (r > 0.9 && r < 1.3 && this.rng() < 0.004 * s * often);
    return { ...IDLE, x, y, dash: dashes ? 'here' : null, power: p.fury >= 100 && d < 1.1 && this.rng() < 0.012 * s * often };
  }
  private unleash(p: Top): void {
    p.fury = 0;
    this.events.push({ name: 'special', slot: p.slot, kind: p.kind, x: p.x, z: p.z });
    if (p.kind === 'wide') { p.special = 2.2; return; }
    if (p.kind === 'light') { p.left = 3; p.special = 0.05; return; }
    p.special = 0.5;
    for (const o of this.foes(p)) {
      const d = Math.hypot(o.x - p.x, o.z - p.z) || 1;
      if (d >= 1.25) continue;
      const k = (3.4 * (1.4 - d)) / KIND[o.kind].mass;
      o.vx += ((o.x - p.x) / d) * k;
      o.vz += ((o.z - p.z) / d) * k;
      o.ride = null;
      this.hurt(o, 24, p);
    }
  }
  /** What goes on of a special move once it is let go: a wide one pulls the others in and takes their spin, a light one strikes three times. */
  private goesOn(p: Top, dt: number): void {
    if (p.kind === 'light' && p.left > 0 && p.special <= 0) {
      const f = this.foes(p)[0];
      p.left--;
      p.special = 0.3;
      if (f) { p.ride = null; this.lunge(p, f.x - p.x, f.z - p.z, 1.25); p.fast = 0.4; }
    }
    if (p.kind !== 'wide' || p.special <= 0) return;
    for (const o of this.foes(p)) {
      const d = Math.hypot(o.x - p.x, o.z - p.z) || 1;
      if (d >= 1.3) continue;
      o.vx += ((p.x - o.x) / d) * 5.5 * dt;
      o.vz += ((p.z - o.z) / d) * 5.5 * dt;
      o.spin -= 0.045 * dt;
      p.spin = Math.min(1, p.spin + 0.05 * dt);
    }
  }
  private hurt(o: Top, k: number, by: Top): void {
    o.crack += (0.36 * k * (o.charms.includes('rubber') ? 0.62 : 1) * (by.charms.includes('thorns') ? 1.45 : 1)) / KIND[o.kind].tough;
    o.by = by.slot;
    o.byAt = this.t;
  }
  private lose(p: Top, how: 'stop' | 'gap' | 'burst'): void {
    if (this.end !== null && how !== 'stop') return; // the last one is known: nothing that is done to it now counts
    p.out = this.t;
    p.how = how;
    p.ride = null;
    const by = p.by !== null && this.t - p.byAt < 2.4 ? p.by : null;
    const pts = how === 'stop' ? 0 : how === 'burst' ? POINTS.burst : by !== null && this.all[by]!.fast > 0 ? POINTS.rail : POINTS.gap;
    p.ended = how === 'stop' ? null : by;
    if (by !== null) this.all[by]!.pts += pts;
    this.events.push({ name: how === 'gap' ? 'out' : how, slot: p.slot, by, pts, x: p.x, z: p.z });
  }

  // ---- one top

  private one(p: Top, dt: number, h: In | null): void {
    if (this.t < G.wind) return this.winds(p, dt, h);
    if (p.thrown === null) return this.throws(p, h);
    const { charms } = p;
    const K = KIND[p.kind];
    p.rest = Math.max(0, p.rest - dt * (charms.includes('feather') ? 1.9 : 1));
    p.dash = Math.max(0, p.dash - dt);
    p.fast = Math.max(0, p.fast - dt);
    p.special = Math.max(0, p.special - dt);
    if (p.out !== null) {
      const slow = Math.exp((p.how === 'gap' ? -1.2 : -2.4) * dt);
      p.vx *= slow;
      p.vz *= slow;
      if (p.how !== 'burst') { p.x += p.vx * dt; p.z += p.vz * dt; }
      p.spin = Math.max(0, p.spin - dt * 0.5);
      return;
    }
    if (!this.spins(p)) return;
    const want = h ?? this.think(p, dt);
    const far = Math.max(1, Math.hypot(want.x, want.y));
    p.tx += (want.x / far - p.tx) * Math.min(1, dt * 11);
    p.tz += (want.y / far - p.tz) * Math.min(1, dt * 11);
    if (want.power && p.fury >= 100) this.unleash(p);
    this.goesOn(p, dt);
    if (p.ride) return this.rides(p, dt);

    if (want.dash && p.rest === 0 && p.spin > 0.1) {
      let [a, b] = want.dash === 'here' ? [want.x, want.y] : [want.dash.x, want.dash.y];
      if (Math.hypot(a, b) < 0.25) { const f = this.foes(p)[0]; if (f) [a, b] = [f.x - p.x, f.z - p.z]; }
      p.spin -= 0.011;
      p.rest = G.again;
      this.lunge(p, a, b);
    }
    const d = Math.hypot(p.x, p.z);
    const k = G.slope * (1 + 2.2 * (d / G.r) ** 3);
    const strong = (0.45 + 0.55 * Math.min(1, p.spin / 0.4)) * K.push;
    const curl = 1.15 * p.spin;
    const [ax, az] = [p.tx * G.push * strong - p.x * k - p.vx * G.drag - p.vz * curl, p.tz * G.push * strong - p.z * k - p.vz * G.drag + p.vx * curl];
    p.vx += ax * dt;
    p.vz += az * dt;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.spin -= dt / G.lasts / K.lasts / (charms.includes('nail') ? 1.28 : 1);
    p.fury = Math.min(100, p.fury + dt * 1.6);
    if (this.rim(p)) return;
    for (const o of this.orbs) {
      if (o.t <= 0.4 || Math.hypot(o.x - p.x, o.z - p.z) >= 0.28) continue;
      o.t = -99;
      if (o.kind === 'spin') p.spin = Math.min(1, p.spin + 0.17);
      else p.fury = Math.min(100, p.fury + 45);
      this.events.push({ name: 'orb', slot: p.slot, kind: o.kind, x: o.x, z: o.z });
    }
    if (p.crack >= 100) return this.lose(p, 'burst');
    if (p.spin > 0.06) return;
    if (!charms.includes('second') || p.second) return this.lose(p, 'stop');
    p.second = true;
    p.spin = 0.42;
    this.events.push({ name: 'second', slot: p.slot, x: p.x, z: p.z });
  }

  /** At the edge: onto the rail, off the wall, or out through a gap. Whether that was all for now. */
  private rim(p: Top): boolean {
    const [r, a] = [Math.hypot(p.x, p.z), Math.atan2(p.z, p.x)];
    const out = (p.vx * p.x + p.vz * p.z) / (r || 1);
    const round = (-p.vx * p.z + p.vz * p.x) / (r || 1);
    const gap = GAPS.some((q) => between(a, q) < G.gap);
    const struck = p.by !== null && this.t - p.byAt < 0.4;
    if (r > G.rail && p.dash > 0 && !gap && out > 0.3 && Math.abs(round) + (p.charms.includes('magnet') ? 0.6 : 0) > 0.55 && !struck) {
      p.ride = { a, w: Math.sign(round || 1) * Math.max(2.4, Math.abs(round)), t: 0 };
      this.events.push({ name: 'ride', slot: p.slot, x: p.x, z: p.z });
      return true;
    }
    const wall = G.r - KIND[p.kind].size * 0.4;
    if (r <= wall) return false;
    if (gap) {
      if (r <= G.r + 0.06) return false;
      this.lose(p, 'gap');
      return true;
    }
    const [nx, nz] = [p.x / r, p.z / r];
    p.x = nx * wall;
    p.z = nz * wall;
    if (out <= 0) return false;
    p.vx -= nx * out * 1.7;
    p.vz -= nz * out * 1.7;
    p.spin -= 0.004 * out;
    if (out <= 0.8) return false;
    this.events.push({ name: 'wall', slot: p.slot, k: out, x: p.x, z: p.z });
    if (p.by !== null && this.t - p.byAt < 1) this.hurt(p, out * 5, this.all[p.by]!);
    return false;
  }
  /** On the rail: round the rim, quicker and quicker, and off at the nearest one. */
  private rides(p: Top, dt: number): void {
    const q = p.ride!;
    q.t += dt;
    q.w += (Math.sign(q.w) * G.ride - q.w) * Math.min(1, dt * 7);
    q.a += (q.w / G.rail) * dt;
    p.x = Math.cos(q.a) * G.rail;
    p.z = Math.sin(q.a) * G.rail;
    p.vx = -Math.sin(q.a) * q.w;
    p.vz = Math.cos(q.a) * q.w;
    p.spin -= dt * 0.006;
    const f = this.foes(p)[0];
    if (q.t <= 0.28 || (q.t <= (p.charms.includes('magnet') ? 1.15 : 0.8) && !(f && between(Math.atan2(f.z, f.x), q.a) < 0.5))) return;
    p.ride = null;
    const a = f ? Math.atan2(f.z - p.z, f.x - p.x) : Math.atan2(-p.z, -p.x);
    p.vx = Math.cos(a) * G.ride;
    p.vz = Math.sin(a) * G.ride;
    p.dash = 0.5;
    p.fast = 0.7;
    this.events.push({ name: 'fling', slot: p.slot, x: p.x, z: p.z });
  }

  // ---- two tops

  private meet(a: Top, b: Top): void {
    if (!this.spins(a) || !this.spins(b)) return;
    const far = KIND[a.kind].size + KIND[b.kind].size;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const d = Math.hypot(dx, dz) || 0.001;
    if (d > far) return;
    const [nx, nz] = [dx / d, dz / d];
    const c = Math.max(0, (a.vx - b.vx) * nx + (a.vz - b.vz) * nz);
    const lap = (far - d) / 2 + 0.002;
    if (!a.ride) { a.x -= nx * lap; a.z -= nz * lap; }
    if (!b.ride) { b.x += nx * lap; b.z += nz * lap; }
    const mass = (p: Top): number => KIND[p.kind].mass * (0.5 + p.spin) * (p.charms.includes('anchor') ? 1.4 : 1);
    const [ma, mb] = [mass(a), mass(b)];
    const weak = (p: Top): number => 1 + 0.9 * clamp(1.1 - p.spin * 1.5, 0, 1);
    // Whoever lunges throws the other one further, and stands firmer; a slow one flies far.
    const thrown = (p: Top, o: Top, m: number): number => ((2 * m) / (ma + mb)) * (o.dash > 0 ? 1.12 * weak(p) * (o.fast > 0 ? 1.4 : 1) : 1) * (p.dash > 0 ? 0.55 : 1);
    const [ka, kb] = [thrown(a, b, mb), thrown(b, a, ma)];
    const [hit, side] = [c * 0.95 + 0.34, 0.36];
    a.vx -= (nx * hit + nz * side) * ka;
    a.vz -= (nz * hit - nx * side) * ka;
    b.vx += (nx * hit + nz * side) * kb;
    b.vz += (nz * hit - nx * side) * kb;
    a.ride = b.ride = null;
    const hurt = (p: Top, o: Top): void => {
      this.hurt(p, (0.1 + c * 1.9) * (o.dash > 0 ? 1.8 : 0.6) * (p.kind === 'wide' && p.special > 0 ? 0.25 : 1) * (o.kind === 'wide' && o.special > 0 ? 1.6 : 1) * (p.dash > 0 ? 0.4 : 1) * (o.fast > 0 ? 1.4 : 1), o);
      p.spin -= 0.0035 * (0.2 + c) * (o.dash > 0 ? 2 : 1);
      o.fury = Math.min(100, o.fury + (1.4 + c * 2.8) * (o.charms.includes('ember') ? 1.6 : 1));
    };
    hurt(a, b);
    hurt(b, a);
    this.events.push({ name: 'clash', slot: a.slot, k: c, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, by: b.slot });
  }

  private ends(hands: readonly (In | null)[]): void {
    if (!this.all.every((p) => p.thrown !== null && this.t > p.thrown + G.air)) return;
    const left = this.all.filter((p) => p.out === null);
    // With only computers left there is not much more to see.
    const people = this.all.filter((p) => hands[p.slot]);
    const gone = people.length > 0 && people.every((p) => p.out !== null && this.t > p.out + 7);
    if (this.end === null && (left.length <= 1 || gone || this.t > 75)) {
      this.end = this.t;
      const w = this.order()[0]!;
      this.all[w]!.pts += POINTS.last;
      this.events.push({ name: 'finish', slot: w });
    }
    if (this.end !== null && this.t > this.end + 1) this.over = true;
  }
  /** Who lasted longest, first. */
  order(): number[] { return [...this.all].sort((a, b) => (b.out ?? 1e3 + b.spin) - (a.out ?? 1e3 + a.spin)).map((p) => p.slot); }
}
