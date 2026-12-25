import { slotsOf, type ArrowFacts, type ArrowPhone, type GameConfig, type GameEvent, type GameMatch, type GameView, type PlayerInput } from '../../core/game.ts';
import { LEAST_PULL } from '../../core/bowHand.ts';
import type { Reach } from '../../core/reach.ts';
import { createRng, type Rng } from '../../core/rng.ts';
import { teamOf } from '../../core/tally.ts';
import { add, scale, v3, type Vec3 } from '../../core/vec.ts';
import { ARCHERY_AI, shotFor, waitFor } from './ai.ts';
import { ARROWS, centreAt, course, type Kind, type Target } from './course.ts';
import { landing, placeAt, wayAt, type Aim, type Arrow } from './flight.ts';
import { kitesOf } from './kites.ts';
import { movedOn, outcome, type Moment, type Outcome } from './outcome.ts';
import { airOf, gustAt, windAt, type Air } from './wind.ts';

/** Aiming, also with the string pulled; the arrow on its way; what it hit; and the end. */
export type Phase = 'aim' | 'fly' | 'show' | 'over';

/** An arrow in the target, from its middle to the archer's right and up, m. */
export interface Stuck { slot: number; dx: number; dy: number; golden: boolean }
/** One that went past: where it came down, or into the hedge, and the way it went. */
export interface Lost { slot: number; pos: Vec3; way: Vec3; golden: boolean; hedge: boolean }
/** `points`: as shot, also of a golden arrow. `balloon`: which one it popped. */
export interface Result { points: number; call: string; missCm: number; stuck: boolean; kite: boolean; hedge: boolean; balloon: number | null }

export interface ArcheryView {
  phase: Phase;
  /** How long the phase has lasted, and the match without its pauses, s. */
  t: number;
  clock: number;
  /** Whose turn it is, and everyone in the order of the scoreboard. */
  slot: number;
  slots: readonly number[];
  human: boolean;
  /** From 0. */
  target: number;
  arrow: number;
  targetCount: number;
  spec: Target;
  /** Where the target's middle is now. */
  centre: Vec3;
  /** Now, `AHEAD_SEC` s on, and the one that the arrow in the air or just landed flew in; m/s, + = to the right. */
  wind: number;
  coming: number;
  flew: number | null;
  aim: Aim;
  /** How far the string is back, 0..1; null when it is not. */
  pull: number | null;
  /** This arrow counts double. */
  golden: boolean;
  /** `to`: what it is going to hit. One that popped a balloon flies on while that is shown. */
  flying: { pos: Vec3; way: Vec3; to: Outcome['what'] } | null;
  /** The balloons that this player has popped. */
  popped: readonly number[];
  /** The one that hides here, until it has been hit; `hit`: how long ago that was, s. */
  kite: { pos: Vec3; hit: number | null } | null;
  stuck: readonly Stuck[];
  lost: readonly Lost[];
  /** By slot, then by target. */
  scores: ReadonlyMap<number, readonly (readonly number[])[]>;
  result: Result | null;
  winners: readonly number[] | null;
}

const STEP = 1 / 120;
/** s. The show: after a person's arrow, and after the computer's. */
export const TIMES = { show: [2.2, 1.1], think: 0.3, draw: 1.4 } as const;
/** The last part of a ten's flight goes slowly: from so long before it is there, s, one step in so many. */
const TEN = { last: 0.06, rate: 7 } as const;
/** A key counts as a skip only once it has been seen to be the computer's turn, s. */
const SKIP_FROM = 0.5;
/** The grass, the flags and the leaves show a gust so long before it is there, s. */
export const AHEAD_SEC = 0.5;
/**
 * The keys: how fast they aim at first and after a while, degrees/s, and how long a full pull takes, s. At the hedge, where a half
 * pull is best and a key cannot hold one, the string goes back and forth, so slowly, and never quite to its rest.
 */
