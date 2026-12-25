import type { GameConfig, GameEvent, GameMatch, GameView, PlayerInput } from '../../core/game.ts';
import { createRng, type Rng } from '../../core/rng.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { coverFor, nextCut, nextGuard, SWORD_AI, type Skill } from './ai.ts';
import { AFTER_HIT, CLASH, clashes, COUNTER, DECK, facing, GLANCE, guardOf, judge, lineOf, looseAt, pushOf, reachAt, STUN, TIMES, WATER } from './rules.ts';

/** Before a round, the round, someone on their way into the water, and the end. */
export type Phase = 'salute' | 'fight' | 'fall' | 'over';

export interface FighterView {
  slot: number;
  human: boolean;
  /** On the deck, or on the way into the water, m. The one in slot 0 stands at +z and looks to -z. */
  pos: Vec3;
  /** Where the sword points, as its own fighter sees it: to the right, up, and back. */
  way: Vec3;
  /** The line it guards, as its own fighter sees it. */
  guard: number | null;
  /** How fast it swings, 0..1, and whether it is a stab. */
  fast: number;
  stab: boolean;
  /** How long still stunned, and hurt, s. */
  stun: number;
  hurt: number;
  fallen: boolean;
}

export interface SwordView {
  phase: Phase;
  /** How long the phase has lasted, and the round, s. */
  t: number;
  clock: number;
  /** From 1. */
  round: number;
  /** Rounds won, and how many win the match. */
  won: readonly [number, number];
  need: number;
  fighters: readonly [FighterView, FighterView];
  /** For the one player of `side`, as they see it: the line to swing along, and how to hold the sword against the cut that comes; `t`: how near that is, 0..1. */
  help: { side: Side; open: number | null; cover: number | null; t: number } | null;
}

type Side = 0 | 1;
interface Way { x: number; y: number }
/** `guard` and `stunned`: the other one's, at the moment it was made. `at`: that moment, s into the round. */
interface Strike { stab: boolean; line: number; strength: number; guard: number | null; stunned: boolean; at: number }
/** `open`: how long it stands without a guard after its cut, s. `left`: how long its guard still had to go when it was hit out of it, s: a hit buys no time before its next cut. */
interface Plan { is: 'guard' | 'windUp' | 'cut' | 'after'; t: number; for: number; line: number; way: Way; open: number; left: number | null }
interface Fighter {
  slot: 0 | 2;
  human: boolean;
  hold: Way;
  stun: number;
  hurt: number;
  /** A person's own swing or stab, and how long until they can do the next. */
  act: { stab: boolean; way: Way; t: number } | null;
  rest: number;
  /** Two people: a strike that waits for what the other one does at the same time. */
  strike: Strike | null;
  /** The lines of their last swings, and how long ago each of the last few began, s. */
  habit: number[];
  swung: number[];
  plan: Plan;
  /** Where the last push came from and how strong it was; cleared once it is seen whether they fall. */
  pushed: { from: number; strength: number } | null;
  fall: { from: number; out: number; up: number } | null;
}

const STEP = 1 / 120;
const GRAVITY = 9.8;
/** Time slows down for a moment: for so many steps, one in so many counts. */
const SLOW = { hit: [9, 12], block: [6, 12], fall: [66, 3] } as const;
/** The computer keeps its first guard for so long, s. */
const FIRST = 1.5;
/** So long after a swing that glanced off its guard it takes up another one: not before the next quick swing, s. */
const RETHINK = 0.6;
/** The shortest guard after a hit, s. */
const LEAST_GUARD = 0.35;
/** Someone who swings so often in so many s has no time to guard: the computer sees that and cuts quickly. */
const RUSH = { swings: 3, within: 1.5 } as const;
/** The middle between the two goes back to the middle of the deck by this much a second. */
const DRIFT = 0.05;
const HABIT_OF = 5;
/** How far their feet are under water once they have come up again, m. */
const DEEP = 1.25;

