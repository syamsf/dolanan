import type { BladeInput, GameConfig, GameEvent, GameMatch, GameView, PlayerInput, StrikeFacts } from '../../core/game.ts';
import type { Reach } from '../../core/reach.ts';
import { createRng, type Rng } from '../../core/rng.ts';
import { add, len, scale, v3, type Vec3 } from '../../core/vec.ts';
import { coverFor, nextCut, nextGuard, SWORD_AI, turnedCut, type Skill } from './ai.ts';
import { HEARTS, RIVALS, rivalSkill } from './challenge.ts';
import { AFTER_HIT, CHARGE, CLASH, clashes, COUNTER, cross, DECK, facing, GLANCE, guardOf, HAND, judge, judgeCut, lineOf, looseAt, FLIGHT, MEET, pushOf, reachAt, REPLAY, replayAt, SHRINK, snap, strengthOf, STUN, TIMELY, TIMES, TIRED, WATER } from './rules.ts';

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
  /** On the way into the water: to their right, -1..1, whether they turn over once, and how long it takes, s. */
  thrown: { aside: number; flip: boolean; sec: number } | null;
  /** The blocks in their sword; with CHARGE.blocks it is full. */
  charge: number;
  /** Held by a phone, and whether that has shown where the other one is. */
  live: boolean;
  aimed: boolean;
}

export interface SwordView {
  phase: Phase;
  /** How long the phase has lasted, and the round, s. */
  t: number;
  clock: number;
  /** From 1. */
  round: number;
  /** Rounds won, and how many each needs to win the match. In the challenge: how often the opponent has fallen, and the player. */
  won: readonly [number, number];
  need: readonly [number, number];
  /** In the challenge: which opponent this is, from 1, and who; `meets`: they are new here. */
  ladder: { no: number; of: number; name: string; says: string; color: string; meets: boolean } | null;
  fighters: readonly [FighterView, FighterView];
  /** For the one player of `side`, as they see it: the line to swing along, and how to hold the sword against the cut that comes; `t`: how near that is, 0..1. */
  /** `now`: a guard that turns there now is a perfect block. */
  help: { side: Side; open: number | null; cover: number | null; t: number; now: boolean } | null;
  /** The blow that won is shown again: how far through that is, 0..1. */
  replay: number | null;
}

type Side = 0 | 1;
interface Way { x: number; y: number }
/** `power`: how much of its push a tired arm leaves, 0..1; `wild`: one of many without a pause. `guard`, `stunned` and `comes`: the other one's, at the moment it was made, and how long until their own cut would land. `at`: that moment, and `late`: how long before it was known, s. */
interface Strike { stab: boolean; way: Way; line: number; strength: number; guard: number | null; stunned: boolean; comes: number | null; at: number; late: number; power: number; wild: boolean }
/** What was true at `at`, of both. `numb`: without a guard, whatever they hold. */
interface Moment { at: number; guard: readonly (number | null)[]; stunned: readonly boolean[]; numb: readonly boolean[]; comes: readonly (number | null)[] }
/** A phone's sword at `at`: the line it guards, or the line it goes along when it is quick. */
interface Held { at: number; guard: number | null; sweep: number | null; /** since when it is at rest */ rests: number | null }
/** `open`: how long it stands without a guard after its cut, s. `left`: how long its guard still had to go when it was hit out of it, s: a hit buys no time before its next cut. */
interface Plan { is: 'guard' | 'windUp' | 'cut' | 'after'; t: number; for: number; line: number; way: Way; open: number; left: number | null; /** when it turns into another cut on its way, s; whether a second one follows it */ turns: number | null; again: boolean; /** in a series, how many more follow this one */ more: number | null }
interface Fighter {
  slot: 0 | 2;
  human: boolean;
  /** How late they see the match, and how long their news may be on its way, s. */
  delay: number;
  wait: number;
  hold: Way;
  /** The sword as the phone holds it, `at` when, and how it was held of late, by the moments it really was. */
  /** `off`: the turn from where it is to where it was drawn when that news came, at `since`. */
  hand: { at: number; blade: BladeInput; off: Vec3; since: number } | null;
  held: Held[];
  stun: number;
  hurt: number;
  /** A person's own swing or stab, and how long until they can do the next. */
  act: { stab: boolean; way: Way; t: number } | null;
  rest: number;
  /** Two people: strikes that wait for what the other one does at the same time, the first one first. */
  strikes: Strike[];
  /** Until when what they do comes too late, because they were hit: real time, s. */
  reels: number;
  /** The computer's cut that landed at that moment, and its way, until it is known how the other one held their sword; and when the last one that is settled did. */
  cut: { at: number; way: Way } | null;
  settled: number;
  /** The lines of their last swings, and how long ago each of the last few began, s. */
  habit: number[];
  /** Which of their last few moves were stabs. */
  stabs: boolean[];
  swung: number[];
  /** How tired their arm is, and the blocks in their sword. */
  tired: number;
  charge: number;
  /** How many clean hits it has taken this round: the computer gets careful. */
  taken: number;
  /** The guards held with keys of late, and since when, s of real time. */
  keys: { at: number; guard: number | null }[];
  plan: Plan;
  /** Where the last push came from and how strong it was; cleared once it is seen whether they fall. */
  pushed: { from: number; strength: number; way: Way; full: boolean } | null;
  /** `aside`: to their own right. */
  fall: { from: number; out: number; up: number; aside: number; flip: boolean } | null;
}

