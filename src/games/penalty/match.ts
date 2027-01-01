import type { ArrowPhone, GameConfig, GameView, PlayerInput } from '../../core/game.ts';
import { Aside, type Flick } from '../../core/stage/hand.ts';
import { StageMatch } from '../../core/stage/match.ts';
import { Thumb } from '../../core/stage/thumb.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import type { Pad } from '../../shared/protocol.ts';
import { GUESS, HAND, KEEPER_Z, KEYS, LEVELS, LINE, P } from './rules.ts';
import { ballAt, bends, bodyAt, crosses, decided, diveTo, fly, shoot, speedOf, spreadOf, theirDive, theirs, aimed as sent, type Ball, type Dive, type Hit, type Plan, type Spot } from './shot.ts';

export type Side = 0 | 1;
/** How a kick ended. */
export type End = 'goal' | 'saved' | 'post' | 'wide' | 'over';
/** `side`: who shot. */
export interface News { no: number; is: End | 'rocket' | 'corner' | 'tip' | 'early' | 'sudden' | 'bent'; side: Side }
export interface PenaltyView {
  phase: 'aim' | 'run' | 'fly' | 'after' | 'over';
  /** s in it */
  since: number;
  /** which kick this is, from 1; and which side shoots */
  kick: number;
  who: Side;
  /** s since the run-up began, and when the foot will meet the ball; null while nobody knows */
  t: number;
  strikeAt: number | null;
  /** where the shooter looks; how hard, 0..1; how long the leg is held back, s; and it is settled how hard */
  look: Spot;
  power: number;
  held: number;
  set: boolean;
  ball: Vec3;
  v: Vec3;
  /** the keeper: how far to a side they stand, where they dive, and for how long they already do before the kick, s */
  step: number;
  dive: Dive | null;
  early: number | null;
  /** where the ball comes to the keeper, and when, s after the kick */
  target: (Spot & { t: number }) | null;
  hand: boolean;
  caught: boolean;
  goal: boolean | null;
  /** a goal or none, by side */
  kicks: readonly [readonly boolean[], readonly boolean[]];
  each: number;
  /** by side: a person plays it; and the only person in the match */
  people: readonly [boolean, boolean];
  alone: number | null;
  /** who plays by keyboard */
  keys: readonly number[];
  /** how fast time goes, 0..1 */
  pace: number;
  /** whoever shot has bent it, or still can */
  bent: boolean;
  winner: Side | null;
  news: News | null;
}
const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
const short = (x: number): number => Math.round(x * 1000) / 1000;
const slotOf = (side: Side): number => side * 2;
/** A turn of the hand of so many degrees moves the aim so far, m. */
const moves = (deg: number, by: number): number => Math.sign(deg) * (by * Math.abs(deg) + HAND.more * Math.max(0, Math.abs(deg) - HAND.wide));
const hardness = (pull: number): number => clamp((pull - HAND.least) / (1 - HAND.least));
const THUMB: Pad = { drag: 'stick' };

interface Hand { x: number; y: number; pull: boolean; fresh: boolean; lean: number; thumb: Thumb }
const hand = (): Hand => ({ x: 0, y: 0, pull: false, fresh: false, lean: 0, thumb: new Thumb() });

