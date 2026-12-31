import type { CueWord } from '../../core/stage/ring.ts';
import type { ContactView, GameConfig, GameView, PlayerInput } from '../../core/game.ts';
import type { Flick } from '../../core/stage/hand.ts';
import { StageMatch } from '../../core/stage/match.ts';
import { Puppet, type PuppetView } from '../../core/stage/puppet.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { CLIPS, COURT, JUMP, LEVELS, SERVE, STAND, TIMING, type Touch } from './rules.ts';

const AFTER = 2.3;
const THINKS = 1.3;
const READY = 0.6;
/** From when the ball leaves the hands to the hit of a serve, s. */
const TOSSED = SERVE.hit - SERVE.up;

/** The ball on its way to whoever has it next. `hard`: a spike; `q`: how well it was played, 0..1 and a little more. */
interface Leg { a: Vec3; b: Vec3; t: number; sec: number; next: Touch; who: number; hard: boolean; q: number }
export interface VolleyView {
  phase: 'serve' | 'rally' | 'point' | 'over';
  since: number;
  bodies: PuppetView[];
  meets: (Vec3 | null)[];
  ball: Vec3;
  hit: number;
  hard: boolean;
  /** Who has the ball next, and for what; -1: nobody. */
  who: number;
  next: Touch | null;
  server: number;
  /** s since the ball was thrown up for the serve, less than 0 until then; null before it. */
  toss: number | null;
  rings: { slot: number; at: Vec3; in: number; way: 'up' | 'down' | 'any'; word: CueWord }[];
  points: [number, number];
  winner: 0 | 1 | null;
}
const teamOf = (s: number): 0 | 1 => (s < 2 ? 0 : 1);
/** The near half is +z. */
const halfOf = (s: number): 1 | -1 => (s < 2 ? 1 : -1);
const mate = (s: number): number => s ^ 1;
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const HOMES = [v3(1.2, 0, 2.7), v3(-1.3, 0, 3.5), v3(-1.2, 0, -2.7), v3(1.3, 0, -3.5)] as const;
const sideways = (f: Flick): number => (f.way === 'left' ? -1 : f.way === 'right' ? 1 : f.x);

export class VolleyMatch extends StageMatch {
  private phase: VolleyView['phase'] = 'serve';
  private since = 0;
  private points: [number, number] = [0, 0];
  private server = 0;
  private last: [number, number] = [0, 2];
  private leg: Leg | null = null;
  private at: Vec3 = v3(0, 1, 5);
  private loose = v3(0, 0, 0);
  private toss: { t: number; hit: number | null; x: number; soft: number; f: Flick | null } | null = null;
  /** Since when each is in the air, s; null: on the floor. */
  private jumps: (number | null)[] = [null, null, null, null];
  private judged = false;
  private later: { in: number; hits: () => void } | null = null;
  /** The one who spikes has jumped while the ball was still being set. */
  private early = false;
  private received = 1;
  private touched = false;
  private won: 0 | 1 = 0;
  private hits = 0;
  private flights = 0;
  private slowFor = false;
  /** Who of each side goes to the net against a spike. */
  private readonly blocker: [number, number] = [0, 2];
  readonly bodies = [0, 1, 2, 3].map((s) => new Puppet(s, CLIPS).put(HOMES[s]!.x, HOMES[s]!.z, s < 2 ? 0 : Math.PI));

  constructor(cfg: GameConfig) {
    super(cfg);
    this.at = this.held(0);
  }

  private held(s: number): Vec3 { const b = this.bodies[s]!; return v3(b.x, 1.12, b.z - halfOf(s) * 0.4); }
  private serveAt(s: number): Vec3 { return v3(halfOf(s) * 0.72, 2.62, halfOf(s) * (COURT.z - 0.35)); }
  private level(s: number): (typeof LEVELS)['easy'] { return LEVELS[this.human(mate(s)) ? 'mate' : this.cfg.difficulty]; }