const KEYS = { slow: 1.2, fast: 7, after: 0.5, pull: 0.9, sway: 2.6, least: 0.25 } as const;
/** Said as a player's turn begins there. */
/** ... or so long after that when the computer's points are told first, s. */
const SAID_LATER = 1.3;
const SAID: Partial<Record<Kind, string>> = { balloons: 'Small balloons, more points', hedge: 'Over the hedge: pull half way' };
/** As far as anyone can turn, degrees. */
const MOST = { yaw: 80, pitch: 60 } as const;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Number.isNaN(v) ? 0 : v));
const AHEAD: Aim = { yaw: 0, pitch: 0 };
const NO_KEYS = { x: 0, y: 0, pull: false } as const;
type Keys = { x: number; y: number; pull: boolean };

/** `length`: the number of targets. Everyone plays for themselves. */
export class ArcheryMatch implements GameMatch {
  private readonly rng: Rng;
  private readonly slots: readonly number[];
  private readonly ctrl: Record<number, 'human' | 'ai'>;
  private readonly targets: readonly Target[];
  private readonly airs: readonly Air[];
  private readonly kites: (Vec3 | null)[];
  private readonly scores: Map<number, number[][]>;
  private readonly keys: Map<number, Keys>;
  private phase: Phase = 'aim';
  private steps = 0;
  /** Steps since this player's turn at this target began. */
  private turnSteps = 0;
  /** Steps since the wind of this turn began to blow. Another player in it changes nothing. */
  private airSteps = 0;
  /** Steps of the whole match. The moving target goes by it. */
  private clockSteps = 0;
  private acc = 0;
  /** Steps that went by without time in the slow motion, since the last one with it. */
  private waited = 0;
  private target = 0;
  /** How many have had their turn at this target. */
  private turn = 0;
  private arrow = 0;
  /** Points the computer has shot in this turn. */
  private byComputer = 0;
  private aim: Aim = AHEAD;
  private pull: number | null = null;
  /** The string is pulled by a key, and each way has been held for so long, s. */
  private byKey = false;
  private heldFor = { x: 0, y: 0 };
  private keyFor = 0;
  /** The computer's aim for its next arrow, and when it lets go, s into the phase. */
  private plan: { aim: Aim; pull: number; at: number } | null = null;
  /** The wind that the last arrow flew in. */
  private flew: number | null = null;
  /** `bend`: how far the target will have moved on from where it was hit, for a player who saw it late. */
  private shot: { arrow: Arrow; out: Outcome; bend: Vec3; facts: ArrowFacts } | null = null;
  /** One that popped a balloon and is still in the air: when that was and when it comes down, s after it left. */
  private beyond: { arrow: Arrow; from: number; until: number; pos: Vec3; bend: Vec3 } | null = null;
  private popped: number[] = [];
  private readonly reach = new Map<number, Reach>();
  private stuck: Stuck[] = [];
  private lost: Lost[] = [];
  private result: Result | null = null;
  private skip = false;
  /** Something still to be said in this turn. */
  private owed: string | null = null;
  private paused = false;

  constructor(private readonly cfg: GameConfig) {
    this.rng = createRng(cfg.seed);
    this.slots = slotsOf(cfg);
    this.ctrl = Object.fromEntries(this.slots.map((s) => [s, cfg.controllers[s] ?? 'ai']));
    this.targets = course(cfg.seed, cfg.length);
    this.airs = airOf(cfg.seed, this.targets);
    this.kites = kitesOf(cfg.seed, this.targets);
    this.scores = new Map(this.slots.map((s) => [s, this.targets.map(() => [])]));
    this.keys = new Map(this.slots.map((s) => [s, NO_KEYS]));
  }

  /** Another player starts at each target, as whoever comes later can learn from the arrows before theirs. */
  private get slot(): number { return this.slots[(this.target + this.turn) % this.slots.length]!; }
  private get spec(): Target { return this.targets[this.target]!; }
  /** `on`: s from now. */
  private wind(on = 0): number { return windAt(this.airs[this.target]!, this.airSteps * STEP + on); }
  private get clock(): number { return this.clockSteps * STEP; }
  private get golden(): boolean { return this.target === this.targets.length - 1 && this.arrow === ARROWS - 1; }
  /** `on`: s from now. */
  private moment(on = 0): Moment { return { clock: this.clock + on, since: this.airSteps * STEP + on, air: this.airs[this.target]! }; }