const STEP = 1 / 120;
const GRAVITY = 9.8;
/** Time slows down for a moment: for so many steps, one in so many counts. */
const SLOW = { hit: [9, 12], block: [6, 12], full: [24, 10], timely: [40, 4], fall: [66, 3] } as const;
/** The computer keeps its first guard for so long, s. */
const FIRST = 1.5;
/** So long after a swing that glanced off its guard it takes up another one: not before the next quick swing, s. */
const RETHINK = 0.6;
/** The shortest guard after a hit, s. */
const LEAST_GUARD = 0.35;
/** This tired, someone waves their sword about. */
const WAVING = 2;
/** A cut that turns into another one does so after this much of its warning. */
const TURNS = 0.6;
/** With a full sword the computer cuts so many times as often. */
const EAGER = 1.6;
/** Someone who made so many stabs in their last `of` moves mostly meets a guard, which stops them all: the computer then attacks so many times as often. */
const STABBER = { stabs: 3, of: 4, times: 0.15 } as const;
/** Each clean hit makes the computer hold a guard so much less long, down to so much of it. */
const CAREFUL = { each: 0.8, least: 0.4 } as const;
/** Someone who swings so often in so many s has no time to guard: the computer sees that and cuts quickly. */
const RUSH = { swings: 3, within: 1.5 } as const;
/** The middle between the two goes back to the middle of the deck by this much a second. */
const DRIFT = 0.05;
const HABIT_OF = 5;
/** Real time, s: how late a phone's news may be; how long it is waited for, at home and at most; how late a player may see the match; and how far back it is known what was. */
const LATE = { most: 0.35, wait: 0.15, longest: 0.3, seen: 0.5, kept: 1.25 } as const;
/** The drawn sword while no news comes, s: it goes on turning as it did for `on`, then slows down over `slows`; how far off it was is gone, but for a third, `back` after the news. */
const GLIDE = { on: 0.06, slows: 0.08, back: 0.06 } as const;
/** A sword on the move stops a cut only if it was at rest for so long at some time in the last half second, s: a quick parry does, waving it about does not. */
const RESTED = 0.15;
/** With help, the best guard so long before a cut lands is the one that counts, s. */
const GRACE = 0.13;
/** So many hits before the computer fights back, in someone's first match. */
const TAME = 3;
/** How far their feet are under water once they have come up again, m. */
const DEEP = 1.25;

const other = (i: Side): Side => (i === 0 ? 1 : 0);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0));

/** One against one, in slots 0 and 2. `length`: the rounds to win. `special`: the challenge, for the one in slot 0 (challenge.ts). */
export class SwordMatch implements GameMatch {
  private readonly rng: Rng;
  private skill: Skill;
  private need: [number, number];
  /** In the challenge: which opponent it is, from 0, and whether they are new here. */
  private no: number | null = null;
  private meets = false;
  private readonly level: GameConfig['difficulty'];
  /** Help lines are for someone alone against the computer. */
  private readonly helped: Side | null;
  /** How many hits until the computer does more than guard. */
  private tame: number;
  private readonly two: readonly [Fighter, Fighter];
  private phase: Phase = 'salute';
  private steps = 0;
  private clockSteps = 0;
  private acc = 0;
  /** Steps of real time: they go on while time slows down, and hands do not slow down with it. */
  private realSteps = 0;
  private moments: Moment[] = [];
  /** When the fight began, s of real time. */
  private began = 0;
  /** When two swords last met, s of real time. */
  private met = -Infinity;
  private slow = { left: 0, rate: 1, skipped: 0 };
  /** Who has been told what a full sword does. */
  private readonly told: [boolean, boolean] = [false, false];
  /** The computer's last cut that was settled. */
  private last: Strike | null = null;
  /** Where the middle between the two is, m. */
  private mid = 0;
  private round = 1;
  private won: [number, number] = [0, 0];
  private loser: Side | null = null;
  /** The last hit that each has taken, as it was told: for the replay. */
  private readonly blows: [GameEvent | null, GameEvent | null] = [null, null];
  private events: GameEvent[] = [];
  private paused = false;

  constructor(cfg: GameConfig) {
    this.rng = createRng(cfg.seed);
    this.skill = SWORD_AI[cfg.difficulty];
    this.level = cfg.difficulty;
    this.need = [cfg.length, cfg.length];
    const delay = clamp(cfg.screenDelay ?? 0, 0, 0.2);
    const make = (slot: 0 | 2): Fighter => ({ slot, human: cfg.controllers[slot] === 'human', delay, wait: LATE.wait, hold: { x: 0, y: 0 }, hand: null, held: [], habit: [], stabs: [], keys: [], ...fresh(this.anyLine()) });
    this.two = [make(0), make(2)];
    const people = this.two.filter((f) => f.human);
    this.helped = people.length === 1 && cfg.difficulty !== 'hard' ? (this.two.indexOf(people[0]!) as Side) : null;
    this.tame = cfg.gentle && people.length === 1 ? TAME : 0;
    if (cfg.special) this.meet(0);
    else this.say('ROUND 1');
  }

  /** The challenge: opponent `no`, from 0, comes onto the deck. */
  private meet(no: number): void {
    this.no = no;
    this.meets = true;
    this.need = [RIVALS[no]!.falls, HEARTS];
    this.won[0] = 0;
    this.skill = rivalSkill(no, 0, this.level);
    Object.assign(this.two[0], { habit: [], stabs: [] }); // this one has not seen them fight yet
    this.fx('meet');
  }

  private anyLine(): number { return 45 * Math.floor(this.rng() * 4); }
  private get t(): number { return this.steps * STEP; }
  private get clock(): number { return this.clockSteps * STEP; }
  /** Real time, s: of this step, and now, between two steps. */
  private get real(): number { return this.realSteps * STEP; }
  private get now(): number { return this.real + this.acc; }
  /** Where someone stands, from the middle of the deck towards their own edge, m. */
  private out(i: Side): number { return (i === 0 ? this.mid : -this.mid) + DECK.gap; }

