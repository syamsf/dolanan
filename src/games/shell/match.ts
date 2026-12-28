import type { GameConfig, GameEvent, GameMatch, GameView, PlayerInput } from '../../core/game.ts';
import type { Say } from '../../core/lang.ts';
import { createRng, type Rng } from '../../core/rng.ts';
import { teamOf } from '../../core/tally.ts';
import { v3 } from '../../core/vec.ts';
import type { TableKind, TableState } from '../../shared/protocol.ts';
import { decide, doubt, DOUBTS, LEVELS, sightOf, type Act, type Mood, type Way } from './dealer.ts';
import { chance, Memory } from './mind.ts';
import type { Job, Part, What } from './moves.ts';
import {
  alive, deal, eject, FULL, loadGun, newTable, nextUp, NORMAL, shoot, shuffle, startRound, take, takeable, use, whyNot,
  type ItemKind, type Round, type Seat, type ShellKind, type Shot, type Table, type Told,
} from './rules.ts';
import type { Charm } from './charms.ts';
import { countAt, countRound, countSec, countShot, START, type Count } from './score.ts';
import { FROM_STAND, PUMP_ALONE, STUCK, Work } from './work.ts';
import type { Key } from './words.ts';

/**
 * A round is called; things are dealt; the shells lie on the table; Dalang takes them in his cup, shakes it, puts it down and loads; someone's turn;
 * the gun is pointed; it is fired; points; the pump; somebody won the round; the match is over.
 */
export type PhaseName = 'round' | 'deal' | 'drop' | 'gather' | 'shake' | 'put' | 'fill' | 'turn' | 'aim' | 'shot' | 'count' | 'pump' | 'won' | 'over';

export interface ShellView {
  /** Match time, s. */
  t: number;
  /** `sec`: how long it lasts, 0 when nobody knows. */
  phase: { name: PhaseName; t: number; sec: number };
  round: Round;
  /** From 1, over the whole match. */
  load: number;
  /** Whose turn it is. */
  up: number;
  seats: Seat[];
  /** What was dealt before this load. */
  dealt: { slot: number; ids: number[]; lost: number }[];
  /** What goes into the gun, as it lies on the table: not the order it is fired in. */
  shown: ShellKind[];
  told: Told;
  inGun: number;
  /** How many are out in this load. */
  spent: number;
  /** What the only player has seen, by place from 1, the chamber. Empty when there are more: then it is on their phones only. */
  known: { place: number; kind: ShellKind }[];
  /** What is left by the count, on Easy. */
  rest: Told | null;
  aim: { by: number; at: number } | null;
  /** The barrel is short. */
  sawn: boolean;
  /** What the player looks at: 'item:<id>', 'at:<slot>', or 'take:<id>' with the glove. */
  focus: string | null;
  /** Why the thing they look at cannot be used now. */
  no: Key | null;
  /** A person plays the first seat. */
  human: boolean;
  /** How far the trigger is, by key, 0..1. */
  trigger: number;
  /** Someone chooses what to take with the glove `id`, for so long still, s. */
  taking: { by: number; id: number; left: number } | null;
  /** `id`: the thing in the hand; `take`: what the glove is after; `force`: how hard it was done, 0..1. */
  move: { by: number; job: Job; part: Part; id: number | null; take: number | null; k: number; along: number; speed: number; force: number; touch: boolean } | null;
  /** What was used last in this turn. `lamps`: how many more, `place`: of the shell a card told. */
  used: { by: number; kind: ItemKind; id: number; lamps?: number; place?: number } | null;
  points: number;
  charms: readonly Charm[];
  count: Count | null;
  /** Dalang's. */
  mood: Mood;
  /** The line below, and now and then a word to be called out. */
  say: Say;
  call: Say | null;
}

/** All in s. `shell`: how long the first one takes to push in, how much less each next one, and the least. `thing`: for each that is dealt. `take`: to choose with the glove. `ask`, `alone`: someone who does nothing is asked, and then the computer plays their turn. */
export const TIMES = {
  round: 2.2, deal: 1.2, thing: 0.25,
  drop: 4, gather: 1.65, shake: 1.65, put: 0.5, take: 0.76, shell: [0.74, 0.06, 0.46], turnGun: 0.42,
  aim: 2.37, live: 1.4, blank: 0.8, pumpAlone: PUMP_ALONE, stuck: STUCK, trigger: 0.6, won: 3,
  choose: 10, ask: 45, alone: 15,
} as const;
/** The heart beats at these moments while the gun is pointed, s. */
export const HEARTS = [0.85, 1.47] as const;

/** When each shell is pushed in, s into `fill`, and how long that takes. */
export function pushes(n: number): { from: number; sec: number }[] {
  const [first, less, least] = TIMES.shell;
  let from: number = TIMES.take;
  return Array.from({ length: n }, (_, i) => {
    const sec = Math.max(least, first - less * i);
    from += sec;
    return { from: from - sec, sec };
  });
}
/** So far through its push a shell clicks in. */
export const IN = 0.62;

