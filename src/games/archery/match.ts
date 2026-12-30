import { slotsOf, type ArrowFacts, type ArrowPhone, type GameConfig, type GameEvent, type GameMatch, type GameView, type PlayerInput } from '../../core/game.ts';
import { Bags, rivalsOf, toldOf } from '../../core/bags.ts';
import { LEAST_PULL } from '../../core/bowHand.ts';
import type { Reach } from '../../core/reach.ts';
import { createRng, type Rng } from '../../core/rng.ts';
import { teamOf } from '../../core/tally.ts';
import { add, scale, v3, type Vec3 } from '../../core/vec.ts';
import { ARCHERY_AI, rightAim, shotFor, waitFor, type Skill } from './ai.ts';
import { ARROWS, balloonAt, centreAt, course, crossing, rightOf, type Kind, type Target } from './course.ts';
import { landing, placeAt, wayAt, type Aim, type Arrow } from './flight.ts';
import { aimAtBox, beside, boxAt, CALM, filledBy, ITEMS, PLAIN, rainAround, spellOf, throughBox, troubleOf, type Drop, type Spell, type Trouble } from './items.ts';
import { kitesOf } from './kites.ts';
import { intoHedge, movedOn, outcome, type Moment, type Outcome } from './outcome.ts';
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
  /** In a match with items. */
  items?: ItemsView;
  winners: readonly number[] | null;
}

/**
 * What there is in a match with items. `box`: where it hangs, until it is taken. `beside`: the arrows that fly with the first one. `burns`: they are on fire, and `hole`:
 * where that went through the hedge. `most`: how far the string can be pulled. `great`: the rain is next; `rain`: it falls, and how long after the first arrow it is, s.
 */
export interface ItemsView {
  box: Vec3 | null; beside: readonly { pos: Vec3; way: Vec3 }[]; burns: boolean; hole: Vec3 | null; most: number; gusty: boolean; great: boolean;
  rain: { drops: readonly Drop[]; sec: number } | null;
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

/** So many arrows are seen, the newest. */
export const SEEN = { stuck: 24, lost: 9 } as const;
/** One that flies beside the first one. */
interface More { arrow: Arrow; out: Outcome; bend: Vec3 }
/** The best pull over the hedge. */
const HALF_PULL = 0.47;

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
  private shot: { arrow: Arrow; out: Outcome; bend: Vec3; facts: ArrowFacts; more: More[]; boxed: number | null; hole: { at: number; pos: Vec3 } | null } | null = null;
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
  /** In a match with items: what everyone holds, the box at this target and whether it is there for this player, what a rival has sent for this arrow, and what it was shot with. */
  private readonly bags: Bags | null;
  private box: Vec3 | null = null;
  private boxed = false;
  private trouble: Trouble = CALM;
  private sent: ReturnType<typeof toldOf> = null;
  private spell: Spell = PLAIN;
  private rain: Drop[] | null = null;
  private hole: Vec3 | null = null;
  /** How long the string has been pulled at the sky, s. */
  private skyFor = 0;
  /** Said by what a player did, until the next step. */
  private readonly news: GameEvent[] = [];

  constructor(private readonly cfg: GameConfig) {
    this.rng = createRng(cfg.seed);
    this.slots = slotsOf(cfg);
    this.ctrl = Object.fromEntries(this.slots.map((s) => [s, cfg.controllers[s] ?? 'ai']));
    this.targets = course(cfg.seed, cfg.length);
    this.airs = airOf(cfg.seed, this.targets);
    this.kites = kitesOf(cfg.seed, this.targets);
    this.scores = new Map(this.slots.map((s) => [s, this.targets.map(() => [])]));
    this.keys = new Map(this.slots.map((s) => [s, NO_KEYS]));
    this.bags = cfg.special ? new Bags(this.slots, cfg.seed) : null;
    this.meet();
  }