const other = (i: Side): Side => (i === 0 ? 1 : 0);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0));

/** One against one, in slots 0 and 2. `length`: the rounds to win. */
export class SwordMatch implements GameMatch {
  private readonly rng: Rng;
  private readonly skill: Skill;
  private readonly need: number;
  /** Help lines are for someone alone against the computer. */
  private readonly helped: Side | null;
  private readonly two: readonly [Fighter, Fighter];
  private phase: Phase = 'salute';
  private steps = 0;
  private clockSteps = 0;
  private acc = 0;
  private slow = { left: 0, rate: 1, skipped: 0 };
  /** Where the middle between the two is, m. */
  private mid = 0;
  private round = 1;
  private won: [number, number] = [0, 0];
  private loser: Side | null = null;
  private events: GameEvent[] = [];
  private paused = false;

  constructor(cfg: GameConfig) {
    this.rng = createRng(cfg.seed);
    this.skill = SWORD_AI[cfg.difficulty];
    this.need = cfg.length;
    const make = (slot: 0 | 2): Fighter => ({ slot, human: cfg.controllers[slot] === 'human', hold: { x: 0, y: 0 }, habit: [], ...fresh(this.anyLine()) });
    this.two = [make(0), make(2)];
    const people = this.two.filter((f) => f.human);
    this.helped = people.length === 1 && cfg.difficulty !== 'hard' ? (this.two.indexOf(people[0]!) as Side) : null;
    this.say('ROUND 1');
  }

  private anyLine(): number { return 45 * Math.floor(this.rng() * 4); }
  private get t(): number { return this.steps * STEP; }
  private get clock(): number { return this.clockSteps * STEP; }
  /** Where someone stands, from the middle of the deck towards their own edge, m. */
  private out(i: Side): number { return (i === 0 ? this.mid : -this.mid) + DECK.gap; }

  private say(text: string, team?: Side): void {
    this.events.push({ type: 'toast', text, ...(team === undefined ? {} : { team }) });
  }
  private fx(name: string, data?: unknown): void {
    this.events.push({ type: 'fx', name, pos: v3(0, 1.25, this.mid), ...(data === undefined ? {} : { data }) });
  }

  // --- people -------------------------------------------------------------

  input(slot: number, p: PlayerInput): void {
    const i = this.two.findIndex((f) => f.slot === slot) as Side | -1;
    if (i === -1) return;
    const me = this.two[i];
    if (p.kind === 'hold') me.hold = { x: clamp(p.x, -1, 1), y: clamp(p.y, -1, 1) };
    if (this.paused || !me.human || this.phase !== 'fight' || (p.kind !== 'cut' && p.kind !== 'stab')) return;
    if (me.stun > 0 || me.rest > 0) return;
    const stab = p.kind === 'stab';
    const way = p.kind === 'cut' ? unit(p) : { x: 0, y: 0 };
    const strength = clamp(p.strength, 0, 1);
    me.rest = stab ? TIMES.stabRest : TIMES.swingRest;
    me.act = { stab, way, t: 0 };
    me.swung = [...me.swung, 0];
    this.fx('whoosh', { fast: strength, team: i });
    const foe = this.two[other(i)];
    const strike: Strike = { stab, line: lineOf(way.x, way.y), strength, guard: this.guard(foe), stunned: foe.stun > 0, at: this.clock };
    if (!stab) me.habit = [...me.habit, strike.line].slice(-HABIT_OF);
    if (foe.human) me.strike = strike;
    else this.land(i, strike);
  }

  setPaused(p: boolean): void {
    this.paused = p;
  }

  setController(slot: number, c: 'human' | 'ai'): void {
    const f = this.two.find((q) => q.slot === slot);
    if (!f || f.human === (c === 'human')) return;
    f.human = c === 'human';
    f.act = null;
    f.strike = null;
    f.hold = { x: 0, y: 0 };
    f.plan = guarding(this.anyLine());
  }

