import type { CueWord } from '../../core/stage/ring.ts';
import type { GameConfig, GameView, PlayerInput } from '../../core/game.ts';
import { fly, HOOP, lob, type Fly } from '../../core/hoop/ball.ts';
import type { Pad } from '../../shared/protocol.ts';
import { Thumb } from '../../core/stage/thumb.ts';
import type { Flick } from '../../core/stage/hand.ts';
import { StageMatch } from '../../core/stage/match.ts';
import { Puppet, type PuppetView } from '../../core/stage/puppet.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { CLIPS, COURT, DUNK, LEVELS, PER_POINT, REACH, SHOT, SPEED, TIMES } from './rules.ts';

/** Who has the ball, or where it is on its way to. `t`: s, for a dunk less than 0 until it is in. */
export type Ball = { is: 'held'; by: number } | { is: 'pass'; to: number; from: number; a: Vec3; t: number; sec: number } | { is: 'air'; by: number; three: boolean } | { is: 'loose' } | { is: 'dunk'; by: number; t: number; blocked: boolean };
export interface BasketView {
  phase: 'ready' | 'play' | 'scored' | 'over';
  since: number; left: number;
  /** How long the side with the ball still may have it, s; and it has to take it behind the line first. */
  clock: number; clear: boolean;
  points: [number, number];
  bodies: PuppetView[]; people: boolean[];
  ball: { is: Ball['is']; by: number; p: Vec3; t: number };
  /** Of whom has the ball: a quick step to that side, -1 or 1. */
  cross: number;
  rings: { slot: number; at: Vec3; in: number; way: 'up' | 'down' | 'left' | 'right'; word: CueWord }[];
  winner: 0 | 1 | null;
}
/** `hold`: s since they jumped to shoot, less than 0 while they do not; `jump`: s since another jump; `stun`: s they stand yet; `dash`: s left of a quick step, that `way`; `think`: s until the computer decides again. */
interface One { slot: number; hold: number; plan: number; think: number; jump: number; stun: number; dash: number; way: number; goal: { x: number; z: number }; asks: number; /** s since they did anything */ quiet: number; /** s left to run after whoever has the ball, to take it from them */ hunt: number }
interface Hand { x: number; y: number; pull: boolean; lean: number; pass: boolean; thumb: Thumb; /** the button to shoot with was down */ shoots: boolean }

const hand = (): Hand => ({ x: 0, y: 0, pull: false, lean: 0, pass: false, thumb: new Thumb(), shoots: false });
/** A finger that lets go is a move too: it is as late as any other. */
const BUTTON: Flick = { way: 'up', x: 0, y: 1, power: 1, ageSec: 0 };
/** A press shorter than this is a tap, s. */
const TAP = 0.32;
/** Whoever wants to steal from further off runs there first, so long at most, s. */
const HUNT = 1.2;
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const smooth = (x: number): number => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
const turned = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const teamOf = (s: number): 0 | 1 => (s < 2 ? 0 : 1);
const mate = (s: number): number => s ^ 1;
/** Who guards whom. */
const MAN = [2, 3, 0, 1] as const;
const ALL = [0, 1, 2, 3] as const;

export class BasketMatch extends StageMatch {
  private phase: BasketView['phase'] = 'ready';
  private since = 0;
  private left: number;
  private shotClock: number = TIMES.clock;
  private clear = false;
  private points: [number, number] = [0, 0];
  private won: 0 | 1 = 0;
  private last = 0;
  private idle = 0;
  /** They were told once to take it behind the line. */
  private taught = false;
  ball: Ball = { is: 'held', by: 0 };
  readonly fly: Fly = { p: v3(0, 1, 6), v: v3(0, 0, 0), in: false, rim: false, floor: false };
  readonly ones: One[] = ALL.map((slot) => ({ slot, hold: -1, plan: SHOT.full, think: 1, jump: 9, stun: 0, dash: 0, way: 1, goal: { x: 0, z: 0 }, asks: 0, quiet: 0, hunt: 0 }));
  readonly bodies = ALL.map((s) => new Puppet(s, CLIPS));
  private readonly hands = ALL.map(hand);
  /** Of the shot that is in the air, for the record, once it is known what became of it. */
  private tells: ((came: 'in' | 'missed' | 'blocked') => void) | null = null;
  private became(came: 'in' | 'missed' | 'blocked'): void { this.tells?.(came); this.tells = null; }

  /** `cfg.length`: the points to win. */
  constructor(cfg: GameConfig) {
    super(cfg);
    this.left = cfg.length * PER_POINT;
    this.check(this.rng() < 0.5 ? 0 : 1);
  }

  // ---- who and where