  /** Whoever plays for both of a pair also blocks with the one at the net. */
  override input(slot: number, i: PlayerInput): void {
    super.input(this.cfg.pair && slot < 2 && this.phase === 'rally' && this.leg && this.leg.who > 1 ? this.blocker[0] : slot, i);
  }

  // ---- the ball goes from one to the next

  private fly(b: Vec3, sec: number, next: Touch, who: number, hard = false, q = 1): void {
    if (next === 'set') { // whoever is nearer to it, but a person rather than the computer beside them
      const side = (1 - teamOf(who)) as 0 | 1;
      const far = (s: number): number => Math.abs(this.bodies[s]!.x - b.x) + (this.human(s) ? 0 : 9);
      this.blocker[side] = far(side * 2) <= far(side * 2 + 1) ? side * 2 : side * 2 + 1;
    }
    this.leg = { a: { ...this.at }, b, t: 0, sec, next, who, hard, q };
    this.judged = false;
    this.later = null;
    this.flights++;
  }
  private path(l: Leg, t: number): Vec3 {
    const g = l.hard ? 3.2 : COURT.g;
    const vy = (l.b.y - l.a.y + (g / 2) * l.sec ** 2) / l.sec;
    const k = t / l.sec;
    return v3(mix(l.a.x, l.b.x, k), l.a.y + vy * t - (g / 2) * t * t, mix(l.a.z, l.b.z, k));
  }
  private tells(s: number, hard: boolean, perfect: boolean, label = ''): void {
    this.hits++;
    this.tell({ type: 'hit', slot: s, quality: perfect ? 'perfect' : 'good', label, hard, pos: { ...this.at } });
  }
  /** Over the net, to whoever is nearer to it there; a person takes it a little sooner than the computer beside them. */
  private over(from: number, x: number, z: number, sec: number, hard = false, q = 1): void {
    const h = -halfOf(from);
    const b = v3(clamp(x, 0.35 - COURT.x, COURT.x - 0.35), 1.12, h * clamp(z, 1.5, COURT.z - 0.4));
    const pair = h > 0 ? [0, 1] : [2, 3];
    const far = (s: number): number => Math.hypot(this.bodies[s]!.x - b.x, this.bodies[s]!.z - b.z) - (this.human(s) && !this.human(mate(s)) ? 0.8 : 0);
    this.fly(b, sec, 'receive', far(pair[0]!) <= far(pair[1]!) ? pair[0]! : pair[1]!, hard, q);
  }
  private toSet(by: number, q: number, label = ''): void {
    const [m, h] = [mate(by), halfOf(by)];
    this.received = q;
    this.tells(by, false, q >= 1, label);
    this.tell({ type: 'fx', name: 'bop' });
    this.fly(v3(mix(this.bodies[m]!.x, 0.3 * h, 0.55), 2.1, h * (1.05 + (1 - q) * 1.2)), 0.95 + 0.22 * q, 'set', m, false, q);
  }
  private toSpike(by: number, q: number, label = ''): void {
    const [m, h] = [mate(by), halfOf(by)];
    const quick = this.early;
    this.early = false;
    this.tells(by, false, q >= 1, label);
    this.tell({ type: 'fx', name: 'set' });
    if (quick) this.tell({ type: 'fx', name: 'quick', data: { slot: m } });
    const sec = quick ? clamp(JUMP.sec * 0.52 - (this.jumps[m] ?? 0), 0.3, 0.62) : 1.02 + 0.3 * q;
    this.fly(v3(clamp(this.bodies[m]!.x * 0.75 + h * 0.35, -2.1, 2.1), JUMP.spike, h * 0.62), sec, 'spike', m, false, Math.min(1, (q + this.received) / 2) + (quick ? 0.35 : 0));
  }
  private spike(by: number, x: number, q: number, label = ''): void {
    this.tells(by, true, q > 1, label);
    this.tell({ type: 'fx', name: 'spike', data: { q } });
    this.over(by, x, 3.2 + this.rng() * 1.2, q > 1.1 ? 0.44 : 0.54, true, q);
  }

