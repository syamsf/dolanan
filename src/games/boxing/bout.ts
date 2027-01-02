import type { Rng } from '../../core/rng.ts';
import type { Flick } from '../../core/stage/hand.ts';
import { APART, BREATH, costOf, covering, DODGED, DUEL, FALLS, GUARDS, HANGS, HEAVY, hurtOf, LATE, PUNCHES, RING, ROUND, SLOW, stopOf, STOPS, UP, type Blow, type Guard, type Hand, type Level, type Punch } from './rules.ts';
import { SOFT } from './strength.ts';

/** What someone does now. `slip`: from their own left, -1, to their right, 1. `load`: they wind up for it, and wait. `beat`: they moved at all, which is how one gets up. */
export interface Input { slip: number; duck: boolean; load: Punch | null; punch: { kind: Punch; hand?: Hand; power: number; /** the move of the hand, for the record */ f?: Flick | null } | null; beat: boolean }
export const NONE: Input = { slip: 0, duck: false, load: null, punch: null, beat: false };

/** What came of a punch: a clean one, one that was stopped, and the one that broke through a worn guard. */
export type Was = 'hit' | 'guard' | 'broken';
/** `t`: s from when it lands. */
export interface Live { kind: Punch; hand: Hand; power: number; heavy: boolean; t: number; wind: number; /** how far it was wound up when it was let go, 0..1 */ from: number; feint: boolean; done: Was | 'past' | null; f: Flick | null; /** the breath it took, and whether that was the last */ cost: number; last: boolean }
export interface Boxer {
  x: number; z: number; vx: number; vz: number; turn: number;
  hp: number; most: number; breath: number; /** out of breath: weak until it is back */ tired: boolean; /** how much their guard still takes, 0..100 */ wall: number; /** at 100 they are dizzy */ dizzy: number;
  /** the computer's, as it can be seen; and whether anyone's hands are up now */ guard: Guard; covers: boolean;
  slip: number; duck: number; /** since they began to dodge, s */ dodged: number; /** over to a side, and down, for so long */ hung: number; ducked: number;
  load: { kind: Punch; hand: Hand; k: number } | null; punch: Live | null; /** s without a punch */ idle: number;
  state: 'up' | 'stagger' | 'down' | 'rise'; since: number; /** stand open for so long yet, s: after a dodge, and back off the ropes */ open: number; spring: number;
  hurt: { t: number; kind: Punch; hand: Hand; power: number; was: Was } | null; /** the computer has had enough, and nothing gets through for so long */ shell: number;
  downs: number; beats: number; combo: number; comboAge: number;
}
export type BoutEvent =
  /** `secs`: until it lands */
  | { type: 'swing'; by: 0 | 1; kind: Punch; hand: Hand; power: number; secs: number }
  | { type: 'tell'; by: 0 | 1; kind: Punch; hand: Hand; heavy: boolean; secs: number }
  | { type: 'land'; by: 0 | 1; kind: Punch; hand: Hand; power: number; hurt: number; was: Was; counter: boolean; rope: boolean; p: Live; /** the guard it met */ faced: Guard | null }
  | { type: 'past'; by: 0 | 1; kind: Punch; hand: Hand; how: 'slip' | 'duck'; well: boolean; p: Live }
  | { type: 'down'; who: 0 | 1; kind: Punch; hand: Hand; power: number }
  | { type: 'dizzy' | 'up' | 'tired' | 'spent'; who: 0 | 1 }
  | { type: 'rope'; who: 0 | 1; hard: number }
  | { type: 'count'; n: number }
  | { type: 'bell' | 'round' | 'over' };
/** Where the other one is open. */
export type Opening = Guard | 'now' | 'hard';

