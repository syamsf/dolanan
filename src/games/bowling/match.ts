import type { BallKind } from '../../shared/protocol.ts';
import { slotsOf, type GameConfig, type GameEvent, type GameMatch, type GameView, type PlayerInput, type ThrowFacts } from '../../core/game.ts';
import type { Reach } from '../../core/reach.ts';
import { createRng, gaussian, type Rng } from '../../core/rng.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { Bags, rivalsOf, toldOf, type Used } from '../../core/bags.ts';
import { aimAt, BOWL_AI, type Skill } from './ai.ts';
import { armTime, ballFrom, Headings } from './arm.ts';
import { LANE, Lane, LIMITS, SPOTS, STEP, type Body, type Goo, type Spell, type Throw } from './lane.ts';
import { against, asBlocks, boxAt, boxThrow, filledBy, ITEMS, spellOf, throughBox, troubleOf, type Box } from './items.ts';
import { COURSES, courseNo, type Block } from './course.ts';
import { isSplit } from './split.ts';
import { noteOn, noteOnBlock } from './notes.ts';
import { frameDone, frames, marks, totalOf, type Frame } from './scoring.ts';

/** Aiming, the run-up, the ball on its way, the count on show until the next ball, and the end. */
export type Phase = 'aim' | 'run' | 'roll' | 'show' | 'over';

/** What a throw came to. `speed`: of the ball as it was thrown, m/s. */
export interface Result { felled: number; left: number; call: string; /** what to do better, for a player */ note: string | null; clear: boolean; /** all ten with one ball */ strike: boolean; /** strikes in a row, this one too */ streak: number; speed: number }

export interface BowlingView {
  phase: Phase;
  /** How long the phase has lasted, s. */
  t: number;
  /** Whose turn it is, and everyone in order of play. */
  slot: number;
  slots: readonly number[];
  /** From 0. */
  frame: number;
  ball: number;
  frameCount: number;
  aim: { x: number; angle: number };
  /** How far into the throw the bowler is, s, up to TIMES.run[0], when the ball goes; null when standing. */
  throwing: number | null;
  rolling: Body | null;
  /** The ten pins; null for one that is not on the lane this time. */
  pins: readonly (Body | null)[];
  standing: readonly boolean[];
  sheets: ReadonlyMap<number, readonly Frame[]>;
  result: Result | null;
  /** A computer player's turn, played faster. */
  quick: boolean;
  /** The ball has got to the pins. */
  hit: boolean;
  /** One of the last pins, from 0, that is about to fall while everything waits for it. */
  tense: number | null;
  /** How far the hit has been shown again, 0 to 1; null when it is not. The show stands still meanwhile. */
  replay: number | null;
  /** On a lane with obstacles: which arrangement (COURSES), and how long it has been moving, s. */
  course: { no: number; t: number } | null;
  /** In a match with items. */
  items?: ItemsView;
  /** Who won, once it is over. */
  winners: readonly number[] | null;
}

/** What is on the lane in a match with items. `box`: until it is taken. `beside`: the balls that roll with the first. `fire`: how hard they burst; `burst`: one has. `golden`: the ball, in the hand and rolling; `tilt`: where it is steered. `wind`: m/s², + = to the right. */
export interface ItemsView { box: Box | null; beside: readonly Body[]; fire: 0 | 1 | 2; burst: boolean; golden: boolean; tilt: number; wind: number; goo: readonly Goo[]; stuck: boolean }

/** How long things take, s: for a player, and for the computer. */
export const TIMES = { run: [1.12, 0.8], show: [2.9, 1.7] } as const;
/** The bar has swept the lane, and the next pins come down, after this part of the show. */
export const SWEPT = 0.6;
/** The computer throws this long after its turn began; a skip counts only once it has been seen to be its turn. */
const COMPUTER = { thinks: 0.9, skipFrom: 0.5 } as const;
/** As the ball hits the pins everything on the lane slows down for a moment. */
export const IMPACT = { speed: 0.45, sec: 0.55 } as const;
/** ... and again when one of the last `most` pins is about to fall, not sooner than `after` on the lane, for at most `sec`, s. It is one throw in five. */
export const TENSE = { speed: 0.35, sec: 1.8, after: 0.45, most: 2 } as const;
/** A player's strike, or a split they cleared, is shown again: from so far into the show, for so long, s. A key ends it, but not one from before. */
export const REPLAY = { at: 0.75, sec: 2.1, skipFrom: 0.3 } as const;
/** How fast a player steps aside, m/s, and turns, rad/s. */
const AIMING = { move: 0.6, turn: 0.09, /** the turn starts at this part of that for so long, s: a tap is a small step, 0.4 degrees and not 1.2 */ gently: 0.3, gentle: 0.3 } as const;
/**
 * The bowler follows the player's arm at most `rate` times as fast as a throw goes by itself, and once it is let go they finish it
 * in `finish` s. The arm is told now and then, over Wi-Fi in bursts: `pull`, 1/s, is how hard they are drawn to it. Harder follows
 * sooner, but stops and starts with each message.
 */