  private point(to: 0 | 1, why: string | null): void {
    if (this.phase !== 'rally') return;
    this.moved(this.leg?.who ?? this.server, 'end', why === 'Blocked!' ? 'blocked' : why === 'Spike!' ? 'spike' : 'in');
    this.points[to]++;
    this.won = to;
    this.phase = 'point';
    this.since = 0;
    this.leg = null;
    this.later = null;
    if (why) this.tell({ type: 'toast', text: why, team: to });
    this.tell({ type: 'point', team: to });
  }

  /** The hands of the other side are in the way. True when that is the end of it. */
  private blocked(by: number, x: number): boolean {
    const front = this.blocker[1 - teamOf(by)]!;
    const to = teamOf(front);
    const k = (this.jumps[front] ?? 99) / JUMP.sec;
    const there = k > 0.14 && k < 0.84 && Math.abs(this.bodies[front]!.x - x) < 1.1;
    if (!there) return false;
    const well = Math.abs(k - 0.48) < 0.17;
    const chance = this.human(front) ? (well ? 0.42 : 0.13) : this.level(front).blocks;
    const stopped = this.rng() < chance;
    if (this.human(front) || stopped) this.moved(front, 'block', stopped ? 'stopped' : well ? 'touched' : 'missed', { faced: 'spike', late: (k - 0.48) * JUMP.sec });
    if (stopped) {
      this.tells(front, true, true);
      this.loose = v3((this.rng() - 0.5) * 2.5, -1.5, -halfOf(front) * 3.6);
      this.tell({ type: 'fx', name: 'block', pos: { ...this.at } });
      this.point(to, 'Blocked!');
      return true;
    }
    if (well && this.human(front)) {
      this.touched = true;
      this.tell({ type: 'fx', name: 'touch', pos: { ...this.at }, data: { slot: front } });
    }
    return false;
  }

  /** What the computer does with it. */
  private auto(l: Leg): void {
    const { rng } = this;
    const s = l.who;
    const level = this.level(s);
    this.at = { ...l.b };
    const b = this.bodies[s]!;
    if (l.next === 'receive') {
      const reach = Math.max(0, Math.hypot(b.x - l.b.x, Math.abs(b.z - l.b.z) - 0.6) - 0.8);
      const ok = l.hard ? (level.digs + (this.touched ? 0.34 : 0)) * (l.q > 1.1 ? 0.6 : 1) - reach * 0.18 : 0.96;
      this.touched = false;
      if (rng() > ok) { this.moved(s, 'receive', 'missed', { faced: l.hard ? 'spike' : 'ball' }); return this.drops(s, l.hard ? 'Spike!' : null); }
      this.moved(s, 'receive', 'good', { faced: l.hard ? 'spike' : 'ball' });
      if (l.hard) this.tell({ type: 'fx', name: 'saved', pos: { ...l.b } });
      return this.toSet(s, l.hard ? 0.7 : 1);
    }
    if (l.next === 'set') {
      const m = mate(s);
      if (!this.human(m) && rng() < level.quick) { this.early = true; this.jumps[m] = 0.1; }
      return this.toSpike(s, 1);
    }
    const hits = rng() < level.spikes;
    this.moved(s, 'spike', hits ? 'good' : 'weak');
    if (hits) {
      const x = (rng() - 0.5) * 5;
      if (!this.blocked(s, l.b.x)) this.spike(s, x, l.q > 1.1 ? 1.2 : 1);
      return;
    }
    this.tells(s, false, false);
    this.tell({ type: 'fx', name: 'bop' });
    this.over(s, (rng() - 0.5) * 4, 3 + rng(), 1.3);
  }
  /** It goes off their arms, and down. */
  private drops(s: number, why: string | null): void {
    this.loose = v3((this.rng() - 0.5) * 5, 2.6 + this.rng() * 2, halfOf(s) * (2 + this.rng() * 3));
    this.tell({ type: 'fx', name: 'bop' });
    this.point((1 - teamOf(s)) as 0 | 1, why);
  }