  /** `other`: what the other side reads at a screen of its own. */
  private say(text: string, team?: Side, other?: string, more: { note?: string; big?: boolean } = {}): void {
    this.events.push({ type: 'toast', text, ...(team === undefined ? {} : { team }), ...(other === undefined ? {} : { other }), ...more });
  }
  private buzz(i: Side, kind: 'cut' | 'struck' | 'block' | 'blocked' | 'splash', quality: 'perfect' | 'good' | 'weak'): void {
    if (this.two[i].human) this.events.push({ type: 'buzz', slot: this.two[i].slot, kind, quality });
  }
  /** To be told before anyone is pushed. */
  private fact(i: Side, { stab, line, strength, guard, late, wild }: Strike, came: StrikeFacts['came'], push = 0, { full = false, timely = false } = {}): void {
    const { slot, human } = this.two[i];
    const edge = reachAt(this.clock) - this.out(other(i));
    this.events.push({ type: 'strike', strike: { slot, ai: !human, round: this.round, clock: this.clock, stab, line, strength, guard: guard === null ? null : facing(guard), came, push, edge, wild, full, timely, ageSec: late } });
  }
  private fx(name: string, data?: unknown): void {
    this.events.push({ type: 'fx', name, pos: v3(0, 1.25, this.mid), ...(data === undefined ? {} : { data }) });
  }

  // --- people -------------------------------------------------------------

  input(slot: number, p: PlayerInput): void {
    const i = this.two.findIndex((f) => f.slot === slot) as Side | -1;
    if (i === -1) return;
    const me = this.two[i];
    if (p.kind === 'blade') return this.holds(me, p);
    if (p.kind === 'hold') {
      me.hold = { x: clamp(p.x, -1, 1), y: clamp(p.y, -1, 1) };
      me.hand = null;
      me.held = [];
      const guard = guardOf(me.hold.x, me.hold.y);
      if (me.keys.at(-1)?.guard !== guard || me.keys.length === 0) me.keys = [...me.keys, { at: this.now, guard }].slice(-8);
    }
    if (this.paused || !me.human || (p.kind !== 'cut' && p.kind !== 'stab' && p.kind !== 'skip')) return;
    if (this.replay(this.t) !== null && this.t >= REPLAY.at + REPLAY.skipFrom) this.steps = Math.round((REPLAY.at + REPLAY.sec) / STEP);
    if (this.phase !== 'fight' || p.kind === 'skip') return;
    const o = other(i);
    const age = clamp(p.ageSec ?? 0, 0, LATE.most);
    // Two people: when it was really made. Against the computer: what they saw then.
    const at = this.now - age - (this.two[o].human ? 0 : me.delay);
    const then = this.moment(at);
    if (me.stun > 0 || then.stunned[i] || me.rest > 0 || at < this.began - 1e-9) return;
    const stab = p.kind === 'stab';
    const way = p.kind === 'cut' ? unit(p) : { x: 0, y: 0 };
    const strength = clamp(p.strength, 0, 1);
    // A hand cannot swing sooner than it does, and time may have slowed down here since: only keys have to wait.
    if (!me.hand) me.rest = stab ? TIMES.stabRest : TIMES.swingRest;
    me.act = { stab, way, t: 0 };
    me.swung = [...me.swung, 0];
    const power = strengthOf(me.tired);
    me.tired = Math.min(TIRED.most, me.tired + 1);
    this.fx('whoosh', { fast: strength * power, team: i });
    if (at >= this.met && at < this.met + CLASH) return; // this is the swing that met the other one
    const strike: Strike = { stab, way, line: lineOf(way.x, way.y), strength, guard: then.guard[o]!, stunned: then.stunned[o]!, comes: then.comes[o]!, at, late: age, power, wild: power <= TIRED.wild };
    me.stabs = [...me.stabs, stab].slice(-STABBER.of);
    if (!stab) me.habit = [...me.habit, strike.line].slice(-HABIT_OF);
    if (at < me.reels) return;
    if (this.two[o].human) me.strikes.push(strike);
    else this.land(i, strike);
  }

  private holds(me: Fighter, blade: BladeInput): void {
    if (!me.human) return;
    const at = Math.max(me.hand?.at ?? -Infinity, this.now - clamp(blade.ageSec, 0, LATE.most));
    const drawn = me.hand && this.drawn(me.hand);
    me.hand = { at, blade, off: v3(0, 0, 0), since: this.now };
    if (drawn) me.hand.off = turnTo(this.drawn(me.hand), drawn);
    const { way, speed, sweep } = blade;
    const still = speed <= HAND.still;
    const now = { at, guard: still ? guardOf(way.x, way.y) : null, sweep: sweep && lineOf(sweep.x, sweep.y), rests: still ? me.held.at(-1)?.rests ?? at : null };
    me.held = [...me.held.filter((h) => h.at > at - LATE.kept), now].slice(-200);
  }

  /** What was true at a moment of real time. */
  private moment(at: number): Moment {
    const was = at < this.now - 1e-9 ? this.moments.findLast((m) => m.at <= at + 1e-9) ?? this.moments[0] : undefined;
    return was ?? this.present();
  }
  private present(): Moment {
    const { two } = this;
    return {
      at: this.real, guard: two.map((f) => this.guard(f)), stunned: two.map((f) => f.stun > 0),
      numb: two.map((f) => f.stun > 0 || f.hurt > 0), comes: two.map((f) => this.comesIn(f)),
    };
  }

  setReach(slot: number, { delay, transit }: Reach): void {
    const f = this.two.find((q) => q.slot === slot);
    if (!f) return;
    f.delay = clamp(delay, 0, LATE.seen);
    f.wait = clamp(transit, LATE.wait, LATE.longest);
  }

  setPaused(p: boolean): void {
    this.paused = p;
  }

  setController(slot: number, c: 'human' | 'ai'): void {
    const f = this.two.find((q) => q.slot === slot);
    if (!f || f.human === (c === 'human')) return;
    f.human = c === 'human';
    f.act = null;
    f.strikes = [];
    f.cut = null;
    f.hand = null;
    f.held = [];
    f.keys = [];
    f.hold = { x: 0, y: 0 };
    f.plan = guarding(this.anyLine());
  }