  /** Another player starts at each target, as whoever comes later can learn from the arrows before theirs. */
  private get slot(): number { return this.slots[(this.target + this.turn) % this.slots.length]!; }
  private get spec(): Target { return this.targets[this.target]!; }
  /** `on`: s from now. */
  private wind(on = 0): number { return windAt(this.air, this.airSteps * STEP + on); }
  /** What a rival sent blows until the arrow has come down. */
  private get air(): Air { return this.trouble.air ?? this.airs[this.target]!; }
  private get clock(): number { return this.clockSteps * STEP; }
  private get golden(): boolean { return this.target === this.targets.length - 1 && this.arrow === ARROWS - 1; }
  /** `on`: s from now. */
  private moment(on = 0): Moment { return { clock: this.clock + on, since: this.airSteps * STEP + on, air: this.air }; }

  input(slot: number, i: PlayerInput): void {
    if (i.kind === 'keys' && this.keys.has(slot)) this.press(slot, i);
    if (this.paused || this.ctrl[slot] !== 'human') return;
    if (i.kind === 'use') return this.bags?.press(slot);
    if (i.kind === 'power') return this.raise(slot);
    if (slot !== this.slot) {
      // The key that pulls also skips, but one pressed as the turn changes was meant for the string.
      const key = i.kind === 'swing' && this.turnSteps * STEP >= SKIP_FROM;
      if ((i.kind === 'skip' || key) && this.skippable) this.skip = true;
      return;
    }
    if (this.phase !== 'aim') return;
    if (i.kind === 'draw') {
      this.pull = i.pull === null ? null : clamp(i.pull, 0, this.trouble.most);
      this.aim = this.pull === null ? AHEAD : turned(i.yaw, i.pitch);
    } else if (i.kind === 'loose') this.loose(clamp(i.pull, 0, this.trouble.most), turned(i.yaw, i.pitch), i.phone);
  }

  /** With a full bar their next arrow brings the rain. */
  private raise(slot: number): void {
    if (slot !== this.slot || this.phase !== 'aim' || !this.bags?.raise(slot)) return;
    this.news.push({ type: 'fx', name: 'raised', data: { slot } });
    if (this.ctrl[slot] === 'human') this.news.push({ type: 'buzz', slot, kind: 'full' });
  }

  /** Whether they have an arrow left after this player's turn. */
  private hasTurn(slot: number): boolean {
    if (this.target < this.targets.length - 1) return true;
    const place = (s: number): number => (this.slots.indexOf(s) - this.target % this.slots.length + this.slots.length) % this.slots.length;
    return place(slot) > this.turn;
  }
  private get rivals(): number[] {
    return rivalsOf(this.slot, this.slots, (s) => this.total(s), (s) => this.hasTurn(s));
  }

  /** The next arrow: the box, and what rivals have sent. */
  private meet(): void {
    if (!this.bags) return;
    const { bags, slot, spec } = this;
    if (this.arrow === 0 && this.turn === 0) this.box = boxAt(spec, bags.roll(), spec.kind === 'hedge' ? HALF_PULL : 1);
    if (this.arrow === 0) this.boxed = true;
    this.spell = PLAIN;
    this.rain = null;
    this.hole = null;
    this.skyFor = 0;
    const sent = bags.meet(slot);
    this.trouble = troubleOf(sent.map((c) => c.kind), spec, bags.roll());
    this.boxThere = this.boxed && bags.hasRoom(slot);
    this.sent = toldOf(slot, sent, this.trouble.blows);
    if (this.sent) this.news.push({ type: 'fx', name: 'sent', data: this.sent });
  }

  /** A box hangs here for this arrow: settled as its turn begins, so that what is seen while aiming is what there is. */
  private boxThere = false;

  private spend(): void {
    const { bags, slot } = this;
    const used = bags?.spend(slot, this.rivals) ?? null;
    this.spell = !used ? PLAIN : used.great ? { ...PLAIN, rain: true } : spellOf(used.items);
    if (used) this.news.push({ type: 'fx', name: 'used', data: { slot, ...used } });
  }

  private fill(ev: GameEvent[], by: number): void {
    const { slot } = this;
    if (!this.bags!.fill(slot, by)) return;
    ev.push({ type: 'fx', name: 'full', data: { slot } });
    if (this.ctrl[slot] === 'human') ev.push({ type: 'buzz', slot, kind: 'full' });
  }