  /** What a person does with it. */
  private hand(s: number, f: Flick, l: Leg): void {
    const [b, h] = [this.bodies[s]!, halfOf(s)];
    const d = l.sec - l.t;
    const off = d + this.late(s, f);
    if (l.next === 'spike') {
      const up = this.jumps[s];
      if (up == null) {
        if (d >= 0.95) return this.moved(s, 'jump', 'soon', { asked: 'up' }, f);
        this.jumps[s] = 0;
        const late = JUMP.sec / 2 - off;
        return this.moved(s, 'jump', Math.abs(late) < 0.15 ? 'good' : late < 0 ? 'early' : 'late', { asked: 'up', late }, f);
      }
      if (up < 0.16) return;
      this.judged = true;
      const [perfect, ok] = [Math.abs(off) < TIMING.best, Math.abs(off) < TIMING.spike];
      const x = sideways(f) * h;
      b.swing('spike', Math.max(0.05, d));
      this.moved(s, 'spike', perfect ? 'perfect' : ok ? 'good' : off > 0 ? 'early' : 'late', { asked: 'down', late: -off, more: { side: sideways(f) } }, f);
      this.later = {
        in: Math.max(0.05, d),
        hits: () => {
          if (!ok) {
            this.tells(s, false, false, off > 0 ? 'Too early' : 'Too late');
            return this.over(s, x * 2, 3, 1.25);
          }
          if (!this.blocked(s, this.at.x)) this.spike(s, x * 2.8 + (this.rng() - 0.5) * 0.5, (perfect ? 1.2 : 0.95) + (l.q > 1.1 ? 0.2 : 0), perfect ? 'Perfect spike!' : 'Spike!');
        },
      };
      return;
    }
    const facts = { faced: l.hard ? 'spike' : 'ball', asked: 'up', late: -off };
    if (off > TIMING.early) return this.moved(s, 'swing', 'soon', facts, f);
    this.judged = true;
    const tight = l.hard ? (l.q > 1.1 ? 0.6 : 0.75) * (this.touched ? 1.35 : 1) : 1;
    const [perfect, ok] = [Math.abs(off) < TIMING.perfect * tight, Math.abs(off) < TIMING.good * tight];
    b.swing(l.next === 'receive' ? 'dig' : 'set', Math.max(0.05, d));
    this.moved(s, l.next, perfect ? 'perfect' : ok ? 'good' : off > 0 ? 'early' : 'late', { ...facts, more: { run: Math.hypot(b.x - l.b.x, b.z - l.b.z) } }, f);
    this.later = {
      in: Math.max(0.05, d),
      hits: () => {
        const note = perfect ? 'Perfect!' : ok ? '' : off > 0 ? 'Too early' : 'Too late';
        this.touched = false;
        if (l.hard && !ok) return this.drops(s, 'Spike!');
        if (l.hard) this.tell({ type: 'fx', name: 'saved', pos: { ...this.at } });
        const q = perfect ? 1 : ok ? 0.8 : 0.45;
        if (l.next === 'receive') this.toSet(s, q, note);
        else this.toSpike(s, q, note);
      },
    };
  }

  // ---- time goes on

  protected go(real: number): void {
    // Whoever hangs in the air has a moment to see where to.
    const dt = real * (this.slowFor ? 0.55 : 1);
    this.slowFor = false;
    this.since += dt;
    this.jumps.forEach((t, s) => {
      if (t === null) return;
      const now = t + dt;
      this.jumps[s] = now > JUMP.sec ? null : now;
      if (now > JUMP.sec) this.tell({ type: 'fx', name: 'land', pos: v3(this.bodies[s]!.x, 0, this.bodies[s]!.z) });
    });
    if (this.phase === 'serve') this.serve(dt);
    else if (this.phase === 'rally') this.rally(dt);
    else if (this.phase === 'point') this.after(dt);
    else this.bodies.forEach((b, s) => { b.go((s % 2 ? -0.6 : 0.6) * halfOf(s), halfOf(s) * 3.6); b.feel(teamOf(s) === this.won ? 'glad' : 'sorry'); });
    this.bodies.forEach((b, s) => {
      const k = (this.jumps[s] ?? 0) / JUMP.sec;
      b.air = JUMP.high * 4 * k * (1 - k);
      b.step(dt);
    });
  }