/** For now there are only these two, whatever `cfg` says. */
const SLOTS = [0, 2] as const;
const STEP = 1 / 120;
/** Dalang shows how sure he is after so long, s. */
const SHOWS = 0.7;
/** The lamps are told so long after a bang, s. */
const TELLS = 0.3;
const LOOKS_SLY = 0.85;
/** The computer that chooses for a glove takes so long, s. */
const PICKS = 0.8;

interface Think { t: number; sec: number; act: Act }
/** A match that is set up otherwise: for tests, and later for the challenge. `things`: dealt at each load, by seat. `lamps`: in every round. */
export interface Own { load?: () => ShellKind[]; things?: (seats: readonly Seat[]) => ItemKind[][]; charms?: readonly Charm[]; round?: Round; lamps?: number }

/** Three rounds against Dalang, in slot 2. All timing is here, and what everyone may know; the order of the shells never leaves it. */
export class ShellMatch implements GameMatch {
  /** Each its own, so that none tells of another: what is loaded, how it lies on the table, what is dealt, what a card or a remedy does, and what the computer makes of it. */
  private readonly rngs: Record<'load' | 'shown' | 'deal' | 'luck' | 'toss', Rng>;
  private readonly table: Table;
  private readonly humans: Set<number>;
  private readonly minds: ReadonlyMap<number, Memory>;
  private readonly dalang: Way;
  /** Only one person plays: what they know may be on the screen. */
  private readonly single: boolean;
  private readonly easy: boolean;
  private readonly charms: readonly Charm[];
  private time = 0;
  private steps = 0;
  private phase: { name: PhaseName; steps: number; sec: number } = { name: 'round', steps: 0, sec: TIMES.round };
  private round: Round = 1;
  private load = 0;
  private up = 0;
  private dealt: ShellView['dealt'] = [];
  private shown: ShellKind[] = [];
  private inGun = 0;
  private aim: { by: number; at: number } | null = null;
  private short = false;
  private shot: Shot | null = null;
  private count: Count | null = null;
  private counted = 0;
  private points: number;
  /** What the player used in this round that costs points. */
  private cost = { teas: 0, matches: 0 };
  private focus: string | null = null;
  /** The thing the keys were at before they went to the gun. */
  private lastThing: string | null = null;
  private trigger: number | null = null;
  private work: Work | null = null;
  private taking: { by: number; id: number; t: number } | null = null;
  private used: ShellView['used'] = null;
  private think: Think | null = null;
  /** For so long the player whose turn it is has done nothing, s, and whether the computer plays it for them. */
  private idle = 0;
  private stand = false;
  private winner: number | null = null;
  private mood: Mood = 'calm';
  private say: Say = { key: 'watch' };
  private call: Say | null = null;
  private events: GameEvent[] = [];
  private paused = false;

  constructor(cfg: GameConfig, private readonly own: Own = {}) {
    const rng = (n: number): Rng => createRng(cfg.seed ^ n);
    this.rngs = { load: rng(0), shown: rng(0x5bd1e995), deal: rng(0x1b873593), luck: rng(0x38b34ae5), toss: rng(0x2c1b3c6d) };
    this.dalang = LEVELS[cfg.difficulty];
    this.easy = cfg.difficulty === 'easy';
    this.table = newTable(SLOTS);
    this.minds = new Map(SLOTS.map((slot, i) => [slot, new Memory(i === 0 ? 1 : this.dalang.keeps, rng(0x7a3c15 + slot))]));
    this.humans = new Set<number>(SLOTS.filter((s) => cfg.controllers[s] === 'human'));
    this.single = this.humans.size <= 1;
    this.charms = own.charms ?? [];
    this.points = this.charms.length > 0 ? 0 : START;
    this.newRound(own.round ?? (cfg.special ? 3 : 1));
  }

  private get t(): number { return this.phase.steps * STEP; }
  /** In the very step in which the phase becomes `sec` old. */
  private passed(sec: number): boolean { return this.t >= sec - 1e-9 && this.t - STEP < sec - 1e-9; }
  private seat(slot: number): Seat { return this.table.seats.find((s) => s.slot === slot)!; }
  private things(slot: number): Seat['items'] { return this.seat(slot).items; }
  private mind(slot: number): Memory { return this.minds.get(slot)!; }
  private isDalang(slot: number): boolean { return slot !== this.table.seats[0]!.slot; }
  /** One word for the player, another for Dalang. */
  private either(slot: number, his: Key, own: Key): Key { return this.isDalang(slot) ? his : own; }
  /** The others first, themselves last. */
  private aims(slot: number): number[] {
    const there = this.table.seats.filter(alive).map((s) => s.slot);
    return [...there.filter((s) => s !== slot), slot];
  }
  /** What a glove of theirs may take. */
  private takes(slot: number): Seat['items'] { return takeable(this.table, slot, this.mind(slot).ids); }
  /** A person plays them, and is there. */
  private plays(slot: number): boolean { return this.humans.has(slot) && !(this.stand && this.up === slot); }