const FOLLOW = { rate: 2.6, finish: 0.35, pull: 20 } as const;
/** Nobody throws the same ball twice: one standard deviation in direction, rad, and in speed, m/s. Less than 2 cm at the pins: aim must count. */
export const HAND = { angle: 0.001, speed: 0.15 } as const;
/** How long a player's steps are remembered, s: longer than anyone at another screen can be behind. */
const STEPS_KEPT = 0.8;
/** Nobody lets go of a button because of what they see sooner than this, s. */
const TAP = 0.2;
const FULL: readonly boolean[] = SPOTS.map(() => true);
const UPRIGHT: readonly Body[] = SPOTS.map(({ x, z }) => ({ pos: v3(x, 0, z), turn: [0, 0, 0, 1] }));

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0));
const ROLL = { ball: null, pins: [] } as const;

/** Where a body is `k` of the way from one step to the next. */
export function between(a: Body | null | undefined, b: Body | null, k: number): Body | null {
  if (!a || !b) return b;
  const mix = (p: number, q: number): number => p + (q - p) * k;
  // The same turn can be written with either sign: take the one that is near.
  const sign = a.turn.reduce((sum, v, i) => sum + v * b.turn[i]!, 0) < 0 ? -1 : 1;
  const [x, y, z, w] = a.turn.map((v, i) => mix(v * sign, b.turn[i]!)) as [number, number, number, number];
  const long = Math.hypot(x, y, z, w);
  return { pos: v3(mix(a.pos.x, b.pos.x), mix(a.pos.y, b.pos.y), mix(a.pos.z, b.pos.z)), turn: [x / long, y / long, z / long, w / long] };
}
const mm = (n: number): number => Math.round(n * 1000) / 1000;
const coarse = (b: Body | null): Body | null => b && { pos: v3(mm(b.pos.x), mm(b.pos.y), mm(b.pos.z)), turn: b.turn.map(mm) as unknown as Body['turn'] };
const stand = (up: readonly boolean[]): (Body | null)[] => UPRIGHT.map((b, i) => (up[i] ? b : null));

/** `length`: the number of frames. Everyone plays for themselves. */
export class BowlingMatch implements GameMatch {
  private readonly cfg: GameConfig;
  private readonly rng: Rng;
  private readonly slots: readonly number[];
  private readonly ctrl: Record<number, 'human' | 'ai'>;
  private readonly rolls: Map<number, number[]>;
  private readonly aims: Map<number, { x: number; angle: number }>;
  private held = { move: 0, turn: 0 };
  private readonly reach = new Map<number, Reach>();
  /** Where the player stood at each step of late, the newest last. */
  private stood: { x: number; angle: number }[] = [];
  /** The step at which what is held changed last. */
  private since = { move: 0, turn: 0 };
  private readonly headings: ReadonlyMap<number, Headings>;
  /** Where the player's arm is, and how far into the throw the bowler has followed it, s; null when not throwing. */
  private arm: number | null = null;
  private windup: number | null = null;
  /** How fast that goes, as many times as fast as a throw by itself. */
  private pace = 0;
  /** The run-up: from how far into the throw, and how long it takes, s. */
  private run: { from: number; sec: number } = { from: 0, sec: TIMES.run[0] };
  private phase: Phase = 'aim';
  private steps = 0;
  /** Steps since this ball's turn began, whatever the phase. */
  private turnSteps = 0;
  /** Steps the blocks on the lane have moved in this turn: they go on with the lane, in slow motion too. */
  private blockSteps = 0;
  /** How many of them the computer lets pass before its ball goes. */
  private goesAt = 0;
  private acc = 0;
  private turn = 0;
  private frame = 0;
  private up: readonly boolean[] = FULL;
  /** The next ball is the first at these pins. All ten may also stand for a second one, after a gutter ball. */
  private fresh = true;
  /** The computer's throw, or the player's once they have thrown. */
  private planned: Throw | null = null;
  /** How far the player had turned, rad, and what their phone measured, for the record. */
  private from: { aimed: number; phone: ThrowFacts['phone'] } | null = null;
  private lane: Lane | null = null;
  /** Lane steps still to be made: a part of one, between two of them. */
  private laneSteps = 0;
  /** Everything on the lane one step ago, so that it can be drawn in between: frames and steps rarely coincide. */
  private before: { ball: Body | null; pins: readonly (Body | null)[]; beside?: readonly Body[] } = ROLL;
  private slowFor = 0;
  private fallen = new Set<number>();
  /** Where the ball got to the pins, m from the middle. */
  private met = 0;
  private struck = false;
  private tense: number | null = null;
  private tensedFor = 0;
  /** How long the hit has been shown again, s; null when it is not to be. */
  private replayed: number | null = null;
  private gutter = false;
  private quick = false;
  private skip = false;
  private result: Result | null = null;
  private paused = false;
  private disposed = false;
  /** In a match with items: what everyone holds, where the box stands in this frame and whether it is there for this ball, what a rival has sent for it, and what it was thrown with. */
  private readonly bags: Bags | null;
  private box: Box = { x: 0, z: 0 };
  private boxThere = false;
  private trouble: Pick<Spell, 'wind' | 'goo'> = {};
  private sent: ReturnType<typeof toldOf> = null;
  private used: Used | null = null;
  private spell: Spell = {};
  private tilt = 0;
  /** Where the computer steers its golden ball. */
  private wanted = 0;
  /** Said by what a player did, until the next step. */
  private readonly told: GameEvent[] = [];