  private serve(dt: number): void {
    const s = this.server;
    const [a, h] = [this.bodies[s]!, halfOf(s)];
    const x = h * 0.6;
    for (const b of this.bodies) if (b.slot !== s) b.go(b.slot === mate(s) ? -h * 0.7 : HOMES[b.slot]!.x, b.slot === mate(s) ? h * 1.9 : HOMES[b.slot]!.z);
    const f = this.flick(s);
    this.at = this.held(s);
    if (!this.toss) {
      a.go(x, h * (COURT.z + 0.75));
      if (a.speed < 0.6 && (this.human(s) ? f && this.since > READY : this.since > THINKS)) {
        this.toss = { t: -SERVE.up, hit: null, x: 0, soft: (this.rng() - 0.5) * 0.24, f: null };
        a.play('toss', -SERVE.up);
      }
      return;
    }
    const T = this.toss;
    T.t += dt;
    const d = TOSSED - T.t;
    if (T.t > 0.18) a.go(x, h * (COURT.z - 0.35 + STAND.spike[1]), Math.max(0.05, d));
    if (T.t > TOSSED - JUMP.sec * 0.46 && this.jumps[s] === null) this.jumps[s] = 0;
    const person = this.human(s);
    if (person && f && T.t > 0.3 && T.hit === null) {
      T.hit = d + this.late(s, f);
      T.f = f;
      T.x = clamp(sideways(f), -1, 1) * h;
      a.swing('spike', Math.max(0.04, d));
    } else if (d < 0.62 && T.hit === null) a.expect('spike', d, !person);
    if (person && T.t > 0.45 && T.hit === null) this.slowFor = true;
    if (T.t >= 0) {
      const [from, to] = [v3(x, 1.78, h * (COURT.z + 0.3)), this.serveAt(s)];
      const k = T.t / TOSSED;
      this.at = v3(mix(from.x, to.x, k), from.y + ((to.y - from.y + 4.9 * TOSSED ** 2) / TOSSED) * T.t - 4.9 * T.t * T.t, mix(from.z, to.z, k));
    }
    if (d > (person && T.hit === null ? -0.16 : 0)) return;
    this.at = this.serveAt(s);
    const off = person ? (T.hit === null ? 9 : Math.abs(T.hit)) : Math.abs(T.soft);
    const [perfect, good] = [off < TIMING.perfect, off < TIMING.good];
    if (person && T.hit === null) a.swing('spike', 0.02);
    this.moved(s, 'serve', perfect ? 'perfect' : good || !person ? 'good' : T.hit === null ? 'none' : T.hit > 0 ? 'early' : 'late', person && T.hit !== null ? { late: -T.hit } : {}, T.f);
    this.phase = 'rally';
    this.toss = null;
    this.hits = 0;
    this.tells(s, perfect, perfect, perfect ? 'Rocket serve!' : person && !good ? 'Too late' : '');
    this.tell({ type: 'fx', name: perfect ? 'spike' : 'bop', data: { q: 1 } });
    this.over(s, person ? T.x * 2.4 : (this.rng() - 0.5) * 4.6, 3.3 + this.rng() * 0.9, perfect ? 0.92 : good ? 1.22 : 1.5, false, perfect ? 1.2 : 1);
  }

