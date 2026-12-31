import type { Flick } from '../../core/stage/hand.ts';
import type { CueWord } from '../../core/stage/ring.ts';
import type { GameConfig, GameEvent, GameView, PlayerInput } from '../../core/game.ts';
import { fly, HOOP, lob, type Fly } from '../../core/hoop/ball.ts';
import { StageMatch } from '../../core/stage/match.ts';
import { Puppet, type PuppetView } from '../../core/stage/puppet.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { ARC, CLIPS, EACH, FIRE, GOLD, LEVELS, PLACES, SHOT, TIMES } from './rules.ts';

export interface BallView { id: number; by: number; p: Vec3; gold: boolean; hot: boolean; live: boolean; t: number }
export interface ShooterView { slot: number; place: number; points: number; streak: number; /** how many balls of this rack are gone, and whether the next is golden */ taken: number; gold: boolean; /** a ball is in their hands */ has: boolean; /** s since they shot, and what came of it */ shot: number; good: boolean | null }
export interface HoopsView {
  phase: 'ready' | 'play' | 'move' | 'last' | 'over';
  since: number;
  turn: number;
  turns: number;
  left: number;
  shooters: ShooterView[];
  bodies: PuppetView[];
  balls: BallView[];
  rings: { slot: number; at: Vec3; in: number; way: 'up' | 'hold'; word: CueWord }[];
  /** Everyone, the best first, once it is over. */
  order: number[] | null;
}

interface Ball extends Fly { id: number; by: number; gold: boolean; hot: boolean; live: boolean; t: number; /** for the record, once it is known what became of it */ told(came: 'in' | 'missed'): void }
/** `hold`: s since they gathered, null while they do not; `wait`: s until the next ball is there; `low`: the hand is down, `armed`: and has been up before. */
interface Shooter { slot: number; place: number; points: number; n: number; streak: number; hold: number | null; wait: number; plan: number; shot: number; good: boolean | null; low: boolean; pull: boolean; armed: boolean; /** the highest and the lowest it has pointed since it was lowered or lifted, rad */ top: number | null; foot: number | null }