interface Brain { plan: Blow[]; /** until the next attack, and until the gloves go elsewhere, s */ next: number; look: number; way: 1 | -1; /** punches in a row, and whether they need a breath after this one */ row: number; spent: boolean }
const KINDS = Object.keys(PUNCHES) as Punch[];
/** To wind up all the way takes so long, s; and a punch that came too soon is kept for so long. */
const LOAD = 0.5;
const KEPT = 0.28;
/** Down for longer than this, and the computer hits from below, s. */
const LURKS = 1;
const clamp = (x: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, x));
const other = (i: 0 | 1): 0 | 1 => (1 - i) as 0 | 1;

/** A slow swing of a hand, and not a push or a key; and whether `f` is the quick one the other way that such a swing was the wind-up of. */
const slow = (f: Flick | null): f is Flick => f !== null && !f.push && !f.keyed && f.power < SLOW.below;
const woundUp = (p: Live, f: Flick): boolean => p.done === null && p.t < 0 && slow(p.f) && !f.push && f.x * p.f.x + f.y * p.f.y < 0 && f.power > p.f.power + SLOW.more;

/** A bout by its rules, and how the two push each other about. The same from both corners; in each is a person or the computer. Nothing in here knows of phones, screens or words. */
export class Bout {
  readonly two: [Boxer, Boxer];
  readonly brain: [Brain, Brain];
  phase: 'ready' | 'fight' | 'down' | 'rest' | 'over' = 'ready';
  since = 0;
  round = 1;
  left: number = ROUND.sec;
  /** s that are still shown slowly */
  slow = 0;
  /** ... and that it stands still as something lands */
  stop = 0;
  count = 0;
  winner: 0 | 1 | null = null;
  how: 'ko' | 'points' | '' = '';
  private clock = 0;
  private events: BoutEvent[] = [];
  private hands: readonly [Input | null, Input | null] = [null, null];
  /** What each threw of late, which hand was last, and a punch that waits. */
  private readonly used: [Punch[], Punch[]] = [[], []];
  private readonly last: [Hand, Hand] = ['L', 'L'];
  private readonly kept: [(NonNullable<Input['punch']> & { at: number }) | null, (NonNullable<Input['punch']> & { at: number }) | null] = [null, null];
  /** When the computer gets up, by the count. */
  private rises = 6;
  private roped = -9;
  /** How late each sees what happens, s: on a slow screen, or as a friend elsewhere does. Whatever comes at them comes so much later, and the other one stands open for so much longer. */
  readonly late: [number, number] = [0, 0];

  constructor(readonly level: Level, readonly rounds: number, private readonly rng: Rng) {
    const make = (i: 0 | 1): Boxer => ({
      x: 0, z: i ? -APART / 2 : APART / 2, vx: 0, vz: 0, turn: i ? Math.PI : 0, hp: 100, most: 100, breath: 100, tired: false, wall: 100, dizzy: 0, guard: 'tight', covers: true, slip: 0, duck: 0, dodged: 9, hung: 0, ducked: 0,
      load: null, punch: null, idle: 1, state: 'up', since: 0, open: 0, spring: 0, hurt: null, shell: 0, downs: 0, beats: 0, combo: 0, comboAge: 9,
    });
    this.two = [make(0), make(1)];
    const mind = (): Brain => ({ plan: [], next: 1.6, look: 1, way: 1, row: 0, spent: false });
    this.brain = [mind(), mind()];
  }

  /** How fast the time goes: 1 as the clock does. */
  get rate(): number { return this.stop > 0 ? 0.03 : this.slow > 0 ? 0.35 : 1; }
  private person(i: 0 | 1): boolean { return this.hands[i] !== null; }
  private go(p: Bout['phase']): void { this.phase = p; this.since = 0; }