  private rally(dt: number): void {
    const l = this.leg!;
    l.t += dt;
    const d = l.sec - l.t;
    const s = l.who;
    const [a, h, m] = [this.bodies[s]!, halfOf(s), this.bodies[mate(s)]!];
    const [right, behind] = STAND[l.next];
    const person = this.human(s);
    a.go(l.b.x + right * h, l.b.z + behind * h, Math.max(0.04, l.next === 'spike' ? d - 0.42 : d - 0.12));
    if (l.next === 'receive') m.go(-l.b.x * 0.35, h * 1.7);
    else if (l.next === 'set') m.go(clamp(m.x || h, -2.2, 2.2), h * 3.3);
    else m.go(-l.b.x * 0.5, h * 3);
    // The others: one at the net, one behind.
    const front = this.blocker[1 - teamOf(s)]!;
    const back = mate(front);
    if (l.next === 'receive') for (const i of [front, back]) this.bodies[i]!.go(HOMES[i]!.x * 0.9, HOMES[i]!.z);
    else {
      this.bodies[front]!.go(l.next === 'spike' ? l.b.x : -h * 0.2, -h * 0.62, l.next === 'spike' ? Math.max(0.05, d - 0.45) : null);
      this.bodies[back]!.go((l.next === 'spike' ? -1 : 1) * l.b.x * 0.4, -h * 3.9);
    }
    if (l.next === 'spike') this.jumpers(l, d, front);
    else if (d < 0.5 && !this.judged) a.expect(l.next === 'receive' ? 'dig' : 'set', d, !person);

    // A jump while one's partner still sets it is a quick spike.
    const p = mate(s);
    if (l.next === 'set' && this.human(p) && d < 0.42 && d > -0.05 && this.jumps[p] === null && this.flick(p)?.way === 'up') { this.jumps[p] = 0; this.early = true; }
    if (person && !this.judged) {
      const f = l.next === 'spike' ? this.flick(s) : this.meant(s, (q) => d + this.late(s, q), TIMING.good, d < -TIMING.good * 0.7);
      if (f) this.hand(s, f, l);
    }
    this.at = this.path(l, Math.min(l.t, l.sec + 0.3));
    if (this.later) {
      if ((this.later.in -= dt) > 0) return;
      const { hits } = this.later;
      this.later = null;
      return hits();
    }
    if (!person) {
      if (l.t >= l.sec) this.auto(l);
      return;
    }
    if (this.judged || l.t <= l.sec + TIMING.good) return;
    this.loose = v3(0, -2, h * 0.5);
    this.moved(s, l.next === 'spike' && this.jumps[s] === null ? 'jump' : l.next, 'none', { faced: l.hard ? 'spike' : 'ball', asked: l.next === 'spike' ? 'down' : 'up' });
    this.point((1 - teamOf(s)) as 0 | 1, l.hard ? 'Spike!' : null);
  }

  /** The one who spikes, and the one before them at the net. */
  private jumpers(l: Leg, d: number, front: number): void {
    const s = l.who;
    const [a, person] = [this.bodies[s]!, this.human(s)];
    if (!person) {
      if (this.jumps[s] === null && d < JUMP.sec * 0.48) this.jumps[s] = 0;
      if (d < 0.74) a.expect('spike', d, true);
    } else if (!this.judged && d < 0.74) {
      a.expect('spike', this.jumps[s] !== null ? d : Math.max(d, 0.56), true);
      if (this.jumps[s] !== null && d < 0.34) this.slowFor = true;
    }
    const b = this.bodies[front]!;
    if (this.jumps[front] !== null) return;
    if (this.human(front)) {
      const f = d < 0.75 ? this.flick(front) : null;
      if (f) { this.jumps[front] = 0; b.play('block', -0.44); this.moved(front, 'block', 'tried', { faced: 'spike', asked: 'up', late: 0.34 - d - this.late(front, f) }, f); }
    } else if (d < 0.32 && d > 0.2) { this.jumps[front] = 0; b.play('block', -0.42); }
  }