  /** The line someone guards, as they see it. */
  private guard(f: Fighter): number | null {
    if (this.phase !== 'fight' || f.stun > 0 || f.hurt > 0) return null;
    if (!f.human) return f.plan.is === 'guard' ? f.plan.line : null;
    if (f.hand) return f.held.at(-1)!.guard;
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
    const { comes } = s;
    // The news of it came after its cut had been settled: then that is not undone.
    if (comes !== null && s.at <= foe.settled) return this.hit(i, s, 1, 'HIT!', true);
    if (comes !== null) {
      if (s.stab) return this.hit(i, s, COUNTER, 'STAB!');
      // Its cut still comes: a quick turn of the sword to stop it looks just like a swing.
      if (comes > CLASH) return this.hit(i, s, GLANCE, 'GLANCED', true);
      const { way } = foe.cut ?? foe.plan;
      if (clashes(s.line, facing(lineOf(way.x, way.y)))) {
        this.fact(i, s, 'clash');
        return this.clash(s.at);
      }
      return this.hit(i, s, 1, 'HIT!', true);
    }
    if (s.guard !== null && !foe.human && foe.plan.is === 'guard' && this.skill.reads && this.rng() < this.skill.reads) {
      foe.plan.line = s.guard = (snap(facing(s.line)) + 90) % 180;
    }
    const guard = s.guard === null ? null : facing(s.guard);
    const came = s.stab ? (guard === null ? 'hit' : 'blocked') : judge(s.line, guard);
    if (came === 'blocked') return this.block(i, s, this.timely(other(i), s.at, (g) => (s.stab ? g !== null : judge(s.line, g === null ? null : facing(g)) === 'blocked')));
    if (s.stab) return this.hit(i, s, COUNTER, 'STAB!');
    this.hit(i, s, came === 'glance' ? GLANCE : 1, came === 'glance' ? 'GLANCED' : 'HIT!');
  }

  private hit(i: Side, s: Strike, times: number, word: string, goesOn = false): void {
    const [me, foe] = [this.two[i], this.two[other(i)]];
    // Between two people it took a moment to settle this, and the next swing will not wait: they can guard again as soon as if it had not.
    const since = me.human && foe.human ? this.real - s.at : 0;
    const full = times !== GLANCE && me.charge >= CHARGE.blocks;
    if (full) me.charge = 0;
    foe.pushed = { from: this.out(other(i)), strength: s.strength, way: s.way, full };
    const push = pushOf(s.strength, times * s.power) + (full ? CHARGE.more : 0);
    this.fact(i, s, times === GLANCE ? 'glance' : times === COUNTER && !s.stab ? 'counter' : 'hit', push, { full });
    this.mid += (i === 0 ? -1 : 1) * push;
    foe.stun = 0;
    const felt = times === GLANCE ? 'weak' : full || s.strength * times > 0.6 ? 'perfect' : 'good';
    this.buzz(i, 'cut', felt);
    this.buzz(other(i), 'struck', felt);
    if (!goesOn && foe.cut !== null && s.at <= foe.cut.at) foe.cut = null;
    if (times !== GLANCE) {
      // As after a swing of their own; for a hand by the moment it swings, as the news of that comes late.
      if (!foe.hand) foe.rest = Math.max(foe.rest, TIMES.swingRest - since);
      if (me.human || foe.hand) foe.reels = s.at + TIMES.swingRest;
      foe.strikes = foe.strikes.filter((q) => q.at < s.at || q.at >= foe.reels);
      me.plan.open = TIMES.landed;
      if (me.plan.is === 'after') me.plan.for = Math.min(me.plan.for, TIMES.landed);
    }
    if (!goesOn && times === GLANCE) foe.plan.t = Math.max(foe.plan.t, foe.plan.for - RETHINK); // the guard held, more or less
    else if (!goesOn) {
      foe.hurt = Math.max(STEP, AFTER_HIT - since);
      foe.taken++;
      const { is, t, left } = foe.plan;
      foe.plan = { ...foe.plan, is: 'after', t: 0, for: AFTER_HIT, again: false, more: null, left: is === 'guard' ? foe.plan.for - t : left };
    }
    this.fx(times < 1 ? 'glance' : 'hit', { team: i, strength: full ? 1 : s.strength * Math.min(1, times), full, way: s.way });
    this.blows[other(i)] = this.events.at(-1)!;
    this.slowDown(full ? SLOW.full : SLOW.hit);
    if (full) this.say('MIGHTY HIT!', i, undefined, { big: true });
    else this.say(s.wild ? 'TOO WILD' : word, i);
    if (!me.human && s === this.last && !s.stunned) me.plan.again = me.plan.more === null && this.rng() < this.skill.doubles;
    if (me.human && times !== GLANCE && this.tame > 0 && --this.tame === 0) this.say('NOW IT FIGHTS BACK!');
  }

  /** Side `i` is blocked. `timely`: by a guard that got there at the last moment. */
  private block(i: Side, s: Strike, timely: boolean): void {
    const o = other(i);
    const [me, foe] = [this.two[i], this.two[o]];
    const full = me.charge >= CHARGE.blocks;
    if (full) me.charge = 0;
    const filled = foe.charge === CHARGE.blocks - 1;
    foe.charge = Math.min(CHARGE.blocks, foe.charge + 1);
    foe.tired = 0;
    me.stun = Math.max(timely ? TIMELY.stun : 0, STUN * (me.human ? 1 : this.skill.dazed ?? 1));
    me.act = null;
    me.strikes = [];
    this.fact(i, s, 'blocked', 0, { full, timely });
    // Whoever turns away a full sword at the last moment stands firm.
    if (timely) this.shove(i, TIMELY.slide);
    else if (full) this.shove(o, CHARGE.slide);
    this.buzz(i, 'blocked', 'weak');
    this.buzz(o, 'block', timely ? 'perfect' : 'good');
    this.fx('block', { team: o, timely, full, way: s.way });
    if (filled) this.fx('full', { team: o });
    this.slowDown(timely ? SLOW.timely : SLOW.block);
    // Told once to each: after that the sword says it.
    const note = !filled || this.told[o] ? {} : foe.human ? { note: 'Full sword: the next clean hit is mighty' } : me.human ? { note: 'Their sword is full: block it' } : {};
    if (filled) this.told[o] = true;
    if (foe.human) this.say(timely ? 'PERFECT BLOCK!' : 'BLOCK! HIT NOW', o, 'BLOCKED', note);
    else this.say('BLOCKED', o, undefined, note);
    // A sword that has just filled up is shown for a while first: someone stunned could do nothing about it.
    if (!foe.human && this.tame === 0 && !filled && this.rng() < this.skill.answers) this.windUp(o, this.skill.quick);
  }