  /** `hands`: what each does now, and null for the computer. */
  step(real: number, hands: readonly [Input | null, Input | null]): BoutEvent[] {
    this.hands = hands;
    const dt = real * this.rate;
    if (this.stop > 0) this.stop = Math.max(0, this.stop - real);
    else this.slow = Math.max(0, this.slow - real);
    this.since += dt;
    this.clock += dt;
    for (const i of [0, 1] as const) { this.most(i); this.rests(this.two[i], dt); this.dodges(i, dt); }
    if (this.phase === 'ready') {
      if (this.since > ROUND.ready) { this.go('fight'); this.events.push({ type: 'round' }); for (const b of this.brain) b.next = 1; }
    } else if (this.phase === 'fight') this.fight(dt);
    else if (this.phase === 'down') this.counting();
    else if (this.phase === 'rest' && this.since > ROUND.rest) this.anew();
    if (this.phase !== 'fight') for (const k of this.two) if (k.punch && (k.punch.t += dt) > PUNCHES[k.punch.kind].back) k.punch = null;
    this.move(dt);
    const all = this.events;
    this.events = [];
    return all;
  }

  /** A computer can take as much as its level says, and whoever takes over from it, or gives it over, keeps their part of it. */
  private most(i: 0 | 1): void {
    const k = this.two[i], most = this.person(i) ? 100 : this.level.most;
    if (k.most !== most) { k.hp *= most / k.most; k.most = most; }
  }
  private rests(k: Boxer, dt: number): void {
    k.since += dt;
    k.idle += dt;
    k.comboAge += dt;
    if (k.comboAge > 1.6) k.combo = 0;
    k.open = Math.max(0, k.open - dt);
    k.spring = Math.max(0, k.spring - dt);
    k.shell = Math.max(0, k.shell - dt);
    k.dizzy = Math.max(0, k.dizzy - dt * 6);
    k.wall = Math.min(100, k.wall + dt * 7);
    if (k.hurt) k.hurt.t += dt;
    if (k.ducked < 0.4) k.breath = Math.min(100, k.breath + dt * (k.idle > BREATH.after ? BREATH.back : k.tired ? BREATH.panting : 0));
    if (k.tired && k.breath > BREATH.enough) k.tired = false;
  }
  private dodges(i: 0 | 1, dt: number): void {
    const k = this.two[i], me = this.hands[i];
    k.dodged += dt;
    if (!me) { // the computer slips now and then, see `seen`
      if (k.dodged > LATE) k.slip *= Math.exp(-9 * dt);
      else k.slip += (this.brain[i].way - k.slip) * (1 - Math.exp(-20 * dt));
      k.duck *= Math.exp(-8 * dt);
      k.hung = k.ducked = 0;
      return;
    }
    const can = this.phase === 'fight' && k.state === 'up' && !k.punch;
    k.hung = Math.abs(me.slip) < 0.3 ? 0 : k.hung + (Math.abs(me.slip) > 0.5 ? dt : 0);
    k.ducked = me.duck ? k.ducked + dt : 0;
    const slip = can && k.hung <= HANGS ? clamp(me.slip, -1, 1) : 0;
    const duck = this.phase === 'fight' && k.state === 'up' && me.duck;
    if (k.dodged > 0.3 && ((Math.abs(slip) > 0.5 && Math.abs(k.slip) < 0.25) || (duck && k.duck < 0.25))) k.dodged = 0;
    k.slip += (slip - k.slip) * (1 - Math.exp(-17 * dt));
    k.duck += ((duck ? 1 : 0) - k.duck) * (1 - Math.exp(-15 * dt));
  }

  // ---- the punches

  private fight(dt: number): void {
    this.left -= dt;
    const { two } = this;
    if (this.left <= 0 && !two[0].punch && !two[1].punch) {
      this.events.push({ type: 'bell' });
      for (const k of two) { k.load = null; if (k.state === 'stagger') k.state = 'up'; }
      if (this.round >= this.rounds) return this.end(two[0].hp / two[0].most - two[1].hp / two[1].most + (two[1].downs - two[0].downs) * 0.6 >= 0 ? 0 : 1, 'points');
      return this.go('rest');
    }
    for (const i of [0, 1] as const) if (this.hands[i]) this.acts(i, this.hands[i]!, dt); else this.thinks(i, dt);
    for (const i of [0, 1] as const) {
      const k = two[i], p = k.punch;
      k.covers = !p && !k.load && k.state === 'up' && k.open <= 0 && k.idle > 0.16 && !k.tired;
      if (!p) continue;
      k.idle = 0;
      p.t += dt;
      if (p.feint && p.t > -0.16) { k.punch = null; continue; }
      if (!p.done && p.t >= 0) { this.lands(i); if (this.phase !== 'fight') return; }
      if (p.t > PUNCHES[p.kind].back) { k.punch = null; this.rested(i); }
    }
  }
  /** After a flurry the computer may need a breath. */
  private rested(i: 0 | 1): void {
    const b = this.brain[i], k = this.two[i];
    if (!b.spent || this.person(i) || k.state !== 'up') return;
    b.spent = false;
    k.open = Math.max(k.open, this.level.spent! + this.late[other(i)]);
    b.next = Math.max(b.next, k.open + 0.3);
    this.events.push({ type: 'spent', who: i });
  }