  input(slot: number, i: PlayerInput): void {
    if (i.kind === 'keys' && this.keys.has(slot)) this.press(slot, i);
    if (this.paused || this.ctrl[slot] !== 'human') return;
    if (slot !== this.slot) {
      // The key that pulls also skips, but one pressed as the turn changes was meant for the string.
      const key = i.kind === 'swing' && this.turnSteps * STEP >= SKIP_FROM;
      if ((i.kind === 'skip' || key) && this.skippable) this.skip = true;
      return;
    }
    if (this.phase !== 'aim') return;
    if (i.kind === 'draw') {
      this.pull = i.pull === null ? null : clamp(i.pull, 0, 1);
      this.aim = this.pull === null ? AHEAD : turned(i.yaw, i.pitch);
    } else if (i.kind === 'loose') this.loose(clamp(i.pull, 0, 1), turned(i.yaw, i.pitch), i.phone);
  }

  setReach(slot: number, r: Reach): void {
    this.reach.set(slot, r);
  }

  /** How long ago a player at another screen saw the target that they shot at, and the wind, s. */
  private seenAgo(phone: ArrowPhone | null): number {
    const r = this.reach.get(this.slot);
    return r?.waits && this.ctrl[this.slot] === 'human' ? r.delay + Math.min(phone?.ageSec ?? 0, r.transit) : 0;
  }

  /** Only a key that goes down in one's own turn pulls the string: one held since before was meant for something else. */
  private press(slot: number, { x, y, pull }: Keys): void {
    const was = this.keys.get(slot)!;
    this.keys.set(slot, { x, y, pull });
    if (this.paused || slot !== this.slot || this.phase !== 'aim' || this.ctrl[slot] !== 'human') return;
    if (pull && !was.pull) {
      this.letDown();
      this.byKey = true;
      this.pull = 0;
    } else if (!pull && this.byKey) this.loose(this.pull ?? 0, this.aim);
  }

  private letDown(): void {
    this.pull = null;
    this.aim = AHEAD;
    this.byKey = false;
    this.heldFor = { x: 0, y: 0 };
    this.keyFor = 0;
  }

  private loose(pull: number, aim: Aim, phone: ArrowPhone | null = null): void {
    if (pull < LEAST_PULL) {
      this.letDown();
      return;
    }
    this.owed = null;
    const ago = this.seenAgo(phone);
    const { spec, golden } = this;
    const [now, seen] = [this.moment(), this.moment(-ago)];
    const arrow: Arrow = { aim, pull, wind: windAt(seen.air, seen.since) };
    this.flew = arrow.wind;
    const out = outcome(arrow, spec, seen, this.popped, this.kites[this.target] ?? null);
    const facts: ArrowFacts = {
      slot: this.slot, ai: this.ctrl[this.slot] === 'ai', target: this.target + 1, arrow: this.arrow + 1, dist: spec.dist, moving: spec.sway > 0, kind: spec.kind,
      wind: arrow.wind, lull: seen.air.calm, gust: gustAt(seen.air, seen.since), golden,
      ...aim, pull, dx: out.dx, dy: out.dy, points: out.points, kite: out.what === 'kite', phone,
    };
    this.shot = { arrow, out, bend: movedOn(out, spec, now, ago), facts };
    this.go('fly');
    this.aim = aim; // stays, for the camera and the figure to follow
    this.told = false;
  }
  /** The arrow's leaving has been told. */
  private told = true;

  /** The computer's turn, as long as there is something of it to be seen. */
  private get skippable(): boolean {
    return this.ctrl[this.slot] === 'ai' && this.phase !== 'over' && this.slots.some((s) => this.ctrl[s] === 'human');
  }

  private go(phase: Phase): void {
    this.phase = phase;
    this.steps = 0;
    this.letDown();
  }

  setPaused(p: boolean): void {
    if (p === this.paused) return; // said every frame: only a change lets go of the string
    this.paused = p;
    if (this.phase === 'aim' && this.ctrl[this.slot] === 'human') this.letDown();
  }