  constructor(cfg: GameConfig) {
    this.cfg = cfg;
    this.rng = createRng(cfg.seed);
    this.slots = slotsOf(cfg);
    this.ctrl = Object.fromEntries(this.slots.map((s) => [s, cfg.controllers[s] ?? 'ai']));
    this.rolls = new Map(this.slots.map((s) => [s, []]));
    this.aims = new Map(this.slots.map((s) => [s, { x: 0, angle: 0 }]));
    this.headings = new Map(this.slots.map((s) => [s, new Headings()]));
    this.bags = cfg.items ? new Bags(this.slots, cfg.seed) : null;
    this.meet();
  }

  private get slot(): number { return this.slots[this.turn]!; }
  private get courseNo(): number { return courseNo(this.frame, this.cfg.length); }
  private get blocks(): readonly Block[] { return this.cfg.special ? COURSES[this.courseNo]! : []; }
  private sheet(slot = this.slot): Frame[] { return frames(this.rolls.get(slot)!, this.cfg.length); }

  input(slot: number, i: PlayerInput): void {
    if (this.paused || this.disposed) return;
    if (this.ctrl[slot] !== 'human') return;
    if (i.kind === 'use') return this.bags?.press(slot);
    if (i.kind === 'power') return this.raise(slot);
    if (this.used?.great && this.phase === 'run' && slot === this.slot && i.kind === 'aim') { // a key that goes down before the ball does
      this.tilt = i.move;
      return;
    }
    if (this.steering === slot && (i.kind === 'tilt' || i.kind === 'aim')) {
      this.tilt = clamp(i.kind === 'tilt' ? i.to : i.move, -1, 1);
      return;
    }
    if (this.replaying) {
      if ((i.kind === 'skip' || i.kind === 'throw' || i.kind === 'swing') && this.replayed! >= REPLAY.skipFrom) this.replayed = REPLAY.sec;
      return;
    }
    if (slot !== this.slot) {
      // A key to throw also skips, but one pressed as the turn changes was meant as a throw.
      const throwKey = (i.kind === 'throw' || i.kind === 'swing') && this.turnSteps * STEP >= COMPUTER.skipFrom;
      if ((i.kind === 'skip' || throwKey) && this.skippable) this.skip = true;
      return;
    }
    if (this.phase !== 'aim') return;
    if (i.kind === 'aim') this.steer(slot, i.move, i.turn, i.ageSec ?? 0);
    else if (i.kind === 'throw') this.throwBall(i.power, i.curve);
    else if (i.kind === 'swing') this.throwBall(i.power, 0);
    else if (i.kind === 'arm') this.arm = i.swing;
    else if (i.kind === 'release') {
      const { power, curve } = ballFrom(i);
      const from = this.windup ?? 0;
      this.throwBall(power, curve, this.headings.get(slot)!.off(i.dir), { from, sec: Math.min(FOLLOW.finish, TIMES.run[0] - from) });
      const { kind: _, ...phone } = i;
      this.from!.phone = phone;
    }
  }

  setReach(slot: number, r: Reach): void {
    this.reach.set(slot, r);
  }

  /**
   * A player at another screen who lets go of a button stops where they saw themselves then. They saw nothing of a
   * short tap before it was over: that one moves them for as long as they held it.
   */
  private steer(slot: number, move: number, turn: number, ageSec: number): void {
    const r = this.reach.get(slot);
    const late = r?.waits ? r.delay + Math.min(ageSec, r.transit) : 0;
    const aim = this.aims.get(slot)!;
    const then = (since: number): { x: number; angle: number } => {
      const held = (this.steps - since) * STEP;
      const ago = Math.round(Math.min(late, Math.max(0, held - TAP)) / STEP);
      return this.stood[Math.max(0, this.stood.length - 1 - ago)] ?? aim;
    };
    if (move !== this.held.move) {
      if (late > 0 && this.held.move !== 0) aim.x = then(this.since.move).x;
      this.since.move = this.steps;
    }
    if (turn !== this.held.turn) {
      if (late > 0 && this.held.turn !== 0) aim.angle = then(this.since.turn).angle;
      this.since.turn = this.steps;
    }
    this.held = { move, turn };
  }