  private level(s: number): (typeof LEVELS)['easy'] { return LEVELS[this.human(mate(s)) ? 'mate' : this.cfg.difficulty]; }
  private get holder(): number { return this.ball.is === 'held' || this.ball.is === 'dunk' ? this.ball.by : -1; }
  private apart(a: number, b: number): number { return Math.hypot(this.bodies[a]!.x - this.bodies[b]!.x, this.bodies[a]!.z - this.bodies[b]!.z); }
  private ring(s: number): number { return Math.hypot(this.bodies[s]!.x, this.bodies[s]!.z); }
  private r(): number { return this.rng() + this.rng() - 1; }
  private say(text: string, team: 0 | 1, big = false): void { this.tell({ type: 'toast', text, team, ...(big ? { big } : {}) }); }
  private noise(name: string, k = 1): void { this.tell({ type: 'fx', name, data: { k } }); }

  override setController(slot: number, c: 'human' | 'ai'): void {
    super.setController(slot, c);
    this.hands[slot] = hand();
  }

  /** Everybody to their place, that side with the ball at the top. */
  private check(t: 0 | 1): void {
    const o = t * 2;
    // Of a pair with one person the person has the ball.
    const by = !this.human(o) && this.human(o + 1) ? o + 1 : o;
    this.ball = { is: 'held', by };
    for (const [s, x, z] of [[by, 0, 6.3], [mate(by), -2.9, 3.4], [MAN[by]!, 0, 4.9], [mate(MAN[by]!), -2.1, 2.6]] as const) {
      this.bodies[s]!.put(x, z, s >= o && s < o + 2 ? 0 : Math.PI);
      Object.assign(this.ones[s]!, { goal: { x, z }, hold: -1, stun: 0, dash: 0, jump: 9, think: 1.2, asks: 0, quiet: 0, hunt: 0 });
      this.hands[s]!.thumb.forget();
      this.flick(s);
    }
    this.clear = false;
    this.shotClock = TIMES.clock;
    this.last = by;
    this.fly.in = false;
  }

  // ---- what the hands do

  protected override hears(slot: number, i: PlayerInput): void {
    const h = this.hands[slot]!;
    if (h.thumb.hears(i)) return;
    if (i.kind === 'keys') {
      const let0 = h.pull && !i.pull;
      Object.assign(h, { x: i.x, y: -i.y, pull: i.pull });
      const o = this.ones[slot]!;
      if (let0 && o.hold >= 0) { if (o.hold > 0.2) this.shoot(slot, o.hold - SHOT.full - this.late(slot, BUTTON)); else o.hold = -1; }
    } else if (i.kind === 'hold') {
      if (i.x && i.x !== h.lean) this.acts(slot, i.x > 0 ? 'right' : 'left');
      if (i.y > 0 && !h.pass) this.acts(slot, 'down');
      h.lean = i.x;
      h.pass = i.y > 0;
    }
  }
  /** Where they want to run, or null: then they go by themselves. */
  private steers(slot: number): { x: number; z: number } | null {
    const h = this.hands[slot]!;
    if (h.x || h.y) return { x: h.x, z: h.y };
    const { x, y } = h.thumb;
    return x || y ? { x, z: -y } : null;
  }