  /** The line someone guards, as they see it. */
  private guard(f: Fighter): number | null {
    if (this.phase !== 'fight' || f.stun > 0 || f.hurt > 0) return null;
    if (!f.human) return f.plan.is === 'guard' ? f.plan.line : null;
    return f.act ? null : guardOf(f.hold.x, f.hold.y);
  }

  // --- swings ---------------------------------------------------------------

  /** How long until the computer's cut lands, once it has begun to wind up. */
  private comesIn({ human, stun, plan }: Fighter): number | null {
    if (human || stun > 0) return null;
    const half = TIMES.cut / 2;
    if (plan.is === 'windUp') return plan.for - plan.t + half;
    return plan.is === 'cut' && plan.t < half ? half - plan.t : null;
  }

  /** Side `i` hits, or tries to. */
  private land(i: Side, s: Strike): void {
    const foe = this.two[other(i)];
    if (s.stunned) return this.hit(i, s, COUNTER, 'COUNTER!');
    const comes = this.comesIn(foe);
    if (comes !== null) {
      if (s.stab) return this.hit(i, s, COUNTER, 'STAB!');
      // Its cut still comes: a quick turn of the sword to stop it looks just like a swing.
      if (comes > CLASH) return this.hit(i, s, GLANCE, 'GLANCED', true);
      if (clashes(s.line, facing(lineOf(foe.plan.way.x, foe.plan.way.y)))) return this.clash();
      return this.hit(i, s, 1, 'HIT!', true);
    }
    const guard = s.guard === null ? null : facing(s.guard);
    const came = s.stab ? (guard === null ? 'hit' : 'blocked') : judge(s.line, guard);
    if (came === 'blocked') return this.block(i);
    if (s.stab) return this.hit(i, s, COUNTER, 'STAB!');
    this.hit(i, s, came === 'glance' ? GLANCE : 1, came === 'glance' ? 'GLANCED' : 'HIT!');
  }

  private hit(i: Side, s: Strike, times: number, word: string, goesOn = false): void {
    const [me, foe] = [this.two[i], this.two[other(i)]];
    foe.pushed = { from: this.out(other(i)), strength: s.strength };
    this.mid += (i === 0 ? -1 : 1) * pushOf(s.strength, times);
    foe.stun = 0;
    if (times !== GLANCE) {
      foe.rest = Math.max(foe.rest, TIMES.swingRest); // as after a swing of their own
      me.plan.open = TIMES.landed;
    }
    if (!goesOn && times === GLANCE) foe.plan.t = Math.max(foe.plan.t, foe.plan.for - RETHINK); // the guard held, more or less
    else if (!goesOn) {
      foe.hurt = AFTER_HIT;
      const { is, t, left } = foe.plan;
      foe.plan = { ...foe.plan, is: 'after', t: 0, for: AFTER_HIT, left: is === 'guard' ? foe.plan.for - t : left };
    }
    this.fx(times < 1 ? 'glance' : 'hit', { team: i, strength: s.strength * Math.min(1, times) });
    this.slowDown(SLOW.hit);
    this.say(word, i);
  }

  private block(i: Side): void {
    const [me, foe] = [this.two[i], this.two[other(i)]];
    me.stun = STUN;
    me.act = null;
    this.fx('block', { team: other(i) });
    this.slowDown(SLOW.block);
    this.say(foe.human ? 'BLOCK! HIT NOW' : 'BLOCKED', other(i));
    if (!foe.human) this.windUp(other(i), this.skill.quick);
  }

  private clash(): void {
    for (const f of this.two) {
      f.strike = null;
      if (!f.human) f.plan = { ...f.plan, is: 'after', t: 0, for: AFTER_HIT };
    }
    this.fx('clash');
    this.slowDown(SLOW.block);
    this.say('CLASH!');
  }