  /** Side `i` slides back, but stays on what is sure to be left of the deck. */
  private shove(i: Side, far: number): void {
    const room = reachAt(this.clock + SHRINK.warn) - CHARGE.safe - this.out(i);
    this.mid += (i === 0 ? 1 : -1) * Math.max(0, Math.min(far, room));
  }

  /** Whether the guard of side `i` that stopped a swing at `at` was not there yet a moment before. */
  private timely(i: Side, at: number, stops: (guard: number | null) => boolean): boolean {
    const f = this.two[i];
    if (!f.human) return false;
    const then = <T extends { at: number }>(log: readonly T[]): T | undefined => log.findLast((h) => h.at <= at - TIMELY.within + 1e-9);
    // Before the first key nothing was held; what a phone did before its first news nobody knows.
    return !stops((f.hand ? then(f.held) ?? f.held[0]! : then(f.keys))?.guard ?? null);
  }

  private clash(at: number): void {
    this.met = at;
    for (const f of this.two) {
      f.strikes = [];
      f.cut = null;
      if (!f.human) f.plan = { ...f.plan, is: 'after', t: 0, for: AFTER_HIT };
    }
    this.buzz(0, 'block', 'weak');
    this.buzz(1, 'block', 'weak');
    this.fx('clash');
    this.slowDown(SLOW.block);
    this.say('CLASH!');
  }

  /** Two people: a swing is settled once it is known whether the other one swung at the same time, and how they held their sword. */
  private settle(): void {
    const [a, b] = this.two;
    const [s, r] = [a.strikes[0], b.strikes[0]];
    const known = (q: Strike | undefined, foe: Fighter): boolean => {
      const until = q ? q.at + CLASH : Infinity;
      return this.real >= until - 1e-9 && this.heard(foe, until);
    };
    if (!known(s, b) && !known(r, a)) return;
    if (s) s.guard = this.guardAgainst(0, s);
    if (r) r.guard = this.guardAgainst(1, r);
    if (!s || !r || Math.abs(s.at - r.at) >= CLASH) {
      const i = !r || (s && s.at < r.at) ? 0 : 1;
      return this.land(i, this.two[i].strikes.shift()!);
    }
    a.strikes.shift();
    b.strikes.shift();
    if (s.stab !== r.stab) return s.stab ? this.land(0, { ...s, guard: null }) : this.land(1, { ...r, guard: null });
    if (s.stab || clashes(s.line, facing(r.line))) {
      this.fact(0, s, 'clash');
      this.fact(1, r, 'clash');
      return this.clash(Math.max(s.at, r.at));
    }
    this.hit(0, s, 1, 'HIT!');
    this.hit(1, r, 1, 'HIT!');
    this.say('BOTH HIT!');
  }

  /** The guard that a swing of side `i` at another person meets: as it was then, or as whoever swung saw it then. In doubt the better one. */
  private guardAgainst(i: Side, { at, stab, line, guard }: Strike): number | null {
    const [o, { delay }] = [other(i), this.two[i]];
    const { hand } = this.two[o];
    const then = hand ? this.heldAt(o, at).guard : guard;
    const seen = delay === 0 ? then : hand ? this.heldAt(o, at - delay).guard : this.moment(at - delay).guard[o]!;
    const worth = (g: number | null): number => (g === null ? 0 : stab ? 1 : ['hit', 'glance', 'blocked'].indexOf(judge(line, facing(g))));
    return worth(seen) > worth(then) ? seen : then;
  }

  /** Whether all is known of someone up to `at`, or it is no use to wait any longer. */
  private heard(f: Fighter, at: number): boolean {
    return !f.hand || f.held.at(-1)!.at >= at || this.real >= at + f.wait;
  }

  /** How a phone held the sword at `at`; `state`: the moment of the match that this was meant for. */
  private heldAt(i: Side, at: number, state = at): Held {
    const { held } = this.two[i];
    const was = held.findLast((h) => h.at <= at + 1e-9) ?? held[0]!;
    return this.moment(state).numb[i] ? { ...was, guard: null, sweep: null } : was;
  }

  /** The computer's cut meets the sword as it was held when it landed. */
  private lands(i: Side): void {
    const [me, o] = [this.two[i], other(i)];
    const foe = this.two[o];
    const { at, way } = me.cut!;
    const seen = at + foe.delay; // when they saw it land
    if (foe.human && !(this.real >= seen - 1e-9 && this.heard(foe, seen))) return;
    me.cut = null;
    me.settled = at;
    const [line, then] = [lineOf(way.x, way.y), this.moment(foe.hand ? at : this.real)];
    let [guard, parry] = [foe.hand ? null : this.guard(foe), null as number | null];
    if (foe.hand) {
      const now = this.heldAt(o, seen, at);
      guard = now.guard;
      if (foe.held.some((h) => h.rests !== null && h.at <= seen && h.at >= seen - 0.5 && h.at - h.rests >= RESTED)) parry = now.sweep;
      const across = (g: number | null): number => (g === null ? -1 : cross(line, facing(g)));
      if (this.helped === o && !then.numb[o]) for (const h of foe.held) if (h.at >= seen - GRACE && h.at <= seen && across(h.guard) > across(guard)) guard = h.guard;
    }
    const s: Strike = { stab: false, way, line, strength: this.skill.strength, guard, stunned: then.stunned[o]!, comes: null, at, late: Math.max(0, this.real - seen), power: this.skill.heavy ?? 1, wild: false };
    this.last = s;
    if (s.stunned) return this.hit(i, s, COUNTER, 'COUNTER!');
    const came = judgeCut(line, guard === null ? null : facing(guard));
    if (came === 'blocked') return this.block(i, s, this.timely(o, seen, (g) => judgeCut(line, g === null ? null : facing(g)) === 'blocked'));
    if (parry !== null && cross(line, facing(parry)) >= HAND.sweeps) {
      this.fact(i, s, 'clash');
      return this.clash(at);
    }
    this.hit(i, s, came === 'glance' ? GLANCE : 1, came === 'glance' ? 'GLANCED' : 'HIT!');
  }