  private byHand(s: number, dt: number): void {
    const [o, h] = [this.ones[s]!, this.hands[s]!];
    this.buttons(s, o, h);
    const f = this.flick(s);
    const arrow = f !== null && !f.push && (h.x !== 0 || h.y !== 0); // that key says where to run
    if (o.hold >= 0) {
      o.hold += dt;
      if (f && !arrow && !h.pull && o.hold > 0.2) return this.shoot(s, o.hold - this.late(s, f) - SHOT.full, f);
      if (o.hold > SHOT.most) return this.shoot(s, o.hold - SHOT.full);
    } else if (f && !arrow) this.acts(s, f.push ? 'up' : f.way, f);
    const w = this.steers(s);
    if (o.hunt > 0) {
      o.hunt -= dt;
      const { ball } = this;
      if (this.reaches(s)) { o.hunt = 0; return this.acts(s, 'left'); }
      if (ball.is === 'held' && teamOf(ball.by) !== teamOf(s)) { const q = this.bodies[ball.by]!; o.goal = { x: q.x, z: q.z }; return; }
      o.hunt = 0;
    }
    o.quiet = f || w || h.pull || o.hold >= 0 ? 0 : o.quiet + dt;
    if (o.quiet > TIMES.quiet && !this.clear && this.ball.is === 'held' && this.ball.by === s) { o.quiet = 0; return this.pass(s); }
    if (w && o.hold < 0 && o.dash <= 0) {
      const b = this.bodies[s]!;
      o.goal = { x: clamp(b.x + w.x * 1.4, -COURT.x, COURT.x), z: clamp(b.z + w.z * 1.4, COURT.near, COURT.far) };
    } else if (o.hold < 0 && o.dash <= 0) this.goesItself(s);
  }
  /** What is pressed on the phone. A shot is held, and let go of when the ring closes. */
  private buttons(s: number, o: One, h: Hand): void {
    const press = h.thumb.press();
    if (press !== null || h.thumb.holds('shoot')) o.quiet = 0; // until 2027 a button was nothing: after 5 s without the thumb Shoot became a pass
    // Whoever only taps it jumps too, and taps once more when the ring is green.
    if (press === 'shoot' && o.hold > 0.2) return this.shoot(s, o.hold - SHOT.full - this.late(s, BUTTON));
    if (press === 'shoot') this.acts(s, 'up');
    else if (press === 'pass' || press === 'call') this.acts(s, 'down');
    else if (press === 'steal') { if (this.reaches(s)) this.acts(s, 'left'); else if (o.stun <= 0) o.hunt = HUNT; }
    else if (press === 'block') this.acts(s, 'up');
    const holds = h.thumb.holds('shoot');
    if (h.shoots && !holds && o.hold >= 0) { if (o.hold > TAP) this.shoot(s, o.hold - SHOT.full - this.late(s, BUTTON)); }
    h.shoots = holds;
  }
  /** Whoever has the ball is near enough to take it from them. */
  private reaches(s: number): boolean { const { ball } = this; return ball.is === 'held' && teamOf(ball.by) !== teamOf(s) && this.apart(s, ball.by) < REACH.steal - 0.35; }
  /** What there is to press on the phone of `s` now, and what it says. */
  private touches(s: number): { pad: Pad; how: readonly [string, string] } {
    const { ball } = this;
    const by = ball.is === 'held' || ball.is === 'dunk' ? ball.by : ball.is === 'pass' ? ball.to : -1;
    if (by === s) {
      return { pad: { drag: 'stick', buttons: [{ id: 'shoot', text: ['Shoot', 'Tembak'], hold: true, main: true }, { id: 'pass', text: ['Pass', 'Oper'] }] },
        how: this.clear ? ['Run behind the yellow line first.', 'Lari dulu ke belakang garis kuning.'] : ['Your ball! Hold Shoot and let go on green, or tap, and tap again on green. Near the hoop: a dunk.', 'Bolamu! Tahan Tembak lalu lepas saat hijau, atau ketuk, lalu ketuk lagi saat hijau. Dekat ring: dunk.'] };
    }
    if (by === mate(s)) return { pad: { drag: 'stick', buttons: [{ id: 'call', text: ['Pass to me!', 'Oper ke aku!'], main: true }] }, how: ['Run free, and ask for the ball.', 'Cari tempat kosong, lalu minta bolanya.'] };
    return { pad: { drag: 'stick', buttons: [{ id: 'steal', text: ['Steal', 'Rebut'], main: true }, { id: 'block', text: ['Jump', 'Lompat'] }] },
      how: by < 0 ? ['Get the ball!', 'Kejar bolanya!'] : ['Stay close and steal. Jump when they shoot.', 'Dekati dan rebut. Lompat saat mereka menembak.'] };
  }
  /** One quick move: what it means depends on who has the ball. */
  private acts(s: number, way: Flick['way'], f?: Flick): void {
    const o = this.ones[s]!;
    if (this.phase !== 'play') return;
    const { ball } = this;
    if (ball.is === 'held' && ball.by === s) {
      if (o.hold >= 0) return;
      if (way === 'left' || way === 'right') { if (o.dash <= 0) this.cross(s, way === 'left' ? -1 : 1, f); } else if (way === 'down') { this.moved(s, 'pass', 'good', {}, f); this.pass(s); } else if (this.clear) { this.moved(s, 'shot', 'line', {}, f); this.say('Take it behind the line first', teamOf(s)); }
      else if (this.ring(s) < DUNK.from) this.dunk(s);
      else o.hold = f ? Math.min(0.15, this.late(s, f)) : 0;
      return;
    }
    if (ball.is === 'held' && ball.by === mate(s)) { o.asks = 1.2; return; } // here, to me!
    if (o.stun > 0) return;
    if (way === 'up') {
      if (o.jump <= 0.7) return;
      o.jump = 0;
      o.stun = 0.35;
      this.bodies[s]!.play('block', -0.16);
      this.moved(s, 'block', 'tried', {}, f);
      return;
    }
    this.bodies[s]!.play('steal', -0.1);
    o.stun = this.human(s) ? TIMES.slip * 0.6 : TIMES.slip;
    this.noise('swing', 0.5);
    if (ball.is === 'pass' && teamOf(ball.to) !== teamOf(s) && ball.t / ball.sec > 0.15 && Math.hypot(this.bodies[s]!.x - this.fly.p.x, this.bodies[s]!.z - this.fly.p.z) < REACH.pass) {
      this.say('Intercepted!', teamOf(s));
      this.moved(s, 'steal', 'won', { faced: 'pass' }, f);
      return this.take(s);
    }
    const near = ball.is === 'held' && teamOf(ball.by) !== teamOf(s) && this.apart(s, ball.by) < REACH.steal ? this.ones[ball.by]! : null;
    const won = near !== null && near.hold < 0 && this.rng() < (near.dash > 0.02 ? 0.7 : 0.3);
    this.moved(s, 'steal', won ? 'won' : near ? 'missed' : 'far', {}, f);
    if (won) this.steal(s, near.slot);
  }
  private steal(s: number, from: number): void {
    this.say('Stolen!', teamOf(s));
    this.tell({ type: 'buzz', slot: from, kind: 'struck' });
    this.ones[from]!.stun = 0.7;
    this.last = from;
    this.take(s);
  }