  private fx(name: string, data: object): void { this.events.push({ type: 'fx', name, data }); }
  private buzz(slot: number, kind: TableKind): void {
    if (this.humans.has(slot)) this.events.push({ type: 'buzz', slot, kind });
  }
  private tell(key: Key, parts?: Say['parts']): Say { return parts ? { key, parts } : { key }; }

  // --- what players do ----------------------------------------------------

  setPaused(p: boolean): void {
    // What is let go meanwhile is not heard.
    if (p) for (const s of this.humans) this.letGo(s);
    this.paused = p;
  }

  setController(slot: number, c: 'human' | 'ai'): void {
    if (this.humans.has(slot) === (c === 'human')) return;
    if (c === 'human') this.humans.add(slot);
    else this.humans.delete(slot);
    if (this.up === slot) this.anew();
    // Whoever has it now goes on from where it is.
    if (this.work?.by === slot) this.work.handOver();
  }
  /** Someone else plays this turn now. */
  private anew(): void {
    this.focus = null;
    this.trigger = null;
    this.think = null;
    this.idle = 0;
    this.stand = false;
  }

  input(slot: number, i: PlayerInput): void {
    if (this.paused || !this.humans.has(slot)) return;
    if (i.kind === 'choose' || (i.kind === 'key' && i.down)) this.wakes(slot);
    if (i.kind === 'choose') this.choose(slot, i.what);
    else if (i.kind === 'reach') this.workOf(slot)?.reach(i.along);
    else if (i.kind === 'key') this.key(slot, i.key, i.down);
  }
  /** They are there after all. */
  private wakes(slot: number): void {
    if (this.up !== slot) return;
    if (this.stand) {
      this.anew();
      if (this.work?.by === slot) this.work.handOver();
    }
    if (this.idle >= TIMES.ask) this.say = this.tell('yourTurn');
    this.idle = 0;
  }

  /** They may choose what to do now. */
  private free(slot: number): boolean { return this.phase.name === 'turn' && this.up === slot && this.work === null && this.taking === null; }
  private workOf(slot: number): Work | null { return this.work?.by === slot && !this.work.move.done ? this.work : null; }

  private choose(slot: number, what: string): void {
    if (this.phase.name === 'count') return this.counting(true);
    const work = this.workOf(slot);
    if (work) {
      if (what === 'touch') work.touch = true;
      if (what === 'back') this.putBack(work);
      return;
    }
    const [is, no] = what.split(':');
    if (this.taking?.by === slot) {
      if (is === 'take') this.reachFor(Number(no));
      else if (is === 'back') this.gloveBack();
      return;
    }
    if (!this.free(slot)) return;
    this.trigger = null; // held by key, at what was chosen before
    if (is === 'item' && this.things(slot).some((x) => x.id === Number(no))) this.focus = this.lastThing = what;
    else if (is === 'at' && this.aims(slot).includes(Number(no))) this.pointAt(slot, Number(no));
    else if (is === 'use') this.pick(slot);
    else if (is === 'back') this.focus = null;
  }

  private key(slot: number, key: 'left' | 'right' | 'act' | 'back' | 'tab', down: boolean): void {
    if (!down) {
      if (key === 'act') this.letGo(slot);
      return;
    }
    if (this.phase.name === 'count') {
      if (key === 'act') this.counting(true);
      return;
    }
    const work = this.workOf(slot);
    if (work) {
      if (key === 'back') this.putBack(work);
      if (key === 'act') work.press();
      return;
    }
    if (this.taking?.by === slot) {
      if (key === 'back') this.gloveBack();
      else if (key === 'act') this.reachFor(Number(this.focus?.split(':')[1]));
      else this.along(this.takes(slot).map((x) => `take:${x.id}`), key === 'left' ? -1 : 1);
      return;
    }
    if (!this.free(slot)) return;
    if (key === 'act') {
      if (this.focus?.startsWith('item')) this.pick(slot);
      else if (this.focus) this.trigger ??= 0;
      return;
    }
    const held = this.trigger !== null;
    this.trigger = null;
    const things = this.things(slot).map((x) => `item:${x.id}`);
    const guns = this.aims(slot).map((s) => `at:${s}`);
    if (key === 'back') {
      if (!held) this.focus = null;
    } else if (key === 'tab') {
      if (this.focus?.startsWith('at') && things.length > 0) this.focus = things.find((x) => x === this.lastThing) ?? things[0]!;
      else this.along(guns, 1);
    } else this.along([...things, ...guns], key === 'left' ? -1 : 1);
    if (this.focus?.startsWith('item')) this.lastThing = this.focus;
  }
  /** Looks at the next one of these. */
  private along(all: readonly string[], way: 1 | -1): void {
    const at = this.focus === null ? -1 : all.indexOf(this.focus);
    this.focus = all[at < 0 ? (way > 0 ? 0 : all.length - 1) : (at + way + all.length) % all.length] ?? null;
  }

  private letGo(slot: number): void {
    if (this.up === slot) this.trigger = null;
    this.workOf(slot)?.letGo();
  }

  // --- things ---------------------------------------------------------------