  /** Two people: a swing is settled once it is known whether the other one swung at the same time. */
  private settle(): void {
    const [a, b] = this.two;
    const [s, r] = [a.strike, b.strike];
    if (![s, r].some((q) => q && this.clock - q.at >= CLASH - 1e-9)) return;
    a.strike = b.strike = null;
    if (!s || !r) return s ? this.land(0, s) : this.land(1, r!);
    if (s.stab !== r.stab) return s.stab ? this.land(0, { ...s, guard: null }) : this.land(1, { ...r, guard: null });
    if (s.stab || clashes(s.line, facing(r.line))) return this.clash();
    this.hit(0, s, 1, 'HIT!');
    this.hit(1, r, 1, 'HIT!');
    this.say('BOTH HIT!');
  }

  // --- the computer -----------------------------------------------------------

  private windUp(i: Side, warning = this.skill.warn): void {
    const seen = this.guard(this.two[other(i)]);
    this.two[i].plan = { ...this.two[i].plan, is: 'windUp', t: 0, for: warning, way: nextCut(seen, this.skill, this.rng), open: TIMES.after, left: null };
  }

  private think(i: Side): void {
    const [me, foe] = [this.two[i], this.two[other(i)]];
    if (me.stun > 0) {
      me.plan = { ...me.plan, is: 'after', t: 0, for: TIMES.dazed };
      return;
    }
    const { plan } = me;
    const was = plan.t;
    plan.t += STEP;
    if (plan.is === 'cut' && was < TIMES.cut / 2 && plan.t >= TIMES.cut / 2) {
      const { way } = plan;
      this.land(i, { stab: false, line: lineOf(way.x, way.y), strength: this.skill.strength, guard: this.guard(foe), stunned: foe.stun > 0, at: this.clock });
      return;
    }
    const rushed = foe.swung.length >= RUSH.swings;
    if (plan.t < (plan.is === 'guard' && rushed ? LEAST_GUARD : plan.for)) return;
    if (plan.is === 'guard' && (this.rng() < this.skill.attacks || rushed)) this.windUp(i, rushed ? this.skill.quick : undefined);
    else if (plan.is === 'windUp') {
      me.plan = { ...plan, is: 'cut', t: 0, for: TIMES.cut };
      this.fx('whoosh', { fast: 0.7, team: i });
    } else if (plan.is === 'cut') me.plan = { ...plan, is: 'after', t: 0, for: plan.open };
    else {
      const [least, most] = this.skill.holds;
      const sec = plan.left === null ? least + this.rng() * (most - least) : Math.max(LEAST_GUARD, plan.left);
      me.plan = { ...plan, is: 'guard', t: 0, for: sec, left: null, line: nextGuard(plan.line, foe.habit, this.skill, this.rng) };
    }
  }

  // --- time -------------------------------------------------------------------

  private slowDown([left, rate]: readonly [number, number]): void {
    if (this.slow.left < left) this.slow = { left, rate, skipped: this.slow.skipped };
  }

  step(dt: number): GameEvent[] {
    if (!this.paused) this.acc += dt;
    while (!this.paused && this.acc >= STEP - 1e-9 && !this.over()) {
      this.acc -= STEP;
      if (this.slow.left > 0) {
        this.slow.left--;
        if (++this.slow.skipped < this.slow.rate) continue;
      }
      this.slow.skipped = 0;
      this.substep();
    }
    const out = this.events;
    this.events = [];
    return out;
  }

  private over(): boolean { return this.phase === 'over'; }

  private substep(): void {
    this.steps++;
    if (this.phase === 'salute') {
      if (this.t < TIMES.salute) return;
      this.go('fight');
      this.say('FIGHT!');
      return;
    }
    this.clockSteps++;
    if (this.phase === 'fall') return this.falling();
    for (const f of this.two) {
      f.stun = Math.max(0, f.stun - STEP);
      f.hurt = Math.max(0, f.hurt - STEP);
      f.rest = Math.max(0, f.rest - STEP);
      f.swung = f.swung.map((ago) => ago + STEP).filter((ago) => ago < RUSH.within);
      if (f.act && (f.act.t += STEP) >= (f.act.stab ? TIMES.stab : TIMES.swing)) f.act = null;
    }
    this.settle();
    for (const i of [0, 1] as const) if (!this.two[i].human) this.think(i);
    this.mid *= Math.exp(-DRIFT * STEP);
    this.edge();
  }