  setController(slot: number, c: 'human' | 'ai'): void {
    if (!this.slots.includes(slot) || this.ctrl[slot] === c) return;
    this.ctrl[slot] = c;
    this.skip = false;
    if (slot !== this.slot || this.phase !== 'aim') return;
    // The one who was to shoot has changed: the new one starts afresh.
    this.plan = null;
    this.owed = null;
    this.turnSteps = 0;
    this.go('aim');
  }

  step(dt: number): GameEvent[] {
    const ev: GameEvent[] = [];
    if (this.paused || this.phase === 'over') return ev;
    if (this.skip) this.playOut(ev);
    this.acc += dt;
    while (this.acc >= STEP - 1e-9 && !this.over()) {
      this.acc -= STEP;
      if (this.slow && ++this.waited < TEN.rate) continue;
      this.waited = 0;
      this.substep(ev);
    }
    return ev;
  }

  private get slow(): boolean {
    if (this.phase !== 'fly') return false;
    const { out } = this.shot!;
    return out.points === 10 && out.what !== 'kite' && this.steps * STEP >= out.t - TEN.last;
  }

  private over(): boolean { return this.phase === 'over'; }

  /** The rest of the computer's arrows at this target, step for step as they would have been, but not to be seen. */
  private playOut(ev: GameEvent[]): void {
    this.skip = false;
    this.waited = 0;
    const { slot, target } = this;
    const unseen: GameEvent[] = [];
    let sum = this.byComputer;
    while (this.slot === slot && this.target === target && !this.over()) {
      this.substep(unseen);
      sum = this.byComputer || sum; // it begins at 0 again as the turn ends
    }
    if (!this.over()) this.owed = this.hint;
    ev.push({ type: 'toast', text: `Computer: ${sum} points` }, ...unseen.filter((e) => e.type === 'match' || e.type === 'arrow'));
  }

  private substep(ev: GameEvent[]): void {
    this.steps++;
    this.turnSteps++;
    this.clockSteps++;
    this.airSteps++;
    const t = this.steps * STEP;
    if (!this.told) {
      this.told = true;
      ev.push({ type: 'fx', name: 'loose' });
    }
    switch (this.phase) {
      case 'aim':
        if (this.ctrl[this.slot] === 'ai') this.computer(t, ev);
        else if (this.byKey) this.followKeys();
        if (this.owed && t >= SAID_LATER) {
          ev.push({ type: 'toast', text: this.owed });
          this.owed = null;
        }
        this.creak(ev);
        break;
      case 'fly':
        if (t >= this.shot!.out.t) this.count(ev);
        break;
      case 'show':
        if (this.beyond && this.beyond.from + t >= this.beyond.until) this.land();
        if (t >= TIMES.show[this.ctrl[this.slot] === 'ai' ? 1 : 0]) this.next(ev);
        break;
      case 'over':
    }
  }

  private pulling = false;
  /** Once for each pull, as the string begins to tighten. */
  private creak(ev: GameEvent[]): void {
    const now = (this.pull ?? 0) > 0.05;
    if (now && !this.pulling) ev.push({ type: 'fx', name: 'creak' });
    this.pulling = now;
  }

  private followKeys(): void {
    const { x, y } = this.keys.get(this.slot)!;
    this.keyFor += STEP;
    const { sway, least, pull } = KEYS;
    if (this.spec.kind === 'hedge') {
      const k = this.keyFor / sway;
      this.pull = k < 1 ? k : least + (1 - least) * Math.abs(1 - ((k - 1) % 2)); // up, then down and up again
    } else this.pull = Math.min(1, this.keyFor / pull);
    const by = (way: number, axis: 'x' | 'y'): number => {
      this.heldFor[axis] = way === 0 ? 0 : this.heldFor[axis] + STEP;
      return way * STEP * (KEYS.slow + (KEYS.fast - KEYS.slow) * Math.min(1, this.heldFor[axis] / KEYS.after) ** 2);
    };
    this.aim = turned(this.aim.yaw + by(x, 'x'), this.aim.pitch + by(y, 'y'));
  }

