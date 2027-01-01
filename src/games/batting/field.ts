import type { Rng } from '../../core/rng.ts';
import type { Vec3 } from '../../core/vec.ts';
import { fielded, MEET, on, pathFrom, type Launch, type Path } from './ball.ts';
import { B, BASES, COVERS, FIELD, type Flat } from './rules.ts';

/** `m`: who of the four; `at`: how many bases on, 0..4, and `to`: the one they run for; `v`: how fast, m/s; `t`: s since they were out, or home. */
export interface Runner { m: number; at: number; to: number; v: number; out: boolean; home: boolean; t: number; /** down on the ground, into the base */ slides: boolean }
export const runnerAt = (m: number, base: number): Runner => ({ m, at: base, to: base, v: 0, out: false, home: false, t: 0, slides: false });
/** One of the six: where, what they do, and for how long, s. */
export interface Man { x: number; z: number; does: 'stands' | 'chases' | 'has' | 'drops' | 'threw' | 'covers'; t: number }
/** Where the ball is: on its way from the bat, in somebody's glove, on the ground beside them, or thrown to a base. */
export type Where =
  | { is: 'path' }
  | { is: 'held'; by: number; t: number }
  | { is: 'loose'; by: number; t: number }
  | { is: 'thrown'; by: number; to: number; cover: number; t: number; sec: number; from: Vec3 };
/** Somebody has had it. */
export type Had = Exclude<Where, { is: 'path' }>;
export type FieldEvent =
  | { is: 'caught' | 'got' | 'dropped'; by: number }
  | { is: 'threw'; to: number }
  | { is: 'mitt' }
  | { is: 'out'; m: number; at: number; close: boolean }
  | { is: 'safe'; m: number; at: number; close: boolean }
  | { is: 'goes'; m: number; to: number }
  | { is: 'run'; m: number };
/** How good the field is. `holds`: how often a high ball is held, and `picks`: one on the ground; `turn`: from having it until it is thrown, s; `throws`: m/s. */
export interface Hands { holds: number; picks: number; turn: number; throws: number; /** a person's: it can wait for them; and how late they see it, s */ person: boolean; late?: number }

const gap = (a: Flat, b: Flat): number => Math.hypot(a.x - b.x, a.z - b.z);
const smooth = (x: number): number => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
/** Out in the field it takes longer to get it away, s. */
const DEEP = 0.25;
/** So much sooner than the ball does one want to be at second, third and home, s, to run on for it. */
const ROOM = [0, 0, 0.3, 0.25, 0.3] as const;
/** So late may a hand be, s, after the ball is in the glove. */
const LATE = 0.16;
/** Who takes it at a base. */
export const coverOf = (base: number, holder: number): number => { const c = COVERS[base]!; return c === holder ? (base === 1 ? 0 : 1) : c; };
/** Where they stand for it: a little inside, so that whoever runs has the way. */
export function coverAt(base: number): Flat {
  const b = BASES[base]!;
  const [dx, dz] = [b.x, b.z + B.mound];
  const l = Math.hypot(dx, dz) || 1;
  return { x: b.x - (dx / l) * 0.8, z: b.z - (dz / l) * 0.8 };
}

/** A ball in play, from the bat until nobody runs any more: the field goes after it, and everybody runs. */
export class Field {
  readonly path: Path;
  readonly men: Man[] = FIELD.map((f) => ({ x: f.x, z: f.z, does: 'stands', t: 0 }));
  ball: Where = { is: 'path' };
  /** s since it was hit */
  t = 0;
  done = false;
  outs = 0;
  /** Nobody got it before it came down; and it was held, high. */
  caught = false;
  /** Who gets to it, when and where; null: over the fence, or beside the lines. */
  readonly goal: { by: number; t: number; spot: Vec3 } | null;
  readonly events: FieldEvent[] = [];
  /** How a hand was timed for the ball in the glove, s; null: it did nothing. */
  private hand: number | null = null;
  private threw = false;
  private waits = false;
  private quiet = 0;
  /** Home, but it counts only once the batter is safe: with two out already. */
  private readonly wait: number[] = [];