/** Penalty shoot-out: by turns, `cfg.length` kicks each, and then one by one. */
export class PenaltyMatch extends StageMatch {
  private phase: PenaltyView['phase'] = 'aim';
  private since = 0;
  private shoots: Side = 0;
  private kick = 1;
  private readonly kicks: [boolean[], boolean[]] = [[], []];
  private t = 0;
  private strikeAt: number | null = null;
  private look: Spot = { x: 0, y: 1.1 };
  private power = 0;
  private held = 0;
  private set = false;
  ball: Ball = ballAt();
  private step_ = 0;
  private dive: Dive | null = null;
  /** The keeper went before the kick, at that moment of the run-up. */
  private early: number | null = null;
  private guess: { f: Flick; at: number } | null = null;
  private target: PenaltyView['target'] = null;
  private caught = false;
  private goal: boolean | null = null;
  private plan: Plan | null = null;
  /** Where the shooter has looked, for a keeper who sees it late. */
  private seen: (Spot & { t: number })[] = [];
  /** A finger on the string: how far back, where the hand and the aim were as it began, and when the phone said so. */
  private string: { pull: number; yaw: number; pitch: number; from: Spot; at: number; turned: number } | null = null;
  /** How long they have had for this kick, also when they put the finger back, s. */
  private spent = 0;
  private phone: ArrowPhone | null = null;
  private winner: Side | null = null;
  private closed = false;
  private news: News | null = null;
  private no = 0;
  private readonly hands = [hand(), hand()] as const;
  private readonly asides = [new Aside(), new Aside()] as const;
  private bent = 0;
  /** When the finger let go, match time; and a swing to a side since then, for a ball that is not in the air yet. */
  private setAt: number | null = null;
  private curl: Flick | null = null;
  private dived: { f: Flick | null; late: number } | null = null;

  constructor(cfg: GameConfig) {
    super(cfg);
    this.begin();
  }
  private get level(): (typeof LEVELS)['easy'] { return LEVELS[this.cfg.difficulty]; }
  private get keeper(): Side { return (1 - this.shoots) as Side; }
  private person(side: Side): boolean { return this.human(slotOf(side)); }

  override setController(slot: number, c: 'human' | 'ai'): void {
    super.setController(slot, c);
    Object.assign(this.hands[slot / 2 as Side], hand());
    if (slot === slotOf(this.shoots) && (this.phase === 'aim' || this.phase === 'run')) this.begin(); // whoever takes over begins this kick anew
  }
  /** What was held as the match stopped goes for nothing: nobody let go of it on purpose. */
  override setPaused(p: boolean): void {
    if (p) {
      for (const h of this.hands) h.fresh = h.pull = false;
      if (this.person(this.shoots) && this.phase === 'run' && !this.set) this.again();
      this.string = null;
    }
    super.setPaused(p);
  }

  /** What that hand did, also with a phone that is still held upright. */
  protected override flick(slot: number): Flick | null { return this.asides[(slot / 2) as Side].or(super.flick(slot), this.clock); }
  private begin(): void {
    const plan = this.person(this.shoots) ? null : theirs(this.level, this.rng);
    Object.assign(this, {
      phase: 'aim', since: 0, t: 0, strikeAt: null, look: plan ? { ...plan.look } : { x: 0, y: 1.1 }, power: 0, held: 0, set: false, ball: ballAt(), step_: 0, dive: null, early: null, guess: null,
      target: null, caught: false, goal: null, plan, seen: [], string: null, spent: 0, phone: null, closed: false, dived: null, bent: 0, setAt: null, curl: null,
    });
    this.hands[this.shoots].fresh = false;
    for (const s of this.slots) this.flick(s);
  }
  /** The finger was put back: the same kick from the beginning, but the keeper stays where they are, and the time goes on. */
  private again(): void {
    const [step, spent, string] = [this.step_, this.spent, this.string];
    this.begin();
    Object.assign(this, { step_: step, spent, string });
  }
  private says(is: News['is']): void { this.news = { no: ++this.no, is, side: this.shoots }; }
  private shows(name: string, at: Vec3 | null, more: object = {}): void { this.tell({ type: 'fx', name, ...(at ? { pos: { ...at } } : {}), data: { side: this.shoots, own: this.person(this.shoots), ...more } }); }

  // ---- what the hands do