  /** Who steers a golden ball with their hand now. */
  private get steering(): number | null {
    return this.used?.great && this.phase === 'roll' && this.lane?.hitAt === null && this.ctrl[this.slot] === 'human' ? this.slot : null;
  }

  /** With a full bar their next ball is golden: said while they aim, and by the computer. */
  private raise(slot: number): void {
    if (slot !== this.slot || this.phase !== 'aim' || !this.bags?.raise(slot)) return;
    this.told.push({ type: 'fx', name: 'raised', data: { slot } });
    if (this.ctrl[slot] === 'human') this.told.push({ type: 'buzz', slot, kind: 'full' });
  }

  /** Whether they have a turn after this one. */
  private hasTurn(slot: number): boolean {
    return this.frame < this.cfg.length - 1 || this.slots.indexOf(slot) > this.turn;
  }
  private get rivals(): number[] {
    return rivalsOf(this.slot, this.slots, (s) => this.total(s), (s) => this.hasTurn(s));
  }

  /** A ball's turn begins: the box, and what rivals have sent. */
  private meet(): void {
    if (!this.bags) return;
    const { bags, slot } = this;
    if (this.turn === 0 && this.sheet()[this.frame] === undefined) this.box = boxAt(bags.roll());
    this.boxThere = this.sheet()[this.frame] === undefined && bags.hasRoom(slot);
    const sent = bags.meet(slot);
    this.trouble = troubleOf(sent.map((c) => c.kind), [bags.roll(), bags.roll()]);
    this.sent = toldOf(slot, sent, Math.sign(this.trouble.wind ?? 0));
    if (this.sent) this.told.push({ type: 'fx', name: 'sent', data: this.sent });
  }

  /** The ball is about to go, with what was set. */
  private spend(): void {
    if (!this.bags) return;
    const { slot } = this;
    const used = this.used = this.bags.spend(slot, this.rivals);
    const p = this.planned!;
    this.tilt = this.held.move;
    this.spell = { ...this.trouble, ...(used?.great ? { burst: 1 as const } : spellOf(used?.items ?? [], p.x)) };
    if (!used) return;
    if (used.great) this.planned = { ...p, speed: ITEMS.great.speed, spin: 0 };
    this.told.push({ type: 'fx', name: 'used', data: { slot, ...used } });
  }

  private won(ev: GameEvent[], at: Vec3): void {
    const { slot } = this;
    const bags = this.bags!;
    this.boxThere = false;
    const first = Math.max(...this.slots.map((s) => this.total(s)));
    const item = bags.win(slot, { behind: first - this.total(slot) >= ITEMS.behind, last: this.rivals.length === 0 });
    if (item) ev.push({ type: 'fx', name: 'box', pos: at, data: { slot, item } });
    if (item && this.ctrl[slot] === 'human') ev.push({ type: 'buzz', slot, kind: 'item' });
    this.fill(ev, ITEMS.fill.box);
  }

  private fill(ev: GameEvent[], by: number): void {
    const { slot } = this;
    if (!this.bags!.fill(slot, by)) return;
    ev.push({ type: 'fx', name: 'full', data: { slot } });
    if (this.ctrl[slot] === 'human') ev.push({ type: 'buzz', slot, kind: 'full' });
  }

  private get replaying(): boolean {
    if (this.phase !== 'show' || this.replayed === null || this.replayed >= REPLAY.sec) return false;
    return this.replayed > 0 || this.steps * STEP >= REPLAY.at;
  }

  /** The computer's turn, its ball not yet counted. */
  private get skippable(): boolean {
    return this.ctrl[this.slot] === 'ai' && !this.skip && this.phase !== 'show' && this.phase !== 'over';
  }

  private throwBall(power: number, curve: number, off = 0, run = { from: 0, sec: TIMES.run[0] as number }): void {
    const { slowest, fastest, spin } = LIMITS;
    const { x, angle } = this.aims.get(this.slot)!;
    this.planned = {
      x,
      angle: angle + off + gaussian(this.rng) * HAND.angle,
      speed: clamp(slowest + clamp(power, 0, 1) * (fastest - slowest) + gaussian(this.rng) * HAND.speed, slowest, fastest),
      spin: clamp(curve, -1, 1) * spin,
    };
    this.from = { aimed: angle, phone: null };
    this.quick = false;
    this.run = run;
    this.spend();
    this.go('run');
  }