  // --- the computer -----------------------------------------------------------

  /** `more`: how many cuts follow this one at once. */
  private windUp(i: Side, warning = this.skill.warn, more: number | null = null): void {
    const seen = this.guard(this.two[other(i)]);
    // Only a cut with a whole warning has the time to turn into another one.
    const turns = warning === this.skill.warn && this.rng() < this.skill.feints ? TURNS * warning : null;
    this.two[i].plan = { ...this.two[i].plan, is: 'windUp', t: 0, for: warning, way: nextCut(seen, this.skill, this.rng), open: more ? TIMES.landed : TIMES.after, left: null, turns, again: false, more };
  }

  private think(i: Side): void {
    const [me, foe] = [this.two[i], this.two[other(i)]];
    if (me.stun > 0) {
      me.plan = { ...me.plan, is: 'after', t: 0, for: TIMES.dazed, again: false, more: null };
      return;
    }
    const { plan } = me;
    const was = plan.t;
    plan.t += STEP;
    if (plan.is === 'cut' && was < TIMES.cut / 2 && plan.t >= TIMES.cut / 2) {
      me.cut = { at: this.real, way: plan.way };
      return;
    }
    if (plan.is === 'windUp' && plan.turns !== null && plan.t >= plan.turns) {
      plan.way = turnedCut(plan.way, this.guard(foe), this.rng);
      plan.for = plan.t + this.skill.quick;
      plan.turns = null;
      this.fx('feint');
    }
    const free = this.tame === 0;
    const rushed = free && foe.swung.filter((ago) => ago < RUSH.within).length >= RUSH.swings;
    const waving = free && foe.tired >= WAVING;
    const stabber = foe.stabs.filter(Boolean).length >= STABBER.stabs;
    const attacks = this.skill.attacks * (stabber ? STABBER.times : me.charge >= CHARGE.blocks ? EAGER : 1);
    if (plan.t < (plan.is === 'guard' && rushed ? LEAST_GUARD : plan.for)) return;
    if (waving && (plan.is === 'guard' || plan.is === 'after')) this.windUp(i, TIRED.warn);
    else if (plan.is === 'after' && plan.again) this.windUp(i, this.skill.quick);
    else if (plan.is === 'after' && plan.more) this.windUp(i, this.skill.quick, plan.more - 1);
    else if (plan.is === 'guard' && free && (this.rng() < attacks || rushed)) this.windUp(i, rushed ? this.skill.quick : undefined, this.skill.series ? this.skill.series - 1 : null);
    else if (plan.is === 'windUp') {
      me.plan = { ...plan, is: 'cut', t: 0, for: TIMES.cut };
      this.fx('whoosh', { fast: 0.7, team: i });
    } else if (plan.is === 'cut') {
      me.plan = { ...plan, is: 'after', t: 0, for: plan.open };
      if (plan.more !== 0 || !this.skill.breath) return;
      me.stun = this.skill.breath;
      this.say('OUT OF BREATH!', other(i));
    }
    else {
      const [least, most] = this.skill.holds;
      const sec = plan.left === null ? (least + this.rng() * (most - least)) * Math.max(CAREFUL.least, CAREFUL.each ** me.taken) : Math.max(LEAST_GUARD, plan.left);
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
      this.realSteps++;
      let waits = false;
      if (this.slow.left > 0) {
        this.slow.left--;
        waits = ++this.slow.skipped < this.slow.rate;
      }
      if (!waits) {
        this.slow.skipped = 0;
        this.substep();
      }
      this.moments.push(this.present());
      if (this.moments.length > LATE.kept / STEP) this.moments.shift();
    }
    const out = this.events;
    this.events = [];
    return out;
  }

  private over(): boolean { return this.phase === 'over'; }