  // ---- with the ball

  private lift(s: number): number {
    const o = this.ones[s]!;
    if (o.hold >= 0) return SHOT.up * smooth((o.hold - SHOT.full + 0.28) / 0.28);
    if (o.jump >= 0.62) return 0;
    const k = o.jump / 0.62;
    return 0.62 * 4 * k * (1 - k) * (this.bodies[s]!.clip === 'shot' ? 0.68 : 1);
  }
  /** `off`: how long after the best moment, s. */
  private shoot(s: number, off: number, f: Flick | null = null): void {
    const [o, b] = [this.ones[s]!, this.bodies[s]!];
    const l = this.ring(s) || 1;
    const foes = teamOf(s) ? [0, 1] : [2, 3];
    const pressed = clamp((REACH.press - Math.min(...foes.map((q) => this.apart(s, q)))) / 0.9, 0, 1);
    const [perfect, good] = [Math.abs(off) < SHOT.perfect, Math.abs(off) < SHOT.good];
    const [fx, fz] = [-b.x / l, -b.z / l];
    const from = v3(b.x + fx * 0.34, 2.24 + this.lift(s), b.z + fz * 0.34);
    const wild = (perfect ? 0.05 : good ? 0.14 : 0.4) + pressed * (this.human(s) ? 0.16 : 0.22) + (l > COURT.arc - 0.25 ? (this.human(s) ? 0.03 : 0.06) : 0);
    const long = perfect || good ? 0 : clamp(off * 2, -0.9, 0.8);
    const to = v3(this.r() * wild + fx * long, HOOP.high, this.r() * wild + fz * long);
    Object.assign(this.fly, { p: from, v: lob(from, to, 0.86 + l * 0.055), in: false, rim: false, floor: false });
    this.ball = { is: 'air', by: s, three: l > COURT.arc - 0.25 };
    this.tells = (came) => this.moved(s, 'shot', came, { asked: 'down', late: off, more: { dist: l, pressed, three: l > COURT.arc - 0.25 ? 1 : 0 } }, f);
    b.swing('shot', 0.02);
    o.hold = -1;
    o.jump = 0.2;
    this.last = s;
    this.noise('throw', this.human(s) ? 1 : 0.5);
    if (this.human(s)) {
      if (perfect || good) this.tell({ type: 'hit', slot: s, quality: perfect ? 'perfect' : 'good', label: perfect ? 'Perfect!' : '', hard: false, pos: { ...from } });
      else this.tell({ type: 'swingMissed', slot: s, why: off < 0 ? 'early' : 'late' });
    }
    this.jumpAt(s, off);
  }
  /** Whoever guards them is in the air, or jumps now: it may never get far. */
  private jumpAt(s: number, off: number): void {
    for (const d of teamOf(s) ? [0, 1] : [2, 3]) {
      const o = this.ones[d]!;
      if (this.apart(s, d) >= REACH.block) continue;
      if (this.human(d)) { if (o.jump > 0.08 && o.jump < 0.46 && this.rng() < 0.78) return this.swat(d); } else if (d === MAN[s] && o.stun <= 0 && this.rng() < 0.7) {
        o.jump = 0;
        this.bodies[d]!.play('block', -0.12);
        if (this.rng() < this.level(d).block + (off > 0.1 ? 0.1 : 0)) return this.swat(d);
      }
    }
  }
  private swat(by: number): void {
    if (this.ball.is === 'dunk') this.moved(this.ball.by, 'dunk', 'blocked');
    else this.became('blocked');
    this.moved(by, 'block', 'stopped');
    this.fly.v = v3((this.rng() - 0.5) * 3, 2.4, 3.2);
    this.ball = { is: 'loose' };
    this.idle = 0;
    this.tell({ type: 'fx', name: 'block', pos: { ...this.fly.p } }, { type: 'buzz', slot: by, kind: 'block' });
    this.say('Blocked!', teamOf(by), true);
  }
  private pass(s: number): void {
    const to = mate(s);
    this.ball = { is: 'pass', to, from: s, a: { ...this.heldAt(s) }, t: 0, sec: clamp(this.apart(s, to) / 11, 0.24, 0.6) };
    this.bodies[s]!.play('pass', -0.05);
    this.ones[s]!.hold = -1;
    this.ones[to]!.asks = 0;
    this.noise('swing', 1);
  }
  private dunk(s: number): void {
    const d = MAN[s]!;
    const near = this.apart(s, d) < 1.1;
    this.ball = { is: 'dunk', by: s, t: -DUNK.sec, blocked: near && (this.human(d) ? false : this.rng() < this.level(d).block * 1.3) };
    this.ones[s]!.hold = -1;
    this.bodies[s]!.play('dunk', -DUNK.sec);
  }
  /** The ball from one hand to the other and a quick step: whoever guards may fall for it. */
  private cross(s: number, way: number, f: Flick | null = null): void {
    const [o, b, d] = [this.ones[s]!, this.bodies[s]!, MAN[s]!];
    const [c, n] = [Math.cos(b.turn), Math.sin(b.turn)];
    Object.assign(o, { dash: TIMES.dash, way, think: Math.max(o.think, 0.7), goal: { x: clamp(b.x + way * c * 1.5 - n * 0.5, -COURT.x, COURT.x), z: clamp(b.z - way * n * 1.5 - c * 0.5, COURT.near, COURT.far) } });
    this.noise('swing', 0.8);
    const fooled = !this.human(d) && this.apart(s, d) < 1.9 && this.rng() < this.level(d).fooled;
    if (this.human(s)) this.moved(s, 'cross', fooled ? 'fooled' : 'good', {}, f);
    if (!fooled) return;
    this.ones[d]!.stun = TIMES.fooled;
    this.tell({ type: 'fx', name: 'fooled', pos: v3(this.bodies[d]!.x, 0.1, this.bodies[d]!.z), data: { slot: d, way } });
    if (this.human(s)) this.say('Crossed over!', teamOf(s));
  }
  private take(s: number): void {
    const other = teamOf(this.last) !== teamOf(s);
    this.ball = { is: 'held', by: s };
    Object.assign(this.ones[s]!, { hold: -1, think: 0.7 + this.rng() * 0.6, asks: 0 });
    if (other) {
      this.shotClock = TIMES.clock;
      this.clear = this.ring(s) < COURT.arc + 0.2;
      if (this.clear && this.human(s) && !this.taught) { this.taught = true; this.say('Take it behind the line first', teamOf(s)); }
    }
    this.last = s;
    this.noise('bop');
  }
  private heldAt(s: number): Vec3 {
    const b = this.bodies[s]!;
    const [c, n] = [Math.cos(b.turn), Math.sin(b.turn)];
    return v3(b.x + 0.3 * c - 0.3 * n, 1.05, b.z - 0.3 * n - 0.3 * c);
  }
  private score(by: number, n: number, dunk = false): void {
    const t = teamOf(by);
    if (dunk) this.moved(by, 'dunk', 'in');
    else this.became('in');
    this.points[t] += n;
    this.phase = 'scored';
    this.since = 0;
    this.won = t;
    this.tell({ type: 'fx', name: 'score', data: { team: t, n } }, { type: 'point', team: t }, { type: 'buzz', slot: by, kind: 'strike' });
    this.say(`${dunk ? 'Slam dunk!' : n === 3 ? 'Three!' : 'In!'} ${t ? 'Blue' : 'Orange'} +${n}`, t, dunk || n === 3);
  }