  private go(phase: Phase): void {
    this.phase = phase;
    this.steps = 0;
  }

  /** Whether someone has no deck under them any more. Never both: they are further apart than the smallest deck is deep. */
  private edge(): void {
    const reach = reachAt(this.clock);
    const now = looseAt(this.clock);
    const was = looseAt(this.clock - STEP);
    if (now !== null && was === null) this.fx('creak');
    if (reach < reachAt(this.clock - STEP)) this.fx('drop');
    for (const i of [0, 1] as const) {
      const f = this.two[i];
      if (this.phase === 'fight' && this.out(i) > reach) {
        const { from, strength } = f.pushed ?? { from: this.out(i), strength: null };
        f.fall = strength === null ? { from, out: 0.9, up: 0.6 } : { from, out: 3 + 2 * strength, up: 3.4 + strength };
        this.loser = i;
        this.won[other(i)]++;
        for (const q of this.two) Object.assign(q, { stun: 0, act: null, strike: null });
        // The winner stops where the deck is sure to stay.
        const [to, safe] = [i === 0 ? -DECK.gap : DECK.gap, DECK.reach.at(-1)! - 0.3];
        this.mid = clamp(this.mid + to, -safe, safe) - to;
        this.go('fall');
        this.slowDown(SLOW.fall);
      }
    }
    for (const f of this.two) f.pushed = null;
  }

  private falling(): void {
    const { fall } = this.two[this.loser!];
    const wet = splashAt(fall!);
    if (this.t >= wet && this.t - STEP < wet) {
      this.events.push({ type: 'fx', name: 'splash', pos: { ...this.where(this.loser!, this.t), y: WATER } });
      this.say('SPLASH!', other(this.loser!));
      this.events.push({ type: 'point', team: other(this.loser!) });
    }
    if (this.t < TIMES.fall) return;
    if (this.won[other(this.loser!)] >= this.need) {
      this.go('over');
      this.events.push({ type: 'match', team: other(this.loser!) });
      return;
    }
    for (const f of this.two) Object.assign(f, fresh(this.anyLine()));
    this.loser = null;
    this.mid = 0;
    this.round++;
    this.clockSteps = 0;
    this.go('salute');
    this.say(`ROUND ${this.round}`);
  }

  // --- the picture ------------------------------------------------------------

  private where(i: Side, t: number): Vec3 {
    const { fall } = this.two[i];
    const way = i === 0 ? 1 : -1;
    if (!fall) return v3(0, 0, way * this.out(i));
    const wet = splashAt(fall);
    const y = t < wet ? fall.up * t - (GRAVITY / 2) * t * t : WATER - DEEP + Math.exp(-3 * (t - wet)) * (DEEP * Math.cos(4 * (t - wet)) - 0.7 * Math.sin(4 * (t - wet)));
    return v3(0, y, way * (fall.from + fall.out * Math.min(t, wet)));
  }

  private fighter(i: Side, t: number): FighterView {
    const f = this.two[i];
    const cut = f.act && !f.act.stab ? Math.min(1, 0.35 + f.act.t / TIMES.cut) : !f.human && f.plan.is === 'cut' && f.stun === 0 ? Math.min(1, f.plan.t / TIMES.cut) : null;
    return {
      slot: f.slot, human: f.human, pos: this.where(i, t), way: this.wayOf(f, cut), guard: this.guard(f),
      fast: cut !== null && cut < 1 ? 1 : 0, stab: f.act?.stab === true, stun: f.stun, hurt: f.hurt, fallen: f.fall !== null,
    };
  }