  private substep(): void {
    this.steps++;
    if (this.phase === 'salute') {
      const waits = this.two.some((f) => f.human && f.hand?.blade.aimed === false);
      if (this.meets && this.t >= MEET.from + MEET.hops && this.t - STEP < MEET.from + MEET.hops) this.fx('land');
      if (this.t < Math.max(waits ? TIMES.saluteMost : TIMES.salute, this.meets ? MEET.sec : 0)) return;
      this.go('fight');
      this.began = this.real;
      this.say(this.tame > 0 && this.helped !== null ? 'SWING ALONG THE GREEN LINE' : 'FIGHT!');
      return;
    }
    this.clockSteps++;
    if (this.phase === 'fall') return this.falling();
    for (const f of this.two) {
      f.stun = Math.max(0, f.stun - STEP);
      f.hurt = Math.max(0, f.hurt - STEP);
      f.rest = Math.max(0, f.rest - STEP);
      f.swung = f.swung.map((ago) => ago + STEP).filter((ago) => ago < RUSH.within);
      f.tired = Math.max(0, f.tired - STEP / TIRED.rest);
      if (f.act && (f.act.t += STEP) >= (f.act.stab ? TIMES.stab : TIMES.swing)) f.act = null;
    }
    this.settle();
    for (const i of [0, 1] as const) {
      if (!this.two[i].human) this.think(i);
      if (this.two[i].cut !== null) this.lands(i);
    }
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
        // Their right is the left of whoever hit them.
        const { out, up, hard, way, full: more } = FLIGHT;
        if (!f.pushed) f.fall = { from: this.out(i), out: 0.9, up: 0.6, aside: 0, flip: false };
        else {
          const { from, strength, way: cut, full } = f.pushed;
          f.fall = {
            from, out: out + hard.out * strength + (full ? more.out : 0), up: up + hard.up * strength + way.up * cut.y + (full ? more.up : 0),
            aside: -way.aside * cut.x * (0.4 + 0.6 * strength), flip: full,
          };
        }
        if (!f.pushed) this.blows[i] = null;
        this.loser = i;
        this.won[other(i)]++;
        for (const q of this.two) Object.assign(q, { stun: 0, act: null, strikes: [], cut: null });
        // The winner stops where the deck is sure to stay.
        const [to, safe] = [i === 0 ? -DECK.gap : DECK.gap, DECK.reach.at(-1)! - 0.3];
        this.mid = clamp(this.mid + to, -safe, safe) - to;
        this.go('fall');
        this.slowDown(SLOW.fall);
      }
    }
    for (const f of this.two) f.pushed = null;
  }

  /** Whether this fall ends the match, with someone there to see how again. */
  private get shows(): boolean {
    return this.phase === 'fall' && this.decided && this.two.some((f) => f.human);
  }

  /** Whether whoever has just fallen is beaten, and the match with it. */
  private get beaten(): boolean {
    const winner = other(this.loser!);
    return this.won[winner] >= this.need[winner];
  }
  private get decided(): boolean { return this.beaten && (this.no === null || this.loser === 0 || this.no === RIVALS.length - 1); }

  /** How far through the replay it is at `t` of the fall, or null when that is not shown. */
  private replay(t: number): number | null {
    return this.shows && t >= REPLAY.at - 1e-9 ? Math.min(1, (t - REPLAY.at) / REPLAY.sec) : null;
  }

  private splash(wet: number): GameEvent {
    return { type: 'fx', name: 'splash', pos: { ...this.where(this.loser!, wet), y: WATER }, data: { full: this.two[this.loser!].fall!.flip } };
  }

  private falling(): void {
    const { fall } = this.two[this.loser!];
    const wet = splashAt(fall!);
    const replay = this.replay(this.t);
    if (replay !== null) {
      const [now, was] = [replayAt(replay), replayAt(this.replay(this.t - STEP) ?? 0)];
      if (now >= 0 && was < 0 && this.blows[this.loser!]) this.events.push(this.blows[this.loser!]!);
      if (now >= wet && was < wet) this.events.push(this.splash(wet));
    }
    if (this.t >= wet && this.t - STEP < wet) {
      this.events.push(this.splash(wet));
      this.buzz(this.loser!, 'splash', 'perfect');
      this.splashed();
      this.events.push({ type: 'point', team: other(this.loser!) });
    }
    if (this.t < (this.shows ? REPLAY.at + REPLAY.sec : TIMES.fall)) return;
    if (this.decided) {
      this.go('over');
      this.events.push({ type: 'match', team: other(this.loser!) });
      return;
    }
    const next = this.no !== null && this.loser === 1 && this.beaten ? this.no + 1 : null;
    const [again, serious] = [this.loser === 0, this.loser === 1];
    for (const f of this.two) Object.assign(f, fresh(this.anyLine()));
    this.loser = null;
    this.mid = 0;
    this.round++;
    this.clockSteps = 0;
    this.go('salute');
    this.meets = false;
    if (this.no === null) return this.say(`ROUND ${this.round}`);
    if (next !== null) return this.meet(next);
    if (again) return this.say('ONCE MORE!');
    const { then } = RIVALS[this.no]!;
    this.skill = rivalSkill(this.no, this.won[0], this.level);
    if (serious && then) this.say(then.text, undefined, undefined, this.blind ? { note: then.note } : {});
  }

  private splashed(): void {
    const up = other(this.loser!);
    if (this.no === null) return this.say('SPLASH!', up);
    const left = this.need[up] - this.won[up];
    if (up === 0) return left > 0 ? this.say('SPLASH!', up) : this.say(`${RIVALS[this.no]!.name.toUpperCase()} IS BEATEN!`, up, undefined, { big: true });
    this.say('SPLASH!', up, undefined, { note: left === 0 ? 'No hearts left' : left === 1 ? '1 heart left' : `${left} hearts left` });
  }

  /** The champion gives no lines once it is serious, but on Easy. */
  private get blind(): boolean { return this.no !== null && this.level !== 'easy' && this.won[0] > 0 && RIVALS[this.no]!.then !== undefined; }

  // --- the picture ------------------------------------------------------------

  private where(i: Side, t: number): Vec3 {
    const { fall } = this.two[i];
    const way = i === 0 ? 1 : -1;
    if (!fall) {
      if (i === 0 || !this.meets || this.phase !== 'salute') return v3(0, 0, way * this.out(i));
      const k = clamp((t - MEET.from) / MEET.hops, 0, 1);
      const from = DECK.reach[0] - 0.25;
      return v3(0, MEET.high * Math.abs(Math.sin(2 * Math.PI * k)), way * (from + (this.out(i) - from) * k));
    }
    const wet = splashAt(fall);
    const y = t < wet ? fall.up * t - (GRAVITY / 2) * t * t : WATER - DEEP + Math.exp(-3 * (t - wet)) * (DEEP * Math.cos(4 * (t - wet)) - 0.7 * Math.sin(4 * (t - wet)));
    return v3(way * fall.aside * Math.min(t, wet), y, way * (fall.from + fall.out * Math.min(t, wet)));
  }

  private fighter(i: Side, t: number): FighterView {
    const f = this.two[i];
    const quick = f.human && f.hand ? clamp((f.hand.blade.speed - 150) / 350, 0, 1) : null;
    const cut = f.act && !f.act.stab ? Math.min(1, 0.35 + f.act.t / TIMES.cut) : !f.human && f.plan.is === 'cut' && f.stun === 0 ? Math.min(1, f.plan.t / TIMES.cut) : null;
    return {
      slot: f.slot, human: f.human, pos: this.where(i, t), way: this.wayOf(f, cut), guard: this.guard(f),
      live: quick !== null, aimed: quick === null || f.hand!.blade.aimed,
      fast: quick ?? (cut !== null && cut < 1 ? 1 : 0), stab: f.act?.stab === true, stun: f.stun, hurt: f.hurt, charge: f.charge, fallen: f.fall !== null,
      thrown: f.fall && { aside: f.fall.aside / FLIGHT.way.aside, flip: f.fall.flip, sec: splashAt(f.fall) },
    };
  }

  /** Where a phone's sword is drawn: news that comes late must not make it stand still and then jump. The rules never look at this. */
  private drawn({ at, blade, off, since }: NonNullable<Fighter['hand']>): Vec3 {
    const late = Math.max(0, this.now - at);
    const more = Math.max(0, late - GLIDE.on);
    const on = Math.min(late, GLIDE.on) + GLIDE.slows * (1 - Math.exp(-more / GLIDE.slows));
    return onTurning(onTurning(blade.way, blade.spin, on), off, Math.exp((since - this.now) / GLIDE.back));
  }

  private wayOf(f: Fighter, cut: number | null): Vec3 {
    if (f.human && f.hand) return this.drawn(f.hand);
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
    if (side === null || this.phase !== 'fight' || !this.two[side].human || this.blind) return null;
    const foe = this.two[other(side)];
    const guard = this.guard(foe);
    const comes = this.comesIn(foe);
    return {
      side, open: guard === null || this.two[side].stun > 0 ? null : facing(guard),
      cover: comes === null ? null : coverFor(foe.plan.way), t: comes === null ? 0 : clamp(1 - comes / (this.skill.warn + TIMES.cut / 2), 0, 1),
      now: comes !== null && comes <= TIMELY.shown,
    };
  }

  private get ladder(): SwordView['ladder'] {
    if (this.no === null) return null;
    const { name, says, color } = RIVALS[this.no]!;
    return { no: this.no + 1, of: RIVALS.length, name, says, color, meets: this.meets };
  }

  get view(): GameView {
    const part = this.over() ? 0 : this.slow.left > 0 ? (this.slow.skipped * STEP + this.acc) / this.slow.rate : Math.min(this.acc, STEP);
    const t = this.t + part;
    const since = this.over() ? TIMES.fall + t : t; // the one in the water stays there
    const fighters = [this.fighter(0, since), this.fighter(1, since)] as const;
    const winner = this.over() ? other(this.loser!) : null;
    const { no } = this;
    const [score, result] = no === null ? [this.won.join(' \u2013 '), this.won.join(' \u2013 ')]
      : [`${no + 1} of ${RIVALS.length}  ${'\u2665'.repeat(HEARTS - this.won[1])}`, `${no + Number(winner === 0)} of ${RIVALS.length} beaten`];
    const scene: SwordView = {
      phase: this.phase, t, clock: this.clock + (this.phase === 'fight' || this.phase === 'fall' ? part : 0),
      round: this.round, won: [...this.won], need: [...this.need], ladder: this.ladder, fighters, help: this.help(), replay: this.replay(t),
    };
    return {
      phase: this.phase,
      serveWaitSlot: null,
      atServeBoundary: this.phase === 'salute',
      unaimed: this.phase === 'salute' ? fighters.filter((f) => !f.aimed).map((f) => f.slot) : [],
      paused: this.paused,
      players: fighters.map((f, i) => ({ slot: f.slot, team: i as Side, pos: f.pos, swinging: 0, owner: false })),
      scoreLabel: score,
      hudScore: { games: null, points: [String(this.won[0]), String(this.won[1])], serving: 0 },
      resultLabel: result,
      winner,
      ...(no === null ? {} : {
        progress: { done: no + Number(winner === 0), of: RIVALS.length },
        ...(winner === null ? {} : { title: winner === 0 ? 'You are the champion!' : `${RIVALS[no]!.name} wins!` }),
      }),
      ball: null,
      contact: null,
      landing: null,
      threat: null,
      scene,
    };
  }
}