  /** A person's: wound up for as long as it is held, and let go. One that comes too soon waits a moment. */
  private acts(i: 0 | 1, me: Input, dt: number): void {
    const k = this.two[i];
    if (k.state !== 'up') {
      k.load = this.kept[i] = null;
      if (k.state === 'stagger') { if (me.beat) k.since += 0.16; if (k.since > 1.5) this.steady(i); }
      return;
    }
    if (me.load && !k.punch) {
      if (k.load?.kind !== me.load) k.load = { kind: me.load, hand: this.handFor(i, me.load), k: 0 };
      k.load!.k = Math.min(1, k.load!.k + dt / LOAD);
    } else if (!me.load && !me.punch && !k.punch) k.load = null;
    if (me.punch?.f && k.punch && woundUp(k.punch, me.punch.f)) this.undo(i, k.punch);
    if (me.punch) this.kept[i] = { ...me.punch, at: this.clock };
    const q = this.kept[i];
    if (!q) return;
    if (this.clock - q.at > KEPT) { this.kept[i] = null; return; }
    if ((k.punch && k.punch.t <= 0.14) || (k.hurt && k.hurt.was !== 'guard' && k.hurt.t < 0.16)) return;
    this.kept[i] = null;
    const low = k.duck > 0.5 && q.kind !== 'body';
    this.throws(i, { kind: low ? 'body' : q.kind, hand: (low ? undefined : q.hand) ?? (k.load?.kind === q.kind ? k.load.hand : this.handFor(i, q.kind)), wind: 0 }, q.power, q.f ?? null);
  }
  /** It was no punch, and took nothing. */
  private undo(i: 0 | 1, p: Live): void {
    const k = this.two[i];
    k.punch = null;
    k.breath = Math.min(100, k.breath + p.cost);
    if (p.last) k.tired = false;
    this.used[i].pop();
  }
  private handFor(i: 0 | 1, kind: Punch): Hand { return kind === 'hook' ? 'R' : this.last[i] === 'L' ? 'R' : 'L'; }

  /** `w.wind` 0: as soon as it can. */
  throws(i: 0 | 1, w: Blow, power: number, f: Flick | null = null): void {
    const k = this.two[i], P = PUNCHES[w.kind], own = this.person(i), duel = own && this.person(other(i));
    const tired = k.tired;
    if (tired) power = Math.max(Math.min(power, SOFT), power * BREATH.weak);
    const heavy = own ? power >= HEAVY : w.heavy === true;
    const cost = P.cost * (tired ? BREATH.soft : own ? costOf(power) : 0.6);
    k.breath -= cost;
    if (k.breath <= 0) {
      k.breath = 0;
      if (!k.tired && own) this.events.push({ type: 'tired', who: i });
      k.tired = true;
    }
    const wind = (w.wind || Math.max(slow(f) ? SLOW.lands : 0, P.strike + 0.05 + 0.03 * power + (duel ? DUEL[heavy ? 'heavy' : 'light'] : 0))) + (this.person(other(i)) ? this.late[other(i)] : 0);
    const from = k.load?.k ?? 0;
    k.load = null;
    k.idle = 0;
    this.last[i] = w.hand;
    k.punch = { kind: w.kind, hand: w.hand, power, heavy, t: -wind, wind, from, feint: w.feint === true, done: null, f, cost, last: k.tired && !tired };
    const used = this.used[i];
    used.push(w.kind);
    if (used.length > 6) used.shift();
    if (own) this.events.push({ type: 'swing', by: i, kind: w.kind, hand: w.hand, power, secs: wind });
    if (!own || duel) this.events.push({ type: 'tell', by: i, kind: w.kind, hand: w.hand, heavy, secs: wind });
    if (!this.person(other(i))) this.seen(other(i));
  }

