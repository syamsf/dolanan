import { slotsOf, type ActFacts, type GameConfig, type GameEvent, type GameMatch, type GameView, type PlayerInput } from '../../core/game.ts';
import type { Say } from '../../core/lang.ts';
import { createRng, type Rng } from '../../core/rng.ts';
import { teamOf } from '../../core/tally.ts';
import { v3 } from '../../core/vec.ts';
import type { TableKind, TableState } from '../../shared/protocol.ts';
import { FriendsCourse, NormalCourse, RunCourse, type Course, type Fired } from './course.ts';
import { decide, doubt, DOUBTS, LEVELS, sightOf, type Act, type Mood } from './dealer.ts';
import { chance, isFog, learns, Memory, settled, type Load } from './mind.ts';
import type { Job, Part, What } from './moves.ts';
import { breaks, kept, offers, type Dare } from './dares.ts';
import { burst, crackerOf, doll, leeches, mirrors, readsChalk, returns, thirsty } from './tricks.ts';
import {
  alive, asks, beginner, COUNTS, countsAs, deal, eject, foeOf, left, loadGun, lookOf, newTable, nextUp, ruled, shoot, shuffle, sortOf, startRound, steal, take, takeable, takes, targets, use, whyNot, windy,
  loadedAs, type Answer, type Copied, type ItemKind, type Look, type MaskId, type Round, type Seat, type ShellKind, type Shot, type Special, type Table, type Told, type TrapKind, type Used,
} from './rules.ts';
import { HOOKS, type Charm, type CharmId } from './charms.ts';
import { accept, DAWN, isDawn, has, nextOwn, tempts, usedBy, WELL, type Run } from './run.ts';
import { MarketCourse } from './market.ts';
import { countAt, countSec, daring, type Count } from './score.ts';
import { lines, standsFor, type Moment } from './story.ts';
import { Visit, type StallView } from './visit.ts';
import { FROM_STAND, PUMP_ALONE, STUCK, Work } from './work.ts';
import { WORDS, type Key } from './words.ts';

/**
 * A round is called; things are dealt; the shells lie on the table; Dalang takes them in his cup, shakes it, puts it down and loads; someone's turn;
 * the gun is pointed; it is fired; points; the pump; somebody won the round; the match is over.
 * In a run there are also: Dalang dares the player; a mirror throws a shot back; what the chalk said is read; Dalang puts on his mask; he takes one of the player's things; he offers a bad bargain; the stall; go home or go on; and between all that the cloth tells a story.
 */
export type PhaseName = 'round' | 'deal' | 'drop' | 'gather' | 'shake' | 'put' | 'fill' | 'turn' | 'aim' | 'shot' | 'count' | 'pump' | 'mirror' | 'chalk' | 'won' | 'over' | 'mask' | 'steal' | 'stall' | 'ask' | 'dare' | 'bargain' | 'tale';

/** Of a trap everyone sees only a cloth. */
export type SeatView = Omit<Seat, 'trap'> & { cloth: boolean };

export interface ShellView {
  /** Match time, s. */
  t: number;
  /** `sec`: how long it lasts, 0 when nobody knows. */
  phase: { name: PhaseName; t: number; sec: number };
  round: Round;
  /** Of a run, from 1; null in the normal match. */
  night: number | null;
  /** Those Dalang wears this night, and whether he has them on. */
  masks: { ids: readonly MaskId[]; on: boolean } | null;
  /** From 1, over the whole match. */
  load: number;
  /** Whose turn it is. */
  up: number;
  /** People play each other: what they are called, and the rounds each has won, by seat; the slots of those who are out, first to last, and of those who play this round. Null against Dalang, who then only loads. */
  friends: { names: readonly string[]; wins: readonly number[]; out: readonly number[]; in: readonly number[] } | null;
  /** Turns go to the next seat, or to the one before. */
  way: 1 | -1;
  /** What somebody without a phone has seen, in their own turn: they have only the screen to look at. */
  shows: { slot: number; known: { place: number; kind: Look }[] } | null;
  seats: SeatView[];
  /** What lies under the only player's own cloth; null when more than one plays, or none. */
  mine: { trap: TrapKind | null } | null;
  /** What somebody wrote on the gun. */
  chalk: Table['chalk'];
  /** Shells that were added to this load; the only player knows their own. */
  more: (ShellKind | 'hidden')[];
  /** What was dealt before this load. */
  dealt: { slot: number; ids: number[]; lost: number }[];
  /** What goes into the gun, as it lies on the table: not the order it is fired in. In fog nobody can see which they are, but the player's own one is among them. */
  shown: (Look | 'hidden')[];
  /** What was loaded. Whoever has chili in their eyes is not to be shown it. */
  told: Load;
  inGun: number;
  /** How many are out in this load. */
  spent: number;
  /** What the only player has seen, by place from 1, the chamber. Empty when there are more: then it is on their phones only. */
  known: { place: number; kind: Look }[];
  /** What is left by the count, on Easy. */
  rest: Told | null;
  aim: { by: number; at: number } | null;
  /** What was fired, until the pump is done. */
  fired: Look | null;
  /** The barrel is short. */
  sawn: boolean;
  /** The next shell that is fired counts twice. */
  echo: boolean;
  /** What Dalang dares the player to, and whether they took it. */
  dare: { which: Dare; taken: boolean } | null;
  /** The black charm he holds out; `taken`: null until they answered. */
  bargain: { id: CharmId; taken: boolean | null } | null;
  /** Shells of the player's own. */
  own: readonly Special[];
  /** What the player looks at: 'item:<id>', 'at:<slot>', or 'take:<id>' with the glove; at the stall what Visit says; 'home' or 'on'; 'yes' or 'no'. */
  focus: string | null;
  /** Why the thing they look at cannot be used now. */
  no: Key | null;
  /** A person plays the first seat. */
  human: boolean;
  /** How far the trigger is, by key, 0..1. */
  trigger: number;
  /** Someone chooses what to take with the glove `id`, for so long still, s. */
  taking: { by: number; id: number; left: number } | null;
  /** What a thing asks before it is used: live or blank, which of their own goes, or whom it is for. `kind`: what it does. */
  asking: { by: number; id: number; what: Asked; kind: Copied } | null;
  /** `id`: the thing in the hand; `take`: what the glove is after; `force`: how hard it was done, 0..1; `age`, `over`: since the hand reached for it, and since it was done, s; `says`: what is written, or the shell that is added; `as`: what the carbon copies, once the hand has it. `secret`: Dalang lays a trap, and this says mirror whichever it is. `at`: whom handcuffs are for. */
  move: { by: number; job: Job; part: Part; secret: boolean; at: number | null; age: number; over: number; says: ShellKind | 'hidden' | null; as: Copied | null; id: number | null; take: number | null; k: number; along: number; speed: number; force: number; touch: boolean } | null;
  /** What was used last in this turn. `lamps`: how many more, `place`: of the shell a card told; `n`: what the dice show; `copy`: by carbon. */
  used: { by: number; kind: ItemKind; id: number | null; lamps?: number; place?: number; n?: number; copy?: true; /** Whom it was thrown at. */ at?: number } | null;
  points: number;
  charms: readonly Charm[];
  count: Count | null;
  /** What is counted: a shot, a shell that was tipped out, or the end of a round. */
  counts: 'shot' | 'tipped' | 'round' | null;
  /** What a shot at either would be multiplied by if it goes well, before the charms: on Easy, in a run. Null: it cannot go well. */
  odds: { self: number | null; other: number | null } | null;
  /** Until the gun goes off at the player, s, where a turn has a clock. */
  clock: number | null;
  stall: StallView | null;
  /** Friends are at the stall, everyone at a phone of their own: s until it closes, who is ready, by slot, and which of those at the keyboard chooses here now: then `stall`, `points` and `charms` are theirs. */
  market: { left: number; ready: readonly number[]; there: readonly number[]; for: number | null } | null;
  /** The night is won: home with so many points, or on: to the next one, to the dawn, or into his chair. */
  ask: { night: number; points: number; next: 'night' | 'dawn' | 'seat' } | null;
  /** What the cloth tells now, line by line. */
  tale: { moment: Moment; keys: readonly Key[]; at: number } | null;
  /** The thing Dalang goes for in this night. */
  wants: ItemKind | null;
  /** How many pieces of the player's shadow are back: 3 is all of it. */
  shadow: 0 | 1 | 2 | 3;
  /** The player sits in his chair. */
  seat: boolean;
  /** The night is won, and the next one has not come: its masks are gone, and after dawn he is too. */
  beaten: boolean;
  /** Dalang's. */
  mood: Mood;
  /** The line below, and now and then a word to be called out. */
  say: Say;
  call: Say | null;
}