  private go(phase: Phase): void {
    this.phase = phase;
    this.steps = 0;
    this.held = { move: 0, turn: 0 };
    this.stood = [];
    this.since = { move: 0, turn: 0 };
    this.arm = null;
    this.windup = null;
    this.pace = 0;
  }

  setPaused(p: boolean): void {
    if (p === this.paused) return; // said every frame: only a change lets go of what is held
    this.paused = p;
    this.held = { move: 0, turn: 0 };
    this.tilt = 0;
    this.arm = null;
  }

  setController(slot: number, c: 'human' | 'ai'): void {
    if (!this.slots.includes(slot) || this.ctrl[slot] === c) return;
    this.ctrl[slot] = c;
    if (slot !== this.slot || this.phase !== 'aim') return;
    // The one who was to throw has changed: the new one starts afresh.
    this.planned = null;
    this.quick = false;
    this.skip = false;
    this.turnSteps = 0;
    this.go('aim');
  }

  step(dt: number): GameEvent[] {
    const ev: GameEvent[] = [];
    if (this.paused || this.disposed || this.phase === 'over') return ev;
    ev.push(...this.told.splice(0));
    const before = this.fallen.size;
    this.acc += dt;
    while (this.acc >= STEP - 1e-9 && !this.over()) {
      this.acc -= STEP;
      this.substep(ev);
    }
    // Together, so that a rack that bursts is one big sound and not ten.
    if (this.fallen.size > before) ev.unshift({ type: 'fx', name: 'pins', pos: UPRIGHT[0]!.pos, data: { n: this.fallen.size - before } });
    return ev;
  }

  private over(): boolean { return this.phase === 'over'; }

  private substep(ev: GameEvent[]): void {
    this.steps++;
    this.turnSteps++;
    const t = this.steps * STEP;
    const who = this.quick ? 1 : 0;
    if (!this.lane) this.blockSteps++;
    this.followArm();
    switch (this.phase) {
      case 'aim': {
        if (this.ctrl[this.slot] === 'ai') {
          this.planned ??= this.plan();
          this.quick = true;
          this.run = { from: 0, sec: TIMES.run[1] };
          if (this.skip || t >= COMPUTER.thinks) {
            this.spend();
            ev.push(...this.told.splice(0));
            this.go('run');
          }
          break;
        }
        const aim = this.aims.get(this.slot)!;
        aim.x = clamp(aim.x + this.held.move * AIMING.move * STEP, -LIMITS.x, LIMITS.x);
        const turning = AIMING.turn * ((this.steps - this.since.turn) * STEP <= AIMING.gentle ? AIMING.gently : 1);
        aim.angle = clamp(aim.angle + this.held.turn * turning * STEP, -LIMITS.angle, LIMITS.angle);
        this.stood.push({ ...aim });
        if (this.stood.length > STEPS_KEPT / STEP) this.stood.shift();
        break;
      }
      case 'run':
        if (!this.skip && t < this.run.sec) break;
        this.release(ev);
        break;
      case 'roll':
        this.roll(ev);
        break;
      case 'show':
        if (this.replaying) {
          this.replayed! += STEP;
          this.steps--;
          break;
        }
        if (this.lane && t < TIMES.show[who] * SWEPT) this.advance();
        else this.sweep();
        if (t >= TIMES.show[who]) this.next(ev);
        break;
      case 'over':
    }
  }

  private plan(): Throw {
    this.goesAt = this.blockSteps + Math.round((COMPUTER.thinks + TIMES.run[1]) / STEP);
    const skill = BOWL_AI[this.cfg.difficulty];
    if (this.bags) return this.planWithItems(this.bags, skill);
    return aimAt(this.up, skill, this.rng, this.cfg.special ? { blocks: this.blocks, from: this.goesAt * STEP } : undefined);
  }

  private planWithItems(bags: Bags, skill: Skill): Throw {
    const { slot, rng } = this;
    const { wants, sees, steers } = ITEMS.computer[this.cfg.difficulty];
    // All of them for a full rack, where they are worth the most.
    if (this.fresh && bags.isFull(slot)) this.raise(slot);
    const held = bags.holds(slot).length;
    if (this.fresh && held > 0 && !bags.isSet(slot) && (held > 1 || rng() < 0.5)) bags.press(slot);
    if (bags.isGreat(slot)) this.wanted = (rng() < 0.5 ? -1 : 1) * 0.07 + gaussian(rng) * steers;
    const { wind = 0, goo = [] } = this.trouble;
    const [feels, spots] = [rng() < sees, rng() < sees];
    if (this.boxThere && !wind && goo.length === 0 && !bags.isGreat(slot) && rng() < wants) return boxThrow(this.box, skill, rng);
    const t = aimAt(this.up, skill, rng, goo.length > 0 && spots ? { blocks: asBlocks(goo), from: 0 } : undefined);
    return wind && feels ? against(t, wind) : t;
  }