/** So far down is lowered, rad; and a hand that was high is forgotten by so much each second. */
const LOWERED = 0.42;
const FORGETS = 0.12;
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const smooth = (x: number): number => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
const spotOf = (place: number): { x: number; z: number } => ({ x: Math.sin(PLACES[place]!) * ARC, z: Math.cos(PLACES[place]!) * ARC });
const turned = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class HoopsMatch extends StageMatch {
  private phase: HoopsView['phase'] = 'ready';
  private since = 0;
  private turn = 0;
  private left: number;
  private balls: Ball[] = [];
  private ids = 0;
  private warned = false;
  readonly all: Shooter[];
  readonly bodies: Puppet[];

  /** `cfg.length`: how long they stay at one place, s. */
  constructor(cfg: GameConfig) {
    super(cfg);
    this.left = cfg.length;
    this.all = this.slots.map((slot) => ({ slot, place: [1, 0, 2, 3][slot]!, points: 0, n: 0, streak: 0, hold: null, wait: 0.4 + slot * 0.15, plan: SHOT.full, shot: 9, good: null, low: false, pull: false, armed: true, top: null, foot: null }));
    this.bodies = this.all.map((s) => { const p = spotOf(s.place); return new Puppet(s.slot, CLIPS).put(p.x, p.z, Math.atan2(p.x, p.z)); });
  }

  override setController(slot: number, c: 'human' | 'ai'): void {
    super.setController(slot, c);
    const s = this.all.find((q) => q.slot === slot);
    if (s) Object.assign(s, { hold: null, low: false, pull: false, armed: true, top: null, foot: null });
  }

  protected override hears(slot: number, i: PlayerInput): void {
    const s = this.all.find((q) => q.slot === slot);
    if (!s) return;
    if (i.kind === 'keys') {
      const was = s.pull;
      s.pull = i.pull || i.y < 0;
      this.lowered(s, s.pull);
      if (was && !s.pull && s.hold !== null) { if (s.hold > 0.2) this.shoot(s, s.hold - SHOT.full - this.late(slot, { way: 'up', x: 0, y: 1, power: 1, ageSec: 0 })); else s.hold = null; }
    } else if (i.kind === 'blade') {
      // Against where this hand was just now: one holds it higher than another.
      const up = Math.asin(clamp(i.way.y, -1, 1));
      s.top = Math.max(up, s.top ?? up);
      s.foot = Math.min(up, s.foot ?? up);
      if (!s.low && up < s.top - LOWERED) { s.foot = up; this.lowered(s, true); } else if (s.low && up > s.foot + LOWERED * 0.7) { s.top = up; this.lowered(s, false); }
    }
  }
  private lowered(s: Shooter, low: boolean): void {
    if (!low) s.armed = true;
    s.low = low;
  }

  // ---- time goes on

  protected go(dt: number): void {
    this.since += dt;
    for (const s of this.all) {
      s.shot += dt;
      if (s.top !== null) s.top -= FORGETS * dt;
    }
    if (this.phase === 'ready' && this.since > TIMES.ready) this.begins(true);
    else if (this.phase === 'move' && this.since > TIMES.move) this.begins(false);
    else if (this.phase === 'play') this.play(dt);
    else if (this.phase === 'last' && this.since > TIMES.last) {
      this.phase = 'over';
      this.since = 0;
      this.tell({ type: 'fx', name: 'cheer' }, { type: 'match', team: 0 });
    }
    this.flight(dt);
    this.moves(dt);
  }
  private begins(first: boolean): void {
    this.phase = 'play';
    this.since = 0;
    this.left = this.cfg.length;
    this.warned = false;
    this.all.forEach((s, i) => { s.wait = first ? 0 : 0.4 + i * 0.1; this.flick(s.slot); });
    this.tell({ type: 'fx', name: 'whistle' });
    if (first) this.tell({ type: 'toast', text: 'Go!' });
    else if (this.turn === PLACES.length - 1) this.tell({ type: 'toast', text: 'Last place!' });
  }

  private play(dt: number): void {
    this.left -= dt;
    if (this.left < 3 && !this.warned) { this.warned = true; this.tell({ type: 'fx', name: 'warn' }); }
    if (this.left <= 0) return this.ends();
    this.all.forEach((s, i) => {
      const was = s.wait;
      s.wait = Math.max(0, s.wait - dt);
      if (was > 0.44 && s.wait <= 0.44) this.bodies[i]!.play('pick', 0);
      if (this.human(s.slot)) this.byHand(s, dt);
      else this.byItself(s, dt);
      if (s.hold !== null) this.bodies[i]!.expect('shot', Math.max(0.03, SHOT.full - s.hold), true);
    });
  }
  private ends(): void {
    this.left = 0;
    this.turn++;
    this.since = 0;
    this.phase = this.turn >= PLACES.length ? 'last' : 'move';
    this.tell({ type: 'round' });
    this.all.forEach((s, i) => {
      s.hold = null;
      const b = this.bodies[i]!;
      if (b.clip === 'shot' && b.u < 0) b.drop();
      if (this.phase !== 'move') return;
      s.place = (s.place + 1) % PLACES.length;
      s.n = 0;
    });
    this.tell({ type: 'fx', name: 'whistle' });
    if (this.phase === 'move') this.tell({ type: 'toast', text: 'Everyone move on!' });
  }

  private byHand(s: Shooter, dt: number): void {
    const f = this.flick(s.slot);
    if (s.hold === null) {
      if (f && !f.push && f.way === 'down') this.lowered(s, true);
      if (s.low && s.armed && s.wait === 0) s.hold = 0;
      return;
    }
    s.hold += dt;
    if (f && (f.way === 'up' || f.push) && !s.pull && s.hold > 0.12) return this.shoot(s, s.hold - this.late(s.slot, f) - SHOT.full, f);
    if (s.hold < SHOT.most) return;
    // Nobody can hang in the air for ever.
    s.hold = null;
    s.armed = false;
    s.wait = 0.25;
    this.bodies[this.all.indexOf(s)]!.drop();
    this.tell({ type: 'swingMissed', slot: s.slot, why: 'late' });
    this.moved(s.slot, 'shot', 'none', { asked: 'up', part: this.turn + 1 });
  }
  private byItself(s: Shooter, dt: number): void {
    const { rng } = this;
    const level = LEVELS[this.cfg.difficulty];
    if (s.hold === null) {
      if (s.wait > 0) return;
      s.hold = 0;
      const k = rng();
      const sure = level.sure + EACH[s.slot]! + (s.streak >= FIRE ? 0.08 : 0);
      s.plan = SHOT.full + (k < sure * 0.5 ? 0.02 : k < sure + 0.18 ? (rng() - 0.5) * 0.24 : (rng() < 0.5 ? -1 : 1) * (0.14 + rng() * 0.12));
    } else if ((s.hold += dt) >= s.plan) {
      this.shoot(s, s.plan - SHOT.full);
      s.wait = level.wait + rng() * 0.7;
    }
  }

  private lift(s: Shooter): number { return s.hold !== null ? SHOT.up * smooth((s.hold - 0.34) / 0.28) : s.shot < 0.4 ? SHOT.up * (1 - smooth(s.shot / 0.4)) : 0; }

  /** `off`: how long after the best moment, s. */
  private shoot(s: Shooter, off: number, f: Flick | null = null): void {
    const b = this.bodies[this.all.indexOf(s)]!;
    const r = (): number => this.rng() + this.rng() - 1;
    const hot = s.streak >= FIRE;
    const [perfect, good] = [SHOT.perfect, SHOT.good].map((t) => Math.abs(off) < t * (hot ? 1.3 : 1));
    const l = Math.hypot(b.x, b.z);
    const [fx, fz] = [-b.x / l, -b.z / l];
    const from = v3(b.x + fx * 0.34, 2.24 + this.lift(s), b.z + fz * 0.34);
    const long = perfect ? -0.02 : good ? Math.sign(off || 1) * 0.08 + r() * 0.13 : clamp(off * 2.6, -1.3, 1) + r() * 0.12;
    const side = perfect ? 0 : good ? r() * 0.12 : r() * 0.32;
    const to = v3(fx * long - fz * side, HOOP.high, fz * long + fx * side);
    const [part, gold] = [this.turn + 1, s.n % GOLD === GOLD - 1];
    const told = (came: 'in' | 'missed'): void => this.moved(s.slot, 'shot', came, { asked: 'up', late: off, part, more: { gold: gold ? 1 : 0, hot: hot ? 1 : 0 } }, f);
    this.balls.push({ told, id: this.ids++, p: from, v: lob(from, to, 1.04 + l * 0.012), in: false, rim: false, floor: false, by: s.slot, gold: s.n % GOLD === GOLD - 1, hot, live: true, t: 0 });
    b.swing('shot', 0.02);
    Object.assign(s, { n: s.n + 1, hold: null, wait: SHOT.next, shot: 0, good: null, low: false, armed: true, top: null });
    const person = this.human(s.slot);
    this.tell({ type: 'fx', name: 'throw', data: { k: person ? 1 : 0.4 } });
    if (!person) return;
    if (perfect || good) this.tell({ type: 'hit', slot: s.slot, quality: perfect ? 'perfect' : 'good', label: perfect ? 'Perfect!' : '', hard: false, pos: { ...from } });
    else this.tell({ type: 'swingMissed', slot: s.slot, why: off < 0 ? 'early' : 'late' });
  }

  private score(b: Ball): void {
    const s = this.all.find((q) => q.slot === b.by)!;
    const last = this.phase !== 'play';
    const n = ((b.gold ? 2 : 1) + (b.hot ? 1 : 0)) * (last ? 2 : 1);
    s.points += n;
    b.told('in');
    s.streak++;
    s.good = true;
    this.tell({ type: 'fx', name: 'score', data: { slot: b.by, n, gold: b.gold, last, fire: s.streak === FIRE, clean: !b.rim } }, { type: 'buzz', slot: b.by, kind: 'pins' });
  }
  private flight(dt: number): void {
    const n = Math.max(1, Math.round(dt * 240));
    const noise = (name: string, k: number, by: number): GameEvent => ({ type: 'fx', name, data: { k: k * (this.human(by) ? 1 : 0.4) } });
    for (let q = 0; q < n; q++) {
      for (const b of this.balls) {
        fly(b, dt / n, (what, k) => {
          if (what !== 'in') this.tell(noise(what, k, b.by));
          else {
            this.tell({ type: 'fx', name: b.rim ? 'net' : 'swish', data: { k: this.human(b.by) ? 1 : 0.4, x: b.v.x } });
            if (b.live) this.score(b);
          }
        });
        if (!b.floor || !b.live) continue;
        b.live = false;
        if (!b.in) b.told('missed');
        if (!b.in) Object.assign(this.all.find((s) => s.slot === b.by)!, { streak: 0, good: false });
      }
      for (let i = 0; i < this.balls.length; i++) for (let j = i + 1; j < this.balls.length; j++) this.bump(this.balls[i]!, this.balls[j]!);
    }
    for (const b of this.balls) b.t += dt;
    this.balls = this.balls.filter((b) => b.t < 3.4);
  }
  private bump(a: Ball, b: Ball): void {
    if (!a.live || !b.live || a.t < 0.25 || b.t < 0.25) return;
    const [dx, dy, dz] = [b.p.x - a.p.x, b.p.y - a.p.y, b.p.z - a.p.z];
    const l = Math.hypot(dx, dy, dz);
    if (l > HOOP.ball * 2 || l < 1e-5) return;
    const d = [dx / l, dy / l, dz / l] as const;
    const push = (v: Vec3, k: number): void => { v.x += d[0] * k; v.y += d[1] * k; v.z += d[2] * k; };
    push(a.p, -(HOOP.ball * 2 - l) / 2);
    push(b.p, (HOOP.ball * 2 - l) / 2);
    const c = (a.v.x - b.v.x) * d[0] + (a.v.y - b.v.y) * d[1] + (a.v.z - b.v.z) * d[2];
    if (c <= 0) return;
    push(a.v, -c * 0.92);
    push(b.v, c * 0.92);
    a.rim = b.rim = true;
    this.tell({ type: 'fx', name: 'bump', pos: v3((a.p.x + b.p.x) / 2, (a.p.y + b.p.y) / 2, (a.p.z + b.p.z) / 2) });
  }

  private get order(): number[] { return this.all.map((s) => s).sort((a, b) => b.points - a.points || a.slot - b.slot).map((s) => s.slot); }
  private moves(dt: number): void {
    const over = this.phase === 'over';
    const { order } = this;
    this.all.forEach((s, i) => {
      const b = this.bodies[i]!;
      const place = order.indexOf(s.slot);
      // From the last place to the first they go round behind the others.
      const round = this.phase === 'move' && s.place === 0 && this.since < 1.25;
      const p = over ? { x: [0, -1.05, 1.05, 2.05][place]!, z: [3, 2.7, 2.7, 2.4][place]! } : round ? { x: b.x > -1.5 ? -4.4 : b.x, z: 7.2 } : spotOf(s.place);
      b.go(p.x, p.z, this.phase === 'move' ? Math.max(0.3, 2.2 - this.since) : null);
      const v = b.view();
      const want = over ? Math.PI : b.speed > 1 ? Math.atan2(b.x - v.gx, b.z - v.gz) : Math.atan2(b.x, b.z);
      b.turn += turned(b.turn, want) * Math.min(1, dt * 10);
      b.feel(!over ? null : this.wins(s) ? 'glad' : place === order.length - 1 ? 'sorry' : null);
      b.air = this.lift(s);
      b.step(dt);
    });
  }
  private wins(s: Shooter): boolean { return s.points === Math.max(...this.all.map((q) => q.points)); }

  // ---- what is seen of it

  private has(s: Shooter, b: Puppet): boolean {
    if (this.phase === 'over' || this.phase === 'last') return false;
    const picks = b.clip === 'pick';
    return s.hold !== null || (picks ? b.u > 0.24 : s.shot > 0.6 && s.wait === 0) || (this.phase !== 'play' && !picks && s.shot > 0.5);
  }
  private rings(): HoopsView['rings'] {
    if (this.phase !== 'play') return [];
    return this.all.flatMap((s, i) => {
      if (!this.human(s.slot) || s.wait > 0) return [];
      const b = this.bodies[i]!;
      return [{ slot: s.slot, at: v3(b.x, 2.42, b.z), ...(s.hold === null ? { in: 0, way: 'hold' as const, word: 'cueLower' as const } : { in: SHOT.full - s.hold, way: 'up' as const, word: 'cueShoot' as const }) }];
    });
  }

  get view(): GameView {
    const { phase, since, turn, left, all, bodies } = this;
    const over = phase === 'over';
    const scene: HoopsView = {
      phase, since, turn: Math.min(turn, PLACES.length - 1), turns: PLACES.length, left: Math.max(0, left),
      shooters: all.map((s, i) => { const has = this.has(s, bodies[i]!); return { slot: s.slot, place: s.place, points: s.points, streak: s.streak, taken: (s.n % GOLD) + (has || bodies[i]!.clip === 'pick' ? 1 : 0), gold: s.n % GOLD === GOLD - 1, has, shot: s.shot, good: s.good }; }),
      bodies: bodies.map((b) => b.view()), balls: this.balls.map(({ id, by, p, gold, hot, live, t }) => ({ id, by, p: { ...p }, gold, hot, live, t })), rings: this.rings(), order: over ? this.order : null,
    };
    const totals = new Map(all.map((s) => [s.slot, s.points]));
    const label = all.map((s) => s.points).join(' \u00b7 ');
    return {
      phase, serveWaitSlot: null, atServeBoundary: true, paused: this.paused,
      players: bodies.map((b) => ({ slot: b.slot, team: b.slot < 2 ? 0 : 1, pos: v3(b.x, b.air, b.z), swinging: 0, owner: false })),
      scoreLabel: label, hudScore: { games: null, points: ['', ''], serving: 0 }, resultLabel: label, winner: over ? 0 : null, ...(over ? { winners: all.filter((s) => this.wins(s)).map((s) => s.slot) } : {}), totals,
      ball: null, contact: null, landing: null, threat: null, scene,
    };
  }
}