  // ---- the ball on its way

  private moves(dt: number): void {
    const { ball, fly: f } = this;
    const play = this.phase === 'play';
    if (ball.is === 'held') f.p = this.heldAt(ball.by);
    else if (ball.is === 'pass') {
      ball.t += dt;
      const k = Math.min(1, ball.t / ball.sec);
      const to = this.bodies[ball.to]!;
      f.p = v3(ball.a.x + (to.x - ball.a.x) * k, ball.a.y + (1.2 - ball.a.y) * k + 0.64 * k * (1 - k), ball.a.z + (to.z - ball.a.z) * k);
      if (k < 1) return;
      this.last = ball.to;
      this.ball = { is: 'held', by: ball.to };
      Object.assign(this.ones[ball.to]!, { hold: -1, think: 0.35 + this.rng() * 0.5 });
      this.noise('bop');
    } else if (ball.is === 'dunk') this.dunks(ball, dt);
    else this.flies(ball, dt, play);
  }
  private dunks(ball: Extract<Ball, { is: 'dunk' }>, dt: number): void {
    const [s, b, d] = [ball.by, this.bodies[ball.by]!, MAN[ball.by]!];
    ball.t += dt;
    this.ones[s]!.jump = 9;
    if (ball.t < 0) {
      const l = this.ring(s) || 1;
      b.go((b.x / l) * 0.42, Math.max(0.5, (b.z / l) * 0.5), Math.max(0.05, -ball.t - 0.1));
      this.fly.p = v3(b.x, 2.3 + b.air, b.z);
      if (ball.t <= -0.26) return;
      const o = this.ones[d]!;
      if (!ball.blocked && !(this.human(d) && o.jump > 0.06 && o.jump < 0.4 && this.apart(s, d) < 1.3)) return;
      if (!this.human(d)) { o.jump = 0.1; this.bodies[d]!.play('block', -0.05); }
      b.play('steal', 0.1);
      return this.swat(d);
    }
    Object.assign(this.fly, { p: v3(0, HOOP.high - 0.05, 0), v: v3(0, -5, 0), in: true, rim: false, floor: false });
    this.ball = { is: 'loose' };
    this.idle = 0;
    this.tell({ type: 'fx', name: 'slam', pos: v3(0, HOOP.high, 0) });
    this.score(s, 2, true);
  }
  private flies(ball: Ball, dt: number, play: boolean): void {
    const { fly: f } = this;
    const n = Math.max(1, Math.round(dt * 240));
    for (let i = 0; i < n; i++) {
      fly(f, dt / n, (what, k) => {
        if (what !== 'in') return this.noise(what, k);
        this.tell({ type: 'fx', name: f.rim ? 'net' : 'swish', data: { k: 1, x: f.v.x } });
        if (ball.is === 'air' && play && this.phase === 'play') this.score(ball.by, ball.three ? 3 : 2);
      });
    }
    if (ball.is === 'air' && play && (f.floor || (f.rim && f.p.y < 2.7)) && this.phase === 'play') { this.ball = { is: 'loose' }; this.idle = 0; this.became('missed'); }
    if (Math.abs(f.p.x) > 4.7) { f.p.x = clamp(f.p.x, -4.7, 4.7); f.v.x *= -0.6; }
    if (f.p.z > 7.5 || (f.p.z < 0.1 && f.p.y < 2.5)) { f.p.z = clamp(f.p.z, 0.1, 7.5); f.v.z = Math.abs(f.v.z) * (f.p.z > 4 ? -0.6 : 0.6); }
    if (this.ball.is !== 'loose' || this.phase !== 'play') return;
    this.idle += dt;
    const near = ALL.filter((s) => this.ones[s]!.stun <= 0).map((s) => ({ s, d: Math.hypot(this.bodies[s]!.x - f.p.x, this.bodies[s]!.z - f.p.z) })).sort((a, b) => a.d - b.d)[0];
    if (!near || !((near.d < 0.62 && f.p.y < 2.3) || this.idle > 4)) return;
    if (f.p.y > 1.7) this.ones[near.s]!.jump = 0.1;
    this.take(near.s);
  }