/** `line`: of a first guard that nobody can know. */
const guarding = (line: number): Plan => ({ is: 'guard', t: 0, for: FIRST, line, way: { x: 0, y: -1 }, open: TIMES.after, left: null, turns: null, again: false, more: null });
/** Someone at the start of a round. */
const fresh = (line: number): Omit<Fighter, 'slot' | 'human' | 'delay' | 'wait' | 'hold' | 'hand' | 'held' | 'habit' | 'stabs' | 'keys'> => ({ stun: 0, hurt: 0, act: null, rest: 0, swung: [], tired: 0, charge: 0, taken: 0, strikes: [], reels: -Infinity, cut: null, settled: -Infinity, plan: guarding(line), pushed: null, fall: null });

const unit = ({ x, y }: Way): Way => {
  const l = Math.hypot(x, y);
  return l > 1e-6 && Number.isFinite(l) ? { x: x / l, y: y / l } : { x: 0, y: -1 };
};
/** When someone who falls gets to the water, s. */
const splashAt = ({ up }: { up: number }): number => (up + Math.sqrt(up * up - 2 * GRAVITY * WATER)) / GRAVITY;
/** Where the sword points `sec` later if it goes on turning as it did. */
function onTurning(way: Vec3, spin: Vec3, sec: number): Vec3 {
  const [turn, long] = [len(spin) * sec, len(way) || 1];
  const v = scale(way, 1 / long);
  if (turn < 1e-6) return v;
  const k = scale(spin, 1 / len(spin));
  const along = (k.x * v.x + k.y * v.y + k.z * v.z) * (1 - Math.cos(turn));
  const side = v3(k.y * v.z - k.z * v.y, k.z * v.x - k.x * v.z, k.x * v.y - k.y * v.x);
  return add(add(scale(v, Math.cos(turn)), scale(side, Math.sin(turn))), scale(k, along));
}
/** The turn that brings the unit vector `a` to `b`, as an axis as long as its angle. */
function turnTo(a: Vec3, b: Vec3): Vec3 {
  const axis = v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  const long = len(axis);
  return long < 1e-6 ? v3(0, 0, 0) : scale(axis, Math.atan2(long, a.x * b.x + a.y * b.y + a.z * b.z) / long);
}