  /** A good computer sees the same punch coming, and sometimes another one. */
  private seen(i: 0 | 1): void {
    const k = this.two[i], p = this.two[other(i)].punch!;
    if (k.state !== 'up' || k.punch || k.open > 0 || k.dodged < 1.1) return;
    const same = this.used[other(i)].slice(-3).filter((u) => u === p.kind).length;
    if (this.rng() >= this.level.slips * (same >= 3 ? 1.7 : same === 2 ? 0.8 : 0.3)) return;
    k.dodged = 0;
    this.brain[i].way = p.hand === 'R' ? 1 : -1;
  }

  private lands(i: 0 | 1): void {
    const j = other(i), [a, d] = [this.two[i], this.two[j]], p = a.punch!, P = PUNCHES[p.kind], [own, theirs] = [this.person(i), this.person(j)];
    if (!own) this.events.push({ type: 'swing', by: i, kind: p.kind, hand: p.hand, power: p.power, secs: 0 });
    if (d.state === 'down' || d.state === 'rise') { p.done = 'past'; return; }

    // A hook comes round the side: leaning into it does not help, ducking does; nothing low goes over a ducked head.
    const away = p.hand === 'R' ? 1 : -1;
    const aside = p.kind === 'hook' ? d.slip * away > DODGED : Math.abs(d.slip) > DODGED;
    const under = d.duck > 0.5 && (p.kind === 'straight' || p.kind === 'hook');
    if (d.state === 'up' && (aside || under)) {
      const well = d.dodged < LATE;
      p.done = 'past';
      a.combo = 0;
      a.open = (theirs ? (well ? 1.5 : 1) * (this.level.reels ?? 1) : 0.45) + this.late[j];
      if (theirs) this.slow = well ? 0.45 : 0.22;
      Object.assign(this.brain[i], { plan: [], next: 1.1 * (this.level.reels ?? 1), spent: false });
      this.events.push({ type: 'past', by: i, kind: p.kind, hand: p.hand, how: aside ? 'slip' : 'duck', well, p });
      return;
    }

    const [counter, rope] = [d.open > 0, d.spring > 0];
    const guarded = theirs ? d.covers || (d.duck > 0.5 && p.kind === 'body' && d.open <= 0)
      : d.state === 'up' && !counter && !rope && !(d.punch && d.punch.t > -0.14) && (d.shell > 0 || STOPS[d.guard].includes(p.kind));
    const faced = theirs || d.state !== 'up' || counter || rope ? null : d.guard;
    const told = (power: number, hurt: number, was: Was): void => { this.events.push({ type: 'land', by: i, kind: p.kind, hand: p.hand, power, hurt, was, counter: was === 'hit' && counter && own, rope: was === 'hit' && rope, p, faced }); };
    const [dx, dz] = this.dir(i), push = (v: number): void => { d.vx += dx * v; d.vz += dz * v; };
    if (guarded && !(theirs && p.heavy)) {
      p.done = 'guard';
      a.combo = 0;
      d.wall -= theirs ? 9 : 10 + 26 * Math.max(0, p.power - 0.3);
      d.hp = Math.max(1, d.hp - (theirs ? 0.5 : 0.25));
      push(0.5 + p.power);
      const broken = d.wall <= 0;
      this.stop = broken ? 0.07 : 0.03 * p.power;
      d.hurt = { t: 0, kind: p.kind, hand: p.hand, power: broken ? 1 : p.power, was: broken ? 'broken' : 'guard' };
      if (broken) { d.wall = 60; d.open = 1.6; this.slow = 0.3; Object.assign(this.brain[j], { plan: [], next: 1.9 }); }
      return told(d.hurt.power, 0, d.hurt.was);
    }

    const by = own ? hurtOf(p.power) * (theirs ? DUEL.hurts : 1) : this.level.hurts * (p.heavy ? 2.5 : this.level.stings ?? 1);
    const hurt = P.hurt * by * (theirs && guarded ? (own ? DUEL.through : 0.6) : 1) * (counter && own ? 1.6 : 1) * (rope ? 1.35 : 1) * (a.tired ? (own && theirs ? DUEL.tired : BREATH.hurts) : 1);
    /** How they take it, as one sees it. */
    const power = clamp(own ? p.power * 0.8 + (counter || rope ? 0.35 : 0) : p.heavy ? 0.95 : 0.4, 0.15, 1.2);
    p.done = 'hit';
    this.stop = own ? stopOf(power) : p.heavy ? 0.07 : 0.02;
    d.hp -= hurt;
    d.dizzy += hurt * (!theirs ? this.level.daze : own ? DUEL.daze : 2.1);
    d.hurt = { t: 0, kind: p.kind, hand: p.hand, power, was: 'hit' };
    push(0.9 + power * 2.1 + (d.state === 'stagger' ? 1.4 : 0));
    if (p.kind === 'body') d.breath = Math.max(0, d.breath - 14);
    d.load = null;
    if (d.punch && !d.punch.heavy && d.punch.t < 0 && power > 0.5) { d.punch = null; this.brain[j].plan = []; }
    if (!theirs) {
      if (a.combo >= 2 && d.shell <= 0 && d.state === 'up' && !counter && this.rng() < 0.55) { d.shell = 0.75 + this.rng() * 0.4; this.brain[j].next = Math.min(this.brain[j].next, 0.35); }
      if (this.rng() < 0.3 + this.level.learns * 0.5) this.brain[j].look = Math.min(this.brain[j].look, 0.2);
    }
    a.combo++;
    a.comboAge = 0;
    d.combo = 0;
    told(power, hurt, 'hit');
    if (d.hp <= 0 || (d.state === 'stagger' && (own ? p.power : power) >= HEAVY)) return this.falls(j, p, power);
    if (d.state === 'up' && d.dizzy >= 100) {
      Object.assign(d, { state: 'stagger', since: 0, dizzy: 0, punch: null });
      this.brain[j].plan = [];
      this.slow = 0.35;
      this.events.push({ type: 'dizzy', who: j });
    }
  }
  private steady(i: 0 | 1): void { Object.assign(this.two[i], { state: 'up', since: 0, dizzy: 20, idle: 1 }); Object.assign(this.brain[i], { next: 1, look: 0 }); }

