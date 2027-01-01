import type { CueWord } from '../../core/stage/ring.ts';
import type { ContactView, GameConfig, GameView } from '../../core/game.ts';
import type { Flick, Way } from '../../core/stage/hand.ts';
import { StageMatch } from '../../core/stage/match.ts';
import { Puppet, type PuppetView } from '../../core/stage/puppet.ts';
import type { Difficulty } from '../../core/types.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { CLIPS, SPINS, STAND, strokeFor, type Stroke } from './moves.ts';
import { along, bounces, pathOf, TABLE, type Path, type Spin } from './path.ts';

/** A swing this near to the moment, s, is good, and one that near is perfect; so long after it the ball is gone, and so long before it no swing counts. */
export const TIMING = { good: 0.165, perfect: 0.06, late: 0.22, early: 0.36 } as const;
const AFTER = 2;
const THINKS = 1.3;
const READY = 0.7;
/** A serve: from the start to the hit, s, and when the ball leaves the hand, before the hit. */
export const SERVE = { sec: 0.6, up: 0.42 } as const;
/** How often the computer goes wrong, against what it does on normal. */
export const LEVELS: Readonly<Record<Difficulty, { slips: number; corners: number; smashes: number; /** how long the ball takes at first, against 1 */ pace: number }>> = {
  easy: { slips: 1.5, corners: 0.35, smashes: 0.25, pace: 1.22 }, normal: { slips: 0.55, corners: 0.6, smashes: 0.4, pace: 1.14 }, hard: { slips: 0.1, corners: 1, smashes: 0.85, pace: 0.96 },
};

type End = 0 | 1;
interface Ball { path: Path; t: number; by: End; spin: Spin; high: boolean; smash: boolean; fine: boolean; wide: boolean; x: number; heard: number }
export interface PingView {
  phase: 'serve' | 'rally' | 'point' | 'over';
  since: number;
  bodies: [PuppetView, PuppetView];
  meets: [Vec3 | null, Vec3 | null];
  ball: Vec3;
  hit: number;
  spin: Spin;
  smash: boolean;
  by: End;
  server: End;
  /** How long until the serve is hit, s, once it has begun. */
  toss: number | null;
  rings: { slot: number; at: Vec3; in: number; way: Way | 'any'; word: CueWord }[];
  points: [number, number];
  winner: End | null;
}

export const slotOf = (e: End): 0 | 2 => (e ? 2 : 0);
/** The near end is +z. */
const half = (e: End): 1 | -1 => (e ? -1 : 1);
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

export class PingMatch extends StageMatch {
  private phase: PingView['phase'] = 'serve';
  private since = 0;
  private points: [number, number] = [0, 0];
  private server: End = 0;
  private won: End = 0;
  private ball: Ball | null = null;
  private at: Vec3 = v3(0, 1, 2);
  /** A ball that is in play no more: how fast it goes, m/s. */
  private loose: Vec3 | null = null;
  private hits = 0;
  private flights = 0;
  private pace = 1;
  private last: Spin = 'flat';
  private toss: { t: number; way: Way; x: number; f: Flick | null } | null = null;
  private judged = false;
  private later: { in: number; hits: () => void } | null = null;
  private foe: { stroke: Stroke; way: Way; miss: boolean } | null = null;
  private stroke: Stroke = 'loop';
  readonly bodies: [Puppet, Puppet] = [new Puppet(0, CLIPS).put(-0.3, 2.2, 0), new Puppet(2, CLIPS).put(0.3, -2.2, Math.PI)];

  constructor(cfg: GameConfig) {
    super(cfg);
    this.at = this.palm(0);
  }

  private is(e: End): boolean { return this.human(slotOf(e)); }
  private palm(e: End): Vec3 { const b = this.bodies[e]; return v3(b.x + half(e) * 0.02, 1.05, b.z - half(e) * 0.44); }
  private serveAt(e: End): Vec3 { const b = this.bodies[e]; return v3(b.x + half(e) * 0.3, 1.02, b.z - half(e) * 0.6); }