  /** `runners`: the batter is the last of them. */
  constructor(readonly l: Launch, readonly runners: Runner[], private readonly before: number, private readonly hands: Hands, private readonly rng: Rng) {
    this.path = pathFrom(MEET, l);
    this.goal = this.path.home || this.path.foul ? null : fielded(this.path);
    if (this.path.foul) return;
    const batter = runners.at(-1)!;
    batter.to = this.path.home ? 4 : 1;
    if (this.path.home) for (const r of runners) r.to = 4; else if (!this.high) this.push();
  }
  get batter(): Runner { return this.runners.at(-1)!; }
  /** It can be caught: until it is, or is not, the others stay. */
  get high(): boolean { return this.goal !== null && this.goal.t < this.path.down; }
  /** Until the ball is in the glove, for a hand that is to close it, s; null: it is there, or nobody will have it. */
  get due(): number | null { return this.ball.is === 'path' && this.goal ? this.goal.t - this.t : null; }
  /** It is in a glove and wants to be thrown. */
  get ready(): boolean { return this.ball.is === 'held' && !this.threw && this.target() !== null; }

  /** Those who have to make room run. */
  private push(): void {
    for (const r of this.runners.slice(0, -1).filter((q) => !q.out && !q.home).sort((a, b) => a.to - b.to).filter((q, i) => q.to === i + 1)) r.to++;
  }
  /** A hand closes the glove, or throws. `late`: so long ago. */
  press(late: number): 'catch' | 'throw' | null {
    const { ball, goal } = this;
    if (ball.is === 'path' && goal) {
      const off = this.t - late - goal.t;
      if (off < -0.5) return null;
      this.hand = off;
      return 'catch';
    }
    if (ball.is === 'held' && this.waits && this.hand === null) { this.hand = this.t - late - goal!.t; return 'catch'; }
    if (ball.is !== 'held' || this.threw || ball.t < 0.15) return null;
    this.threw = true;
    return 'throw';
  }

  /** `speed`: of a runner, m/s. */
  step(dt: number, speed: (r: Runner) => number): void {
    if (this.done) return;
    this.t += dt;
    for (const m of this.men) m.t += dt;
    this.fields(dt);
    if (!this.path.foul) this.runs(dt, speed);
    this.ends(dt);
  }

  // ---- the field