  private won(ev: GameEvent[]): void {
    const { slot } = this;
    this.boxed = this.boxThere = false;
    const first = Math.max(...this.slots.map((s) => this.total(s)));
    const item = this.bags!.win(slot, { behind: first - this.total(slot) >= ITEMS.behind, last: this.rivals.length === 0 });
    if (item) ev.push({ type: 'fx', name: 'box', pos: this.box!, data: { slot, item } });
    if (item && this.ctrl[slot] === 'human') ev.push({ type: 'buzz', slot, kind: 'item' });
    this.fill(ev, ITEMS.fill.box);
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
    this.spend();
    const { spell } = this;
    const out = outcome(arrow, spec, seen, this.popped, this.kites[this.target] ?? null, spell.burns);
    const gone = [...this.popped, ...(out.balloon === null ? [] : [out.balloon])];
    const more = beside(arrow, spec, out.dx, spell.beside).map((a): More => {
      const its = outcome(a, spec, seen, gone, null, spell.burns);
      if (its.balloon !== null) gone.push(its.balloon);
      return { arrow: a, out: its, bend: movedOn(its, spec, now, ago) };
    });
    const taken = this.bags && this.boxThere ? [arrow, ...more.map((m) => m.arrow)].flatMap((a) => throughBox(a, spec, this.box!) ?? []) : [];
    const at = spell.burns ? intoHedge(arrow, spec) : null;
    const facts: ArrowFacts = {
      slot: this.slot, ai: this.ctrl[this.slot] === 'ai', target: this.target + 1, arrow: this.arrow + 1, dist: spec.dist, moving: spec.sway > 0, kind: spec.kind,
      wind: arrow.wind, lull: seen.air.calm, gust: gustAt(seen.air, seen.since), golden,
      ...aim, pull, dx: out.dx, dy: out.dy, points: out.points, kite: out.what === 'kite', phone,
    };
    this.shot = { arrow, out, bend: movedOn(out, spec, now, ago), facts, more, boxed: taken.length > 0 ? Math.min(...taken) : null, hole: at === null ? null : { at, pos: placeAt(arrow, at) } };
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
    ev.push(...this.news.splice(0));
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
      ev.push(...this.news.splice(0), { type: 'fx', name: 'loose' });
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
        this.watchSky();
        break;
      case 'fly':
        if (this.shot!.boxed !== null && t >= this.shot!.boxed) {
          this.shot!.boxed = null;
          this.won(ev);
        }
        if (this.shot!.hole && t >= this.shot!.hole.at) {
          this.hole = this.shot!.hole.pos;
          this.shot!.hole = null;
          ev.push({ type: 'fx', name: 'burnt', pos: this.hole });
        }
        if (t >= this.shot!.out.t) this.count(ev);
        break;
      case 'show':
        if (this.beyond && this.beyond.from + t >= this.beyond.until) this.land();
        this.popRain(t, ev);
        if (t >= TIMES.show[this.ctrl[this.slot] === 'ai' ? 1 : 0]) this.next(ev);
        break;
      case 'over':
    }
  }

  /** A full pull at the sky, held for a moment. */
  private watchSky(): void {
    const { up, pull, hold } = ITEMS.sky;
    const { slot } = this;
    if (!this.bags?.isFull(slot) || this.bags.isGreat(slot) || this.ctrl[slot] !== 'human') return;
    this.skyFor = (this.pull ?? 0) >= pull * this.trouble.most && this.aim.pitch >= up ? this.skyFor + STEP : 0;
    if (this.skyFor >= hold) this.raise(slot);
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
    } else this.pull = this.keyFor / pull;
    this.pull = Math.min(this.trouble.most, this.pull);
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
      ev.push(...this.news.splice(0), { type: 'fx', name: 'loose' });
    }
  }

  private decide(t: number): { aim: Aim; pull: number; at: number } {
    const skill = ARCHERY_AI[this.cfg.difficulty];
    const drawn = TIMES.think + TIMES.draw;
    const at = drawn + waitFor(this.air, this.airSteps * STEP - t + drawn, skill, this.rng);
    if (this.bags) return { ...this.decideWithItems(this.bags, this.moment(at - t), skill), at };
    return { ...shotFor(this.spec, this.moment(at - t), this.popped, skill, this.rng), at };
  }

  private decideWithItems(bags: Bags, moment: Moment, skill: Skill): { aim: Aim; pull: number } {
    const { slot, rng, spec, trouble } = this;
    const { wants, sees } = ITEMS.computer[this.cfg.difficulty];
    if (bags.isFull(slot)) this.raise(slot);
    const held = bags.holds(slot).length;
    if (held > 0 && !bags.isSet(slot) && (held > 1 || rng() < 0.5)) bags.press(slot);
    const [feels, spots, goes] = [rng() < sees, rng() < sees, rng() < wants];
    const most = spots ? trouble.most : 1;
    // What it does not see it reckons without.
    const { aim, pull } = shotFor(spec, feels ? moment : { ...moment, air: this.airs[this.target]! }, this.popped, skill, rng, most);
    if (!goes || !this.boxThere || this.sent || bags.isGreat(slot)) return { aim, pull: Math.min(pull, trouble.most) };
    // Off by as much as it would be from the middle, but around the box.
    const right = rightAim(spec, this.wind(), moment.clock, pull);
    const box = aimAtBox(spec, this.box!, pull, windAt(moment.air, moment.since));
    return { aim: { yaw: box.yaw + aim.yaw - right.yaw, pitch: box.pitch + aim.pitch - right.pitch }, pull };
  }

  private count(ev: GameEvent[]): void {
    const { out: shot, arrow, facts, bend, more } = this.shot!;
    const better = (o: Outcome): number => (o.points > 0 ? Math.min(10, o.points + this.spell.better) : 0);
    const out = this.bags ? { ...shot, points: better(shot) } : shot;
    const { points, what, dx, dy } = out;
    const { slot } = this;
    const { golden } = facts;
    ev.push({ type: 'arrow', arrow: facts });
    const mine = this.scores.get(slot)![this.target]!;
    const one = golden ? 2 * points : points;
    const extra = this.bags ? this.countMore(out, more, better, golden) : 0;
    const worth = one + extra;
    mine.push(worth);
    if (facts.ai) this.byComputer += worth;
    if (what === 'target') this.stuck.push({ slot, dx: dx!, dy: dy!, golden });
    if (what === 'ground' || what === 'hedge') this.lost.push({ slot, pos: short(out.pos), way: short(wayAt(arrow, out.t)), golden, hedge: what === 'hedge' });
    if (what === 'balloon') {
      this.popped.push(out.balloon!);
      const down = landing(arrow);
      this.beyond = { arrow, from: out.t, until: down.t, pos: down.pos, bend };
    }
    const lifted = points > shot.points;
    const call = extra > 0 ? `${one} + ${extra}` : lifted ? `FIRE! ${one} points` : callFor(out, mine, golden);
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
    if (this.bags) this.fill(ev, filledBy(shot.points, this.targets.length * ARROWS));
    if (points > 0 && this.ctrl[slot] === 'human') {
      ev.push({ type: 'buzz', slot, kind: points === 10 ? 'ten' : 'arrow', quality: points >= 8 ? 'perfect' : points >= 5 ? 'good' : 'weak' });
    }
  }

  /** What the arrows beside the first one, and the rain, are worth. They stay where they hit. */
  private countMore(out: Outcome, more: readonly More[], better: (o: Outcome) => number, golden: boolean): number {
    const { slot, spec, popped } = this;
    let sum = 0;
    for (const { arrow, out: o } of more) {
      sum += better(o) * (golden ? 2 : 1);
      if (o.what === 'target') this.stuck.push({ slot, dx: o.dx!, dy: o.dy!, golden });
      if (o.what === 'ground' || o.what === 'hedge') this.lost.push({ slot, pos: short(o.pos), way: short(wayAt(arrow, o.t)), golden, hedge: o.what === 'hedge' });
      if (o.what === 'balloon') popped.push(o.balloon!);
    }
    if (!this.spell.rain) return sum;
    // Around where the first one crossed the target's plane, or would have but for a hedge or a kite; one that came down before that has the rain in the grass.
    const { arrow, out: first } = this.shot!;
    const { clock } = this;
    const at = crossing(arrow, spec, clock - first.t);
    const c = centreAt(spec, clock);
    const right = rightOf(spec);
    const beside = (p: Vec3): number => (p.x - c.x) * right.x + (p.z - c.z) * right.z;
    const [x, y] = at ? [at.dx, at.dy] : [beside(first.pos), -c.y];
    const left = (spec.balloons ?? []).map((b, i) => ({ r: b.r, i, p: balloonAt(spec, i, clock, this.wind()) })).filter(({ i }) => !popped.includes(i) && i !== out.balloon);
    this.rain = rainAround(x, y, () => this.bags!.roll(), spec.balloons ? () => false : undefined).map((d) => {
      const drop: Drop = { ...d, dx: cm(d.dx), dy: cm(d.dy), at: cm(d.at) };
      const k = left.findIndex(({ r, p }) => Math.hypot(d.dx - beside(p), d.dy - (p.y - c.y)) <= r);
      return k < 0 ? drop : { ...drop, hits: true, pops: left.splice(k, 1)[0]!.i }; // gone as it gets there
    });
    return sum + ITEMS.rain.points * this.rain.filter((d) => d.hits).length;
  }

  /** The balloons that the rain has met by now. */
  private popRain(sec: number, ev: GameEvent[] = []): void {
    for (const d of this.rain ?? []) {
      if (d.pops === undefined || d.at > sec || this.popped.includes(d.pops)) continue;
      this.popped.push(d.pops);
      ev.push({ type: 'fx', name: 'pop' });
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
    this.popRain(Infinity);
    if (this.rain && !this.spec.balloons) for (const d of this.rain) if (d.hits) this.stuck.push({ slot: this.slot, dx: mm(d.dx), dy: mm(d.dy), golden: true });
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
    this.meet();
    ev.push(...this.news.splice(0));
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
      // With items there may be many more; no more than these are drawn (render/target.ts), and a moment has to fit into one packet.
      stuck: this.bags ? this.stuck.slice(-SEEN.stuck) : this.stuck, lost: this.bags ? this.lost.slice(-SEEN.lost) : this.lost, scores: this.scores, result: this.result, ...(this.bags ? { items: this.itemsView(this.bags, t) } : {}), winners,
    };
  }

  private itemsView(bags: Bags, t: number): ItemsView {
    const { shot, spell, phase } = this;
    const on = phase === 'aim' || phase === 'fly';
    return {
      box: on && this.boxThere ? this.box : null,
      beside: shot?.more.map(({ arrow, out, bend }) => { const at = Math.min(t, out.t); return { pos: add(placeAt(arrow, at), scale(bend, at / out.t)), way: wayAt(arrow, at) }; }) ?? [],
      burns: spell.burns && phase !== 'aim', hole: this.hole, most: this.trouble.most, gusty: this.trouble.air !== null,
      great: phase === 'aim' ? bags.isGreat(this.slot) : spell.rain,
      rain: this.rain && phase === 'show' ? { drops: this.rain, sec: t } : null,
    };
  }

  get view(): GameView {
    const waiting = this.phase === 'aim';
    const winners = this.phase === 'over' ? this.winners() : null;
    const totals = this.slots.map((s) => String(this.total(s))).join(' \u2013 ');
    const nowhere = v3(0, 0, 0);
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
      ...(this.sent && waiting ? { sent: this.sent } : {}),
      winner: winners && teamOf(winners[0]!),
      skippable: this.skippable,
      ...(winners ? { winners } : {}),
      ball: null,
      contact: null,
      landing: null,
      threat: null,
      scene,
      // To the cm is enough at another screen: a moment has to fit into one packet, however many arrows there are.
      ...(this.bags ? { elsewhere: { ...scene, stuck: scene.stuck.map((s) => ({ ...s, dx: cm(s.dx), dy: cm(s.dy) })) } } : {}),
    };
  }
}

const turned = (yaw: number, pitch: number): Aim => ({ yaw: clamp(yaw, -MOST.yaw, MOST.yaw), pitch: clamp(pitch, -MOST.pitch, MOST.pitch) });

/** To the mm: of an arrow that only lies there, and is told to other screens all the time. */
const short = (p: Vec3): Vec3 => v3(mm(p.x), mm(p.y), mm(p.z));
const mm = (x: number): number => Math.round(x * 1000) / 1000;
const cm = (x: number): number => Math.round(x * 100) / 100;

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