  private computer(t: number, ev: GameEvent[]): void {
    // Decided at once for the moment the arrow will leave, so that a moving target is led from there.
    this.plan ??= this.decide(t);
    const { at: shootsAt, aim, pull } = this.plan;
    if (t < TIMES.think) return;
    const k = Math.min(1, (t - TIMES.think) / TIMES.draw);
    this.pull = Math.min(pull, k * 1.5);
    const near = 1 - (1 - k) ** 3;
    this.aim = { yaw: aim.yaw * near, pitch: aim.pitch * near };
    if (t >= shootsAt - 1e-9) {
      this.loose(pull, aim);
      this.told = true;
      ev.push({ type: 'fx', name: 'loose' });
    }
  }

  private decide(t: number): { aim: Aim; pull: number; at: number } {
    const skill = ARCHERY_AI[this.cfg.difficulty];
    const drawn = TIMES.think + TIMES.draw;
    const at = drawn + waitFor(this.airs[this.target]!, this.airSteps * STEP - t + drawn, skill, this.rng);
    return { ...shotFor(this.spec, this.moment(at - t), this.popped, skill, this.rng), at };
  }

  private count(ev: GameEvent[]): void {
    const { out, arrow, facts, bend } = this.shot!;
    const { points, what, dx, dy } = out;
    const { slot } = this;
    const { golden } = facts;
    ev.push({ type: 'arrow', arrow: facts });
    const mine = this.scores.get(slot)![this.target]!;
    const worth = golden ? 2 * points : points;
    mine.push(worth);
    if (facts.ai) this.byComputer += worth;
    if (what === 'target') this.stuck.push({ slot, dx: dx!, dy: dy!, golden });
    if (what === 'ground' || what === 'hedge') this.lost.push({ slot, pos: short(out.pos), way: short(wayAt(arrow, out.t)), golden, hedge: what === 'hedge' });
    if (what === 'balloon') {
      this.popped.push(out.balloon!);
      const down = landing(arrow);
      this.beyond = { arrow, from: out.t, until: down.t, pos: down.pos, bend };
    }
    const call = callFor(out, mine, golden);
    this.result = {
      points, call, missCm: what === 'target' ? Math.round(Math.hypot(dx!, dy!) * 100) : 0,
      stuck: what === 'target', kite: what === 'kite', hedge: what === 'hedge', balloon: out.balloon,
    };
    this.shot = null;
    this.phase = 'show'; // not go(): the archer keeps their aim until the arrow is counted
    this.steps = 0;
    if (what === 'target') ev.push({ type: 'fx', name: 'thud' });
    if (what === 'hedge') ev.push({ type: 'fx', name: 'rustle' });
    if (what === 'balloon') ev.push({ type: 'fx', name: 'pop' });
    if (points === 10) ev.push({ type: 'fx', name: 'ten' });
    ev.push({ type: 'toast', text: call });
    if (points > 0 && this.ctrl[slot] === 'human') {
      ev.push({ type: 'buzz', slot, kind: points === 10 ? 'ten' : 'arrow', quality: points >= 8 ? 'perfect' : points >= 5 ? 'good' : 'weak' });
    }
  }

  /** The arrow that popped a balloon comes down. */
  private land(): void {
    const { arrow, until, pos } = this.beyond!;
    this.beyond = null;
    this.lost.push({ slot: this.slot, pos: short(pos), way: short(wayAt(arrow, until)), golden: this.golden, hedge: false });
  }

  private next(ev: GameEvent[]): void {
    if (this.beyond) this.land();
    if (this.result?.kite) this.kites[this.target] = null;
    this.result = null;
    this.plan = null;
    this.flew = null;
    this.arrow++;
    if (this.arrow === ARROWS) {
      this.arrow = 0;
      this.turn++;
      this.turnSteps = 0;
      this.airSteps = 0;
      this.popped = [];
      this.byComputer = 0;
    }
    if (this.turn === this.slots.length) {
      if (this.target === this.targets.length - 1) {
        this.arrow = ARROWS - 1;
        this.turn = this.slots.length - 1;
        this.go('over');
        ev.push({ type: 'match', team: teamOf(this.winners()[0]!) });
        return;
      }
      this.turn = 0;
      this.target++;
      this.stuck = [];
      this.lost = [];
    }
    this.go('aim');
    if (this.hint) ev.push({ type: 'toast', text: this.hint });
  }