  private after(dt: number): void {
    const v = this.loose;
    v.y -= 9.8 * dt;
    this.at = v3(this.at.x + v.x * dt, this.at.y + v.y * dt, this.at.z + v.z * dt);
    if (this.at.y < COURT.ball) {
      this.at.y = COURT.ball;
      if (v.y < -1.5) this.tell({ type: 'fx', name: 'bounce', pos: { ...this.at } });
      this.loose = v3(v.x * 0.8, Math.max(0, -v.y * 0.62), v.z * 0.8);
    }
    if (this.since > 0.35) for (const b of this.bodies) { b.go(b.x, b.z); b.feel(teamOf(b.slot) === this.won ? 'glad' : 'sorry'); }
    if (this.since < AFTER) return;
    for (const b of this.bodies) b.feel(null);
    this.since = 0;
    if (Math.max(...this.points) >= this.cfg.length) {
      this.phase = 'over';
      this.tell({ type: 'match', team: this.won });
      return;
    }
    this.phase = 'serve';
    this.early = this.touched = false;
    // Whoever wins the point serves; and when that changes sides, the other one of the pair.
    if (teamOf(this.server) !== this.won) {
      const next = this.last[this.won];
      const people = [next, mate(next)].filter((s) => this.human(s));
      this.server = people[0] ?? next;
      this.last[this.won] = mate(this.server);
    }
    for (const s of this.slots) this.flick(s);
  }

  // ---- what is seen of it

  private rings(): VolleyView['rings'] {
    const s = this.server;
    if (this.phase === 'serve') {
      if (!this.human(s) || this.since < READY) return [];
      if (!this.toss) return [{ slot: s, at: this.held(s), in: 0, way: 'up', word: 'cueToss' }];
      return this.toss.t > 0.2 && this.toss.hit === null ? [{ slot: s, at: this.serveAt(s), in: TOSSED - this.toss.t, way: 'any', word: 'cueHit' }] : [];
    }
    const l = this.leg;
    if (this.phase !== 'rally' || !l) return [];
    const d = l.sec - l.t;
    const all: VolleyView['rings'] = [];
    if (this.human(l.who) && !this.judged) {
      const b = this.bodies[l.who]!;
      if (l.next !== 'spike') { if (d < 0.85) all.push({ slot: l.who, at: l.b, in: d, way: 'up', word: 'cueLift' }); } else if (this.jumps[l.who] !== null) all.push({ slot: l.who, at: l.b, in: d, way: 'down', word: 'cueSpike' });
      else if (d - JUMP.sec / 2 < 0.6 && d - JUMP.sec / 2 > -0.3) all.push({ slot: l.who, at: v3(b.x, 2.1, b.z), in: d - JUMP.sec / 2, way: 'up', word: 'cueJump' });
    }
    const front = this.blocker[1 - teamOf(l.who)]!;
    if (l.next === 'spike' && this.human(front) && this.jumps[front] === null && d < 0.85) {
      const b = this.bodies[front]!;
      all.push({ slot: front, at: v3(b.x, 2.5, b.z - halfOf(front) * 0.3), in: d - 0.34, way: 'up', word: 'cueBlock' });
    }
    return all;
  }

  get view(): GameView {
    const { phase, points, server, leg: l } = this;
    const waits = phase === 'serve' && !this.toss;
    const winner = phase === 'over' ? this.won : null;
    const contact: ContactView | null = phase === 'rally' && l ? { slot: l.who, inSec: l.sec - l.t, pos: l.b, perfectSec: TIMING.perfect, swung: this.judged } : null;
    const scene: VolleyView = {
      phase, since: this.since, bodies: this.bodies.map((b) => b.view()), meets: this.bodies.map(({ slot }) => (phase === 'serve' ? (slot === server ? this.serveAt(slot) : null) : l?.who === slot ? l.b : null)),
      ball: this.at, hit: this.flights, hard: l?.hard ?? false, who: l?.who ?? -1, next: l?.next ?? null, server, toss: this.toss?.t ?? null, rings: this.rings(), points: [...points], winner,
    };
    const score = `${points[0]}\u2013${points[1]}`;
    return {
      phase, serveWaitSlot: waits ? server : null, atServeBoundary: waits, paused: this.paused,
      players: this.bodies.map((b) => ({ slot: b.slot, team: teamOf(b.slot), pos: v3(b.x, b.air, b.z), swinging: 0, owner: b.slot === server })),
      scoreLabel: score, hudScore: { games: null, points: [String(points[0]), String(points[1])], serving: teamOf(server) }, resultLabel: score, winner, ball: phase === 'over' ? null : this.at, contact, landing: null, threat: null, scene,
    };
  }
}