  /** Takes up what is looked at. */
  private pick(slot: number): void {
    const id = Number(this.focus?.split(':')[1]);
    const thing = this.focus?.startsWith('item') ? this.things(slot).find((x) => x.id === id) : undefined;
    if (!thing) return;
    const no = whyNot(this.table, slot, thing.kind, this.mind(slot).ids);
    if (no) {
      this.say = this.tell(no);
      return;
    }
    if (thing.kind !== 'glove') return this.begin(slot, thing.kind, id);
    this.taking = { by: slot, id, t: 0 };
    this.focus = null;
    this.say = this.tell('choose');
  }

  /** `take`: what the glove is after; `bound`: it has to be used now. */
  private begin(by: number, job: Job, id: number | null, take: number | null = null, bound = false): void {
    this.focus = null;
    this.trigger = null;
    this.taking = null;
    this.work = new Work(by, job, id, take, bound);
    if (id === null) return;
    this.used = null;
    if (this.isDalang(by)) this.say = this.tell('hisUse', { i: job });
    if (!bound) this.fx('pick', { by, id, kind: job });
  }

  private putBack(work: Work): void {
    if (!work.back) return;
    this.work = null;
    this.fx('back', { by: work.by, kind: work.move.job });
  }

  private gloveBack(): void {
    this.taking = null;
    this.focus = null;
    this.say = this.tell('yourTurn');
  }
  private reachFor(id: number): void {
    const { by, id: glove } = this.taking!;
    if (!this.takes(by).some((x) => x.id === id)) return;
    this.say = this.tell(this.either(by, 'hisTurn', 'yourTurn'));
    this.begin(by, 'glove', glove, id);
  }
  private choosing(): void {
    const w = this.taking!;
    w.t += STEP;
    if (!this.plays(w.by) && w.t >= PICKS) return this.reachFor(this.takes(w.by)[0]!.id);
    if (w.t < TIMES.choose - 1e-9) return;
    const { items } = this.seat(w.by);
    items.splice(items.findIndex((x) => x.id === w.id), 1);
    this.table.used++;
    this.taking = null;
    this.focus = null;
    this.say = this.tell('wasted');
    this.fx('wasted', { by: w.by, id: w.id });
  }

  // --- time ---------------------------------------------------------------

  step(dt: number): GameEvent[] {
    if (this.paused) return [];
    this.time += dt;
    while ((this.steps + 1) * STEP <= this.time + 1e-9) {
      this.steps++;
      this.phase.steps++;
      this.tick();
    }
    const all = this.events;
    this.events = [];
    return all;
  }

  private go(name: PhaseName, sec = 0): void { this.phase = { name, steps: 0, sec }; }

  private tick(): void {
    const over = this.phase.sec > 0 && this.t >= this.phase.sec - 1e-9;
    switch (this.phase.name) {
      case 'round':
        if (over) this.newLoad();
        return;
      case 'deal':
        if (over) this.lay();
        return;
      case 'drop':
        if (!over) return;
        this.mood = 'sly';
        this.say = this.tell('shake');
        return this.go('gather', TIMES.gather);
      case 'gather':
        if (over) this.go('shake', TIMES.shake);
        return;
      case 'shake':
        if (over) this.go('put', TIMES.put);
        return;
      case 'put': {
        if (!over) return;
        this.say = this.tell('inGo');
        const last = pushes(this.table.shells.length).at(-1)!;
        return this.go('fill', last.from + last.sec + TIMES.turnGun);
      }
      case 'fill': return this.fill(over);
      case 'turn': return this.turn();
      case 'aim': return this.aiming(over);
      case 'shot': return this.after(over);
      case 'count': return this.counting(false);
      case 'pump': return this.working();
      case 'won':
        if (over) this.afterRound();
        return;
      case 'over':
    }
  }

  private newRound(round: Round): void {
    this.round = round;
    startRound(this.table, NORMAL[round]);
    if (this.own.lamps) for (const s of this.table.seats) s.lamps = s.max = this.own.lamps;
    this.cost = { teas: 0, matches: 0 };
    this.dealt = [];
    this.used = null;
    this.mood = 'calm';
    this.up = this.table.seats[0]!.slot;
    this.call = this.tell('roundCall', { r: round });
    this.say = this.tell(round === 3 ? 'lastRound' : 'watch');
    this.go('round', TIMES.round);
  }

  /** New things for everyone, if there are any, and then the shells. */
  private newLoad(): void {
    const { table } = this;
    this.up = table.seats[0]!.slot;
    this.mood = 'calm';
    this.call = null;
    this.used = null;
    const own = this.own.things?.(table.seats);
    const all = own ? own.map((kinds, i) => {
      const { slot, items } = table.seats[i]!;
      const got = kinds.map((kind) => ({ id: ++table.made, kind }));
      items.push(...got);
      return { slot, got, lost: 0 };
    }) : deal(table, this.rngs.deal);
    this.dealt = all.map(({ slot, got, lost }) => ({ slot, ids: got.map((x) => x.id), lost }));
    const most = Math.max(...all.map((d) => d.got.length + d.lost));
    if (most === 0) return this.lay();
    const mine = all[0]!;
    this.say = this.tell('deal', { n: mine.got.length });
    if (mine.lost > 0) {
      this.call = this.tell('fullCall', { n: FULL });
      this.say = mine.got.length > 0 ? this.tell('fullSome', { n: mine.got.length, x: mine.lost }) : this.tell('fullNone');
      this.buzz(mine.slot, 'bang');
    }
    this.fx('deal', { n: most });
    this.go('deal', TIMES.deal + TIMES.thing * most);
  }