  protected override hears(slot: number, i: PlayerInput): void {
    const side = (slot / 2) as Side;
    const h = this.hands[side];
    if (i.kind === 'blade') return this.asides[side].hears(i, this.clock);
    if (h.thumb.hears(i)) return;
    if (i.kind === 'keys') {
      if (i.pull && !h.pull) h.fresh = true;
      Object.assign(h, { x: i.x, y: i.y, pull: i.pull });
    } else if (i.kind === 'hold') h.lean = Math.sign(i.x);
    else if (i.kind === 'draw') this.draws(side, i.pull, i.yaw, i.pitch);
    else if (i.kind === 'loose') this.looses(side, i.pull, i.yaw, i.pitch, i.phone ?? null);
  }
  private aims(side: Side): boolean { return side === this.shoots && !this.set && (this.phase === 'aim' || this.phase === 'run'); }
  private draws(side: Side, pull: number | null, yaw: number, pitch: number): void {
    if (!this.aims(side)) return;
    if (pull === null) { this.string = null; if (this.phase === 'run') this.again(); return; }
    if (this.string && yaw === 0 && pitch === 0 && this.string.turned > HAND.anew) this.string = null;
    this.string ??= { pull, yaw, pitch, from: { ...this.look }, at: this.clock, turned: 0 };
    Object.assign(this.string, { pull, at: this.clock, turned: Math.hypot(yaw, pitch) });
    this.turns(yaw, pitch);
  }
  private looses(side: Side, pull: number, yaw: number, pitch: number, phone: ArrowPhone | null): void {
    if (!this.string || !this.aims(side)) return;
    this.turns(yaw, pitch);
    this.string = null;
    if (pull < HAND.least) { if (this.phase === 'run') this.again(); return; } // put back: not now
    if (this.phase === 'aim') this.runs();
    this.power = hardness(pull);
    this.phone = phone;
    this.set = true;
    this.setAt = this.clock;
  }
  private turns(yaw: number, pitch: number): void {
    const s = this.string!;
    this.look = { x: clamp(s.from.x + moves(yaw - s.yaw, HAND.side), -P.wide, P.wide), y: clamp(s.from.y + moves(pitch - s.pitch, HAND.up), P.low, P.high) };
  }

  // ---- time goes on

  protected go(real: number): void {
    const dt = real * this.pace;
    this.since += dt;
    if (this.phase === 'aim' || this.phase === 'run') {
      if (this.person(this.shoots)) this.byHand(dt); else this.byItself(dt);
      this.waits(dt);
      if (this.phase === 'run' && this.strikeAt !== null && this.t >= this.strikeAt) this.strikes();
    } else if (this.phase === 'fly') this.flies(dt);
    else if (this.phase === 'after') this.ends(dt);
    else if (!this.closed && this.since >= P.over) { this.closed = true; this.tell({ type: 'match', team: this.winner! }); }
  }
  /** Slowly once both have moved; and for a person who keeps from the kick on, so that there is time to see it and go. */
  private get pace(): number {
    if (this.phase !== 'fly' || this.ball.past) return 1;
    if (this.dive) return this.since > Math.max(0.06, this.dive.at) && this.since < 0.9 ? P.slow : 1;
    return this.person(this.keeper) && this.since > P.sees && this.since < 1.1 ? P.calm : 1;
  }