  /** What is to be said as this arrow's turn begins. */
  private get hint(): string | null {
    if (this.golden) return 'Golden arrow: double points';
    return this.arrow === 0 && this.ctrl[this.slot] === 'human' ? SAID[this.spec.kind] ?? null : null;
  }

  private total(slot: number): number { return this.scores.get(slot)!.flat().reduce((a, b) => a + b, 0); }

  private winners(): number[] {
    const best = Math.max(...this.slots.map((s) => this.total(s)));
    return this.slots.filter((s) => this.total(s) === best);
  }

  private scene(winners: readonly number[] | null): ArcheryView {
    const part = this.slow ? (this.waited * STEP + this.acc) / TEN.rate : Math.min(this.acc, STEP);
    const t = this.steps * STEP + part;
    const clock = this.clock + part;
    const { shot, beyond } = this;
    const kite = this.kites[this.target] ?? null;
    const at = shot && Math.min(t, shot.out.t);
    const on = beyond && Math.min(beyond.from + t, beyond.until);
    return {
      phase: this.phase, t, clock,
      slot: this.slot, slots: this.slots, human: this.ctrl[this.slot] === 'human',
      target: this.target, arrow: this.arrow, targetCount: this.targets.length,
      spec: this.spec, centre: centreAt(this.spec, clock), wind: this.wind(part), coming: this.wind(part + AHEAD_SEC), flew: this.flew,
      aim: this.aim, pull: this.pull,
      golden: this.golden,
      flying: shot ? { pos: add(placeAt(shot.arrow, at!), scale(shot.bend, at! / shot.out.t)), way: wayAt(shot.arrow, at!), to: shot.out.what }
        : beyond && { pos: add(placeAt(beyond.arrow, on!), scale(beyond.bend, (beyond.until - on!) / (beyond.until - beyond.from))), way: wayAt(beyond.arrow, on!), to: 'ground' },
      popped: this.popped,
      kite: kite && { pos: kite, hit: this.result?.kite ? t : null },
      stuck: this.stuck, lost: this.lost, scores: this.scores, result: this.result, winners,
    };
  }

  get view(): GameView {
    const waiting = this.phase === 'aim';
    const winners = this.phase === 'over' ? this.winners() : null;
    const totals = this.slots.map((s) => String(this.total(s))).join(' \u2013 ');
    const nowhere = v3(0, 0, 0);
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
      winner: winners && teamOf(winners[0]!),
      skippable: this.skippable,
      ...(winners ? { winners } : {}),
      ball: null,
      contact: null,
      landing: null,
      threat: null,
      scene: this.scene(winners),
    };
  }
}

const turned = (yaw: number, pitch: number): Aim => ({ yaw: clamp(yaw, -MOST.yaw, MOST.yaw), pitch: clamp(pitch, -MOST.pitch, MOST.pitch) });

/** To the mm: of an arrow that only lies there, and is told to other screens all the time. */
const short = (p: Vec3): Vec3 => v3(mm(p.x), mm(p.y), mm(p.z));
const mm = (x: number): number => Math.round(x * 1000) / 1000;

/** `mine`: what the arrows at this target counted, with this one. */
function callFor({ points, what }: Outcome, mine: readonly number[], golden: boolean): string {
  if (what === 'hedge') return 'In the hedge';
  if (points === 0) return 'Miss';
  if (golden) return points === 10 ? `GOLDEN ${what === 'kite' ? 'KITE' : what === 'balloon' ? 'POP' : 'BULLSEYE'}! 20 points` : `GOLDEN! 2 \u00d7 ${points} = ${2 * points} points`;
  if (what === 'kite') return 'KITE! 10 points';
  if (what === 'balloon') return `POP! ${points} points`;
  if (points === 10) return mine.length === ARROWS && mine.every((p) => p === 10) ? 'THREE IN A ROW!' : 'BULLSEYE!';
  return points === 1 ? '1 point' : `${points} points`;
}