  /** The shells of the next load lie on the table. */
  private lay(): void {
    const { table } = this;
    loadGun(table, this.rngs.load);
    if (this.own.load) {
      const kinds = this.own.load();
      table.shells = kinds.map((kind) => ({ id: ++table.made, kind, turned: false }));
      const live = kinds.filter((s) => s === 'live').length;
      table.told = { live, blank: kinds.length - live };
    }
    const { live, blank } = table.told;
    for (const m of this.minds.values()) m.newLoad(table.told);
    // From the numbers, not from the row: nothing of the order can get into it.
    this.shown = shuffle([...Array<ShellKind>(live).fill('live'), ...Array<ShellKind>(blank).fill('blank')], this.rngs.shown);
    this.load++;
    this.inGun = 0;
    this.short = false;
    this.call = null;
    this.say = this.tell('loaded', { l: live, b: blank });
    this.go('drop', TIMES.drop);
  }

  private fill(over: boolean): void {
    pushes(this.table.shells.length).forEach(({ from, sec }) => {
      if (!this.passed(from + sec * IN)) return;
      this.inGun++;
      this.fx('in', { n: this.inGun });
      for (const s of this.humans) this.buzz(s, 'tick');
    });
    if (over) this.newTurn(this.up, this.either(this.up, 'hisTurn', 'yourTurn'));
  }

  private newTurn(slot: number, say: Key): void {
    if (slot !== this.up) this.stand = false;
    this.up = slot;
    this.mood = 'calm';
    this.call = null;
    this.think = null;
    this.used = null;
    this.idle = 0;
    this.say = this.tell(say);
    this.go('turn');
  }

  private turn(): void {
    if (this.work) return this.working();
    if (this.taking) return this.choosing();
    if (!this.plays(this.up)) return this.thinking();
    this.idle += STEP;
    if (this.idle >= TIMES.ask - 1e-9 && this.idle - STEP < TIMES.ask - 1e-9) {
      this.say = this.tell('still');
      this.buzz(this.up, 'bang');
    }
    if (this.idle >= TIMES.ask + TIMES.alone) {
      this.anew();
      this.stand = true;
      return;
    }
    if (this.trigger === null) return;
    this.trigger += STEP;
    if (this.trigger >= TIMES.trigger - 1e-9 && this.focus?.startsWith('at')) this.pointAt(this.up, Number(this.focus.split(':')[1]));
  }

  private thinking(): void {
    const { up } = this;
    const his = this.isDalang(up);
    const memory = this.mind(up);
    if (!this.think) {
      const { act, sec, mood } = decide(sightOf(this.table, up, memory), his ? this.dalang : LEVELS.normal, this.rngs.toss);
      this.think = { t: 0, sec, act };
      if (his) this.mood = mood;
    }
    const { think } = this;
    think.t += STEP;
    if (his && think.act.do === 'shoot' && think.t >= SHOWS && think.t - STEP < SHOWS) {
      if (this.mood === 'think' && doubt(chance(memory.mind)) > DOUBTS) this.say = this.tell('hisDoubt');
      else if (this.mood === 'sure' && doubt(chance(memory.mind)) === 0) this.say = this.tell('hisSure');
    }
    if (think.t < think.sec) return;
    this.think = null;
    const { act } = think;
    if (act.do === 'shoot') return this.pointAt(up, act.at);
    this.begin(up, this.things(up).find((x) => x.id === act.id)!.kind, act.id, act.take ?? null);
  }

  private pointAt(by: number, at: number): void {
    const own = !this.isDalang(by);
    this.focus = null;
    this.trigger = null;
    this.used = null;
    this.aim = { by, at };
    if (this.isDalang(at)) this.mood = 'afraid';
    else this.mood = own ? 'calm' : 'sure';
    this.say = this.tell(by === at ? (own ? 'aimYouSelf' : 'aimHimSelf') : own ? 'aimYou' : 'aimHim');
    this.go('aim', TIMES.aim);
  }