  private falls(i: 0 | 1, p: Live, power: number): void {
    const d = this.two[i];
    Object.assign(d, { state: 'down', since: 0, downs: d.downs + 1, punch: null, load: null, beats: 0, hp: Math.max(0, d.hp), dizzy: 0, open: 0, spring: 0 });
    this.two[other(i)].load = null;
    for (const b of this.brain) b.plan = [];
    this.kept[0] = this.kept[1] = null;
    this.slow = 0.55;
    this.stop = 0.13;
    this.count = 0;
    this.rises = Math.round(3 + this.rng() * 3 + d.downs * 1.4);
    this.go('down');
    this.events.push({ type: 'down', who: i, kind: p.kind, hand: p.hand, power: Math.max(power, 0.7) });
  }
  /** How many punches someone who lies there has to throw to get up again. */
  need(i: 0 | 1): number { return UP.first + (this.two[i].downs - 1) * UP.more; }
  private counting(): void {
    const i: 0 | 1 = this.two[0].state === 'down' || this.two[0].state === 'rise' ? 0 : 1, d = this.two[i];
    if (d.state === 'rise') {
      if (d.since <= ROUND.rise) return;
      Object.assign(d, { state: 'up', since: 0, idle: 1, vx: 0, vz: 0 });
      for (const b of this.brain) b.next = 1.4;
      return this.go('fight');
    }
    if (this.since > 0.9 && this.hands[i]?.beat) d.beats++;
    const n = Math.floor((this.since - 1.4) / ROUND.beat);
    if (n > this.count && n <= 10) { this.count = n; this.events.push({ type: 'count', n }); }
    if (this.count >= 10) return this.end(other(i), 'ko');
    if (d.downs >= FALLS || (this.hands[i] ? d.beats < this.need(i) || this.count < 2 : this.count < this.rises)) return;
    Object.assign(d, { state: 'rise', since: 0, hp: Math.max(d.hp, d.most * (d.downs > 1 ? 0.4 : 0.55)), breath: 100, wall: 100, tired: false });
    this.events.push({ type: 'up', who: i });
  }
  private anew(): void {
    this.round++;
    this.left = ROUND.sec;
    for (const k of this.two) Object.assign(k, { hp: Math.min(k.most, k.hp + 18), breath: 100, wall: 100, dizzy: 0, tired: false });
    this.go('ready');
  }
  private end(w: 0 | 1, how: 'ko' | 'points'): void {
    this.winner = w;
    this.how = how;
    this.go('over');
    this.events.push({ type: 'over' });
  }