  // ---- the computer, and whoever does not steer

  private byItself(s: number, dt: number): void {
    const [o, b] = [this.ones[s]!, this.bodies[s]!];
    if (this.ball.is === 'held' && this.ball.by === s) {
      if (o.hold >= 0) {
        if ((o.hold += dt) >= o.plan) this.shoot(s, o.plan - SHOT.full);
        return;
      }
      if (this.clear) { o.goal = { x: clamp(b.x * 1.05, -3, 3), z: 6 }; return; }
      if (o.think <= 0) this.decide(s);
      return;
    }
    if (o.dash <= 0) this.goesItself(s);
    // A hand at the ball of whom they guard.
    const h = this.ball.is === 'held' ? this.ball.by : -1;
    if (h !== MAN[s] || o.stun > 0 || o.think > 0) return;
    o.think = 0.5 + this.rng() * 0.6;
    const from = this.ones[h]!;
    if (from.hold >= 0 || this.apart(s, h) > 1.4 || this.rng() > 0.4) return;
    this.bodies[s]!.play('steal', -0.1);
    if (this.rng() < this.level(s).steal * (from.dash > 0 ? 1.8 : 0.7)) this.steal(s, h);
    else o.stun = TIMES.slip;
  }
  private decide(s: number): void {
    const [o, b] = [this.ones[s]!, this.bodies[s]!];
    const { rng } = this;
    const [l, foe, q] = [this.ring(s), this.apart(s, MAN[s]!), rng()];
    const m = mate(s);
    o.think = 0.45 + rng() * 0.6;
    if (this.ones[m]!.asks > 0) return this.pass(s);
    if (l < DUNK.from && (foe > 1 || q < 0.45)) return this.dunk(s);
    // With a person beside them they rather give it to them.
    if (this.human(m) ? q < 0.5 : q > 0.84 && this.apart(s, m) > 1.8) return this.pass(s);
    if (q < (foe > 1.35 ? (l < 4.4 ? 0.7 : 0.3) : 0.12) || this.left < 2 || this.shotClock < 2) {
      o.hold = 0;
      o.plan = SHOT.full + (rng() < this.level(s).shot ? 0.09 : (rng() < 0.5 ? -1 : 1) * (0.18 + rng() * 0.16)); // good, but never perfect
      return;
    }
    if (q < 0.76 && o.dash <= 0) this.cross(s, rng() < 0.5 ? -1 : 1);
    else o.goal = { x: clamp(b.x * 0.8 + (rng() - 0.5) * 3, -3.6, 3.6), z: clamp(b.z - 1 - rng() * 2.2, 1.2, 6.5) };
  }
  /** Where they run when nobody says so: to an open place, between their man and the ring, or after the ball. */
  private goesItself(s: number): void {
    const [o, b] = [this.ones[s]!, this.bodies[s]!];
    const h = this.ball.is === 'pass' ? this.ball.to : this.holder;
    if (h === s) { if (this.clear) o.goal = { x: clamp(b.x * 1.05, -3, 3), z: 6 }; else if (this.human(s)) o.goal = { x: b.x, z: b.z }; return; }
    if (h < 0) return this.chases(s);
    if (teamOf(h) === teamOf(s)) {
      if (o.think > 0) return;
      o.think = 1 + this.rng() * 1.2;
      const side = this.bodies[h]!.x > 0 ? -1 : 1;
      o.goal = { x: side * (2.3 + this.rng() * 1.9), z: this.rng() < 0.3 ? 1.4 : 2.6 + this.rng() * 2.8 };
      return;
    }
    if (o.stun > 0) { o.goal = { x: b.x, z: b.z }; return; }
    const m = MAN[s]!;
    const [q, l] = [this.bodies[m]!, this.ring(m) || 1];
    const gap = m === h ? (this.ones[m]!.hold >= 0 ? 0.9 : 1.1) : 1.6;
    o.goal = { x: q.x - (q.x / l) * gap, z: Math.max(0.5, q.z - (q.z / l) * gap) };
  }
  private chases(s: number): void {
    const { fly: f } = this;
    const [o, b] = [this.ones[s]!, this.bodies[s]!];
    if (this.ball.is === 'air' && !f.rim) { o.goal = { x: b.x * 0.96, z: clamp(b.z * 0.94, 1.6, 6) }; return; }
    const t = Math.max(0.1, (f.v.y + Math.sqrt(Math.max(0, f.v.y ** 2 + 2 * HOOP.g * Math.max(0, f.p.y - 0.9)))) / HOOP.g);
    const [x, z] = [f.p.x + f.v.x * t * 0.9, f.p.z + f.v.z * t * 0.9];
    const m = this.bodies[mate(s)]!;
    const mine = Math.hypot(b.x - x, b.z - z) < Math.hypot(m.x - x, m.z - z) + (this.human(s) ? 0.4 : 0);
    o.goal = mine ? { x: clamp(x, -4.6, 4.6), z: clamp(z, 0.4, 7.4) } : { x: b.x * 0.98, z: clamp(b.z, 1.5, 5) };
  }