  private aiming(over: boolean): void {
    const { by, at } = this.aim!;
    if (by === at && !this.isDalang(at) && this.passed(LOOKS_SLY)) this.mood = 'sly';
    if (HEARTS.some((sec) => this.passed(sec))) {
      this.fx('heart', { at });
      this.buzz(at, 'beat');
    }
    if (!over) return;
    const live = chance(this.mind(by).mind);
    const good = by === at ? 1 - live : live;
    const heavy = this.table.sawn && this.table.shells[0]!.kind === 'live';
    const wasDark = this.seat(at).dark;
    const shot = shoot(this.table, by, at);
    const bang = shot.kind === 'live';
    this.shot = shot;
    this.fx('shot', { by, at, kind: shot.kind, heavy });
    if (shot.lost > 0) this.lamps(at);
    if (!wasDark && this.seat(at).dark) this.fx('dark', { slot: at });
    for (const s of new Set([by, at])) this.buzz(s, bang ? 'bang' : 'click');
    this.call = this.tell(shot.kind);
    if (bang) this.mood = this.isDalang(at) ? 'hurt' : 'glad';
    else {
      this.mood = by === at && !this.isDalang(at) ? 'calm' : 'sure';
      this.say = this.tell(by !== at ? 'nothing' : this.either(by, 'hisSelfGood', 'selfGood'));
    }
    const well = by === at ? !bang : bang;
    this.count = well && !this.isDalang(by) && this.charms.length > 0 ? countShot({ at: by === at ? 'self' : 'other', good, spent: this.table.spent.length, used: this.table.used, streak: 0, lastLamp: this.seat(by).lamps === 1, first: this.table.spent.length === 0, wins: shot.out }, this.charms) : null;
    this.go('shot', bang ? TIMES.live : TIMES.blank);
  }
  private lamps(slot: number): void { this.fx('lamp', { slot, lamps: this.seat(slot).lamps }); }

  private after(over: boolean): void {
    const { at } = this.aim!;
    if (this.shot!.kind === 'live' && this.passed(TELLS)) this.say = this.lampsLeft(at);
    if (!over) return;
    if (this.count) this.toCount(this.count);
    else this.pump();
  }
  private lampsLeft(slot: number): Say {
    const { lamps, dark } = this.seat(slot);
    return dark ? this.tell(this.either(slot, 'darkHim', 'darkYou')) : this.tell(this.either(slot, 'lampsHim', 'lampsYou'), { n: lamps });
  }

  private toCount(c: Count): void {
    this.count = c;
    this.counted = 0;
    this.go('count', countSec(c));
  }

  /** Of a shot, or of a round. `skip`: what is left of it is not shown. */
  private counting(skip: boolean): void {
    const c = this.count!;
    const { done, total } = countAt(c, skip ? this.phase.sec : this.t);
    if (!skip) {
      while (this.counted < done) this.fx('step', { n: this.counted + 1, charm: c.steps[this.counted++]!.charm });
      if (total !== null && this.counted === done) {
        this.counted++; // so that it is told once
        this.fx('total', { total, n: done, size: Math.min(1, Math.max(0, Math.log10(total / 40) / 1.8)) });
      }
      if (this.t < this.phase.sec - 1e-9) return;
    }
    this.count = null;
    if (this.aim) {
      this.points += c.total;
      return this.pump();
    }
    this.points = c.total;
    this.nextRound();
  }

  private pump(): void {
    const { by } = this.aim!;
    this.call = null;
    if (!this.isDalang(by)) this.say = this.tell('pumpNow');
    this.go('pump');
    this.begin(by, 'pump', null);
  }

  // --- hands ---------------------------------------------------------------

  private working(): void {
    const w = this.work!;
    const did = w.step(STEP, this.plays(w.by));
    if (w.still === 0) this.idle = 0;
    if (did === 'free') {
      this.work = null;
      this.freed(w);
    } else if (did) this.did(w, did);
  }

  private did(w: Work, what: What): void {
    const { by, move } = w;
    const { job, k, speed } = move;
    if (what === 'open') {
      this.inGun--;
      const shell = eject(this.table, this.aim !== null);
      for (const m of this.minds.values()) m.out(shell);
      this.fx('open', { by, kind: shell.kind, speed });
      if (!this.aim) this.call = this.tell(shell.kind); // tipped out, for all to see
      return;
    }
    if (what === 'done') {
      if (job === 'pump') return this.fx('shut', { by, alone: w.alone });
      if (job === 'saw') this.stroke(w, 'stroke');
      return this.does(w);
    }
    this.stroke(w, what);
  }
  private stroke({ by, alone, move: { job, k, speed } }: Work, what: What): void {
    this.fx(what, { by, job, k, speed, alone });
    this.buzz(by, 'tick');
  }