  private does(i: number, d: Man['does']): void { const m = this.men[i]!; if (m.does !== d) Object.assign(m, { does: d, t: 0 }); }
  private fields(dt: number): void {
    const { ball, goal } = this;
    if (goal && ball.is === 'path') {
      const m = this.men[goal.by]!;
      const f = FIELD[goal.by]!;
      const from = B.sees * 0.7;
      const k = smooth((this.t - from) / Math.max(0.1, goal.t - from));
      const l = Math.hypot(goal.spot.x, goal.spot.z) || 1;
      // Behind it, as seen from home.
      Object.assign(m, { x: f.x + (goal.spot.x + (goal.spot.x / l) * 0.42 - f.x) * k, z: f.z + (goal.spot.z + (goal.spot.z / l) * 0.42 - f.z) * k });
      if (this.t > from) this.does(goal.by, 'chases');
      if (this.t >= goal.t) { this.ball = { is: 'held', by: goal.by, t: this.t - goal.t }; this.waits = true; this.does(goal.by, 'has'); this.closes(); }
    } else if (ball.is === 'held') {
      ball.t += dt;
      if (this.waits) this.closes();
      else if (this.threw || ball.t >= this.turn(ball.by)) this.throws(ball.by);
    } else if (ball.is === 'loose') {
      ball.t += dt;
      if (ball.t > B.fumble) { this.ball = { is: 'held', by: ball.by, t: 0 }; this.threw = false; this.does(ball.by, 'has'); this.events.push({ is: 'mitt' }); }
    } else if (ball.is === 'thrown' && (ball.t += dt) >= ball.sec) {
      this.ball = { is: 'held', by: ball.cover, t: 0 };
      this.threw = false;
      this.does(ball.cover, 'has');
      this.events.push({ is: 'mitt' });
      const r = this.runners.find((q) => !q.out && !q.home && q.to === ball.to && q.at < q.to);
      if (r) this.puts(r, (ball.to - r.at) * B.base < 1.9);
    }
    // Somebody is at the base where it is going to be needed.
    const to = ball.is === 'thrown' ? ball.to : goal && !this.high ? 1 : null;
    const holder = ball.is === 'path' ? goal?.by ?? -1 : ball.by;
    // Whoever has it at the base already needs nobody beside them.
    if (to !== null && this.t > 0.3 && !(ball.is === 'held' && gap(this.men[holder]!, BASES[to]!) < 1.3)) {
      const c = coverOf(to, holder);
      const [m, p] = [this.men[c]!, coverAt(to)];
      const far = gap(m, p);
      const k = far < 1e-6 ? 1 : Math.min(1, (6.2 * dt) / far);
      const next = { x: m.x + (p.x - m.x) * k, z: m.z + (p.z - m.z) * k };
      // Not into anybody who stands there already.
      if (!this.men.some((o) => o !== m && gap(o, next) < 0.6 && gap(o, next) < gap(o, m))) Object.assign(m, next);
      if (m.does !== 'has') this.does(c, 'covers');
    }
  }
  private turn(by: number): number { return this.hands.turn + (by > 2 ? DEEP : 0); }
  /** Whether the glove holds it: a hand in time always does. */
  private closes(): void {
    const { goal, hands } = this;
    const by = goal!.by;
    if (this.hand === null && hands.person && this.t < goal!.t + LATE + (hands.late ?? 0)) return;
    this.waits = false;
    const quick = this.high && goal!.t < 1.2;
    const well = this.hand !== null && Math.abs(this.hand) <= B.grabs;
    if (well || this.rng() < (this.high ? hands.holds * (quick ? 0.72 : 1) : hands.picks)) {
      this.caught = this.high;
      this.events.push({ is: this.caught ? 'caught' : 'got', by });
      if (this.caught) { Object.assign(this.batter, { out: true, t: 0 }); this.outs++; }
      return;
    }
    this.ball = { is: 'loose', by, t: 0 };
    this.does(by, 'drops');
    this.events.push({ is: 'dropped', by });
    if (this.high) this.push();
  }
  private puts(r: Runner, close: boolean): void {
    Object.assign(r, { out: true, t: 0, slides: false });
    this.outs++;
    this.events.push({ is: 'out', m: r.m, at: r.to, close });
    if (r === this.batter && r.to === 1) this.wait.length = 0; // nobody came home on that
  }
  /** Where a throw would do most: the furthest base at which it can still be there first, or else before whoever is furthest on; null: nobody runs. */
  private target(): number | null {
    if (this.ball.is !== 'held' || this.before + this.outs >= B.outs) return null;
    const from = this.men[this.ball.by]!;
    const all = this.runners.filter((r) => !r.out && !r.home && r.at < r.to);
    if (!all.length) return null;
    const first = all.filter((r) => gap(from, BASES[r.to]!) / this.hands.throws < ((r.to - r.at) * B.base) / Math.max(3, r.v) - 0.02);
    return Math.max(...(first.length ? first : all).map((r) => r.to));
  }
  private throws(by: number): void {
    const to = this.target();
    if (to === null) return;
    const cover = coverOf(to, by);
    const m = this.men[by]!;
    const quick = this.hands.person && this.threw ? 1.15 : 1;
    const sec = Math.max(0.22, gap(m, BASES[to]!) / (this.hands.throws * quick), gap(this.men[cover]!, coverAt(to)) / 6.2 + 0.05);
    this.ball = { is: 'thrown', by, to, cover, t: 0, sec, from: { x: m.x, y: 1.6, z: m.z } };
    this.does(by, 'threw');
    this.events.push({ is: 'threw', to });
  }