  // ---- the computer

  private thinks(i: 0 | 1, dt: number): void {
    const j = other(i), [k, foe] = [this.two[i], this.two[j]], b = this.brain[i], { level } = this;
    if (k.state === 'stagger') { if (k.since > 2.4) this.steady(i); return; }
    if (k.state !== 'up') return;
    // What was used most of late is what it covers; the gloves take a moment to get there.
    if ((b.look -= dt) <= 0) {
      const used = this.used[j], n = (q: Punch): number => used.filter((u) => u === q).length, top = KINDS.reduce((p, q) => (n(q) > n(p) ? q : p));
      const good = GUARDS.filter((g) => STOPS[g].includes(top)), pool = used.length > 1 && this.rng() < covering(level.learns, used.length > 3 ? n(top) / used.length : 0) ? good : GUARDS.filter((g) => g !== k.guard);
      k.guard = pool[Math.floor(this.rng() * pool.length)]!;
      b.look = 1.5 + this.rng() * 1.3;
    }
    b.next -= dt;
    if (b.next > 0 || k.open > 0 || k.punch || (k.hurt && k.hurt.was !== 'guard' && k.hurt.t < 0.22)) return;
    if (!b.plan.length) { b.row = 0; b.plan = foe.state === 'stagger' ? [{ kind: 'hook', hand: 'R', wind: 0.7, heavy: true }] : foe.ducked > LURKS ? [{ kind: this.rng() < 0.6 ? 'upper' : 'body', hand: 'R', wind: 0.74, heavy: true }] : [...level.plans[Math.floor(this.rng() * level.plans.length)]!]; }
    const w = b.plan.shift()!;
    b.spent = ++b.row >= 3 && !b.plan.length && level.spent !== undefined;
    this.throws(i, { ...w, wind: w.wind * level.wind }, w.heavy ? 0.95 : 0.4);
    b.next = b.plan.length ? (w.then ?? 0.15) + 0.2 : level.rest * (0.7 + this.rng() * 0.7) * (foe.tired ? 0.35 : 1);
  }

  // ---- the floor and the ropes