  /** The movement is made: now the thing does what it does. */
  private does(w: Work): void {
    const { by } = w;
    const id = w.id!;
    const { table } = this;
    const memory = this.mind(by);
    if (w.take !== null) {
      const thing = take(table, by, id, w.take, memory.ids);
      if (!thing) throw new Error('nothing to take');
      this.fx('take', { by, id: thing.id, kind: 'glove', force: w.move.force, alone: w.alone });
      return;
    }
    const wasDark = this.seat(by).dark;
    const done = use(table, by, id, memory.ids, this.rngs.luck);
    if (!done) throw new Error('that cannot be used now');
    const { kind } = done;
    const his = this.isDalang(by);
    this.used = { by, kind, id };
    switch (done.kind) {
      case 'magnifier':
        memory.sees(1, done.shell);
        this.say = this.tell(his ? 'hisLook' : 'used_magnifier');
        break;
      case 'card':
        memory.sees(done.place, done.shell);
        this.used.place = done.place;
        this.say = this.tell(his ? 'hisCard' : 'used_card', { n: done.place });
        break;
      case 'matches':
        this.used.lamps = done.lit;
        this.say = this.tell(done.lit > 0 ? this.either(by, 'hisLit', 'lit') : 'litNone');
        if (done.lit > 0) this.lamps(by);
        if (!his) this.cost.matches++;
        break;
      case 'remedy':
        this.used.lamps = done.lamps;
        this.say = this.tell(done.lamps > 0 ? this.either(by, 'hisHealed', 'healed') : done.lamps < 0 ? this.either(by, 'hisPoison', 'poison') : 'litNone');
        if (done.lamps !== 0) this.lamps(by);
        if (!wasDark && this.seat(by).dark) {
          this.fx('dark', { slot: by });
          this.say = this.lampsLeft(by);
        }
        if (his) this.mood = done.lamps < 0 ? 'hurt' : 'glad';
        break;
      case 'cuffs':
        this.say = this.tell(his ? 'cuffedYou' : 'cuffedHim');
        this.buzz(done.at, 'bang');
        break;
      case 'coin':
        for (const m of this.minds.values()) m.turns();
        this.say = this.tell('turned');
        break;
      case 'saw':
        this.short = true;
        this.say = this.tell('sawn');
        this.fx('sawn', { by });
        break;
      case 'tea':
        if (!his) this.cost.teas++;
        this.say = his ? this.say : this.tell('pumpNow');
    }
    const { lamps, place } = this.used;
    this.fx('use', { by, kind, id, force: w.move.force, alone: w.alone, ...(lamps === undefined ? {} : { lamps }), ...(place === undefined ? {} : { place }) });
  }

  /** The hand is free again. */
  private freed(w: Work): void {
    const { job } = w.move;
    if (job === 'pump') return this.aim ? this.pumped() : this.tipped();
    if (w.take !== null) { // what was taken is used at once
      const thing = this.things(w.by).find((x) => x.id === w.take)!;
      return this.begin(w.by, thing.kind, thing.id, null, true);
    }
    if (job === 'tea') {
      this.begin(w.by, 'pump', null);
      this.work!.later(FROM_STAND);
      return;
    }
    if (!this.table.seats.every(alive)) return this.wonRound();
    this.idle = 0;
  }

  /** The shell went out without a shot: the same turn goes on. */
  private tipped(): void {
    this.call = null;
    if (this.table.shells.length === 0) return this.empty();
    this.idle = 0;
    if (!this.isDalang(this.up)) this.say = this.tell('yourTurn');
  }

  /** The shell is out after a shot: who is next? */
  private pumped(): void {
    const { by } = this.aim!;
    const { again } = this.shot!;
    this.aim = null;
    this.shot = null;
    this.short = false;
    if (!this.table.seats.every(alive)) return this.wonRound();
    if (this.table.shells.length === 0) return this.empty();
    if (again) return this.newTurn(by, this.either(by, 'hisSelfGood', 'selfGood'));
    const next = nextUp(this.table, by);
    if (next !== by) return this.newTurn(next, this.either(next, 'hisTurn', 'yourTurn'));
    this.newTurn(by, this.either(by, 'youSkip', 'heSkips'));
    this.fx('skip', { slot: this.aims(by)[0] });
  }

  private empty(): void {
    this.stand = false;
    this.newLoad();
  }

  // --- rounds -------------------------------------------------------------

  private get last(): boolean { return this.round === 3; }

  private wonRound(): void {
    const { slot } = this.table.seats.find(alive)!;
    const his = this.isDalang(slot);
    this.stand = false;
    this.used = null;
    this.winner = slot;
    this.mood = his ? 'glad' : 'hurt';
    this.call = this.tell(this.last ? (his ? 'loseMatch' : 'winMatch') : his ? 'loseRound' : 'winRound');
    this.say = this.call;
    this.fx('won', { by: this.table.seats.findIndex((s) => s.slot === slot), slot, last: this.last });
    this.go('won', TIMES.won);
  }

  private afterRound(): void {
    this.call = null;
    if (this.charms.length > 0) return this.nextRound();
    const won = !this.isDalang(this.winner!);
    if (this.last && !won) {
      this.points = 0;
      return this.nextRound();
    }
    const c = countRound({ won, pot: this.points, ...this.cost });
    if (c.steps.length > 0 || this.last) this.toCount(c);
    else this.nextRound();
  }

  private nextRound(): void {
    if (!this.last) {
      this.winner = null;
      return this.newRound((this.round + 1) as Round);
    }
    this.call = this.tell(this.isDalang(this.winner!) ? 'loseMatch' : 'winMatch');
    this.go('over');
    this.events.push({ type: 'match', team: teamOf(this.winner!) });
  }

  // --- what is to be seen --------------------------------------------------