  private runs(): void { this.phase = 'run'; this.since = 0; this.t = 0; this.shows('run', null); }
  private byHand(dt: number): void {
    const h = this.hands[this.shoots];
    const f = this.flick(slotOf(this.shoots)); // the keys that aim say that they went down, too
    // Swung already in the run-up, once the finger is off: it bends as it flies. Not what the hand does as it lets go.
    if (this.set && f && this.meantIt(f) && !f.push && Math.abs(f.x) > 0.5) this.curl ??= f;
    this.look = { x: clamp(this.look.x + h.x * KEYS.side * dt, -P.wide, P.wide), y: clamp(this.look.y + h.y * KEYS.up * dt, P.low, P.high) };
    const s = this.string;
    if (s && this.clock - s.at > HAND.lost) { this.string = null; if (this.phase === 'run') return this.again(); }
    const pulls = s ? s.pull >= HAND.least : h.fresh && h.pull;
    this.spent += dt;
    if (this.phase === 'aim') {
      if (this.spent > P.waits) { // it goes by itself, anywhere
        this.string = null;
        this.runs();
        Object.assign(this, { look: { x: (this.rng() * 2 - 1) * 2.6, y: 0.3 + this.rng() * 1.5 }, power: 0.3, set: true });
      } else if (pulls && this.since > 0.3) this.runs();
      return;
    }
    this.t += dt;
    if (!this.set) {
      this.held += dt;
      this.power = s ? hardness(s.pull) : clamp(this.held / KEYS.full);
      if ((!s && !h.pull) || this.held > P.most) { this.set = true; this.setAt = this.clock; }
    }
    if (this.set) this.strikeAt ??= Math.max(this.t + P.lead, P.run);
    this.seen.push({ t: this.t, ...this.look });
  }
  private byItself(dt: number): void {
    const p = this.plan!;
    if (this.phase === 'aim') {
      if (this.since > P.ready) { this.runs(); this.strikeAt = P.run + this.rng() * 0.35; this.set = true; this.shows('whistle', null); }
      return;
    }
    this.t += dt;
    const soon = this.strikeAt! - this.t < 0.34;
    const to = soon ? p.to : p.look;
    const k = 1 - Math.exp(-(soon ? 16 : 3) * dt);
    this.look = { x: this.look.x + (to.x - this.look.x) * k, y: this.look.y + (to.y - this.look.y) * k };
    this.power = p.power * clamp(this.t / P.run);
    this.seen.push({ t: this.t, ...this.look });
  }
  /** The keeper meanwhile: steps aside, makes up their mind, or loses patience. */
  private waits(dt: number): void {
    const side = this.keeper;
    if (this.person(side)) {
      const h = this.hands[side];
      // They see it from behind the goal: their right is the shooter's left.
      this.step_ = clamp(this.step_ - (h.lean || h.thumb.x) * KEYS.step * dt, -P.step, P.step);
      const f = this.flick(slotOf(side));
      if (f) this.guess = { f, at: this.clock };
      return;
    }
    if (this.phase !== 'run' || this.dive || this.set || this.t < P.run + 0.25 || this.rng() >= this.level.early * dt) return;
    const to = theirDive(this.level, this.look, this.rng);
    this.early = this.t;
    this.dive = diveTo(this.step_, to.x, to.y, 0);
    this.says('early');
    this.shows('swish', null);
  }