  /** From `i` to the other one. */
  private dir(i: 0 | 1): [number, number] {
    const [a, d] = [this.two[i], this.two[other(i)]], [x, z] = [d.x - a.x, d.z - a.z], l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
  }
  private move(dt: number): void {
    const [a, o] = this.two, [nx, nz] = this.dir(0), gap = Math.hypot(o.x - a.x, o.z - a.z), round = Math.sin(this.clock * 0.31) * 0.15, n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
    const [mx, mz] = [(a.x + o.x) / 2, (a.z + o.z) / 2];
    for (const i of [0, 1] as const) {
      const k = this.two[i], s = i ? -1 : 1, p = k.punch;
      let [ux, uz, pull] = [0, 0, 7];
      if (k.state === 'down' || k.state === 'rise') pull = 3.2;
      else if (this.phase === 'rest') { ux = clamp((s * 1.75 - k.x) * 2.2, -1.7, 1.7); uz = clamp((s * 1.75 - k.z) * 2.2, -1.7, 1.7); } // each to their corner
      else if (this.phase === 'down') { const v = clamp((gap - 2) * 2.6, -1.9, 0.6); [ux, uz] = [nx * s * v, nz * s * v]; }
      else if (this.phase !== 'over') {
        const to = p && !p.feint && p.t > -PUNCHES[p.kind].strike * 1.15 && p.t < 0.05 ? PUNCHES[p.kind].near : null;
        const v = to !== null ? clamp((gap - to) * 20, -2, 7) : clamp((gap - APART) * 2.4, -1.5, 1.5) * (k.state === 'stagger' ? 0.15 : 1);
        pull = to !== null ? 30 : k.hurt && k.hurt.was !== 'guard' && k.hurt.t < 0.4 ? 3 : 8;
        [ux, uz] = [(nx * v - nz * round) * s, (nz * v + nx * round) * s];
        if (!p) { ux -= mx * 0.16; uz -= mz * 0.16; }
        if (k.state === 'stagger') { ux += Math.sin(k.since * 4.1) * 0.5 * s; uz += Math.cos(k.since * 3.3) * 0.4 * s; }
      }
      for (let q = 0; q < n; q++) {
        const f = 1 - Math.exp(-pull * h);
        k.vx += (ux - k.vx) * f;
        k.vz += (uz - k.vz) * f;
        this.ropes(i, 'x', 'vx', h);
        this.ropes(i, 'z', 'vz', h);
        k.x += k.vx * h;
        k.z += k.vz * h;
      }
      if (k.state === 'down' || k.state === 'rise') continue;
      const [fx, fz] = this.dir(i), turn = Math.atan2(-fx, -fz);
      k.turn += Math.atan2(Math.sin(turn - k.turn), Math.cos(turn - k.turn)) * (1 - Math.exp(-10 * dt));
    }
    // Never into each other.
    const g = Math.hypot(o.x - a.x, o.z - a.z);
    if (g >= 0.82 || a.state === 'down' || o.state === 'down') return;
    const e = (0.82 - g) / 2;
    a.x -= nx * e; a.z -= nz * e; o.x += nx * e; o.z += nz * e;
  }
  /** The ropes give, and throw back whoever is driven into them. */
  private ropes(i: 0 | 1, at: 'x' | 'z', v: 'vx' | 'vz', h: number): void {
    const k = this.two[i], over = Math.abs(k[at]) - (RING.half - RING.body), w = Math.sign(k[at]);
    if (over <= 0) return;
    const going = k[v] * w;
    if (going > 1.9 && k.spring <= 0 && this.clock - this.roped > 4 && k.hurt && k.hurt.t < 1.1 && k.state !== 'down') {
      k.spring = 0.85;
      this.roped = this.clock;
      this.events.push({ type: 'rope', who: i, hard: going });
      this.brain[i].next = Math.max(this.brain[i].next, 0.6);
    }
    k[v] -= w * RING.rope * over * h * (going > 0 ? 1 : RING.give);
  }

  /** Where `i` can hit the other one now. What a person covers is not to be seen: only that they stand open, as they also do out of breath. */
  opens(i: 0 | 1): Opening | null {
    const d = this.two[other(i)];
    if (this.phase !== 'fight' || d.state === 'down' || d.state === 'rise') return null;
    if (d.state === 'stagger') return 'hard';
    if (d.open > 0 || d.spring > 0 || (d.tired && this.person(other(i)))) return 'now';
    return d.punch || d.shell > 0 || this.person(other(i)) ? null : d.guard;
  }
}