  private send(by: End, from: Vec3, spin: Spin, x: number, o: { high?: boolean; smash?: boolean; fine?: boolean; serve?: boolean; wide?: boolean; note?: string } = {}): void {
    const { high = false, smash = false, fine = false, wide = false } = o;
    this.ball = { path: pathOf(from, -half(by) as 1 | -1, { spin, x, high, smash, wide, serve: o.serve === true, pace: this.pace }), t: 0, by, spin: smash ? 'flat' : spin, high, smash, fine, wide, x: clamp(x, -0.66, 0.66), heard: 0 };
    this.pace = Math.max(0.78, this.pace * 0.984);
    this.judged = false;
    this.later = null;
    this.hits++;
    this.flights++;
    const other = (1 - by) as End;
    this.foe = wide || this.is(other) ? null : this.think(other);
    this.last = spin;
    this.tell({ type: 'hit', slot: slotOf(by), quality: high ? 'weak' : fine ? 'perfect' : 'good', label: o.note ?? '', hard: smash, pos: { ...from } }, { type: 'fx', name: smash ? 'smash' : 'tok' });
  }

  /** What the computer will do with it: far to run, another spin than before and a smash are hard. */
  private think(e: End): NonNullable<PingMatch['foe']> {
    const b = this.ball!;
    const { rng } = this;
    const { slips } = LEVELS[this.cfg.difficulty];
    const [me, end] = [this.bodies[e], b.path.end];
    const far = Math.max(0, Math.abs(end.x - half(e) * 0.4 - me.x) - 0.55);
    const hard = b.high ? 0 : (b.smash ? 0.36 : 0.03) + far * (b.smash ? 0.6 : 0.26) + (b.fine ? 0.06 : 0) + (b.spin !== this.last ? 0.05 : 0) + (b.spin === 'side' ? 0.04 : 0);
    const miss = rng() < hard * (b.smash ? (slips + 1) / 2 : slips) + Math.min(0.16, Math.max(0, this.hits - 6) * 0.004);
    const u = rng();
    const way: Way = (b.spin === 'back' && u < 0.6) || u < 0.42 ? 'up' : u < 0.74 ? 'down' : rng() < 0.5 ? 'left' : 'right';
    return { miss, way, stroke: strokeFor(way, b.high, (end.x - me.x) * half(e)) };
  }

  private point(to: End, why: string | null): void {
    if (this.ball) this.moved(slotOf(this.ball.by), 'end', why === 'Out' ? 'out' : 'in', { faced: this.faces(this.ball).faced });
    this.points[to]++;
    this.won = to;
    this.phase = 'point';
    this.since = 0;
    this.later = null;
    if (why) this.tell({ type: 'toast', text: why, team: to });
    this.tell({ type: 'point', team: to });
  }