  private followArm(): void {
    if (this.arm === null && this.windup === null) return;
    const to = this.arm === null ? 0 : armTime(this.arm);
    const at = this.windup ?? 0;
    const { rate, pull } = FOLLOW;
    this.pace = clamp(this.pace + (pull * (to - at) - 2 * this.pace) * pull * STEP, -rate, rate);
    this.windup = Math.max(0, at + this.pace * STEP);
    if (this.arm !== null || this.windup > 0.01) return;
    this.windup = null;
    this.pace = 0;
  }

  private release(ev: GameEvent[]): void {
    if (this.quick) this.blockSteps = this.goesAt; // skipped or not, it goes when it was meant to
    this.lane = new Lane(this.up, this.blocks, this.blockSteps, this.spell);
    this.lane.bowl(this.planned!);
    this.before = ROLL;
    this.laneSteps = 0;
    this.slowFor = 0;
    this.gutter = false;
    this.struck = false;
    this.tense = null;
    this.tensedFor = 0;
    this.replayed = null;
    this.go('roll');
    ev.push({ type: 'fx', name: 'release', pos: this.lane.ball!.pos });
  }

  /** Lane steps to a step of the match. */
  private rate(): number {
    if (this.used?.great && this.phase === 'roll' && this.lane!.hitAt === null) return ITEMS.great.slow;
    const hit = this.phase === 'roll' && this.lane!.hitAt !== null && !this.gutter;
    if (hit && this.slowFor < IMPACT.sec) return IMPACT.speed;
    return hit && this.tense !== null ? TENSE.speed : 1;
  }

  private roll(ev: GameEvent[]): void {
    const lane = this.lane!;
    if (this.skip) {
      while (!lane.settled) this.stepLane(ev);
    } else {
      this.laneSteps += this.rate();
      if (this.rate() < 1 && lane.hitAt !== null) {
        if (this.slowFor < IMPACT.sec) this.slowFor += STEP;
        else this.tensedFor += STEP;
      }
      while (this.laneSteps >= 1 && !lane.settled) {
        this.laneSteps--;
        this.stepLane(ev);
      }
    }
    if (lane.settled) this.count(ev);
  }

  private advance(): void {
    const lane = this.lane!;
    this.before = { ball: lane.ball, pins: SPOTS.map((_, i) => lane.pin(i)), ...(this.bags ? { beside: lane.beside } : {}) };
    if (this.used?.great) lane.steer(this.ctrl[this.slot] === 'human' && !this.quick ? this.tilt : (this.wanted - lane.ball!.pos.x) * 5);
    lane.step();
    this.blockSteps++;
  }

  private stepLane(ev: GameEvent[]): void {
    const { bumps, burst, stuck } = this.lane!;
    this.advance();
    const lane = this.lane!;
    if (this.boxThere) {
      const [from, to] = [[this.before.ball!, ...this.before.beside!], [lane.ball!, ...lane.beside]];
      if (to.some((b, i) => b.pos.y > LANE.ball / 2 && throughBox(from[i]!.pos, b.pos, this.box))) this.won(ev, v3(this.box.x, 0.35, this.box.z));
    }
    if (lane.burst && !burst) ev.push({ type: 'fx', name: 'burst', pos: lane.ball!.pos });
    if (lane.stuck && !stuck) ev.push({ type: 'fx', name: 'stuck', pos: lane.ball!.pos });
    if (lane.bumps > bumps) {
      ev.push({ type: 'fx', name: 'bump', pos: lane.ball!.pos });
      if (bumps === 0) this.buzz(ev, 'pins');
    }
    const { x, y, z } = lane.ball!.pos;
    if (lane.hitAt === null) this.met = x;
    if (!this.gutter && y < LANE.ball / 2 && Math.abs(x) > LANE.half && z > -LANE.head) {
      this.gutter = true;
      ev.push({ type: 'fx', name: 'gutter', pos: lane.ball!.pos });
    }
    const none = this.fallen.size === 0;
    this.up.forEach((up, i) => { if (up && lane.down(i)) this.fallen.add(i); });
    if (none && this.fallen.size > 0) this.buzz(ev, 'pins');
    if (!this.struck && !this.gutter && lane.struck) {
      this.struck = true;
      ev.push({ type: 'fx', name: 'impact', pos: lane.ball!.pos, data: { hard: (this.planned!.speed - LIMITS.slowest) / (LIMITS.fastest - LIMITS.slowest) } });
    }
    const was = this.tense;
    this.tense = this.waitFor();
    if (was === null && this.tense !== null && this.tensedFor === 0) ev.push({ type: 'fx', name: 'tense' });
  }

