import type { GameConfig, GameEvent, GameMatch, GameView, PlayerInput } from '../../core/game.ts';
import type { Say } from '../../core/lang.ts';
import { createRng, type Rng } from '../../core/rng.ts';
import { teamOf } from '../../core/tally.ts';
import { v3 } from '../../core/vec.ts';
import type { TableKind, TableState } from '../../shared/protocol.ts';
import { decide, doubt, DOUBTS, type Mood } from './dealer.ts';
import { byItself, Move, type Job } from './moves.ts';
import { eject, loadGun, newTable, shoot, shuffle, use, type Seat, type ShellKind, type Shot, type Table } from './rules.ts';
import { CHARMS, countAt, countSec, countShot, type CharmId, type Count } from './score.ts';
import type { Key } from './words.ts';

/** The shells lie on the table; Dalang takes them in his cup, shakes it, puts it down and loads; someone's turn; the gun is pointed; it is fired; points; the pump; and before a new load. */
export type PhaseName = 'drop' | 'gather' | 'shake' | 'put' | 'fill' | 'turn' | 'aim' | 'shot' | 'count' | 'pump' | 'over';

export interface ShellView {
  /** Match time, s. */
  t: number;
  /** `sec`: how long it lasts, 0 when nobody knows. */
  phase: { name: PhaseName; t: number; sec: number };
  /** From 1. */
  load: number;
  /** Whose turn it is. */
  up: number;
  seats: Seat[];
  /** What goes into the gun, as it lies on the table: not the order it is fired in. */
  shown: ShellKind[];
  told: { live: number; blank: number };
  inGun: number;
  /** How many were fired in this load. */
  spent: number;
  aim: { by: number; at: number } | null;
  /** The barrel is short. */
  sawn: boolean;
  /** What the player looks at: 'item:<id>' or 'at:<slot>'. */
  focus: string | null;
  /** How far the trigger is, by key, 0..1. */
  trigger: number;
  /** `id`: the thing in the hand. */
  move: { by: number; job: Job; id: number | null; k: number; along: number; speed: number; touch: boolean } | null;
  points: number;
  charms: readonly CharmId[];
  count: Count | null;
  /** Dalang's. */
  mood: Mood;
  /** The line below, and now and then a word to be called out. */
  say: Say;
  call: Say | null;
}