/** All in s. `shell`: how long the first one takes to push in, how much less each next one, and the least. `thing`: for each that is dealt. `take`: to choose with the glove. `ask`, `alone`: someone who does nothing is asked, and then the computer plays their turn. `haste`: for a turn, with that mask. */
export const TIMES = {
  round: 2.2, deal: 1.2, thing: 0.25,
  drop: 4, gather: 1.65, shake: 1.65, put: 0.5, take: 0.76, shell: [0.74, 0.06, 0.46], turnGun: 0.42,
  aim: 2.37, live: 1.4, blank: 0.8, pumpAlone: PUMP_ALONE, stuck: STUCK, trigger: 0.6, won: 3,
  choose: 10, ask: 45, alone: 15,
  mask: 2.6, steal: 1.6, backed: 1.6, bargain: 1.8, salt: 1.9, honey: 1.7, echo: 1.6, haste: 20, market: 45, bought: 1.6, mirror: 2.4, chalk: 2, burst: 2.2, doll: 1.9,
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

/** So much longer the hand is busy with these: before, until the gun has come and is open, and after, s. A shaker is filled by the gun first, and the gun by it again. */
const LONGER: Partial<Record<ItemKind, { before?: number; after?: number }>> = {
  driver: { before: 0.35, after: 1.1 }, oil: { before: 0.35, after: 1.1 }, chalk: { before: 0.35, after: 0.3 }, spare: { before: 0.8, after: 0.4 }, shaker: { before: 1.1, after: 0.5 }, dice: { after: 1.7 }, bag: { after: 0.7 }, carbon: { after: 1.1 }, chili: { after: 0.6 },
};
/** A mirror rises for so long before it throws the shot back, s. */
export const RISES = 0.62;
/** Shells fall out of the gun into the shaker from so long after it was picked, s; and each takes so long. */
export const UNDER = 0.86;
export const FALLS = 0.17;

/** Where people play each other every one of these sentences names the one it is about. */
const NAMED: Partial<Record<Key, Key>> = {
  yourTurn: 'f_turn', still: 'f_still', aimYou: 'f_aim', aimYouSelf: 'f_aimSelf', selfGood: 'f_goesOn', heSkips: 'f_skip', pumpNow: 'f_pump', lampsYou: 'f_lamps', darkYou: 'f_dark',
  hisUse: 'f_use', used_magnifier: 'f_look', used_card: 'f_card', lit: 'f_lit', lit2: 'f_lit2', healed: 'f_healed', poison: 'f_poison', cuffedYou: 'f_cuffed',
};
/** The player and Dalang, whatever `cfg` says. */
const SLOTS = [0, 2] as const;
const QUESTIONS = { kind: 'which', thing: 'burnWhich', whom: 'whom' } as const satisfies Record<Asked, Key>;
const STEP = 1 / 120;
/** Those of the same name can be told apart. */
function apart(names: readonly string[]): string[] {
  const all: string[] = [];
  for (const name of names) {
    let own = name;
    for (let i = 2; all.includes(own); i++) own = `${name} ${i}`;
    all.push(own);
  }
  return all;
}
type Asked = 'kind' | 'thing' | 'whom';
/** Dalang shows how sure he is after so long, s. */
const SHOWS = 0.7;
/** The lamps are told so long after a bang, s. */
const TELLS = 0.3;
/** So much later when it was an echo: that is said first. */
const ECHOES = 0.8;
/** The leech drinks so long after the lamps were told, and is seen to for so long, s. */
const LEECH = { after: 0.6, sec: 0.9 } as const;
/** The player's own shell is told so long after the others, s. */
const OWN_IN = 1.9;
const LOOKS_SLY = 0.85;
/** The computer that chooses for a glove takes so long, s. */
const PICKS = 0.8;

/** What comes after a night that was won. */
const nextOf = (r: Run): 'night' | 'dawn' | 'seat' => (isDawn(r) ? 'seat' : r.night === DAWN - 1 ? 'dawn' : 'night');

interface Think { t: number; sec: number; act: Act }
/** The clock is heard in its last seconds. */
const LAST = 5;
/** It stands still while a movement got on so short a time ago, s. */
const GETS_ON = 0.6;
/** A line takes no tap before it has been there so long, s. */
const READS = 0.4;
/** What else there is to say when a night begins, so long after the first of it, s. */
const SAYS = 2.6;
/** The stall and a question take no tap before they have been there so long, s. */
const SETTLES = 0.6;
/** Nobody is there from the start: the computer goes on from the stall and goes home after so long, s. */
const DEMO = 2;
/** A match that is set up otherwise: for tests. `things`: dealt at each load, by seat. `lamps`: in every round. `run`: where a run begins; `seats`: what waits there from the first round on. `dares`: at each load; `tempt`: after each round. `story`: all of it, all but the opening, which was heard before, or none; `heard`: called when that was heard to its end, or silenced. */
export interface Own { run?: Partial<Run>; seats?: readonly Partial<Seat>[]; load?: () => Look[]; dares?: () => Dare | null; tempt?: () => CharmId | null; story?: 'all' | 'heard' | 'none'; heard?: () => void; things?: (seats: readonly Seat[]) => ItemKind[][]; charms?: readonly Charm[]; round?: Round; lamps?: number }

/** Three rounds against Dalang, in slot 2, or two to four people against each other. All timing is here, and what everyone may know; the order of the shells never leaves it. */
export class ShellMatch implements GameMatch {
  /** Each its own, so that none tells of another: what is loaded, how it lies on the table, what is dealt, what a card or a remedy does, and what the computer makes of it. */
  private readonly rngs: Record<'load' | 'shown' | 'deal' | 'luck' | 'toss' | 'run' | 'stall' | 'dare', Rng>;
  private readonly table: Table;
  private readonly humans: Set<number>;
  private readonly minds: ReadonlyMap<number, Memory>;
  /** What comes after what, and the points. */
  private readonly course: Course;
  /** The same, when it is a run. */
  private readonly run: RunCourse | null;
  /** The same, when people play each other. */
  private readonly friends: FriendsCourse | null;
  /** Slots of those who are out in this round, first to last. */
  private out: number[] = [];
  /** Who of them has no phone. */
  private readonly keys: ReadonlySet<number>;
  /** Only one person plays: what they know may be on the screen. */
  private readonly single: boolean;
  private readonly easy: boolean;
  private time = 0;
  private steps = 0;
  private phase: { name: PhaseName; steps: number; sec: number } = { name: 'round', steps: 0, sec: TIMES.round };
  private load = 0;
  private up = 0;
  private dealt: ShellView['dealt'] = [];
  private shown: ShellView['shown'] = [];
  private inGun = 0;
  private aim: { by: number; at: number } | null = null;
  private short = false;
  private shot: Shot | null = null;
  private count: Count | null = null;
  private counted = 0;
  /** What is counted: a shot, a shell that was tipped out, or the end of a round. */
  private countOf: 'shot' | 'tipped' | 'round' = 'shot';
  /** Shots in this load. */
  private shots = 0;
  private focus: string | null = null;
  /** The thing the keys were at before they went to the gun. */
  private lastThing: string | null = null;
  private trigger: number | null = null;
  private work: Work | null = null;
  private taking: { by: number; id: number; t: number } | null = null;
  private asking: { by: number; id: number; what: Asked; kind: Copied; take: number | null } | null = null;
  /** What the thing in the hand was told, and what it did last. */
  private given: Answer = {};
  private done: Used | null = null;
  /** Something else happens now, for so long, s, and nobody may do anything; `then`: what comes after it. */
  private lull: { left: number; then: () => void } | null = null;
  /** What the chalk said, to be told once the hand is free. */
  private read: ReturnType<typeof readsChalk> = null;
  private used: ShellView['used'] = null;
  private think: Think | null = null;
  /** For so long the player whose turn it is has done nothing, s, and whether the computer plays it for them. */
  private idle = 0;
  private stand = false;
  /** Of a run: its player's phone is gone, and everything waits for it. */
  private away = false;
  private masked = false;
  /** Left of this turn, s, with a clock. */
  private clock = 0;
  private visit: Visit | null = null;
  private visits = 0;
  /** Among friends: a visit for each, by slot, and who is ready. */
  private market: { visits: Map<number, Visit>; ready: Set<number> } | null = null;
  /** What he dares them to, once it is taken; `asked`: in this load; `first`: the turn that waits for the answer. */
  private dare: Dare | null = null;
  private asked = false;
  private daring: { which: Dare; say: Key } | null = null;
  private bargain: { id: CharmId; taken: boolean | null; left: number } | null = null;
  /** So many lamps the leech will light for this shot. */
  private leeching = 0;
  private tale: { moment: Moment; keys: readonly Key[]; at: number; then: () => void } | null = null;
  /** Nothing is told any more in this run. */
  private silent: boolean;
  private beaten = false;
  private winner: number | null = null;
  private mood: Mood = 'calm';
  private say: Say = { key: 'watch' };
  private call: Say | null = null;
  private events: GameEvent[] = [];
  private paused = false;

  constructor(cfg: GameConfig, private readonly own: Own = {}) {
    const rng = (n: number): Rng => createRng(cfg.seed ^ n);
    this.rngs = { load: rng(0), shown: rng(0x5bd1e995), deal: rng(0x1b873593), luck: rng(0x38b34ae5), toss: rng(0x2c1b3c6d), run: rng(0x297a2d39), stall: rng(0x4cf5ad43), dare: rng(0x6f1d2b97) };
    this.run = cfg.challenge ? new RunCourse(cfg.difficulty, this.rngs.run, own.run) : null;
    const there = slotsOf(cfg);
    const people = !this.run && there.length > 1 && there.every((s) => cfg.controllers[s] === 'human');
    const slots = people ? there : SLOTS;
    const names = apart(there.map((s, i) => cfg.names?.[s] ?? `${i + 1}`));
    this.friends = !people ? null : cfg.special ? new MarketCourse(this.rngs.run, names, newTable(there).full, own.round) : new FriendsCourse(this.rngs.run, names, own.round);
    this.keys = new Set(cfg.keys);
    this.course = this.run ?? this.friends ?? new NormalCourse(cfg.difficulty, own.round ?? (cfg.special ? 3 : 1), own.charms ?? []);
    this.easy = cfg.difficulty === 'easy';
    this.table = newTable(slots);
    this.minds = new Map(slots.map((slot, i) => [slot, new Memory(i === 0 ? 1 : this.course.way.keeps, rng(0x7a3c15 + slot))]));
    this.humans = new Set<number>(slots.filter((s) => cfg.controllers[s] === 'human'));
    this.single = this.humans.size <= 1;
    this.silent = this.run === null || own.story === 'none';
    const first = this.run?.run.night === 1 && this.run.run.round === 1 && own.story !== 'heard';
    if (first) this.recounts('start', () => this.newRound());
    else this.newRound();
  }

  private get t(): number { return this.phase.steps * STEP; }
  /** In the very step in which the phase becomes `sec` old. */
  private passed(sec: number): boolean { return this.t >= sec - 1e-9 && this.t - STEP < sec - 1e-9; }
  private seat(slot: number): Seat { return this.table.seats.find((s) => s.slot === slot)!; }
  private things(slot: number): Seat['items'] { return this.seat(slot).items; }
  private mind(slot: number): Memory { return this.minds.get(slot)!; }
  /** More than two play. */
  private get several(): boolean { return this.table.seats.length > 2; }
  /** There is nobody left to play against. */
  private get ended(): boolean { return left(this.table).length < 2; }
  /** He plays that seat: never where people play each other. */
  private isDalang(slot: number): boolean { return this.friends === null && slot !== this.table.seats[0]!.slot; }
  /** One word for the player, another for Dalang. */
  private either(slot: number, his: Key, own: Key): Key { return this.isDalang(slot) ? his : own; }
  private name(slot: number): string { return this.friends?.names[this.table.seats.findIndex((s) => s.slot === slot)] ?? ''; }
  /** What is said of `slot`, and of `at`: where people play each other by name, for all of them read it. */
  private of(slot: number, key: Key, parts?: Say['parts'], at = foeOf(this.table, slot).slot): Say {
    const named = this.friends && NAMED[key];
    if (!named) return this.tell(key, parts);
    const [name, name2] = [this.name(slot), this.name(at)];
    return this.tell(named, { ...parts, name, ...(WORDS[named][0].includes('{name2}') ? { name2 } : {}) });
  }
  /** A sentence about one of the friends, or two of them. */
  private by(key: Key, slot: number, parts?: Say['parts'], other?: number): Say { return this.tell(key, { ...parts, name: this.name(slot), ...(other === undefined ? {} : { name2: this.name(other) }) }); }
  /** The others first, themselves last. */
  private aims(slot: number): number[] {
    const there = this.table.seats.filter(alive).map((s) => s.slot);
    return [...there.filter((s) => s !== slot), slot];
  }
  /** Whom that thing of theirs could be for now, by the order of the seats. */
  private for(slot: number, kind: ItemKind): number[] {
    const may = targets(this.table, slot, kind === 'carbon' ? this.table.last ?? kind : kind).map((s) => s.slot);
    return this.aims(slot).filter((s) => may.includes(s));
  }
  /** What a thing asks them. */
  private asksOf(slot: number, kind: ItemKind): ReturnType<typeof asks> { return asks(kind, this.table.last, this.for(slot, kind).length > 1); }
  /** What a glove of theirs may take. */
  private takes(slot: number): Seat['items'] { return takeable(this.table, slot, this.mind(slot).ids); }
  /** A person plays them, and is there. */
  private plays(slot: number): boolean { return this.humans.has(slot) && !(this.stand && this.up === slot); }

  /** For the record only: never to be shown, as it says what somebody knew. */
  private acts(slot: number, what: string, of: Partial<ActFacts> = {}): void {
    const ai = !this.plays(slot);
    this.events.push({ type: 'act', act: {
      slot, ai, round: this.course.round, load: this.load, night: this.run?.run.night ?? null, what, target: null, live: null, sort: null, good: null, seen: null,
      lost: 0, lit: 0, left: this.table.shells.length, points: null, how: ai ? 'alone' : this.keys.has(slot) ? 'keys' : 'phone', took: null, ...of,
    } });
  }
  /** What the shots of a run brought, what was spent and on what, and the points when it was last looked at. */
  private readonly ledger = { earned: 0, spent: 0, bought: [] as string[], reached: 0 };
  private ran(kept: boolean | null): void {
    const { run } = this;
    if (!run) return;
    const { earned, spent, bought, reached } = this.ledger;
    this.events.push({ type: 'run', run: { slot: this.table.seats[0]!.slot, nights: run.run.won, points: kept === false ? reached : run.points, kept, charms: run.charms.map((c) => c.id), masks: [...run.masks], earned, spent, bought: [...bought] } });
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
    if (this.run && !this.isDalang(slot)) return this.waits(slot, c === 'ai');
    if (c === 'human') this.humans.add(slot);
    else this.humans.delete(slot);
    if (this.up === slot) this.anew();
    // Whoever has it now goes on from where it is.
    if (this.work?.by === slot) this.work.handOver();
  }
  /** All have gone: it waits for them. */
  private get deserted(): boolean { return this.friends !== null && this.humans.size === 0; }
  /** Nobody else plays somebody's run. */
  private waits(slot: number, away: boolean): void {
    this.letGo(slot);
    this.away = away;
    if (away) this.humans.delete(slot);
    else this.humans.add(slot);
    if (!away && this.work?.by === slot) this.work.handOver();
    this.idle = 0;
  }
  /** Someone else plays this turn now. */
  private anew(): void {
    this.focus = null;
    this.asking = null;
    this.trigger = null;
    this.think = null;
    this.idle = 0;
    this.stand = false;
  }

  input(slot: number, i: PlayerInput): void {
    if (this.paused || this.away || !this.humans.has(slot)) return;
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
    if (this.idle >= TIMES.ask && this.phase.name === 'turn') this.say = this.of(slot, 'yourTurn');
    this.idle = 0;
  }

  /** They may choose what to do now. */
  private free(slot: number): boolean { return this.phase.name === 'turn' && this.up === slot && this.work === null && this.taking === null && this.asking === null && this.lull === null; }
  private workOf(slot: number): Work | null { return this.work?.by === slot && !this.work.move.done ? this.work : null; }

  private choose(slot: number, what: string): void {
    if (this.phase.name === 'count') return this.counting(true);
    if (this.tale) return this.listens(what);
    if (this.market) return this.shops(slot, what);
    // A second tap, meant for the screen before, must not end a run or leave a stall that has just opened.
    if ((this.visit || ['ask', 'dare', 'bargain'].includes(this.phase.name)) && this.t < SETTLES) return;
    if (this.visit) return this.visit.choose(what) ? this.leave() : this.visited();
    if (this.phase.name === 'ask') return this.answer(what);
    if (this.phase.name === 'dare' || this.phase.name === 'bargain') return this.yesOrNo(what);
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
    if (this.asking?.by === slot) {
      if (is === 'back') this.gloveBack();
      else this.replies(what);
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
    if (this.market) return this.shopsByKey(slot, key);
    if (this.tale) return this.listens(key === 'act' ? 'next' : key === 'back' ? 'silence' : '');
    if (this.visit) return this.visit.key(key) ? this.leave() : this.visited();
    if (this.phase.name === 'ask') {
      if (key === 'act') this.answer(this.focus ?? '');
      else this.focus = key === 'back' ? null : this.focus === 'home' ? 'on' : 'home';
      return;
    }
    if (this.phase.name === 'dare' || this.phase.name === 'bargain') {
      if (key === 'back') this.focus = null;
      else if (key !== 'act') this.along(['yes', 'no'], key === 'left' ? -1 : 1);
      else if (this.t >= SETTLES) this.yesOrNo(this.focus ?? '');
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
    if (this.asking?.by === slot) {
      if (key === 'back') this.gloveBack();
      else if (key === 'act') this.replies(this.focus ?? '');
      else this.along(this.answers, key === 'left' ? -1 : 1);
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
      if (!this.friends) this.say = this.tell(no); // else it is on their own phone
      return;
    }
    this.given = {};
    const what = this.asksOf(slot, thing.kind);
    if (what === null) return this.begin(slot, thing.kind, id);
    if (what !== 'theirs') return this.questions(slot, id, thing.kind, null);
    this.taking = { by: slot, id, t: 0 };
    this.focus = null;
    this.say = this.friends ? this.of(slot, 'hisUse', { i: thing.kind }) : this.tell('choose');
  }

  /** A thing has to be told something first. `take`: it is still the other one's. */
  private questions(by: number, id: number, kind: ItemKind, take: number | null): void {
    const real = kind === 'carbon' ? this.table.last! : kind;
    const what = this.asksOf(by, real) as Asked;
    this.taking = null;
    this.focus = null;
    this.asking = { by, id, what, kind: real, take };
    // Of several it is on their own phone only, as with the glove.
    this.say = what === 'whom' ? this.of(by, 'hisUse', { i: kind }) : this.tell(QUESTIONS[what]);
  }
  /** All that may be answered. */
  private get answers(): string[] {
    const a = this.asking!;
    if (a.what === 'whom') return this.for(a.by, a.kind).map((s) => `at:${s}`);
    return a.what === 'kind' ? ['live', 'blank'] : this.things(a.by).filter((x) => x.id !== a.id).map((x) => `gives:${x.id}`);
  }
  private replies(what: string): void {
    if (!this.answers.includes(what)) return;
    const { by, id, take } = this.asking!;
    this.asking = null;
    this.given = what === 'live' || what === 'blank' ? { kind: what } : { [what.startsWith('at') ? 'at' : 'gives']: Number(what.split(':')[1]) };
    this.say = this.of(by, this.either(by, 'hisTurn', 'yourTurn'));
    this.begin(by, this.things(by).find((x) => x.id === id)!.kind, id, take);
  }

  /** `take`: what the glove is after; `bound`: it has to be used now. */
  private begin(by: number, job: Job, id: number | null, take: number | null = null, bound = false): void {
    this.focus = null;
    this.trigger = null;
    this.taking = null;
    this.asking = null;
    if (id !== null && !bound && this.dare && !this.isDalang(by) && breaks(this.dare, { do: 'use' })) {
      const { given } = this;
      const there = (x: number): boolean => this.things(by).some((y) => y.id === x);
      return this.backsOut(() => {
        // He may have taken the very thing, or what was to go with it.
        const { kind } = this.things(by).find((x) => x.id === id) ?? {};
        if (!kind || (given.gives !== undefined && !there(given.gives)) || whyNot(this.table, by, kind, this.mind(by).ids)) return this.goesOn();
        this.given = given;
        this.begin(by, job, id, take);
      });
    }
    this.work = new Work(by, job, id, take, bound);
    if (id === null) return;
    const { before = 0 } = LONGER[job as ItemKind] ?? {};
    this.work.later(before + (job === 'shaker' ? this.table.shells.length * FALLS : 0));
    this.used = null;
    this.call = null;
    const secret = this.secret(by, job);
    if ((this.isDalang(by) || this.friends) && !(bound && this.several)) this.say = secret ? this.friends ? this.by('f_trap', by) : this.tell('hisTrap') : this.of(by, 'hisUse', { i: job });
    if (!bound) this.fx('pick', secret ? { by, id: null, kind: 'mirror' } : { by, id, kind: job });
  }

  /** The player does not keep to the dare: he takes one of their things, and then they do what they were about to. */
  private backsOut(then: () => void): void {
    this.dare = null;
    const got = steal(this.table, this.rngs.dare);
    this.call = null;
    this.mood = 'sly';
    this.say = got ? this.tell('dareTook', { i: got.thing.kind }) : this.tell('dareOff');
    this.fx('backed', got ? { id: got.thing.id, kind: got.thing.kind, kept: got.kept } : { id: null });
    this.buzz(this.up, 'tick');
    this.lull = { left: TIMES.backed, then };
  }

  /** What Dalang puts under his cloth is told to nobody, and what a friend does to the others neither: their own phone says it. */
  private secret(by: number, job: Job): boolean { return (this.isDalang(by) || this.friends !== null) && (job === 'mirror' || job === 'cracker'); }

  private putBack(work: Work): void {
    if (!work.back) return;
    this.work = null;
    if (this.friends) this.say = this.of(work.by, 'yourTurn');
    this.backs(work);
  }

  private backs({ by, move: { job } }: Work): void { this.fx('back', { by, kind: this.secret(by, job) ? 'mirror' : job }); }

  private gloveBack(): void {
    this.taking = this.asking = null;
    this.focus = null;
    this.say = this.of(this.up, 'yourTurn');
  }
  private reachFor(id: number): void {
    const { by, id: glove } = this.taking!;
    const thing = this.takes(by).find((x) => x.id === id);
    if (!thing) return;
    if (this.asksOf(by, thing.kind)) return this.questions(by, glove, thing.kind, id);
    this.say = this.of(by, this.either(by, 'hisTurn', 'yourTurn'));
    this.begin(by, this.things(by).find((x) => x.id === glove)!.kind, glove, id);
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
    if (this.paused || this.away || this.deserted) return [];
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
        if (this.later && this.passed(SAYS)) this.say = this.later;
        this.laters.forEach((s, i) => { if (this.passed(TIMES.round + i * TIMES.bought)) this.say = s; });
        if (over && this.run && this.table.rules.masks.length > 0) return this.putOn();
        if (over) this.newLoad();
        return;
      case 'mask':
        if (over) this.newLoad();
        return;
      case 'deal':
        if (over) this.reaches();
        return;
      case 'steal':
        if (over) this.lay();
        return;
      case 'drop':
        if (this.table.own && this.passed(OWN_IN)) this.say = this.tell('ownIn', { k: this.table.own });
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
      case 'mirror':
        if (this.passed(RISES)) this.flash();
        if (this.passed(TELLS + 0.9)) this.say = this.ended || !this.thrown!.saved ? this.lampsLeft(this.aim!.by) : this.tell('umbrella');
        if (over) this.pump();
        return;
      case 'chalk':
        if (over) this.lull!.then();
        return;
      case 'won':
        if (over) this.afterRound();
        return;
      case 'stall':
        if (this.market) return this.selling(over);
        this.visit?.tick(STEP);
        if (this.passed(TIMES.round)) this.call = null; // the goods are behind it
        if (this.humans.size === 0 && this.passed(DEMO)) this.leave();
        return;
      case 'ask':
        if (this.humans.size === 0 && this.passed(DEMO)) this.answer('home');
        return;
      case 'dare':
        if (this.humans.size === 0 && this.passed(DEMO)) this.yesOrNo('no');
        return;
      case 'bargain':
        if (this.bargain!.taken === null) {
          if (this.humans.size === 0 && this.passed(DEMO)) this.yesOrNo('no');
          return;
        }
        this.bargain!.left -= STEP;
        if (this.bargain!.left <= 1e-9) this.stall(false);
        return;
      case 'tale':
        if (over) this.nextLine();
        return;
      case 'over':
    }
  }

  private newRound(): void {
    if (this.run && isDawn(this.run.run) && !this.risen) {
      this.risen = true;
      this.fx('dawn', {});
      return this.recounts('dawn', () => this.newRound());
    }
    const { rules, more, call, say, later, laters, first, seats } = this.course.begin();
    this.later = later ?? null;
    this.laters = laters ?? [];
    startRound(this.table, this.own.lamps ? { ...rules, lamps: this.own.lamps } : rules, more, first, seats);
    this.out = [];
    if (this.load === 0) this.own.seats?.forEach((own, i) => Object.assign(this.table.seats[i]!, own));
    this.minds.get(this.table.seats[1]!.slot)!.keeps = this.course.way.keeps;
    this.masked = false;
    this.dealt = [];
    this.used = null;
    this.mood = 'calm';
    this.up = this.table.seats[first ?? 0]!.slot;
    this.call = call;
    this.say = say;
    this.go('round', later ? SAYS * 2 : TIMES.round + this.laters.length * TIMES.bought);
  }

  /** What is said once the first has been read. */
  private later: Say | null = null;
  private laters: readonly Say[] = [];
  /** The dawn has been told of. */
  private risen = false;

  // --- the story ------------------------------------------------------------

  /** The cloth tells it, and then it goes on with `then`. It never comes in the middle of a round, and no chance hangs on it. */
  private recounts(moment: Moment, then: () => void): void {
    if (this.silent) return then();
    this.clear();
    this.tale = { moment, keys: lines(moment, this.run!.run), at: -1, then };
    this.call = null;
    this.fx('tale', { moment });
    this.nextLine();
  }
  private nextLine(): void {
    const { tale } = this;
    if (!tale) return;
    const now = tale.keys[++tale.at];
    if (now) {
      this.say = this.tell(now);
      this.fx('line', { n: tale.at });
      if (now === 'back1' || now === 'back2' || now === 'back3') this.fx('piece', { n: Number(now[4]) });
      if (now.startsWith('freed_')) this.fx('freed', { id: now.slice(6) });
      return this.go('tale', standsFor(now));
    }
    if (tale.moment === 'start') this.own.heard?.();
    this.tale = null;
    tale.then();
  }
  private listens(what: string): void {
    if (this.t < READS) return;
    if (what === 'next') return this.nextLine();
    if (what !== 'silence') return; // `skip` is a tap anywhere, to shorten a count
    const { then } = this.tale!;
    this.silent = true;
    this.tale = null;
    this.own.heard?.();
    then();
  }

  /** The last round of a night: he puts his mask on. */
  private putOn(): void {
    this.masked = true;
    this.mood = 'sly';
    {
      const [m, o] = this.run!.masks;
      this.call = o ? this.tell('twoCall', { m: m!, o }) : this.tell(m!);
    }
    this.say = this.tell('putOn');
    this.fx('mask', { ids: [...this.run!.masks] });
    this.go('mask', TIMES.mask);
  }

  /** New things for everyone, if there are any, and then the shells. */
  private newLoad(): void {
    const { table } = this;
    if (!this.friends || table.loads === 0) this.up = beginner(table); // between people the turn goes on
    this.mood = 'calm';
    this.call = null;
    this.used = null;
    this.dare = null;
    const own = this.own.things?.(table.seats);
    const all = own ? own.map((kinds, i) => {
      const { slot, items } = table.seats[i]!;
      const got = kinds.map((kind) => ({ id: ++table.made, kind }));
      items.push(...got);
      return { slot, got, lost: 0 };
    }) : deal(table, this.rngs.deal, this.course.more);
    if (this.run && has(this.run.run, 'sumur')) this.fx('well', { n: WELL });
    this.dealt = all.map(({ slot, got, lost }) => ({ slot, ids: got.map((x) => x.id), lost }));
    const most = Math.max(...all.map((d) => d.got.length + d.lost));
    if (most === 0) return this.reaches();
    const mine = all[0]!;
    this.say = this.tell('deal', { n: mine.got.length });
    const short = this.friends ? all.find((d) => d.lost > 0) : undefined;
    if (this.friends) this.say = this.tell('deal', { n: Math.max(...all.map((d) => d.got.length)) });
    if (short) {
      this.call = this.tell('f_full', { name: this.name(short.slot), n: table.full });
      for (const { slot, lost } of all) if (lost > 0) this.buzz(slot, 'bang');
    } else if (mine.lost > 0) {
      this.call = this.tell('fullCall', { n: table.full });
      this.say = mine.got.length > 0 ? this.tell('fullSome', { n: mine.got.length, x: mine.lost }) : this.tell('fullNone');
      this.buzz(mine.slot, 'bang');
    }
    this.fx('deal', { n: most });
    this.go('deal', TIMES.deal + TIMES.thing * most);
  }

  /** Long fingers: he helps himself, if there is anything. */
  private reaches(): void {
    const got = ruled(this.table.rules, 'fingers') ? steal(this.table, this.rngs.luck) : null;
    if (!got) return this.lay();
    const { thing: { id, kind }, kept } = got;
    this.call = null;
    this.mood = 'sly';
    this.say = this.tell(kept ? 'stole' : 'stoleGone', { i: kind });
    this.fx('steal', { id, kind, kept });
    this.buzz(this.table.seats[0]!.slot, 'tick');
    this.go('steal', TIMES.steal);
  }

  /** The shells of the next load lie on the table. */
  private lay(): void {
    const { table } = this;
    table.own = this.run && !this.own.load ? nextOwn(this.run.run, this.rngs.dare) : null;
    loadGun(table, this.rngs.load);
    if (this.own.load) {
      const looks = this.own.load();
      table.shells = looks.map((k) => ({ id: ++table.made, kind: countsAs(k), turned: false, spare: null, sort: k === 'live' || k === 'blank' ? null : k }));
      table.own = looks.find((k): k is Special => k === 'salt' || k === 'honey' || k === 'echo') ?? null;
      const theirs = looks.filter((k) => k !== table.own);
      const live = theirs.filter((k) => countsAs(k) === 'live').length;
      table.told = { live, blank: theirs.length - live };
    }
    this.asked = false;
    const { told } = this;
    for (const m of this.minds.values()) {
      m.newLoad(told);
      if (table.own) m.owns(COUNTS[table.own]);
    }
    // From the numbers, not from the row: nothing of the order can get into it.
    const gold = isFog(told) ? 0 : table.shells.filter((s) => s.sort === 'gold').length;
    const row: ShellView['shown'] = isFog(told) ? Array<'hidden'>(told.all).fill('hidden') : [...Array<Look>(told.live - gold).fill('live'), ...Array<Look>(gold).fill('gold'), ...Array<Look>(told.blank).fill('blank')];
    this.shown = isFog(told) && !table.own ? row : shuffle(table.own ? [...row, table.own] : row, this.rngs.shown);
    this.load++;
    this.inGun = 0;
    this.shots = 0;
    this.short = false;
    this.call = null;
    this.say = isFog(told) ? this.tell('fogLoaded', { n: told.all }) : this.tell(gold > 0 ? 'loadedGold' : 'loaded', { l: told.live, b: told.blank });
    this.go('drop', TIMES.drop);
  }

  /** One of the friends in front of the screen has chili in their eyes: it does not say any more what is in the gun. */
  private get burnt(): boolean { return this.friends !== null && this.table.seats.some((s) => s.blind && alive(s)); }
  /** What everyone may know of the load. */
  private get told(): Load {
    const { rules, told } = this.table;
    return ruled(rules, 'fog') ? { all: told.live + told.blank } : { ...told };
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

  /** Before the first turn of the player's in a load he may dare them to something. */
  private dares(say: Key): boolean {
    if (!this.run || this.asked || this.isDalang(this.up)) return false;
    this.asked = true;
    const which = this.own.dares ? this.own.dares() : offers({ load: this.table.loads, things: this.things(this.up).length }, this.rngs.dare);
    if (!which) return false;
    this.daring = { which, say };
    this.mood = 'sly';
    this.call = this.tell('dare');
    this.say = this.tell(`dare_${which}`);
    this.fx('dared', { which });
    this.go('dare');
    return true;
  }
  /** The answer to a dare or a bargain. */
  private yesOrNo(what: string): void {
    if (what !== 'yes' && what !== 'no') return;
    const taken = what === 'yes';
    if (this.daring) {
      const { which, say } = this.daring;
      this.daring = null;
      this.focus = null;
      this.dare = taken ? which : null;
      this.fx('dare', { which, taken });
      return this.newTurn(this.up, taken ? 'dareOn' : say);
    }
    const { bargain } = this;
    if (!bargain || bargain.taken !== null) return;
    this.focus = null;
    Object.assign(bargain, { taken, left: TIMES.bargain });
    if (taken) accept(this.run!.run, bargain.id);
    this.mood = taken ? 'glad' : 'calm';
    this.call = null;
    this.say = this.tell(taken ? 'bargainDone' : 'bargainLeft');
    this.fx('bargain', { id: bargain.id, taken });
  }

  private newTurn(slot: number, say: Key, at?: number): void {
    if (slot !== this.up) this.stand = false;
    this.up = slot;
    this.used = null;
    if (this.dares(say)) return;
    this.mood = 'calm';
    this.call = null;
    this.think = null;
    this.used = null;
    this.idle = 0;
    this.clock = TIMES.haste;
    this.say = this.of(slot, say, undefined, at);
    this.go('turn');
  }

  /** This turn has a clock: only a player's, he never needs so long. */
  private get timed(): boolean { return ruled(this.table.rules, 'haste') && this.phase.name === 'turn' && !this.isDalang(this.up); }

  /** True: the time is up, and the gun goes off at them. */
  private ticks(): boolean {
    const { work } = this;
    if (this.lull) return false;
    if (work && (work.move.done || work.move.job === 'pump' || work.still < GETS_ON)) return false;
    const was = this.clock;
    this.clock -= STEP;
    const left = Math.ceil(was - 1e-9);
    if (left <= LAST && left < Math.ceil(was + STEP - 1e-9)) {
      this.fx('clock', { left });
      this.buzz(this.up, 'tick');
    }
    if (this.clock > 1e-9) return false;
    if (work) {
      this.work = null;
      this.backs(work);
    }
    this.taking = this.asking = null;
    this.pointAt(this.up, this.up);
    this.say = this.tell('timeUp');
    return true;
  }

  private turn(): void {
    if (this.timed && this.plays(this.up) && this.ticks()) return;
    if (this.lull) {
      this.lull.left -= STEP;
      if (this.lull.left > 1e-9) return;
      const { then } = this.lull;
      this.lull = null;
      return then();
    }
    if (this.work) return this.working();
    if (this.taking) return this.choosing();
    if (!this.plays(this.up)) return this.thinking();
    this.idle += STEP;
    if (this.idle >= TIMES.ask - 1e-9 && this.idle - STEP < TIMES.ask - 1e-9) {
      this.say = this.of(this.up, 'still');
      this.buzz(this.up, 'bang');
    }
    if (!this.run && this.idle >= TIMES.ask + TIMES.alone) {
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
      const { act, sec, mood } = decide(sightOf(this.table, up, memory), his ? this.course.way : LEVELS.normal, this.rngs.toss);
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
    this.given = act.answer ?? {};
    this.begin(up, this.things(up).find((x) => x.id === act.id)!.kind, act.id, act.take ?? null);
  }

  private pointAt(by: number, at: number): void {
    const own = !this.isDalang(by);
    this.focus = null;
    this.trigger = null;
    if (own && this.dare && breaks(this.dare, { do: 'shoot', self: by === at })) return this.backsOut(() => this.pointAt(by, at));
    this.used = null;
    this.aim = { by, at };
    if (this.isDalang(at)) this.mood = 'afraid';
    else this.mood = own ? 'calm' : 'sure';
    this.say = this.of(by, by === at ? (own ? 'aimYouSelf' : 'aimHimSelf') : own ? 'aimYou' : 'aimHim', undefined, at);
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
    const shell = this.table.shells[0]!;
    const heavy = shell.kind === 'live' && sortOf(shell) !== 'salt' && takes(this.table, shell) > 1;
    const [wasDark, left, seen] = [this.seat(at).dark, this.table.shells.length, this.mind(by).mind.seen.has(0)];
    const shot = shoot(this.table, by, at, this.rngs.luck);
    const bang = shot.kind === 'live';
    this.shot = shot;
    const { sort, echoed } = shot;
    this.fx('shot', { by, at, kind: shot.kind, sort, echoed, heavy });
    if (shot.lost > 0 || shot.lit > 0) this.lamps(at);
    if (sort === 'salt') this.fx('salted', { from: at, to: this.aims(at)[0], ids: shot.items.map((x) => x.id) });
    if (sort === 'honey') this.fx('honeyed', { slot: at, lit: shot.lit });
    if (sort === 'echo') this.fx('echo', { on: this.table.echo });
    this.hit(at, shot.lost, shot.saved);
    this.falls(at);
    if (!wasDark && this.seat(at).dark) this.fx('dark', { slot: at });
    for (const s of new Set([by, at])) this.buzz(s, bang ? 'bang' : 'click');
    this.call = this.tell(sort ?? shot.kind);
    if (bang) this.mood = this.isDalang(at) ? 'hurt' : 'glad';
    else {
      this.mood = by === at && !this.isDalang(at) ? 'calm' : 'sure';
      this.say = this.of(by, by !== at ? 'nothing' : this.either(by, 'hisSelfGood', 'selfGood'));
      if (sort === 'honey') this.mood = this.isDalang(at) ? 'glad' : 'calm';
    }
    const well = by === at ? !bang : bang;
    if (echoed && (bang || sort === 'honey' || well)) this.say = this.tell('echoed');
    const first = this.shots++ === 0;
    const fired: Fired | null = well ? { at: by === at ? 'self' : 'other', good, first, wins: shot.out, gold: sort === 'gold', echoed, dare: this.dare, ...this.sofar(by) } : null;
    const earned = fired && this.friends ? this.friends.earns(this.table.seats.findIndex((s) => s.slot === by), fired) : null;
    this.count = this.isDalang(by) ? null : this.course.shot(fired);
    if (!this.isDalang(by) && this.dare) this.dare = kept(this.dare, 'shot');
    this.leeching = !this.isDalang(by) && this.run !== null && has(this.run.run, 'lintah') ? thirsty(this.table, shot, by, at) : 0;
    if (this.count) this.ledger.earned += this.count.total;
    this.acts(by, 'shot', { target: at, live: bang, sort, good, seen, lost: shot.lost, lit: shot.lit, left, points: this.count?.total ?? earned });
    const sec = (sort === null || sort === 'gold' ? (bang ? TIMES.live : TIMES.blank) : TIMES[sort]) + (echoed ? ECHOES : 0);
    this.go('shot', Math.max(sec, this.leeching > 0 ? this.tells + LEECH.after + LEECH.sec : 0));
  }
  /** Of several: they are out, if they have nothing left, and the others go on. */
  private falls(slot: number): void {
    if (!this.several || alive(this.seat(slot)) || this.out.includes(slot)) return;
    this.out.push(slot);
    // What waited for them waits no more.
    Object.assign(this.seat(slot), { trap: null, doll: false });
    if (this.table.chalk?.by === slot) this.table.chalk = null;
    if (!this.ended) this.fx('out', { slot });
  }
  private hit(slot: number, lost: number, saved: boolean): void {
    if (this.isDalang(slot)) return;
    this.course.hit(lost, saved);
    if (saved) this.fx('saved', { slot });
  }
  /** What a shot of theirs is counted by, besides itself. */
  private sofar(slot: number): Pick<Fired, 'spent' | 'used' | 'lastLamp'> {
    return { spent: this.table.spent.length, used: this.table.paid, lastLamp: this.seat(slot).lamps === 1 };
  }
  private lamps(slot: number): void { this.fx('lamp', { slot, lamps: this.seat(slot).lamps }); }

  /** When it is said what a shot did, s into it. */
  private get tells(): number { return TELLS + (this.shot!.echoed ? ECHOES : 0); }
  /** What a shot did; null: that has been said already. */
  private tellsOf(at: number): Say | null {
    const { kind, sort, items, lit, lost, saved, echoed } = this.shot!;
    if (sort === 'salt') {
      const got = this.things(this.aims(at)[0]!).filter((x) => items.includes(x)).length;
      if (got === 0) return this.tell(items.length > 0 ? 'saltGone' : 'saltNone');
      return this.tell(got > 1 ? this.either(at, 'saltHim2', 'saltYou2') : this.either(at, 'saltHim', 'saltYou'));
    }
    if (sort === 'honey') return this.tell(windy(this.table) ? 'no_wind' : lit === 0 ? 'honeyFull' : lit > 1 ? this.either(at, 'honeyHim2', 'honeyYou2') : this.either(at, 'honeyHim', 'honeyYou'));
    if (sort === 'echo') return this.tell(this.table.echo ? 'echoOn' : 'echoLost');
    if (kind === 'blank') return echoed && at !== this.aim!.by ? this.tell('echoLost') : null;
    return !saved ? this.lampsLeft(at) : lost > 0 ? this.tell('umbrellaOne', { n: this.seat(at).lamps }) : this.tell('umbrella');
  }
  private after(over: boolean): void {
    const { by, at } = this.aim!;
    if (this.passed(this.shot!.kind === 'blank' && this.shot!.sort !== 'honey' ? TELLS : this.tells)) this.say = this.tellsOf(at) ?? this.say;
    if (this.leeching > 0 && this.passed(this.tells + LEECH.after)) {
      this.leeching = 0;
      const lit = leeches(this.table, this.shot!, by, at);
      this.fx('leech', { slot: by, lit });
      this.acts(by, 'leech', { lit });
      this.lamps(by);
      this.say = this.tell(lit > 1 ? 'leech2' : 'leech');
    }
    if (!over) return;
    if (this.count) this.toCount(this.count, 'shot');
    else this.bounce();
  }
  /** A mirror under the cloth of whoever was hit throws it back, once the shot has been counted. */
  private bounce(): void {
    const { by, at } = this.aim!;
    if (!mirrors(this.table, this.shot!, by, at)) return this.pump();
    this.call = null;
    this.say = this.friends ? this.by('f_mirror', by, undefined, at) : this.tell(this.isDalang(at) ? 'mirrorHis' : 'mirrorYours');
    this.fx('mirror', { slot: at, at: by });
    this.go('mirror', TIMES.mirror);
  }
  /** It has risen between the two, and the light is back at whoever fired. */
  private flash(): void {
    const { by, at } = this.aim!;
    const back = this.thrown = returns(this.table, by);
    this.fx('flash', { slot: at, at: by });
    this.acts(at, 'mirrored', { target: by, lost: back.lost });
    if (back.lost > 0) this.lamps(by);
    this.hit(by, back.lost, back.saved);
    this.falls(by);
    for (const s of [by, at]) this.buzz(s, 'bang');
    this.mood = this.isDalang(by) ? 'hurt' : 'glad';
  }
  private thrown: ReturnType<typeof returns> | null = null;
  private lampsLeft(slot: number): Say {
    const { lamps, dark } = this.seat(slot);
    if (this.out.includes(slot) && !this.ended) return this.tell('f_out', { name: this.name(slot) });
    if (dark && this.several) return this.tell('f_darkOne', { name: this.name(slot) });
    return dark ? this.of(slot, this.either(slot, 'darkHim', 'darkYou')) : this.of(slot, this.either(slot, 'lampsHim', 'lampsYou'), { n: lamps });
  }

  private toCount(c: Count, of: ShellMatch['countOf']): void {
    this.count = c;
    this.countOf = of;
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
    this.course.add(c, this.countOf === 'round' ? 'round' : 'shot');
    if (this.countOf === 'shot') return this.bounce();
    if (this.countOf === 'round') return this.nextRound();
    this.go('turn');
    this.tipped();
  }

  private pump(): void {
    const { by } = this.aim!;
    this.call = null;
    if (!this.isDalang(by)) this.say = this.of(by, 'pumpNow');
    this.go('pump');
    this.begin(by, 'pump', null);
  }

  // --- hands ---------------------------------------------------------------

  private working(): void {
    const w = this.work!;
    const did = w.step(STEP, this.plays(w.by));
    if (this.run) {
      if (w.still === 0) this.idle = 0;
    } else if (this.plays(w.by)) this.waitsFor(w);
    if (w.id !== null && !w.bound && w.got && !w.move.done && this.bursts(w)) return;
    if (w.move.job === 'shaker' && w.move.done) this.refill(w.over);
    if (did === 'free') {
      this.work = null;
      this.freed(w);
    } else if (did) this.did(w, did);
  }

  /** Somebody laid their phone down with a thing in the hand: they are asked, and then it goes on by itself. Slow work is not that. */
  private waitsFor(w: Work): void {
    const was = this.idle;
    this.idle = w.still;
    if (w.still === 0 && was >= TIMES.ask) this.say = this.of(w.by, 'yourTurn');
    if (w.still >= TIMES.ask - 1e-9 && was < TIMES.ask - 1e-9) {
      this.say = this.of(w.by, 'still');
      this.buzz(w.by, 'bang');
    }
    if (w.still < TIMES.ask + TIMES.alone) return;
    this.stand = true;
    w.handOver();
  }

  private did(w: Work, what: What): void {
    const { by, move } = w;
    const { job, k, speed } = move;
    if (what === 'open') {
      this.inGun--;
      if (this.aim === null && !this.isDalang(by) && this.table.shells[0]!.kind === 'live') this.count = this.course.tipped({ at: 'other', good: chance(this.mind(by).mind), first: this.shots === 0, wins: false, gold: sortOf(this.table.shells[0]!) === 'gold', echoed: false, dare: null, ...this.sofar(by) });
      const shell = eject(this.table, this.aim !== null);
      for (const m of this.minds.values()) m.out(shell);
      this.read = readsChalk(this.table, shell, this.rngs.luck);
      this.fx('open', { by, kind: shell.kind, sort: sortOf(shell), speed });
      if (!this.aim) this.call = this.tell(lookOf(shell)); // tipped out, for all to see
      return;
    }
    if (what === 'done') {
      if (job === 'pump') return this.fx('shut', { by, alone: w.alone });
      if (job === 'saw') this.stroke(w, 'stroke');
      return this.does(w);
    }
    this.stroke(w, what);
  }
  /** The other one's firecracker goes off under what was picked up. */
  private bursts({ by, id }: Work): boolean {
    const owner = crackerOf(this.table, by)?.slot;
    const gone = burst(this.table, by, id!);
    if (!gone || owner === undefined) return false;
    this.work = null;
    this.call = this.tell('boom');
    // A trap of his that burns has shown what it was.
    this.say = this.friends ? this.by('f_boom', by, { i: gone.kind }, owner) : this.tell(this.either(by, 'boomHim', 'boomYou'), { i: gone.kind });
    this.fx('burst', { by, id: gone.id, kind: gone.kind, slot: owner });
    this.acts(owner, 'burst', { target: by });
    for (const s of this.humans) this.buzz(s, 'bang');
    this.mood = this.isDalang(by) ? 'hurt' : 'glad';
    this.lull = { left: TIMES.burst, then: () => this.goesOn() };
    return true;
  }
  /** The same turn goes on. */
  private goesOn(): void {
    this.call = null;
    this.idle = 0;
    this.think = null;
    this.mood = 'calm';
    this.say = this.of(this.up, this.either(this.up, 'hisTurn', 'yourTurn'));
  }
  /** After the shaker the shells go in again, one by one, `t` s after it was put down. */
  private refill(t: number): void {
    pushes(this.table.shells.length).forEach(({ from, sec }) => {
      const at = from + sec * IN;
      if (t < at || t - STEP >= at) return;
      this.inGun++;
      this.fx('in', { n: this.inGun });
      for (const s of this.humans) this.buzz(s, 'tick');
    });
  }

  private stroke({ by, alone, move: { job, k, speed } }: Work, what: What): void {
    this.fx(what, { by, job: this.secret(by, job) ? 'mirror' : job, k, speed, alone });
    this.buzz(by, 'tick');
  }

  /** Before whom that thing lies. */
  private ownerOf(id: number): number { return this.table.seats.find((s) => s.items.some((x) => x.id === id))?.slot ?? this.up; }
  /** The movement is made: now the thing does what it does. */
  private does(w: Work): void {
    const { by } = w;
    const id = w.id!;
    const { table } = this;
    const memory = this.mind(by);
    if (w.take !== null) {
      const from = this.ownerOf(w.take);
      const thing = take(table, by, id, w.take, memory.ids);
      if (!thing) throw new Error('nothing to take');
      this.counts(by, w.move.job as ItemKind);
      if (this.several) this.say = this.tell('f_steals', { name: this.name(by), name2: this.name(from), i: thing.kind });
      this.acts(by, 'glove', { target: from, took: w.age, ...(w.alone ? { how: 'alone' } : w.touch ? { how: 'touch' } : {}) });
      this.fx('take', { by, id: thing.id, kind: w.move.job, force: w.move.force, alone: w.alone });
      return;
    }
    const wasDark = this.seat(by).dark;
    const done = use(table, by, id, memory.ids, this.rngs.luck, this.given, settled(table.shells, this.minds.values()));
    if (!done) throw new Error('that cannot be used now');
    this.done = done;
    const { kind } = done;
    const his = this.isDalang(by);
    const secret = this.secret(by, kind as Job);
    this.used = { by, kind: secret ? 'mirror' : kind, id: secret ? null : id, ...(done.copy ? { copy: true } : {}) };
    if (!his) this.course.used(kind);
    if (!w.bound) this.counts(by, w.move.job as ItemKind);
    learns(done, by, this.minds);
    w.stays((LONGER[w.move.job as ItemKind]?.after ?? 0) + (done.kind === 'shaker' && !done.copy ? pushes(table.shells.length).at(-1)!.from + pushes(table.shells.length).at(-1)!.sec : 0));
    switch (done.kind) {
      case 'magnifier':
        this.say = this.friends && this.seat(by).blind ? this.by('f_blind', by) : this.of(by, his ? 'hisLook' : this.seat(by).blind ? 'chiliYou' : 'used_magnifier');
        break;
      case 'card':
        if (!this.friends) this.used.place = done.place; // which one it was is their secret
        this.say = his || !this.seat(by).blind ? this.of(by, his ? 'hisCard' : 'used_card', this.friends ? undefined : { n: done.place }) : this.friends ? this.by('f_blind', by) : this.tell('chiliYou');
        break;
      case 'matches':
        this.used.lamps = done.lit;
        this.say = this.of(by, done.lit > 1 ? this.either(by, 'hisLit', 'lit2') : done.lit > 0 ? this.either(by, 'hisLit', 'lit') : 'litNone');
        if (done.lit > 0) this.lamps(by);
        break;
      case 'remedy':
        this.used.lamps = done.lamps;
        this.say = this.of(by, done.lamps > 0 ? this.either(by, 'hisHealed', 'healed') : done.lamps < 0 ? this.either(by, 'hisPoison', 'poison') : 'litNone');
        if (done.lamps !== 0) this.lamps(by);
        if (done.lamps < 0 || done.saved) this.hit(by, Math.max(0, -done.lamps), done.saved);
        this.falls(by);
        if (this.out.includes(by)) this.say = this.lampsLeft(by);
        if (done.saved) this.say = this.tell('umbrella');
        if (!wasDark && this.seat(by).dark) {
          this.fx('dark', { slot: by });
          this.say = this.lampsLeft(by);
        }
        if (his) this.mood = done.lamps < 0 ? 'hurt' : 'glad';
        break;
      case 'cuffs':
        this.say = this.friends ? this.of(done.at, 'cuffedYou') : this.tell(his ? 'cuffedYou' : 'cuffedHim');
        this.buzz(done.at, 'bang');
        break;
      case 'bell':
        this.say = this.tell('f_rings');
        break;
      case 'coin':
        this.say = this.tell('turned');
        break;
      case 'saw':
        this.short = true;
        this.say = this.tell('sawn');
        this.fx('sawn', { by });
        break;
      case 'tea':
        this.say = his ? this.say : this.of(by, 'pumpNow');
        break;
      default: this.twelve(done, by);
    }
    if (done.copy && !(secret && this.friends)) this.call = this.tell('copied', { i: kind });
    this.notes(done, by, w.alone ? 'alone' : done.copy ? 'carbon' : w.touch ? 'touch' : null, w.age);
    this.fx('use', { ...this.used, force: w.move.force, alone: w.alone });
  }

  /** ... of a thing that was used. `how`: null as its user always does. */
  private notes(done: Used, slot: number, how: ActFacts['how'] | null, took: number | null): void {
    const lamps = done.kind === 'matches' ? done.lit : done.kind === 'remedy' ? done.lamps : done.kind === 'oil' && how !== 'doll' ? -1 : 0;
    this.acts(slot, done.kind, { target: done.kind === 'cuffs' || done.kind === 'chili' ? done.at : null, lost: Math.max(0, -lamps), lit: Math.max(0, lamps), took, ...(how ? { how } : {}) });
  }

  /** The player had that in their hand, whatever it did: he goes for what they use most. */
  private counts(by: number, kind: ItemKind): void { if (this.run && !this.isDalang(by)) usedBy(this.run.run, kind); }

  /** What is said and seen of the things of a run. */
  private twelve(done: Used, by: number): void {
    const his = this.isDalang(by);
    const { blind } = this.seat(by);
    const { friends } = this;
    switch (done.kind) {
      case 'mirror': case 'cracker':
        this.say = friends ? this.by('f_trap', by) : this.tell(his ? 'hisTrap' : 'trapSet');
        break;
      case 'doll':
        if (!his) this.say = friends ? this.by('f_dollSet', by) : this.tell('dollSet');
        break;
      case 'driver':
        this.say = this.tell('driven');
        break;
      case 'shaker':
        this.say = this.tell('shaken');
        if (!done.copy) this.inGun = 0;
        break;
      case 'spare':
        this.say = friends ? this.by('f_spare', by) : this.tell(his ? 'spareHis' : 'spareYours');
        this.inGun++;
        this.fx('in', { n: this.inGun });
        break;
      case 'oil':
        this.say = friends ? this.by(blind ? 'f_blind' : 'f_oil', by) : this.tell(his ? 'oilHis' : blind ? 'chiliYou' : 'oilYours');
        this.lamps(by);
        break;
      case 'dice': {
        const { n, shell, place } = done;
        const there = done.by === by;
        const k = shell.kind === 'live' ? 'aLive' : 'aBlank';
        const mine = !this.isDalang(done.by);
        this.used!.n = n;
        this.call = this.tell('diceCall', { n });
        // Which one it is only its owner is told: on this screen when they play alone.
        if (friends) this.say = this.by(this.seat(done.by).blind ? 'f_blind' : there ? 'f_dice' : 'f_diceNone', done.by, this.seat(done.by).blind ? undefined : { n });
        else this.say = mine && this.seat(done.by).blind ? this.tell('chiliYou') : there ? (his ? this.tell('diceHis', { n }) : this.tell('diceYou', { n: place, k })) : his ? this.tell('diceHisNone', { n, k }) : this.tell('diceNone', { n });
        this.mood = mine ? 'calm' : there ? 'think' : 'glad';
        break;
      }
      case 'bag':
        this.fx('deal', { n: done.got.length });
        if (!his) this.say = friends ? this.by('f_bag', by) : this.tell('bagOut');
        break;
      case 'chili':
        this.used!.at = done.at;
        this.say = friends ? this.by('f_chili', done.at) : this.tell(his ? 'chiliYouNow' : 'chiliHim');
        this.buzz(done.at, 'bang');
        this.mood = his ? 'glad' : 'hurt';
        break;
      case 'chalk':
        this.say = friends ? this.by('f_chalkSet', by, { k: `c_${done.says}` }) : this.tell(!his ? 'chalkSet' : done.says === 'live' ? 'chalkHisLive' : 'chalkHisBlank');
    }
  }

  /** The other one's doll does the same. True: it does. */
  private dolls(by: number): boolean {
    const got = this.done && doll(this.table, this.done, by, this.rngs.luck, (slot) => this.mind(slot).ids);
    this.done = null;
    if (!got) return false;
    const { owner, did: too } = got;
    learns(too, owner, this.minds);
    const { kind } = too;
    const hidden = this.friends !== null && (kind === 'mirror' || kind === 'cracker');
    this.say = this.friends ? hidden ? this.by('f_trap', owner) : this.by('f_doll', owner, { i: kind }) : this.tell(this.either(owner, 'dollHis', 'dollYours'), { i: kind });
    this.fx('doll', { slot: owner, kind: hidden ? 'mirror' : kind });
    this.notes(too, owner, 'doll', null);
    if (too.kind === 'matches') this.lamps(owner);
    if (too.kind === 'bag') this.fx('deal', { n: too.got.length });
    if (kind === 'cuffs' || kind === 'chili') this.buzz(by, 'bang');
    this.lull = { left: TIMES.doll, then: () => this.goesOn() };
    return true;
  }
  /** The chalk is read out. */
  private reads({ by, right, got, lost }: NonNullable<typeof this.read>, then: () => void): void {
    this.read = null;
    const his = this.isDalang(by);
    this.call = this.tell(right ? 'chalkYes' : 'chalkNo');
    this.fx('chalk', { by, right });
    if (right) {
      this.fx('deal', { n: got.length });
      if (!his) this.say = lost === 0 ? this.tell('deal', { n: got.length }) : got.length > 0 ? this.tell('fullSome', { n: got.length, x: lost }) : this.tell('fullNone');
    }
    this.mood = right === his ? 'glad' : 'hurt';
    this.go('chalk', TIMES.chalk);
    this.lull = {
      left: Infinity, then: () => {
        this.lull = null;
        this.call = null;
        this.go('turn');
        then();
      },
    };
  }

  /** The hand is free again. */
  private freed(w: Work): void {
    const { job } = w.move;
    if (job === 'pump') {
      const next = (): void => (this.aim ? this.pumped() : this.tipped());
      return this.read ? this.reads(this.read, next) : next();
    }
    if (w.take !== null) { // what was taken is used at once
      const thing = this.things(w.by).find((x) => x.id === w.take)!;
      return this.begin(w.by, thing.kind, thing.id, null, true);
    }
    if (this.done?.kind === 'tea') {
      this.done = null;
      this.begin(w.by, 'pump', null);
      this.work!.later(FROM_STAND);
      return;
    }
    if (this.ended) return this.wonRound();
    if (!alive(this.seat(w.by))) return this.passes(w.by);
    if (this.dolls(w.by)) return;
    this.call = null;
    this.idle = 0;
  }

  /** The shell went out without a shot: the same turn goes on. */
  private tipped(): void {
    this.call = null;
    if (this.count) return this.toCount(this.count, 'tipped');
    if (this.table.shells.length === 0) return this.empty();
    this.idle = 0;
    if (!this.isDalang(this.up)) this.say = this.of(this.up, 'yourTurn');
  }

  /** The shell is out after a shot: who is next? */
  private pumped(): void {
    const { by } = this.aim!;
    const { again } = this.shot!;
    this.aim = null;
    this.shot = null;
    this.short = false;
    if (this.ended) return this.wonRound();
    if (this.table.shells.length === 0) {
      if (this.friends && !again) this.up = nextUp(this.table, by);
      return this.empty();
    }
    if (again) return this.newTurn(by, this.either(by, 'hisSelfGood', 'selfGood'));
    this.passes(by);
  }
  /** The next one's turn. Whoever is cuffed is passed over. */
  private passes(by: number): void {
    const foe = foeOf(this.table, by).slot;
    const cuffed = this.table.seats.filter((s) => alive(s) && s.tied === 'tied');
    const next = nextUp(this.table, by);
    if (next === by) this.newTurn(by, this.either(by, 'youSkip', 'heSkips'), foe);
    else this.newTurn(next, this.either(next, 'hisTurn', 'yourTurn'));
    if (next === by && cuffed.filter((s) => s.slot !== by).length > 1) this.say = this.tell('f_skipAll', { name: this.name(by) });
    for (const s of cuffed) if (s.tied === 'freed') this.fx('skip', { slot: s.slot });
  }

  private empty(): void {
    this.stand = false;
    this.newLoad();
  }

  // --- rounds -------------------------------------------------------------

  /** The player won, not Dalang. */
  private get won(): boolean { return !this.isDalang(this.winner!); }
  /** The seat that won. */
  private get wonBy(): number { return this.table.seats.findIndex((s) => s.slot === this.winner); }

  private wonRound(): void {
    const { slot } = this.table.seats.find(alive)!;
    this.stand = false;
    this.used = null;
    this.winner = slot;
    this.dare = null;
    this.mood = this.won ? 'hurt' : 'glad';
    const { key, parts, last } = this.course.called(this.wonBy);
    this.call = this.say = this.tell(key, parts);
    this.fx('won', { by: this.wonBy, slot, last, dalang: !this.won });
    this.events.push({ type: 'round' });
    this.go('won', TIMES.won);
  }

  private afterRound(): void {
    this.call = null;
    const { lamps, items } = this.table.seats[0]!;
    this.ledger.reached = this.course.points;
    const c = this.course.end(this.wonBy, lamps, items.length);
    if (c) this.toCount(c, 'round');
    else this.nextRound();
  }

  private nextRound(): void {
    this.friends?.out(this.out.map((s) => this.table.seats.findIndex((x) => x.slot === s)));
    const next = this.course.next(this.wonBy);
    if (next === 'market') {
      this.winner = null;
      return this.opens();
    }
    if (next === 'over') return this.run ? this.recounts('lost', () => this.finish()) : this.finish();
    this.ran(null);
    this.beaten = next === 'ask';
    if (next === 'ask') return this.recounts(isDawn(this.run!.run) ? 'after' : 'freed', () => this.ask());
    this.masked = false;
    this.winner = null;
    if (next !== 'stall') return this.newRound();
    if (this.run!.run.night === 1) return this.recounts('back', () => this.offersOne());
    this.offersOne();
  }
  /** Before the stall he may hold out a black charm. */
  private offersOne(): void {
    const { run } = this.run!;
    const id = this.own.tempt ? (run.debt > 0 || run.charms.length >= HOOKS ? null : this.own.tempt()) : tempts(run, this.rngs.dare);
    if (!id) return this.stall(false);
    this.clear();
    this.bargain = { id, taken: null, left: 0 };
    this.mood = 'sly';
    this.call = this.tell('bargain');
    this.say = this.tell('bargainSay');
    this.fx('offers', { id });
    this.go('bargain');
  }
  private finish(): void {
    this.focus = null;
    if (this.friends) this.winner = this.table.seats[this.friends.champion]!.slot;
    this.call = this.course.ending(this.wonBy).ending!.title;
    this.go('over');
    this.ran(this.wonBy === 0);
    this.tellsPurses();
    this.events.push({ type: 'match', team: teamOf(this.winner!) });
  }

  // --- between the rounds of a run ------------------------------------------

  /** The table is left alone meanwhile. `gift`: a boss was beaten. */
  private stall(gift: boolean): void {
    this.clear();
    this.bargain = null;
    this.call = this.tell('stallCall');
    this.visit = new Visit(this.run!.run, gift, this.things(this.table.seats[0]!.slot).length, this.visits++ === 0, this.rngs.stall, (name, data) => {
      const { what, price = 0 } = data as { what?: string; price?: number };
      if (name === 'bought') this.ledger.bought.push(what!);
      if (name === 'bought' || name === 'fresh') this.ledger.spent += price;
      this.fx(name, data);
    });
    this.go('stall');
    this.visited();
  }
  /** Friends: everyone has a stall of their own, all at the same time. */
  private opens(): void {
    const { purses, books, there } = this.friends as MarketCourse;
    this.clear();
    this.visits++;
    this.market = {
      ready: new Set(), visits: new Map(this.table.seats.flatMap((s, i) => (!there.includes(i) ? [] : [[s.slot, new Visit(purses[i]!, false, s.items.length, this.visits === 1, this.rngs.stall, (name, data) => {
        // It is nobody else's business: only their own phone feels it.
        const { what, price = 0 } = data as { what?: string; price?: number };
        if (name === 'bought') books[i]!.bought.push(what!);
        if (name === 'bought' || name === 'fresh') books[i]!.spent += price;
        if (name === 'bought' || name === 'refuse') this.buzz(s.slot, name === 'bought' ? 'tick' : 'bang');
      })] as const]))),
    };
    this.call = this.tell('stallCall');
    this.say = this.tell('stallAll');
    this.fx('stall', { open: true });
    this.tellsPurses();
    this.go('stall', TIMES.market);
  }
  private selling(over: boolean): void {
    const { visits, ready } = this.market!;
    for (const v of visits.values()) v.tick(STEP);
    if (this.passed(TIMES.round)) this.call = null;
    const here = [...visits.keys()].filter((s) => this.humans.has(s));
    if (over || here.every((s) => ready.has(s))) this.closes();
  }
  private closes(): void {
    for (const p of (this.friends as MarketCourse).purses) p.stall = null;
    this.market = null;
    this.fx('stall', { open: false });
    this.newRound();
  }
  /** `leave`: they are ready, or not yet after all. */
  private shops(slot: number, what: string): void {
    const { visits, ready } = this.market!;
    if (this.t < SETTLES) return;
    if (what === 'leave') {
      if (ready.has(slot)) ready.delete(slot);
      else ready.add(slot);
    } else if (!ready.has(slot)) visits.get(slot)?.choose(what);
  }
  /** Who chooses at the screen now: those without a phone, one after the other. */
  private get atScreen(): number | null { return this.market ? [...this.market.visits.keys()].find((s) => this.keys.has(s) && this.humans.has(s) && !this.market!.ready.has(s)) ?? null : null; }
  private shopsByKey(slot: number, key: 'left' | 'right' | 'act' | 'back' | 'tab'): void {
    if (slot !== this.atScreen || this.t < SETTLES) return;
    const visit = this.market!.visits.get(slot)!;
    if (key === 'act' && visit.focus === 'leave') this.market!.ready.add(slot);
    else visit.key(key);
  }
  /** For the record: what each has, has earned and has spent. */
  private tellsPurses(): void {
    if (!(this.friends instanceof MarketCourse)) return;
    const { purses, books } = this.friends;
    this.table.seats.forEach(({ slot }, i) => {
      const { earned, spent, bought } = books[i]!;
      this.events.push({ type: 'run', run: { slot, nights: null, points: purses[i]!.pot, kept: null, charms: purses[i]!.charms.map((c) => c.id), masks: null, earned, spent, bought: [...bought] } });
    });
  }
  private clear(): void {
    Object.assign(this.table, { shells: [], spent: [], told: { live: 0, blank: 0 } });
    this.inGun = 0;
    this.shown = [];
    this.dealt = [];
    this.up = this.table.seats[0]!.slot;
    this.mood = 'calm';
    this.focus = null;
  }
  private visited(): void {
    this.focus = this.visit!.focus;
    this.say = this.visit!.say;
  }
  private leave(): void {
    this.visit = null;
    this.focus = null;
    this.newRound();
  }

  /** The night is won: home, or on? */
  private ask(): void {
    this.clear();
    this.masked = false;
    const next = nextOf(this.run!.run);
    this.call = this.tell(next === 'seat' ? 'winDawn' : 'winNight');
    this.say = this.tell(next === 'seat' ? 'askSeat' : next === 'dawn' ? 'askDawn' : 'askHome');
    this.go('ask');
  }
  private answer(what: string): void {
    if (what === 'home') return this.recounts('home', () => this.finish());
    if (what !== 'on') return;
    const { run } = this.run!;
    const on = (): void => {
      this.winner = null;
      this.beaten = false;
      this.run!.goOn();
      this.stall(true);
    };
    if (isDawn(run)) {
      this.fx('seat', {});
      return this.recounts('seat', on);
    }
    if (run.night === 1) return this.recounts('stay', on);
    on();
  }

  // --- what is to be seen --------------------------------------------------

  private moveView(): ShellView['move'] {
    if (!this.work) return null;
    const { by, id, take, touch, age, over, move: { job, part, k, along, speed, force } } = this.work;
    const secret = this.secret(by, job);
    const as = job === 'carbon' ? (this.friends && this.table.last === 'cracker' ? 'mirror' : this.table.last) : null; // among friends nobody says which trap was laid last
    const real = as ?? job;
    const says = !this.given.kind || (real !== 'chalk' && real !== 'spare') ? null : real === 'spare' && !(this.single && !this.isDalang(by)) ? 'hidden' : this.given.kind;
    const at = real === 'cuffs' || real === 'chili' ? this.given.at ?? targets(this.table, by, real)[0]?.slot ?? foeOf(this.table, by).slot : null;
    return { by, job: secret ? 'mirror' : job, part: secret ? 'mirror' : part, secret, at, id: secret ? null : id, take, k, along, speed, force, touch, age, over, says, as: this.work.got ? as : null }; // before that a trap of his may go off, and `as` would name it
  }

  /** Why what the player looks at cannot be used. Where people play each other only their own phone says it: it tells what they know. */
  private get whyNot(): Key | null {
    if (this.friends && !this.keys.has(this.up)) return null;
    const thing = this.focus?.startsWith('item') ? this.things(this.up).find((x) => `item:${x.id}` === this.focus) : undefined;
    return thing ? whyNot(this.table, this.up, thing.kind, this.mind(this.up).ids) : null;
  }

  /** On Easy a run says beforehand what a shot is worth. */
  private get odds(): ShellView['odds'] {
    if (!this.run || !this.easy || this.phase.name !== 'turn' || this.isDalang(this.up) || this.seat(this.up).blind) return null;
    const live = chance(this.mind(this.up).mind);
    const times = (good: number): number | null => (good > 1e-9 ? daring(good) : null);
    return { self: times(1 - live), other: times(live) };
  }
  private get asks(): ShellView['ask'] { return this.phase.name === 'ask' ? { night: this.run!.run.night, points: this.course.points, next: nextOf(this.run!.run) } : null; }

  /** Of a round that is over nothing is shown. */
  private seen(slot: number): ShellView['known'] { return this.winner === null && this.table.shells.length > 0 ? this.mind(slot).looks : []; }
  private get dareView(): ShellView['dare'] { return this.daring ? { which: this.daring.which, taken: false } : this.dare && { which: this.dare, taken: true }; }

  /** What was dealt, for the phone of one of them. */
  private dealtTo(slot: number): Say {
    const d = this.friends && this.dealt.find((x) => x.slot === slot);
    if (!d) return this.say;
    const n = d.ids.length;
    return d.lost === 0 ? this.tell('deal', { n }) : n > 0 ? this.tell('fullSome', { n, x: d.lost }) : this.tell('fullNone');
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
    const { asks: home, market } = this;
    const visit = this.visit ?? market?.visits.get(slot) ?? null;
    const asking = this.asking?.by === slot ? this.asking : null;
    const { dareView: dare, bargain, daring } = this;
    const offered = bargain?.taken === null;
    const { tale } = this;
    const others = seats.filter((s) => s !== own);
    const out = this.several && this.winner === null && !alive(own) && !market;
    const purse = this.friends instanceof MarketCourse ? this.friends.purses[seats.indexOf(own)]! : null;
    const say: Say = out ? this.say : market ? visit?.say ?? this.tell('youWatch') : visit || home || daring || bargain || tale ? this.say : asking ? this.tell(QUESTIONS[asking.what]) : work ? this.tell(`do_${work.move.part}`)
      : taking ? this.tell('choose')
        : free ? this.tell(this.idle >= TIMES.ask || this.stand ? 'still' : 'yourTurn')
          : name === 'deal' ? this.dealtTo(slot)
            : name === 'turn' && this.up !== slot ? this.of(this.up, this.friends ? 'yourTurn' : 'hisTurn') : this.tell(name === 'fill' ? 'inGo' : 'watch');
    return {
      do: tale ? 'tale' : visit ? 'stall' : home ? 'ask' : daring ? 'dare' : offered ? 'bargain' : asking ? asking.what : work ? 'move' : taking ? 'take' : free ? 'choose' : 'watch',
      lamps: [own, ...others].map((s) => [s.lamps, s.max]),
      ...(this.friends ? { names: others.map((s) => this.name(s.slot)) } : {}),
      ...(this.several ? { who: others.map((s) => s.slot) } : {}),
      ...(out ? { out: true as const } : {}),
      items: own.items.map(({ id, kind }) => {
        const no = whyNot(this.table, slot, kind, ids);
        return { id, kind, ...(no ? { no } : {}) };
      }),
      aims: free ? this.aims(slot) : asking?.what === 'whom' ? this.for(slot, asking.kind) : [],
      ...(work ? { move: { job: work.move.part, k: Math.floor(work.move.k * 20 + 1e-9) / 20, touch: work.touch, back: work.id !== null && !work.bound } } : {}),
      ...(taking ? { others: this.takes(slot).map(({ id, kind }) => ({ id, kind, ...(this.several ? { of: others.findIndex((s) => s.slot === this.ownerOf(id)) } : {}) })), left: Math.max(0, Math.ceil(TIMES.choose - taking.t - 1e-9)) } : {}),
      ...(asking ? { about: asking.kind } : {}),
      ...(asking?.what === 'thing' ? { others: own.items.filter((x) => x.id !== asking.id).map(({ id, kind }) => ({ id, kind })) } : {}),
      ...(known.length > 0 && !out ? { known } : {}),
      ...(own.trap || own.doll ? { lies: { ...(own.trap ? { trap: own.trap } : {}), ...(own.doll ? { doll: true as const } : {}) } } : {}),
      ...(own.blind ? { blind: true as const } : this.burnt ? { told: [this.table.told.live, this.table.told.blank] as [number, number] } : {}),
      ...(visit ? { stall: { ...visit.phone, ...(market ? { left: Math.max(0, Math.ceil(TIMES.market - this.t - 1e-9)), ...(market.ready.has(slot) ? { ready: true as const } : {}) } : {}) } } : {}),
      ...(purse ? { pot: purse.pot } : {}),
      ...(home ? { ask: home } : {}),
      ...(tale ? { tale: { key: tale.keys[tale.at]!, ...(tale.at === tale.keys.length - 1 ? { last: true as const } : {}) } } : {}),
      ...(dare ? { dare: { which: dare.which, ...(dare.taken ? { taken: true as const } : {}) } } : {}),
      ...(offered ? { bargain: { what: bargain!.id } } : {}),
      ...(this.table.echo ? { echo: true as const } : {}),
      ...(this.timed && this.up === slot ? { clock: Math.max(0, Math.ceil(this.clock - 1e-9)) } : {}),
      ...(own.items.length > 0 ? { full: [own.items.length, this.table.full] as [number, number] } : {}),
      say,
    };
  }

  get view(): GameView {
    const { seats, spent } = this.table;
    const { run, away, burnt } = this;
    const told: Load = burnt ? { all: this.table.told.live + this.table.told.blank } : this.told;
    const { name, sec } = this.phase;
    const nowhere = v3(0, 0, 0);
    // Whoever chooses at the keyboard has only this screen to look at.
    const buyer = this.atScreen;
    const buys = buyer === null ? null : { visit: this.market!.visits.get(buyer)!, purse: (this.friends as MarketCourse).purses[seats.findIndex((s) => s.slot === buyer)]! };
    const lamps = seats.map((s) => s.lamps).join(' \u2013 ');
    const player = seats[0]!.slot;
    const own = this.single && this.humans.has(player);
    const spares = [...this.table.shells, ...spent].filter((s) => s.spare !== null).map((s) => (own && s.spare === player ? loadedAs(s) : 'hidden')).sort();
    const scene: ShellView = {
      t: this.steps * STEP, phase: { name, t: this.t, sec }, round: this.course.round,
      night: run && run.run.night, tale: this.tale && { moment: this.tale.moment, keys: this.tale.keys, at: this.tale.at }, wants: run?.run.wants ?? null, shadow: run?.run.shadow ?? 3, seat: run !== null && (run.run.seat || this.tale?.moment === 'seat'),
      beaten: this.beaten, friends: this.friends && { names: this.friends.names, wins: [...this.friends.wins], out: [...this.out], in: seats.filter((s) => s.max > 0).map((s) => s.slot) }, way: this.table.way,
      shows: this.friends && this.keys.has(this.up) ? { slot: this.up, known: this.seen(this.up) } : null,
      masks: run && { ids: this.beaten ? [] : [...run.masks], on: this.masked && !this.beaten }, load: this.load, up: this.up,
      seats: seats.map(({ trap, ...s }) => ({ ...s, cloth: trap !== null, items: s.items.map((i) => ({ ...i })) })), dealt: this.dealt,
      mine: own ? { trap: seats[0]!.trap } : null, chalk: this.table.chalk, more: spares,
      shown: burnt ? this.shown.map(() => 'hidden') : this.shown, told, inGun: this.inGun, spent: spent.length,
      known: this.single ? this.seen(player) : [], rest: this.easy && !this.friends && !isFog(told) ? this.mind(player).rest : null,
      aim: this.aim, fired: this.shot && (this.shot.sort ?? this.shot.kind), sawn: this.short, echo: this.table.echo, dare: this.dareView, bargain: this.bargain && { id: this.bargain.id, taken: this.bargain.taken }, own: run?.run.own ?? [], focus: buys ? buys.visit.focus : this.focus, no: this.whyNot, human: this.humans.has(player), trigger: this.trigger === null ? 0 : Math.min(1, this.trigger / TIMES.trigger),
      taking: this.taking && { by: this.taking.by, id: this.taking.id, left: Math.max(0, TIMES.choose - this.taking.t) },
      asking: this.asking && { by: this.asking.by, id: this.asking.id, what: this.asking.what, kind: this.asking.kind },
      move: this.moveView(), used: this.used,
      points: buys ? buys.purse.pot : this.course.points, charms: buys ? buys.purse.charms : this.course.charms, count: name === 'count' ? this.count : null, counts: name === 'count' ? this.countOf : null, mood: this.mood,
      odds: this.odds, clock: this.timed ? Math.max(0, this.clock) : null, stall: (this.visit ?? buys?.visit)?.view ?? null, market: this.market && { left: Math.max(0, TIMES.market - this.t), ready: [...this.market.ready], there: [...this.market.visits.keys()], for: buyer }, ask: this.asks,
      say: away || this.deserted ? this.tell('away') : this.say, call: this.call,
    };
    return {
      phase: name,
      serveWaitSlot: null,
      // Not while their own shot or movement is half done.
      atServeBoundary: away || this.deserted || this.isDalang(this.up) || (this.work === null && this.taking === null && !['aim', 'shot', 'count', 'pump'].includes(name)),
      paused: this.paused,
      players: seats.map(({ slot }) => ({ slot, team: teamOf(slot), pos: nowhere, swinging: 0, owner: slot === this.up })),
      scoreLabel: lamps,
      hudScore: { games: null, points: [String(seats[0]!.lamps), String(seats[1]!.lamps)], serving: teamOf(this.up) },
      resultLabel: this.friends ? this.friends.wins.join(' \u2013 ') : String(this.course.points),
      winner: name === 'over' ? teamOf(this.winner!) : null,
      ...(name === 'over' ? { winners: [this.winner!] } : {}),
      ...(name === 'over' && this.friends ? { farewells: new Map(seats.map(({ slot }, i) => [slot, this.friends!.farewell(i)])) } : {}),
      ...(name === 'over' ? this.course.ending(this.wonBy) : this.run ? { best: this.run.best(false) } : {}),
      ball: null, contact: null, landing: null, threat: null,
      phones: new Map([...this.humans].map((s) => [s, this.phoneOf(s)])),
      scene,
      ...(scene.shows || buys ? { elsewhere: { ...scene, shows: null, no: null, ...(this.asking?.what === 'kind' ? { focus: null } : {}), ...(buys ? { stall: null, focus: null, points: 0, charms: [], market: scene.market && { ...scene.market, for: null } } : {}) } } : {}), // whoever plays by keyboard sits at the first screen
    };
  }
}