  private wayOf(f: Fighter, cut: number | null): Vec3 {
    if (this.phase === 'salute') return v3(0.05, 0.42, -0.9);
    if (f.stun > 0) return v3(0.7, 0.2, -0.5);
    if (f.act?.stab) return v3(0.03, 0.08, -1);
    const { x, y } = f.act?.way ?? f.plan.way;
    const [from, to] = [v3(-x, -y + 0.35, 0.45), v3(x, y, -0.55)];
    if (cut !== null) {
      const at = (a: number, b: number): number => a * (1 - cut) + b * cut;
      return v3(at(from.x, to.x), at(from.y, to.y), at(from.z, to.z) - 1.6 * Math.sin(Math.PI * cut));
    }
    if (f.human) return Math.hypot(f.hold.x, f.hold.y) < 0.35 ? v3(0.05, 0.3, -0.95) : v3(f.hold.x, f.hold.y, -0.3);
    if (f.plan.is === 'windUp') return from;
    if (f.plan.is === 'after') return to;
    const l = (f.plan.line * Math.PI) / 180;
    return v3(Math.cos(l), Math.sin(l), -0.3);
  }

  private help(): SwordView['help'] {
    const side = this.helped;
    if (side === null || this.phase !== 'fight' || !this.two[side].human) return null;
    const foe = this.two[other(side)];
    const guard = this.guard(foe);
    const comes = this.comesIn(foe);
    return {
      side, open: guard === null || this.two[side].stun > 0 ? null : facing(guard),
      cover: comes === null ? null : coverFor(foe.plan.way), t: comes === null ? 0 : clamp(1 - comes / (this.skill.warn + TIMES.cut / 2), 0, 1),
    };
  }

  get view(): GameView {
    const part = this.over() ? 0 : this.slow.left > 0 ? (this.slow.skipped * STEP + this.acc) / this.slow.rate : Math.min(this.acc, STEP);
    const t = this.t + part;
    const since = this.over() ? TIMES.fall + t : t; // the one in the water stays there
    const fighters = [this.fighter(0, since), this.fighter(1, since)] as const;
    const winner = this.over() ? other(this.loser!) : null;
    const score = this.won.join(' \u2013 ');
    const scene: SwordView = {
      phase: this.phase, t, clock: this.clock + (this.phase === 'fight' || this.phase === 'fall' ? part : 0),
      round: this.round, won: [...this.won], need: this.need, fighters, help: this.help(),
    };
    return {
      phase: this.phase,
      serveWaitSlot: null,
      atServeBoundary: this.phase === 'salute',
      paused: this.paused,
      players: fighters.map((f, i) => ({ slot: f.slot, team: i as Side, pos: f.pos, swinging: 0, owner: false })),
      scoreLabel: score,
      hudScore: { games: null, points: [String(this.won[0]), String(this.won[1])], serving: 0 },
      resultLabel: score,
      winner,
      ball: null,
      contact: null,
      landing: null,
      threat: null,
      scene,
    };
  }
}

/** `line`: of a first guard that nobody can know. */
const guarding = (line: number): Plan => ({ is: 'guard', t: 0, for: FIRST, line, way: { x: 0, y: -1 }, open: TIMES.after, left: null });
/** Someone at the start of a round. */
const fresh = (line: number): Omit<Fighter, 'slot' | 'human' | 'hold' | 'habit'> => ({ stun: 0, hurt: 0, act: null, rest: 0, swung: [], strike: null, plan: guarding(line), pushed: null, fall: null });

const unit = ({ x, y }: Way): Way => {
  const l = Math.hypot(x, y);
  return l > 1e-6 && Number.isFinite(l) ? { x: x / l, y: y / l } : { x: 0, y: -1 };
};
/** When someone who falls gets to the water, s. */
const splashAt = ({ up }: { up: number }): number => (up + Math.sqrt(up * up - 2 * GRAVITY * WATER)) / GRAVITY;