/** All in s. `shell`: how long the first one takes to push in, how much less each next one, and the least. `pumpAlone`, `stuck`: without progress for so long, the pump works by itself, and a finger may do it. */
export const TIMES = {
  drop: 4, gather: 1.65, shake: 1.65, put: 0.5, take: 0.76, shell: [0.74, 0.06, 0.46], turnGun: 0.42,
  aim: 2.37, live: 1.4, blank: 0.8, pumpAlone: 3, stuck: 4, trigger: 0.6, over: 2.5,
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
/** The hand takes hold of a thing first, and puts it away afterwards, s; the computer takes a little longer. */
const READY: Record<Job, number> = { saw: 0.45, pump: 0.42 };
const AFTER: Record<Job, number> = { saw: 0.5, pump: 0.26 };
const SLOWER = 0.25;
/** The computer's hand is so much slower. */
const CALM = 0.85;
/** A movement that got so much further made progress. */
const PROGRESS = 0.08;
/** With keys: held for longer than this it goes on by itself, s, and so fast the hand goes at most, reaches a second. */
const HELD = 0.2;
const QUICK = 20;
/** Dalang shows how sure he is after so long, s. */
const SHOWS = 0.7;
/** The lamps are told so long after a bang, s. */
const TELLS = 0.3;
const LOOKS_SLY = 0.85;

interface Work {
  by: number;
  id: number | null;
  move: Move;
  /** How long ago it began, and how long it is without progress, s. */
  t: number;
  still: number;
  mark: number;
  touch: boolean;
  /** Where the player's hand is. */
  hand: number;
  /** For how long it goes on by itself, s; null when it does not. */
  auto: number | null;
  /** By key: where the last tap sends the hand, and how long the key is held. */
  goal: number | null;
  held: number | null;
  /** Until the hand is free again, once it is done, s. */
  left: number;
}
interface Think { t: number; sec: number; self: boolean }
export interface OwnShells { /** for tests */ load?: () => ShellKind[] }

const clamp = (v: number, most: number): number => Math.min(most, Math.max(-most, v));

/** One turn after another against Dalang, in slot 2, without an end. All timing and every rule is here; the order of the shells never leaves it. */
export class ShellMatch implements GameMatch {
  /** Each its own, so that none tells of another: what is loaded, how it lies on the table, and Dalang's coin. */
  private readonly rngs: { load: Rng; shown: Rng; toss: Rng };
  private readonly table: Table;
  private readonly humans: Set<number>;
  /** Nobody plays: it is there to be looked at. */
  private readonly show: boolean;
  private time = 0;
  private steps = 0;
  private phase: { name: PhaseName; steps: number; sec: number } = { name: 'drop', steps: 0, sec: TIMES.drop };
  private load = 0;
  private up = 0;
  private shown: ShellKind[] = [];
  private told = { live: 0, blank: 0 };
  private inGun = 0;
  private aim: { by: number; at: number } | null = null;
  private short = false;
  private shot: Shot | null = null;
  private count: Count | null = null;
  private counted = 0;
  private points = 0;
  private focus: string | null = null;
  private trigger: number | null = null;
  private work: Work | null = null;
  private think: Think | null = null;
  private mood: Mood = 'calm';
  private say: Say = { key: 'watch' };
  private call: Say | null = null;
  private events: GameEvent[] = [];
  private paused = false;

  constructor(cfg: GameConfig, private readonly own: OwnShells = {}) {
    this.table = newTable(SLOTS);
    for (const s of this.table.seats) s.lamps = s.max = 3;
    this.humans = new Set<number>(SLOTS.filter((s) => cfg.controllers[s] === 'human'));
    this.show = this.humans.size === 0;
    this.rngs = { load: createRng(cfg.seed), shown: createRng(cfg.seed ^ 0x5bd1e995), toss: createRng(cfg.seed ^ 0x2c1b3c6d) };
    this.newLoad();
  }

  private get t(): number { return this.phase.steps * STEP; }
  /** In the very step in which the phase becomes `sec` old. */
  private passed(sec: number): boolean { return this.t >= sec - 1e-9 && this.t - STEP < sec - 1e-9; }
  private lampsOf(slot: number): number { return this.table.seats.find((s) => s.slot === slot)!.lamps; }
  private things(slot: number): Seat['items'] { return this.table.seats.find((s) => s.slot === slot)!.items; }
  private chance(): number { return this.table.shells.filter((s) => s.kind === 'live').length / this.table.shells.length; }
  /** The others first, themselves last. */
  private aims(slot: number): number[] {
    const there = this.table.seats.filter((s) => s.lamps > 0).map((s) => s.slot);
    return [...there.filter((s) => s !== slot), slot];
  }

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
    if (this.up === slot) {
      this.focus = null;
      this.trigger = null;
      this.think = null;
    }
    // Whoever has it now goes on from where it is.
    if (this.work?.by === slot) Object.assign(this.work, { hand: this.work.move.along, auto: null, goal: null, held: null, still: 0 });
  }

  input(slot: number, i: PlayerInput): void {
    if (this.paused || !this.humans.has(slot)) return;
    if (i.kind === 'choose') this.choose(slot, i.what);
    else if (i.kind === 'reach') this.reach(slot, i.along);
    else if (i.kind === 'key') this.key(slot, i.key, i.down);
  }

  /** They may choose what to do now. */
  private free(slot: number): boolean { return this.phase.name === 'turn' && this.up === slot && this.work === null; }
  private workOf(slot: number): Work | null { return this.work?.by === slot && !this.work.move.done ? this.work : null; }

  private choose(slot: number, what: string): void {
    if (this.phase.name === 'count') return this.counting(true);
    const work = this.workOf(slot);
    if (work) {
      if (what === 'touch') work.touch = true;
      if (what === 'back') this.putBack(work);
      return;
    }
    if (!this.free(slot)) return;
    this.trigger = null; // held by key, at what was chosen before
    const [is, no] = what.split(':');
    if (is === 'item' && this.things(slot).some((x) => x.id === Number(no))) this.focus = what;
    else if (is === 'at' && this.aims(slot).includes(Number(no))) this.pointAt(slot, Number(no));
    else if (is === 'use') this.use(slot);
    else if (is === 'back') this.focus = null;
  }

  private reach(slot: number, along: number): void {
    const work = this.workOf(slot);
    if (!work || !Number.isFinite(along)) return;
    work.hand = clamp(along, 1.25);
    work.goal = null;
  }

  private key(slot: number, key: 'left' | 'right' | 'act' | 'back', down: boolean): void {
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
      if (key !== 'act' || work.held !== null) return;
      work.held = 0;
      if (work.move.job === 'pump') work.auto ??= 0;
      else work.goal = work.goal === 1 ? -1 : 1;
      return;
    }
    if (!this.free(slot)) return;
    if (key === 'act') {
      if (this.focus?.startsWith('item')) this.use(slot);
      else if (this.focus) this.trigger ??= 0;
      return;
    }
    const held = this.trigger !== null;
    this.trigger = null;
    if (key === 'back') {
      if (!held) this.focus = null;
      return;
    }
    const all = [...this.things(slot).map((x) => `item:${x.id}`), ...this.aims(slot).map((s) => `at:${s}`)];
    const at = this.focus === null ? -1 : all.indexOf(this.focus);
    this.focus = all[key === 'right' ? (at + 1) % all.length : (at <= 0 ? all.length : at) - 1]!;
  }

  private letGo(slot: number): void {
    if (this.up === slot) this.trigger = null;
    const work = this.workOf(slot);
    if (!work || work.held === null) return;
    // After a tap the hand still goes to its end; after holding it stays where it is.
    if (work.held > HELD) Object.assign(work, { hand: work.move.along, goal: null });
    work.held = null;
  }

  private use(slot: number): void {
    const id = Number(this.focus?.split(':')[1]);
    if (!this.focus?.startsWith('item') || !this.things(slot).some((x) => x.id === id)) return;
    if (this.table.sawn) {
      this.say = this.tell('sawn_already');
      return;
    }
    this.begin(slot, 'saw', id);
    this.fx('pick', { by: slot, id });
  }

  private begin(by: number, job: Job, id: number | null): void {
    this.focus = null;
    this.trigger = null;
    this.work = { by, id, move: new Move(job), t: 0, still: 0, mark: 0, touch: false, hand: 0, auto: null, goal: null, held: null, left: AFTER[job] };
  }

  private putBack(work: Work): void {
    if (work.move.job !== 'saw') return;
    this.work = null;
    this.fx('back', { by: work.by });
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
      case 'over':
        if (over) this.newLoad();
    }
  }

  private newLoad(): void {
    const { table } = this;
    if (table.seats.some((s) => s.lamps === 0)) for (const s of table.seats) s.lamps = s.max;
    loadGun(table, createRng(0));
    // One turn, as in stage 1, until the match knows rounds: five shells, and a saw for the player.
    const lives = this.rngs.load() < 0.5 ? 2 : 3;
    const kinds = this.own.load?.() ?? shuffle(Array.from({ length: 5 }, (_, i): ShellKind => (i < lives ? 'live' : 'blank')), this.rngs.load);
    table.shells = kinds.map((kind) => ({ id: ++table.made, kind, turned: false }));
    const { items } = table.seats[0]!;
    if (items.length === 0) items.push({ id: ++table.made, kind: 'saw' });
    const live = kinds.filter((s) => s === 'live').length;
    const blank = kinds.length - live;
    this.told = { live, blank };
    // From the numbers, not from the row: nothing of the order can get into it.
    this.shown = shuffle([...Array<ShellKind>(live).fill('live'), ...Array<ShellKind>(blank).fill('blank')], this.rngs.shown);
    this.load++;
    this.inGun = 0;
    this.short = false;
    this.up = table.seats[0]!.slot;
    this.mood = 'calm';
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
    if (over) this.newTurn(this.up, false);
  }

  private newTurn(slot: number, again: boolean): void {
    const own = slot === this.table.seats[0]!.slot;
    this.up = slot;
    this.mood = 'calm';
    this.call = null;
    this.think = null;
    this.say = this.tell(again ? (own ? 'selfGood' : 'hisSelfGood') : own ? 'yourTurn' : 'hisTurn');
    this.go('turn');
  }

  private turn(): void {
    if (this.work) return this.working();
    if (this.humans.has(this.up)) {
      if (this.trigger === null) return;
      this.trigger += STEP;
      if (this.trigger >= TIMES.trigger - 1e-9) this.pointAt(this.up, Number(this.focus!.split(':')[1]));
      return;
    }
    const chance = this.chance();
    const own = this.up === this.table.seats[0]!.slot;
    if (!this.think) {
      const { self, sec, mood } = decide(chance, this.rngs.toss());
      this.think = { t: 0, sec, self };
      if (!own) this.mood = mood;
    }
    const { think } = this;
    think.t += STEP;
    if (!own && think.t >= SHOWS && think.t - STEP < SHOWS) {
      if (doubt(chance) > DOUBTS) this.say = this.tell('hisDoubt');
      else if (doubt(chance) === 0) this.say = this.tell('hisSure');
    }
    if (think.t < think.sec) return;
    this.think = null;
    const saw = this.show && !think.self && !this.table.sawn ? this.things(this.up)[0] : undefined;
    if (saw) {
      this.fx('pick', { by: this.up, id: saw.id });
      this.begin(this.up, 'saw', saw.id);
    } else this.pointAt(this.up, think.self ? this.up : this.aims(this.up)[0]!);
  }

  private pointAt(by: number, at: number): void {
    const own = by === this.table.seats[0]!.slot;
    this.focus = null;
    this.trigger = null;
    this.aim = { by, at };
    if (this.isDalang(at)) this.mood = 'afraid';
    else this.mood = own ? 'calm' : 'sure';
    this.say = this.tell(by === at ? (own ? 'aimYouSelf' : 'aimHimSelf') : own ? 'aimYou' : 'aimHim');
    this.go('aim', TIMES.aim);
  }
  private isDalang(slot: number): boolean { return slot !== this.table.seats[0]!.slot; }

  private aiming(over: boolean): void {
    const { by, at } = this.aim!;
    if (by === at && !this.isDalang(at) && this.passed(LOOKS_SLY)) this.mood = 'sly';
    if (HEARTS.some((sec) => this.passed(sec))) {
      this.fx('heart', { at });
      this.buzz(at, 'beat');
    }
    if (!over) return;
    const good = by === at ? 1 - this.chance() : this.chance();
    const heavy = this.table.sawn && this.table.shells[0]!.kind === 'live';
    const shot = shoot(this.table, by, at);
    const live = shot.kind === 'live';
    this.shot = shot;
    this.fx('shot', { by, at, kind: shot.kind, heavy });
    if (shot.lost > 0) this.fx('lamp', { slot: at, lamps: this.lampsOf(at) });
    for (const s of new Set([by, at])) this.buzz(s, live ? 'bang' : 'click');
    this.call = this.tell(shot.kind);
    if (live) this.mood = this.isDalang(at) ? 'hurt' : 'glad';
    else {
      this.mood = by === at && !this.isDalang(at) ? 'calm' : 'sure';
      this.say = this.tell(by !== at ? 'nothing' : this.isDalang(by) ? 'hisSelfGood' : 'selfGood');
    }
    const well = by === at ? !live : live;
    this.count = well && !this.isDalang(by) ? countShot({ at: by === at ? 'self' : 'other', good, spent: this.table.spent.length }, CHARMS) : null;
    this.go('shot', live ? TIMES.live : TIMES.blank);
  }

  private after(over: boolean): void {
    const { at } = this.aim!;
    if (this.shot!.kind === 'live' && this.passed(TELLS)) this.say = this.tell(this.isDalang(at) ? 'lampsHim' : 'lampsYou', { n: this.lampsOf(at) });
    if (!over) return;
    this.counted = 0;
    if (this.count) this.go('count', countSec(this.count));
    else this.pump();
  }

  /** `skip`: what is left of it is not shown. */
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
    this.points += c.total;
    this.count = null;
    this.pump();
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
    const { move } = w;
    if (move.done) {
      w.left -= STEP;
      if (w.left > 1e-9) return;
      this.work = null;
      if (move.job === 'pump') this.pumped();
      return;
    }
    const human = this.humans.has(w.by);
    w.t += STEP;
    w.still += STEP;
    if (w.t < READY[move.job] + (human ? 0 : SLOWER)) return;
    const did = move.to(this.handOf(w, human), STEP);
    if (move.k > w.mark + PROGRESS) {
      w.mark = move.k;
      w.still = 0;
    }
    if (w.still >= TIMES.stuck) w.touch = true;
    if (did) this.did(w, did);
  }

  /** Where the hand is now: as the phone or the keys say, or by itself. */
  private handOf(w: Work, human: boolean): number {
    const { move } = w;
    if (!human || (move.job === 'pump' && w.still >= TIMES.pumpAlone)) w.auto ??= 0;
    if (w.held !== null) w.held += STEP;
    let to = w.goal ?? w.hand;
    if (w.auto !== null) to = byItself(move.job, (w.auto += STEP * (human ? 1 : CALM)));
    else if (w.held !== null && w.held > HELD) to = byItself(move.job, w.held - HELD);
    else if (w.goal === null) return w.hand;
    return move.along + clamp(to - move.along, QUICK * STEP);
  }

  private did(w: Work, what: 'stroke' | 'open' | 'done'): void {
    const { by, move } = w;
    const { job, k, speed } = move;
    if (what === 'open') {
      this.inGun--;
      this.fx('open', { by, kind: eject(this.table, true).kind, speed });
      return;
    }
    if (what === 'stroke' || job === 'saw') {
      this.fx('stroke', { by, job, k, speed });
      this.buzz(by, 'tick');
    }
    if (what !== 'done') return;
    if (job === 'pump') return this.fx('shut', { by, alone: w.auto !== null });
    use(this.table, by, w.id!, new Set(), this.rngs.toss);
    this.short = true;
    this.say = this.tell('sawn');
    this.fx('sawn', { by });
  }

  /** The shell is out: who is next? */
  private pumped(): void {
    const { by } = this.aim!;
    const { again } = this.shot!;
    this.aim = null;
    this.shot = null;
    this.short = false;
    const out = this.table.seats.find((s) => s.lamps === 0);
    if (!out && this.table.shells.length > 0) {
      const { seats } = this.table;
      return this.newTurn(again ? by : seats[(seats.findIndex((s) => s.slot === by) + 1) % seats.length]!.slot, again);
    }
    this.mood = !out ? 'calm' : this.isDalang(out.slot) ? 'hurt' : 'glad';
    this.say = this.tell(!out ? 'again' : this.isDalang(out.slot) ? 'winRound' : 'loseRun');
    this.call = this.say;
    this.go('over', TIMES.over);
  }

  // --- what is to be seen --------------------------------------------------

  private moveView(): ShellView['move'] {
    if (!this.work) return null;
    const { by, id, touch, move: { job, k, along, speed } } = this.work;
    return { by, job, id, k, along, speed, touch };
  }

  private phoneOf(slot: number): TableState {
    const { seats, sawn } = this.table;
    const own = seats.find((s) => s.slot === slot)!;
    const work = this.work?.by === slot ? this.work : null;
    const free = this.free(slot);
    const { name } = this.phase;
    const say: Key = work ? `do_${work.move.job}` : free ? 'yourTurn' : name === 'fill' ? 'inGo' : name === 'turn' && this.up !== slot ? 'hisTurn' : 'watch';
    return {
      do: work ? 'move' : free ? 'choose' : 'watch',
      lamps: [own, ...seats.filter((s) => s !== own)].map((s) => [s.lamps, s.max]),
      items: own.items.map(({ id, kind }) => ({ id, kind, ...(sawn ? { no: 'sawn_already' } : {}) })),
      aims: free ? this.aims(slot) : [],
      ...(work ? { move: { job: work.move.job, k: Math.floor(work.move.k * 20 + 1e-9) / 20, touch: work.touch, back: work.move.job === 'saw' } } : {}),
      say: this.tell(say),
    };
  }

  get view(): GameView {
    const { seats, spent } = this.table;
    const { name, sec } = this.phase;
    const nowhere = v3(0, 0, 0);
    const lamps = seats.map((s) => s.lamps).join(' \u2013 ');
    const scene: ShellView = {
      t: this.steps * STEP, phase: { name, t: this.t, sec }, load: this.load, up: this.up,
      seats: seats.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i })) })),
      shown: this.shown, told: this.told, inGun: this.inGun, spent: spent.length, aim: this.aim, sawn: this.short,
      focus: this.focus, trigger: this.trigger === null ? 0 : Math.min(1, this.trigger / TIMES.trigger), move: this.moveView(),
      points: this.points, charms: CHARMS, count: name === 'count' ? this.count : null, mood: this.mood, say: this.say, call: this.call,
    };
    return {
      phase: name,
      serveWaitSlot: null,
      // Not while their own shot or movement is half done.
      atServeBoundary: this.isDalang(this.up) || (this.work === null && !['aim', 'shot', 'count', 'pump'].includes(name)),
      paused: this.paused,
      players: seats.map(({ slot }) => ({ slot, team: teamOf(slot), pos: nowhere, swinging: 0, owner: slot === this.up })),
      scoreLabel: lamps,
      hudScore: { games: null, points: [String(seats[0]!.lamps), String(seats[1]!.lamps)], serving: teamOf(this.up) },
      resultLabel: lamps,
      winner: null,
      ball: null, contact: null, landing: null, threat: null,
      phones: new Map([...this.humans].map((s) => [s, this.phoneOf(s)])),
      scene,
    };
  }
}