  private strikes(): void {
    const lv = this.level;
    const person = this.person(this.shoots);
    if (this.plan) this.ball.v = sent(this.plan.to.x + spreadOf(this.rng) * lv.off, Math.max(0.05, this.plan.to.y + spreadOf(this.rng) * lv.off), this.plan.power);
    else shoot(this.ball, this.look, this.power, this.held, this.rng);
    this.phase = 'fly';
    this.since = 0;
    this.target = crosses(this.ball, KEEPER_Z);
    this.shows('kick', { x: 0, y: 0.05, z: 0 }, { k: this.power });
    if (person) this.tell({ type: 'buzz', slot: slotOf(this.shoots), kind: 'arrow' });
    const side = this.keeper;
    if (this.person(side)) {
      this.tell({ type: 'buzz', slot: slotOf(side), kind: 'tick' });
      const g = this.guess;
      if (g && this.clock - g.at < GUESS) this.dives(g.f, this.clock - g.at);
      return;
    }
    if (this.dive) { this.dive = { ...this.dive, at: -(this.t - this.early!) }; return; }
    const saw = this.seen.findLast((q) => q.t <= this.t - lv.late) ?? this.seen[0] ?? this.look;
    const to = theirDive(lv, saw, this.rng);
    this.dive = { ...diveTo(this.step_, to.x, to.y, 0), at: lv.slow };
  }
  /** A person throws themselves, `before` s before the kick or after it. If it is about the right way, the hands find the ball; a guess finds it only when it was right. */
  private dives(f: Flick, before = 0): void {
    const at = before > 0 ? 0 : Math.max(0, this.since - this.late(slotOf(this.keeper), f) * P.calm);
    const [dx, dy] = [-f.x, f.push ? 1 : f.y]; // seen from behind the goal
    const c = this.target ?? { x: 0, y: 1, t: 0 };
    const [sx, sy] = [c.x - this.step_, c.y - 1.05];
    const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - Math.atan2(sy, sx)), Math.cos(Math.atan2(dy, dx) - Math.atan2(sy, sx))));
    const right = (Math.abs(f.x) > 0.5 && Math.sign(dx) === Math.sign(sx || 1)) || off < 0.75 || Math.hypot(sx, sy) < 0.5;
    // A guess has the side, and only half of the height.
    const [x, y] = !right ? [this.step_ + dx * 2.2, 1.05 + dy * 1.1] : before > 0 ? [c.x, (c.y + 1.05 + dy * 0.9) / 2] : [c.x, c.y];
    this.dive = diveTo(this.step_, x, y, at, P.ownPush, P.ownQuick);
    this.dived = { f, late: before > 0 ? -before : at };
    this.shows('swish', null);
  }
  private flies(dt: number): void {
    this.bending();
    if (this.person(this.keeper) && !this.dive) {
      const f = this.flick(slotOf(this.keeper));
      if (f) this.dives(f);
    }
    for (const e of fly(this.ball, dt, this.caught ? null : bodyAt(this.dive, this.step_, this.since))) this.hits(e);
    this.judge();
  }
  /** It was made, and not only heard, some time after the finger let go. */
  private meantIt(f: Flick): boolean { return this.setAt !== null && this.clock - f.ageSec - this.setAt > P.lets; }
  /** A swing to a side while it flies bends it; the computer does that at once, before anybody has gone. */
  private bending(): void {
    if (this.bent || this.since < 0.05) return;
    const own = this.person(this.shoots);
    const now = own ? this.flick(slotOf(this.shoots)) : null;
    const f = own ? (now && this.meantIt(now) ? now : this.curl) : null;
    const side = own ? (f && !f.push && Math.abs(f.x) > 0.5 ? f.x : 0) : this.plan?.bend ?? 0;
    if (!side || !bends(this.ball, side, own ? f!.power : 0.4)) return;
    this.bent = Math.sign(side);
    this.target = crosses(this.ball, KEEPER_Z);
    this.shows('bend', this.ball.p);
    if (own) this.tell({ type: 'buzz', slot: slotOf(this.shoots), kind: 'tick' });
  }
  private hits(e: Hit): void {
    this.shows(e.is, e.at, { k: e.k });
    if (e.is === 'catch') this.caught = true;
    if (e.is === 'hand' && this.phase === 'fly') this.says('tip');
    if ((e.is === 'catch' || e.is === 'hand' || e.is === 'body') && this.person(this.keeper)) this.tell({ type: 'buzz', slot: slotOf(this.keeper), kind: 'block' });
  }
  /** Whether it is over, and what it was. */
  private judge(): void {
    const b = this.ball;
    const back = b.hand && !b.in && (b.v.z > -0.5 || this.since > 1.7);
    const wood = b.wood && !b.in && b.v.z > 0 && b.p.z > LINE + 0.5;
    if (!(b.in || b.past || this.caught || back || wood || this.since > 2.4)) return;
    this.goal = b.in;
    this.kicks[this.shoots].push(b.in);
    this.phase = 'after';
    this.since = 0;
    const end: End = b.in ? 'goal' : b.hand ? 'saved' : b.wood ? 'post' : b.p.y > P.bar ? 'over' : 'wide';
    this.says(end !== 'goal' ? end : this.bent && this.person(this.shoots) ? 'bent' : speedOf(this.power) > 21 ? 'rocket' : Math.abs(b.p.x) > 2 ? 'corner' : 'goal');
    this.shows('end', b.p, { end });
    const [s, k] = [slotOf(this.shoots), slotOf(this.keeper)];
    if (this.person(this.shoots)) this.tell({ type: 'buzz', slot: s, kind: b.in ? 'cut' : 'blocked' });
    if (this.person(this.keeper) && b.in) this.tell({ type: 'buzz', slot: k, kind: 'struck' });
    this.moved(s, 'kick', end, {
      strength: short(this.power), ...(this.phone ? { age: this.phone.ageSec } : {}), part: this.kick,
      more: { power: short(this.power), x: short(this.look.x), height: short(this.look.y), secs: short(this.held), bend: this.bent, ...(this.phone ? { shake: short(this.phone.shake), jerk: short(this.phone.jerk) } : {}) },
    });
    if (this.person(this.keeper)) this.moved(k, 'dive', this.dived ? end : 'missed', { part: this.kick, ...(this.dived ? { late: short(this.dived.late) } : {}), more: { step: short(this.step_), x: short(this.target?.x ?? 0), height: short(this.target?.y ?? 0) } }, this.dived?.f);
    this.tell({ type: 'round' });
  }
  private ends(dt: number): void {
    if (!this.caught) for (const e of fly(this.ball, dt, null)) this.hits(e);
    if (this.since < P.after) return;
    const won = decided(this.kicks, this.cfg.length);
    if (won !== null) {
      this.winner = won;
      this.phase = 'over';
      this.since = 0;
      this.shows('won', null, { won });
      return;
    }
    this.shoots = this.keeper;
    this.kick++;
    this.begin();
    this.news = null;
    if (this.shoots === 0 && this.kicks[0].length === this.cfg.length) this.says('sudden');
  }

  get view(): GameView {
    const { phase, kicks, shoots: who } = this;
    const people = [this.person(0), this.person(1)] as const;
    const goals = kicks.map((k) => k.filter(Boolean).length) as [number, number];
    const at = (p: Vec3): Vec3 => v3(short(p.x), short(p.y), short(p.z));
    const scene: PenaltyView = {
      phase, since: short(this.since), kick: this.kick, who, t: short(this.t), strikeAt: this.strikeAt, look: { x: short(this.look.x), y: short(this.look.y) }, power: short(this.power), held: short(this.held), set: this.set,
      ball: at(this.ball.p), v: at(this.ball.v), step: short(this.step_), dive: this.dive && { ...this.dive }, early: this.early === null || phase !== 'run' ? null : short(this.t - this.early),
      target: phase === 'fly' ? this.target : null, hand: this.ball.hand, caught: this.caught, goal: this.goal, kicks: [[...kicks[0]], [...kicks[1]]], each: this.cfg.length,
      people, alone: people[0] !== people[1] ? (people[0] ? 0 : 2) : null, keys: this.cfg.keys ?? [], pace: this.pace, bent: this.bent !== 0, winner: this.winner, news: this.news,
    };
    const label = `${goals[0]}\u2013${goals[1]}`;
    return {
      phase, serveWaitSlot: null, atServeBoundary: phase === 'aim' || phase === 'after', paused: this.paused,
      players: ([0, 1] as const).map((s) => ({ slot: slotOf(s), team: s, pos: v3(0, 0, s === who ? 0 : LINE), swinging: 0, owner: phase !== 'over' && s === who })),
      scoreLabel: label, hudScore: { games: null, points: [String(goals[0]), String(goals[1])], serving: who }, resultLabel: label, ...this.phones(),
      winner: phase === 'over' && this.since >= P.over ? this.winner : null, ball: null, contact: null, landing: null, threat: null, scene,
    };
  }
  private phones(): Pick<GameView, 'hows' | 'pads' | 'pulls'> {
    const [hows, pads] = [new Map<number, readonly [string, string]>(), new Map<number, Pad>()];
    if (this.phase === 'over') return { hows, pads };
    const [s, k] = [slotOf(this.shoots), slotOf(this.keeper)];
    const aims = this.aims(this.shoots) && this.person(this.shoots);
    if (this.person(this.shoots)) hows.set(s, aims ? ['Finger on the dot, turn to aim, slide down for power, lift to shoot.', 'Jari di titik, putar untuk membidik, geser ke bawah untuk tenaga, angkat untuk menendang.'] : this.phase !== 'after' ? ['Swing left or right now: it bends the ball!', 'Ayun ke kiri atau kanan sekarang: bolanya melengkung!'] : ['Your turn to keep comes next.', 'Setelah ini giliranmu jadi kiper.']);
    if (this.person(this.keeper)) {
      hows.set(k, ['You keep! Swing to the side of the ball, or up. Your thumb steps aside.', 'Kamu kiper! Ayun ke arah bola, atau ke atas. Jempol untuk bergeser.']);
      if (this.phase !== 'after') pads.set(k, THUMB);
    }
    return { hows, pads, ...(aims ? { pulls: s } : {}) };
  }
}