  // ---- those who run

  /** When the ball could be at that base, s from now. */
  private ballAt(base: number): number {
    const { ball, goal, hands } = this;
    const fly = (a: Flat): number => gap(a, BASES[base]!) / hands.throws;
    if (ball.is === 'path') return goal ? goal.t - this.t + this.turn(goal.by) + fly(goal.spot) : 99;
    if (ball.is === 'held') return Math.max(0, this.turn(ball.by) - ball.t) + fly(this.men[ball.by]!);
    if (ball.is === 'loose') return B.fumble - ball.t + this.turn(ball.by) + fly(this.men[ball.by]!);
    return ball.sec - ball.t + (ball.to === base ? 0 : hands.turn + fly(BASES[ball.to]!));
  }
  private runs(dt: number, speed: (r: Runner) => number): void {
    const over = this.before + this.outs >= B.outs;
    // Whoever is furthest on first: the others need the room.
    for (const r of [...this.runners].sort((a, b) => b.at - a.at)) {
      if (r.out || r.home) { r.t += dt; continue; }
      const moves = r.at < r.to && this.t > B.off * (r === this.batter ? 1 : 0.5) && !over;
      const want = moves ? (this.path.home ? B.run * B.trot : speed(r)) : 0;
      r.v += Math.max(-26 * dt, Math.min(13 * dt, want - r.v));
      if (moves) {
        r.at = Math.min(r.to, r.at + (r.v * dt) / B.base);
        const left = (r.to - r.at) * B.base;
        r.slides = !this.path.home && left < 2.2 && r.to > 1 && Math.abs(this.ballAt(r.to) - left / Math.max(1, r.v)) < 0.6;
        if (r.at >= r.to) this.arrives(r);
      }
      if (!over && r.to < 4 && (this.path.home || (r.to - r.at) * B.base < 2.5)) this.decides(r, speed(r));
    }
  }
  private decides(r: Runner, v: number): void {
    const next = r.to + 1;
    const high = this.ball.is === 'path' && this.high;
    if ((high && r !== this.batter) || this.runners.some((q) => q !== r && !q.out && !q.home && q.to === next && next < 4)) return;
    const stands = r.at >= r.to;
    const need = ((next - r.at) * B.base) / v + (stands ? 0.35 : 0) + ROOM[next]!;
    if (need >= this.ballAt(next)) return;
    r.to = next;
    r.slides = false;
    this.events.push({ is: 'goes', m: r.m, to: next });
  }
  private arrives(r: Runner): void {
    const close = this.ballAt(r.to) < 0.45 && !this.path.home;
    r.slides = false;
    if (r.to < 4) { this.events.push({ is: 'safe', m: r.m, at: r.to, close }); } else {
      Object.assign(r, { home: true, t: 0 });
      if (close) this.events.push({ is: 'safe', m: r.m, at: 4, close });
      if (this.before === B.outs - 1 && r !== this.batter && this.batter.at < 1 && !this.path.home) this.wait.push(r.m);
      else this.events.push({ is: 'run', m: r.m });
    }
    if (r === this.batter && r.to === 1) for (const m of this.wait.splice(0)) this.events.push({ is: 'run', m });
  }
  private ends(dt: number): void {
    const { path } = this;
    if (path.foul) { this.done = this.t > path.down + 0.5; return; }
    const moves = this.before + this.outs < B.outs && this.runners.some((r) => !r.out && !r.home && r.at < r.to);
    const busy = moves || this.ball.is === 'loose' || this.ball.is === 'thrown' || (this.ball.is === 'path' && !path.home);
    this.quiet = busy ? 0 : this.quiet + dt;
    this.done = this.quiet > (path.home ? 1.1 : 1.3) || this.t > 20;
  }
  /** Where the ball is that was hit, before anybody has it. */
  get at(): Vec3 { return on(this.path, this.t); }
}