  // ---- time goes on

  protected go(real: number): void {
    const dt = real * (this.ball.is === 'dunk' && this.ball.t < 0 ? 0.62 : 1); // a dunk is something to look at
    this.since += dt;
    for (const o of this.ones) {
      o.jump += dt;
      o.stun = Math.max(0, o.stun - dt);
      o.dash = Math.max(0, o.dash - dt);
      o.asks = Math.max(0, o.asks - dt);
      o.think -= dt;
    }
    if (this.phase === 'ready' && this.since > TIMES.ready) { this.phase = 'play'; this.since = 0; this.noise('whistle'); }
    if (this.phase === 'play') this.play(dt);
    else if (this.phase === 'scored') this.after(dt);
    else if (this.phase === 'over') this.cheers();
    else this.moves(0);
    this.runs(dt);
  }
  private play(dt: number): void {
    this.left = Math.max(0, this.left - dt);
    const { ball } = this;
    if (this.left <= 0 && ball.is !== 'air' && ball.is !== 'dunk') return this.finish();
    if (ball.is === 'held') {
      this.shotClock -= dt;
      if (this.clear && this.ring(ball.by) > COURT.arc + 0.15) this.clear = false;
      if (this.shotClock <= 0) {
        const t = teamOf(ball.by);
        this.say('Too slow!', t ? 0 : 1);
        this.moved(ball.by, 'end', 'slow');
        this.noise('whistle');
        this.check(t ? 0 : 1);
        this.phase = 'ready';
        this.since = 0.4;
        return;
      }
    }
    for (const s of ALL) {
      if (this.phase !== 'play') break;
      if (this.ball.is === 'dunk' && this.ball.by === s) { this.flick(s); continue; }
      if (this.human(s)) this.byHand(s, dt);
      else this.byItself(s, dt);
    }
    this.moves(dt);
    if (this.phase === 'play') for (const o of this.ones) if (o.hold >= 0) this.bodies[o.slot]!.expect('shot', Math.max(0.03, SHOT.full - o.hold), true);
  }
  private after(dt: number): void {
    this.moves(dt);
    for (const b of this.bodies) { b.go(b.x, b.z); b.feel(teamOf(b.slot) === this.won ? 'glad' : 'sorry'); }
    if (this.since < TIMES.scored) return;
    if (Math.max(...this.points) >= this.cfg.length || this.left <= 0) return this.finish();
    this.check(this.won ? 0 : 1);
    this.phase = 'ready';
    this.since = 0.5;
  }
  private finish(): void {
    const [a, b] = this.points;
    if (a === b) { // the next one wins
      this.left = 20;
      this.tell({ type: 'toast', text: 'A draw: play on!' });
      if (this.phase === 'scored') { this.check(this.won ? 0 : 1); this.phase = 'ready'; this.since = 0.5; }
      return;
    }
    for (const o of this.ones) o.hold = -1;
    this.ball = { is: 'loose' };
    this.phase = 'over';
    this.since = 0;
    this.won = a > b ? 0 : 1;
    this.noise('whistle');
    this.tell({ type: 'match', team: this.won });
  }
  private cheers(): void {
    this.bodies.forEach((b, s) => {
      const wins = teamOf(s) === this.won;
      b.go([0.5, -0.5, 0.5, -0.5][s]! * (wins ? 1 : 3.4), wins ? 3.4 : 2.4);
      b.feel(b.speed < 0.5 ? (wins ? 'glad' : 'sorry') : null);
    });
  }