  /** One of the last pins that is about to fall, if everything is to wait for it. */
  private waitFor(): number | null {
    const lane = this.lane!;
    if (this.quick || this.skip || lane.hitAt === null || lane.sinceHit < TENSE.after || this.tensedFor >= TENSE.sec) return null;
    const left = this.up.flatMap((up, i) => (up && !this.fallen.has(i) ? [i] : []));
    return left.length > TENSE.most ? null : left.find((i) => lane.tips(i)) ?? null;
  }

  private buzz(ev: GameEvent[], kind: BallKind): void {
    if (this.ctrl[this.slot] === 'human') ev.push({ type: 'buzz', slot: this.slot, kind });
  }

  private count(ev: GameEvent[]): void {
    const first = this.fresh;
    const stood = this.up;
    // What has fallen stays fallen, also if the heap shifts.
    this.up = this.up.map((up, i) => up && !this.fallen.has(i));
    const felled = this.fallen.size;
    const left = this.up.filter(Boolean).length;
    this.rolls.get(this.slot)!.push(felled);
    const split = isSplit(stood);
    const streak = first && left === 0 ? this.streak() : 0;
    const call = this.call(felled, left, streak, split);
    const { x, angle, speed, spin } = this.planned!;
    const { bumps } = this.lane!;
    const note = this.from && (bumps > 0 ? noteOnBlock({ felled, clear: left === 0, slides: this.blocks.some((b) => b.slide) }) : noteOn({ stood, left: this.up, fresh: first, met: this.met, curve: spin / LIMITS.spin }));
    this.result = { felled, left, call, note, clear: left === 0, strike: streak > 0, streak, speed };
    if (this.bags && (left === 0 || this.frameOver())) this.fill(ev, filledBy(left > 0 ? 'open' : first ? 'strike' : 'spare', this.cfg.length));
    this.tense = null;
    this.replayed = left === 0 && (first || split) && !this.quick ? 0 : null;
    this.skip = false;
    this.laneSteps = 0;
    this.go('show');
    // After a skip the ball may have gone, hit and been counted all at once: this one always comes last.
    ev.push({ type: 'fx', name: 'counted' }, { type: 'toast', text: call, ...(note ? { note } : {}), ...(left === 0 ? { big: true } : {}) }, {
      type: 'thrown',
      throw: {
        slot: this.slot, ai: this.from === null, frame: this.frame + 1, ball: this.sheet()[this.frame]!.balls.length, fresh: first,
        x, angle, aimed: this.from?.aimed ?? null, speed, curve: spin / LIMITS.spin, gutter: this.gutter && felled === 0,
        stood, left: this.up, phone: this.from?.phone ?? null,
      },
    });
    if (left > 0) return;
    ev.push({ type: 'fx', name: 'clear', data: { streak, split } });
    if (first) this.buzz(ev, 'strike');
  }

  /** How many strikes in a row the player has, with the one just written. */
  private streak(): number {
    const written = this.sheet().flatMap(marks);
    return written.length - 1 - written.findLastIndex((m) => m !== 'X');
  }

  /** `split`: the pins stood in one before the ball. */
  private call(felled: number, left: number, streak: number, split: boolean): string {
    if (left === 0) {
      if (streak === 0) return split ? 'SPLIT SPARE!' : 'SPARE!';
      return ['STRIKE!', 'DOUBLE!', 'TURKEY!'][streak - 1] ?? `${streak} IN A ROW!`;
    }
    if (felled === 0 && this.lane!.bumps > 0) return 'Blocked!';
    if (felled === 0) return this.gutter ? 'Gutter ball' : 'Miss';
    const pins = felled === 1 ? '1 pin' : `${felled} pins`;
    return !split && isSplit(this.up) ? `Split! ${pins}` : pins;
  }

  /** The lane is cleared, and the pins for the next ball are set up. */
  private sweep(): void {
    if (!this.lane) return;
    this.lane.free();
    this.lane = null;
    this.fallen = new Set();
    this.fresh = this.frameOver() || this.result!.clear;
    if (this.fresh) this.up = FULL;
  }

  private frameOver(): boolean {
    return frameDone(this.sheet()[this.frame]!, this.frame === this.cfg.length - 1);
  }

  private next(ev: GameEvent[]): void {
    if (this.frameOver()) {
      this.turn = (this.turn + 1) % this.slots.length;
      if (this.turn === 0) this.frame++;
      if (this.turn === 0 && this.frame === this.cfg.length - 1) ev.push({ type: 'fx', name: 'lastFrame' }, { type: 'toast', text: 'Last frame' });
    }
    this.planned = null;
    this.from = null;
    this.quick = false;
    this.turnSteps = 0;
    this.blockSteps = 0;
    if (this.frame < this.cfg.length) {
      this.result = null;
      if (this.fresh) this.aims.get(this.slot)!.angle = 0; // turned for the pins that were left, not for a full rack
      this.used = null;
      this.spell = {};
      this.tilt = 0;
      this.go('aim');
      this.meet();
      ev.push(...this.told.splice(0));
      return;
    }
    this.frame = this.cfg.length - 1;
    this.turn = this.slots.length - 1;
    this.go('over');
    ev.push({ type: 'match', team: teamOf(this.winners()[0]!) });
  }