  /** What comes, for the record, and which way they are asked to swing at it. */
  private faces(b: NonNullable<PingMatch['ball']>): { faced: string; asked: string } {
    return { faced: b.smash ? 'smash' : b.high ? 'high' : b.spin, asked: !b.high && (b.spin === 'back' || b.spin === 'top') ? 'up' : 'any' };
  }
  /** The one at this end swings. */
  private swing(e: End, f: Flick): void {
    const b = this.ball!;
    const off = b.path.sec - (b.t - this.late(slotOf(e), f));
    const facts = { ...this.faces(b), late: -off };
    if (off > TIMING.early) return this.moved(slotOf(e), 'swing', 'soon', facts, f);
    this.judged = true;
    const me = this.bodies[e];
    const far = Math.max(0, Math.abs(b.path.end.x - half(e) * 0.3 - me.x) - 0.5);
    const [perfect, sure] = [Math.abs(off) < TIMING.perfect, Math.abs(off) < TIMING.good * (1 - Math.min(0.35, far * 0.5)) * (b.smash ? 0.9 : 1) * this.pace];
    const side = f.way === 'left' ? -1 : f.way === 'right' ? 1 : 0;
    const x = side ? side * 0.9 : clamp(f.x * 1.1, -1, 1);
    let [high, smash, note] = [!sure, false, perfect ? 'Perfect!' : sure ? '' : off > 0 ? 'Too early' : 'Too late'];
    if (b.high && sure) [smash, note] = [true, 'Smash!'];
    else if (sure && !perfect && b.spin === 'back' && f.way === 'down') [high, note] = [true, 'Backspin: brush up'];
    else if (sure && !perfect && b.spin === 'top' && f.way === 'down') [high, note] = [true, 'Topspin: it popped up'];
    // Only what is met at quite the wrong time goes out, and then it says why. Until 2027 so did good ones, by chance, and that was most of what people lost by.
    const wide = !sure && Math.abs(off) > TIMING.good * (b.smash ? 1.35 : 1.9) && this.rng() < 0.55;
    if (wide) note = off > 0 ? 'Too early: out' : 'Too late: out';
    const to = perfect || smash ? x * 0.66 : high ? x * 0.25 : x * 0.56 + (this.rng() - 0.5) * 0.12;
    const sec = Math.max(0.055, b.path.sec - b.t);
    this.stroke = strokeFor(f.way, b.high, (b.path.end.x - me.x) * half(e));
    me.swing(this.stroke, sec);
    const came = !sure ? (wide ? 'missed' : off > 0 ? 'early' : 'late') : high ? 'spin' : perfect ? 'perfect' : 'good';
    this.moved(slotOf(e), smash ? 'smash' : SPINS[f.way], came, { ...facts, more: { side: x, run: far } }, f);
    this.later = { in: sec, hits: () => this.send(e, { ...this.at }, SPINS[f.way], to * half(e), { high: high && !wide, smash, fine: perfect, wide, note }) };
  }

  protected go(dt: number): void {
    this.since += dt;
    if (this.phase === 'serve') this.serve(dt);
    else if (this.phase === 'rally') this.rally(dt);
    else if (this.phase === 'point') this.after(dt);
    else for (const e of [0, 1] as const) { this.bodies[e].go(0, half(e) * 2.5); this.bodies[e].feel(e === this.won ? 'glad' : 'sorry'); }
    for (const b of this.bodies) b.step(dt);
  }

  private serve(dt: number): void {
    const e = this.server;
    const [b, h] = [this.bodies[e], half(e)];
    b.go(-h * 0.42, h * 2.12);
    this.bodies[1 - e]!.go(h * 0.25, -h * 2.24);
    this.at = this.palm(e);
    const f = this.flick(slotOf(e));
    if (!this.toss) {
      if (this.is(e) ? !f || this.since < READY : this.since < THINKS) return;
      const way = this.is(e) ? f!.way : (['up', 'down', 'left'] as const)[Math.floor(this.rng() * 3)]!;
      this.toss = { t: -SERVE.sec, way, x: this.is(e) ? (way === 'left' ? -0.5 : way === 'right' ? 0.5 : clamp(f!.x * 0.6, -0.5, 0.5)) * h : (this.rng() - 0.5) * 0.9, f: this.is(e) ? f : null };
      b.play('serve', -SERVE.sec);
    }
    const t = (this.toss.t += dt);
    const to = this.serveAt(e);
    if (t >= -SERVE.up) {
      const k = clamp((t + SERVE.up) / SERVE.up, 0, 1);
      this.at = v3(mix(this.at.x, to.x, k), mix(1.4, to.y, k) + 4 * 0.34 * k * (1 - k), mix(this.at.z, to.z, k));
    }
    if (t < 0) return;
    const { way, x, f: by } = this.toss;
    this.moved(slotOf(e), 'serve', 'good', { more: { side: x } }, by);
    this.toss = null;
    this.phase = 'rally';
    Object.assign(this, { hits: 0, pace: LEVELS[this.cfg.difficulty].pace, last: 'flat', at: to });
    this.send(e, to, SPINS[way], x, { serve: true });
  }