  private runs(dt: number): void {
    const { ball, holder: h } = this;
    for (const b of this.bodies) {
      const o = this.ones[b.slot]!;
      const dunks = ball.is === 'dunk' && ball.by === b.slot;
      if (this.phase === 'play' && !dunks) {
        const d = Math.hypot(o.goal.x - b.x, o.goal.z - b.z);
        const top = o.stun > 0 ? SPEED.slip : o.dash > 0.18 || o.hunt > 0 ? SPEED.dash : b.slot === h ? SPEED.ball : SPEED.free;
        if (o.hold >= 0) b.go(b.x, b.z);
        else b.go(o.goal.x, o.goal.z, d < 0.05 ? null : Math.max(0.12, (d / top) * 1.5));
      }
      if (this.phase !== 'scored' && this.phase !== 'over') b.feel(null);
      const eye = this.phase === 'over' ? { x: b.x, z: b.z + 5 } : h < 0 ? this.fly.p : b.slot === h || teamOf(b.slot) === teamOf(h) ? { x: 0, z: 0 } : this.bodies[MAN[b.slot]!]!;
      b.turn += turned(b.turn, Math.atan2(b.x - eye.x, b.z - eye.z)) * Math.min(1, dt * 8);
      b.air = dunks ? 1.02 * smooth((ball.t + 0.44) / 0.36) : b.clip === 'dunk' ? 1.02 * (1 - smooth(b.u / 0.4)) : this.lift(b.slot);
      b.step(dt);
    }
    // Nobody stands in another.
    for (const a of this.bodies) for (const b of this.bodies) {
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const d = Math.hypot(dx, dz) || 1;
      if (b.slot <= a.slot || d >= 0.86) continue;
      const q = ((0.86 - d) / 4 / d);
      a.x -= dx * q;
      a.z -= dz * q;
      b.x += dx * q;
      b.z += dz * q;
    }
  }

  // ---- what is seen of it

  private rings(): BasketView['rings'] {
    if (this.phase !== 'play') return [];
    const all: BasketView['rings'] = [];
    const h = this.ball.is === 'held' ? this.ball.by : -1;
    for (const s of ALL) {
      if (!this.human(s)) continue;
      const o = this.ones[s]!;
      const b = this.bodies[s]!;
      if (o.hold >= 0) { all.push({ slot: s, at: v3(b.x, 2.45, b.z), in: SHOT.full - o.hold, way: 'down', word: 'cueShoot' }); continue; }
      if (h < 0 || teamOf(h) === teamOf(s) || this.apart(s, h) >= REACH.block + 0.15) continue;
      const [q, p] = [this.ones[h]!, this.bodies[h]!];
      if (q.hold >= 0 && !this.human(h)) all.push({ slot: s, at: v3(p.x, 2.6, p.z), in: q.plan - q.hold - 0.24, way: 'up', word: 'cueBlock' });
      else if (q.dash > 0.05) all.push({ slot: s, at: v3(p.x, 1, p.z), in: 0, way: q.way > 0 ? 'right' : 'left', word: 'cueSteal' });
    }
    return all;
  }

  private phones(): Pick<GameView, 'pads' | 'hows'> {
    const all = this.phase === 'over' ? [] : ALL.filter((s) => this.human(s)).map((s) => [s, this.touches(s)] as const);
    return { pads: new Map(all.map(([s, t]) => [s, t.pad])), hows: new Map(all.map(([s, t]) => [s, t.how])) };
  }
  get view(): GameView {
    const { phase, points, ball, holder: h } = this;
    const winner = phase === 'over' ? this.won : null;
    const by = ball.is === 'pass' ? ball.to : ball.is === 'loose' ? this.last : ball.by;
    const scene: BasketView = {
      phase, since: this.since, left: this.left, clock: this.shotClock, clear: this.clear && ball.is === 'held', points: [...points], bodies: this.bodies.map((b) => b.view()), people: ALL.map((s) => this.human(s)),
      ball: { is: ball.is, by, p: { ...this.fly.p }, t: ball.is === 'dunk' || ball.is === 'pass' ? ball.t : 0 }, cross: h >= 0 && this.ones[h]!.dash > 0.12 ? this.ones[h]!.way : 0, rings: this.rings(), winner,
    };
    const score = `${points[0]}\u2013${points[1]}`;
    const has = teamOf(Math.max(0, h < 0 ? by : h));
    return {
      phase, serveWaitSlot: null, atServeBoundary: phase === 'ready' || phase === 'scored', paused: this.paused,
      players: this.bodies.map((b) => ({ slot: b.slot, team: teamOf(b.slot), pos: v3(b.x, b.air, b.z), swinging: 0, owner: b.slot === h })),
      scoreLabel: score, hudScore: { games: null, points: [String(points[0]), String(points[1])], serving: has }, resultLabel: score, winner, ball: null, contact: null, landing: null, threat: null, scene, ...this.phones(),
    };
  }
}