  private moveView(): ShellView['move'] {
    if (!this.work) return null;
    const { by, id, take, touch, move: { job, part, k, along, speed, force } } = this.work;
    return { by, job, part, id, take, k, along, speed, force, touch };
  }

  /** Why what the player looks at cannot be used. */
  private get whyNot(): Key | null {
    const thing = this.focus?.startsWith('item') ? this.things(this.up).find((x) => `item:${x.id}` === this.focus) : undefined;
    return thing ? whyNot(this.table, this.up, thing.kind, this.mind(this.up).ids) : null;
  }

  /** What is said when it is over. */
  private get ending(): GameView['ending'] {
    const lost = this.isDalang(this.winner!);
    return { title: this.tell(lost ? 'loseMatch' : 'winMatch'), lines: [lost ? this.tell('lostPoints') : this.tell('keptPoints', { n: this.points })] };
  }

  private seen(slot: number): ShellView['known'] {
    return [...this.mind(slot).mind.seen].map(([at, kind]) => ({ place: at + 1, kind })).sort((a, b) => a.place - b.place);
  }

  private phoneOf(slot: number): TableState {
    const { seats } = this.table;
    const own = this.seat(slot);
    const work = this.work?.by === slot ? this.work : null;
    const taking = this.taking?.by === slot ? this.taking : null;
    const free = this.free(slot);
    const { ids } = this.mind(slot);
    const { name } = this.phase;
    const known = this.seen(slot);
    const say: Say = work ? this.tell(`do_${work.move.part}`)
      : taking ? this.tell('choose')
        : free ? this.tell(this.idle >= TIMES.ask || this.stand ? 'still' : 'yourTurn')
          : name === 'deal' ? this.say
            : this.tell(name === 'fill' ? 'inGo' : name === 'turn' && this.up !== slot ? 'hisTurn' : 'watch');
    return {
      do: work ? 'move' : taking ? 'take' : free ? 'choose' : 'watch',
      lamps: [own, ...seats.filter((s) => s !== own)].map((s) => [s.lamps, s.max]),
      items: own.items.map(({ id, kind }) => {
        const no = whyNot(this.table, slot, kind, ids);
        return { id, kind, ...(no ? { no } : {}) };
      }),
      aims: free ? this.aims(slot) : [],
      ...(work ? { move: { job: work.move.part, k: Math.floor(work.move.k * 20 + 1e-9) / 20, touch: work.touch, back: work.id !== null && !work.bound } } : {}),
      ...(taking ? { others: this.takes(slot).map(({ id, kind }) => ({ id, kind })), left: Math.max(0, Math.ceil(TIMES.choose - taking.t - 1e-9)) } : {}),
      ...(known.length > 0 ? { known } : {}),
      ...(own.items.length > 0 ? { full: [own.items.length, FULL] as [number, number] } : {}),
      say,
    };
  }

  get view(): GameView {
    const { seats, spent, told } = this.table;
    const { name, sec } = this.phase;
    const nowhere = v3(0, 0, 0);
    const lamps = seats.map((s) => s.lamps).join(' \u2013 ');
    const player = seats[0]!.slot;
    const gone = this.mind(player).mind.gone;
    const out = gone.filter((k) => k === 'live').length;
    const scene: ShellView = {
      t: this.steps * STEP, phase: { name, t: this.t, sec }, round: this.round, load: this.load, up: this.up,
      seats: seats.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i })) })), dealt: this.dealt,
      shown: this.shown, told: { ...told }, inGun: this.inGun, spent: spent.length,
      known: this.single ? this.seen(player) : [], rest: this.easy ? { live: told.live - out, blank: told.blank - (gone.length - out) } : null,
      aim: this.aim, sawn: this.short, focus: this.focus, no: this.whyNot, human: this.humans.has(player), trigger: this.trigger === null ? 0 : Math.min(1, this.trigger / TIMES.trigger),
      taking: this.taking && { by: this.taking.by, id: this.taking.id, left: Math.max(0, TIMES.choose - this.taking.t) },
      move: this.moveView(), used: this.used,
      points: this.points, charms: this.charms, count: name === 'count' ? this.count : null, mood: this.mood, say: this.say, call: this.call,
    };
    return {
      phase: name,
      serveWaitSlot: null,
      // Not while their own shot or movement is half done.
      atServeBoundary: this.isDalang(this.up) || (this.work === null && this.taking === null && !['aim', 'shot', 'count', 'pump'].includes(name)),
      paused: this.paused,
      players: seats.map(({ slot }) => ({ slot, team: teamOf(slot), pos: nowhere, swinging: 0, owner: slot === this.up })),
      scoreLabel: lamps,
      hudScore: { games: null, points: [String(seats[0]!.lamps), String(seats[1]!.lamps)], serving: teamOf(this.up) },
      resultLabel: String(this.points),
      winner: name === 'over' ? teamOf(this.winner!) : null,
      ...(name === 'over' ? { ending: this.ending } : {}),
      ball: null, contact: null, landing: null, threat: null,
      phones: new Map([...this.humans].map((s) => [s, this.phoneOf(s)])),
      scene,
    };
  }
}