  private rally(dt: number): void {
    const b = this.ball!;
    b.t += dt;
    const times = bounces(b.path);
    while (b.heard < times.length && b.t >= times[b.heard]!) {
      const { b: pos } = b.path.pieces[b.heard++]!;
      if (!b.wide) this.tell({ type: 'fx', name: 'tick', pos });
    }
    const e = (1 - b.by) as End;
    if (b.wide && b.t > times[0]! * 0.98) {
      const [p] = b.path.pieces;
      this.loose = v3((p!.b.x - p!.a.x) / p!.sec, -2, half(e) * 3.4);
      this.at = { ...p!.b };
      return this.point(e, 'Out');
    }
    const [me, h, end] = [this.bodies[e], half(e), b.path.end];
    const left = b.path.sec - b.t;
    this.at = along(b.path, Math.min(b.t, b.path.sec + 0.35));
    this.bodies[b.by].go(half(b.by) * -0.25, half(b.by) * 2.28);
    const person = this.is(e);
    if (!person && !this.foe && !this.later) this.foe = this.think(e); // the computer has just taken over
    const stroke = this.judged ? this.stroke : person ? strokeFor('up', b.high, (end.x - me.x) * h) : this.foe!.stroke;
    const [right, ahead] = STAND[stroke];
    const slow = !person && this.foe?.miss ? 0.24 : 0;
    if (b.t > 0.08) me.go(end.x - right * h, end.z + ahead * h, Math.max(0.05, left - 0.1 + slow));
    if (person || this.later) {
      if (!this.judged) {
        if (left < 0.46 && left > -0.25) me.expect(stroke, left);
        const f = this.meant(slotOf(e), (q) => left + this.late(slotOf(e), q), TIMING.good, left < -TIMING.late * 0.7);
        if (f) this.swing(e, f);
      }
      if (this.later && (this.later.in -= dt) <= 0) return this.later.hits();
      if (!this.judged && left < -TIMING.late) {
        me.drop();
        this.judged = true;
        this.moved(slotOf(e), 'swing', 'none', this.faces(b));
        this.miss();
        this.point(b.by, null);
      }
      return;
    }
    const { miss, way } = this.foe!;
    if (left < 0.46) me.expect(stroke, Math.max(-0.2, left + (miss ? 0.12 : 0)), true);
    if (miss) {
      if (left < -0.3) { this.moved(slotOf(e), 'swing', 'missed', { faced: this.faces(b).faced }); this.miss(); this.point(b.by, b.smash ? 'Smash!' : null); }
      return;
    }
    if (left > 0) return;
    const { corners, smashes } = LEVELS[this.cfg.difficulty];
    const smash = b.high && this.rng() < smashes;
    const foes = this.bodies[b.by].x;
    const side = this.rng() < corners ? (foes > 0 ? -1 : 1) : this.rng() < 0.5 ? -1 : 1;
    const easy = !smash && !b.high && this.rng() < 0.03 + (b.fine ? 0.07 : 0) + (Math.abs(b.x) > 0.5 ? 0.05 : 0);
    this.at = { ...end };
    this.moved(slotOf(e), smash ? 'smash' : SPINS[way], easy ? 'weak' : 'good', { faced: this.faces(b).faced });
    this.send(e, { ...end }, SPINS[way], side * (0.2 + this.rng() * 0.46), { high: easy, smash });
  }

  /** The ball goes on where it went. */
  private miss(): void {
    const b = this.ball!;
    const [p, q] = [along(b.path, b.path.sec + 0.1), along(b.path, b.path.sec)];
    this.loose = v3((p.x - q.x) * 10, (p.y - q.y) * 10, (p.z - q.z) * 10);
  }