  private winners(): number[] {
    const best = Math.max(...this.slots.map((s) => this.total(s)));
    return this.slots.filter((s) => this.total(s) === best);
  }

  private total(slot: number): number { return totalOf(this.rolls.get(slot)!, this.cfg.length); }

  dispose(): void {
    this.lane?.free();
    this.lane = null;
    this.disposed = true;
  }

  private scene(winners: readonly number[] | null): BowlingView {
    const { lane, planned } = this;
    const counted = this.phase === 'show';
    const t = this.steps * STEP + Math.min(this.acc, STEP);
    const { from, sec } = this.run;
    const k = lane ? clamp(this.laneSteps + (this.acc / STEP) * this.rate(), 0, 1) : 1;
    return {
      phase: this.phase,
      t,
      slot: this.slot,
      slots: this.slots,
      frame: this.frame,
      ball: counted || this.phase === 'over' ? this.sheet()[this.frame]!.balls.length - 1 : (this.sheet()[this.frame]?.balls.length ?? 0),
      frameCount: this.cfg.length,
      aim: planned ? { x: planned.x, angle: planned.angle } : { ...this.aims.get(this.slot)! },
      throwing: this.phase === 'run' ? from + (TIMES.run[0] - from) * Math.min(1, t / sec) : this.windup,
      rolling: lane && between(this.before.ball, lane.ball, k),
      pins: lane ? SPOTS.map((_, i) => between(this.before.pins[i], lane.pin(i), k)) : stand(this.up),
      standing: counted ? this.up : this.up.map((up, i) => up && !this.fallen.has(i)),
      sheets: new Map(this.slots.map((s) => [s, this.sheet(s)])),
      result: this.result,
      quick: this.quick,
      hit: lane !== null && lane.hitAt !== null,
      tense: this.phase === 'roll' ? this.tense : null,
      replay: this.replaying ? this.replayed! / REPLAY.sec : null,
      course: this.cfg.special ? { no: this.courseNo, t: Math.max(0, this.blockSteps - 1 + (lane ? k : Math.min(1, this.acc / STEP))) * STEP } : null,
      ...(this.bags ? { items: this.itemsView(this.bags, k) } : {}),
      winners,
    };
  }

  private itemsView(bags: Bags, k: number): ItemsView {
    const { lane, spell, used } = this;
    const on = this.phase === 'aim' || this.phase === 'run' || this.phase === 'roll';
    return {
      box: this.boxThere && on ? this.box : null,
      beside: lane ? lane.beside.map((b, i) => between(this.before.beside?.[i], b, k)!) : [],
      fire: used?.great ? 0 : spell.burst ?? 0, burst: lane?.burst ?? false,
      golden: used?.great ?? (on && bags.isGreat(this.slot)), tilt: this.steering === null ? 0 : this.tilt,
      wind: on ? this.trouble.wind ?? 0 : 0, goo: on ? this.trouble.goo ?? [] : [], stuck: lane?.stuck ?? false,
    };
  }

  get view(): GameView {
    const waiting = this.phase === 'aim';
    const winners = this.phase === 'over' ? this.winners() : null;
    const totals = this.slots.map((s) => String(this.total(s))).join(' \u2013 ');
    const nowhere: Vec3 = v3(0, 0, 0);
    const scene = this.scene(winners);
    return {
      phase: this.phase,
      serveWaitSlot: waiting ? this.slot : null,
      atServeBoundary: waiting,
      paused: this.paused,
      players: this.slots.map((slot) => ({ slot, team: teamOf(slot), pos: nowhere, swinging: 0, owner: slot === this.slot })),
      scoreLabel: totals,
      hudScore: { games: null, points: ['', ''], serving: teamOf(this.slot) },
      resultLabel: totals,
      totals: new Map(this.slots.map((s) => [s, this.total(s)])),
      ...(this.bags ? { bags: this.bags.view } : {}),
      ...(this.steering === null ? {} : { steering: this.steering }),
      ...(this.sent && waiting ? { sent: this.sent } : {}),
      winner: winners && teamOf(winners[0]!),
      skippable: this.skippable && this.slots.some((s) => this.ctrl[s] === 'human'),
      ...(winners ? { winners } : {}),
      ball: null,
      contact: null,
      landing: null,
      threat: null,
      scene,
      // With items there is more to tell, and a moment has to fit into one packet: to the mm is enough at another screen.
      ...(this.bags ? { elsewhere: { ...scene, pins: scene.pins.map(coarse) } } : {}),
    };
  }
}

const teamOf = (slot: number): 0 | 1 => (slot < 2 ? 0 : 1);