  private after(dt: number): void {
    const v = this.loose;
    if (v) {
      v.y -= 9.8 * dt;
      this.at = v3(this.at.x + v.x * dt, this.at.y + v.y * dt, this.at.z + v.z * dt);
      if (this.at.y < TABLE.ball) {
        this.at.y = TABLE.ball;
        if (v.y < -0.8) this.tell({ type: 'fx', name: 'tick', pos: { ...this.at } });
        Object.assign(v, { x: v.x * 0.85, y: v.y * -0.7, z: v.z * 0.85 });
      }
    }
    if (this.since > 0.45) for (const e of [0, 1] as const) { const b = this.bodies[e]; b.go(b.x, b.z); b.feel(e === this.won ? 'glad' : 'sorry'); }
    if (this.since < AFTER) return;
    for (const b of this.bodies) b.feel(null);
    Object.assign(this, { since: 0, ball: null, loose: null });
    if (Math.max(...this.points) >= this.cfg.length) {
      this.phase = 'over';
      this.tell({ type: 'match', team: this.won });
      return;
    }
    this.phase = 'serve';
    this.server = (Math.floor((this.points[0] + this.points[1]) / 2) % 2) as End;
    for (const s of this.slots) this.flick(s);
  }

  private rings(): PingView['rings'] {
    const e = this.server;
    if (this.phase === 'serve') return this.is(e) && !this.toss && this.since > READY ? [{ slot: slotOf(e), at: this.palm(e), in: 0, way: 'any', word: 'cueServe' }] : [];
    const b = this.ball;
    if (this.phase !== 'rally' || !b || b.wide || this.judged) return [];
    const to = (1 - b.by) as End;
    const left = b.path.sec - b.t;
    return this.is(to) && left < 0.75 ? [{ slot: slotOf(to), at: b.path.end, in: left, ...(b.high ? { way: 'any', word: 'cueSmash' } : b.spin === 'back' || b.spin === 'top' ? { way: 'up', word: 'cueBrush' } : { way: 'any', word: 'cueHit' }) }] : [];
  }

  private meet(e: End): Vec3 | null {
    const b = this.ball;
    if (this.phase === 'serve') return e === this.server ? this.serveAt(e) : null;
    if (!b || this.phase === 'over') return null;
    if (b.by === e) return b.t < 0.12 ? b.path.pieces[0]!.a : null;
    return this.phase === 'rally' && !this.foe?.miss ? b.path.end : null;
  }

  get view(): GameView {
    const { phase, points, server, ball: b } = this;
    const waits = phase === 'serve' && !this.toss;
    const winner = phase === 'over' ? this.won : null;
    const to = b ? slotOf((1 - b.by) as End) : 0;
    const contact: ContactView | null = phase === 'rally' && b && !b.wide ? { slot: to, inSec: b.path.sec - b.t, pos: b.path.end, perfectSec: TIMING.perfect, swung: this.judged } : null;
    const scene: PingView = {
      phase, since: this.since, bodies: [this.bodies[0].view(), this.bodies[1].view()], meets: [this.meet(0), this.meet(1)], ball: this.at, hit: this.flights, spin: b?.spin ?? 'flat', smash: b?.smash ?? false,
      by: b?.by ?? 0, server, toss: this.toss?.t ?? null, rings: this.rings(), points: [...points], winner,
    };
    const score = `${points[0]}\u2013${points[1]}`;
    return {
      phase, serveWaitSlot: waits ? slotOf(server) : null, atServeBoundary: waits, paused: this.paused,
      players: this.bodies.map((p, i) => ({ slot: p.slot, team: i as End, pos: v3(p.x, 0, p.z), swinging: 0, owner: i === server })),
      scoreLabel: score, hudScore: { games: null, points: [String(points[0]), String(points[1])], serving: server }, resultLabel: score, winner, ball: phase === 'over' ? null : this.at, contact, landing: null, threat: null, scene,
    };
  }
}
