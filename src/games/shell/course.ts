import type { GameView } from '../../core/game.ts';
import type { Say } from '../../core/lang.ts';
import type { Charm } from './charms.ts';
import type { Rng } from '../../core/rng.ts';
import { LEVELS, wayOf, type Level, type Way } from './dealer.ts';
import { NORMAL, TEN, type ItemKind, type MaskId, type More, type Round, type RoundRules } from './rules.ts';
import { endRound, goOn, isDawn, has, lose, missed, moreThings, newRun, nextRound, roundCount, rounds, scored, wentWell, type Run } from './run.ts';
import { countRound, countShot, START, type Count, type GoodShot } from './score.ts';
import type { Key } from './words.ts';

export type Fired = Omit<GoodShot, 'streak'>;
/** What a round begins with, and what is called and said then; `later`: and after that. `first`: the seat that begins, when it is not always the player; `seats`: those who play it, when not all do. */
/** `more`: for the first seat, or for each. `laters`: said one after the other. */
export interface Begin { rules: RoundRules; more: More | readonly More[]; call: Say; say: Say; later?: Say; laters?: readonly Say[]; first?: number; seats?: readonly number[] }

/** What comes after what: the three rounds of the normal match, the nights of a run, or the rounds of two friends. It also keeps the points. It knows no time: that is match.ts. `by`: the seat that won, 0 the player, or the first of two. */
export interface Course {
  readonly round: Round;
  readonly points: number;
  readonly charms: readonly Charm[];
  begin(): Begin;
  /** How Dalang plays now, and how many things more each seat is dealt. */
  readonly way: Way;
  readonly more: readonly number[];
  /** The player shot; null: it did not go well. Returns what is to be counted. */
  shot(s: Fired | null): Count | null;
  /** The player tipped a live shell out. */
  tipped(s: Fired): Count | null;
  used(kind: ItemKind): void;
  /** The player lost lamps, or would have without the umbrella. */
  hit(lost: number, saved: boolean): void;
  /** What is called when somebody has won the round, and if nothing comes after it. */
  called(by: number): { key: Key; parts?: Say['parts']; last: boolean };
  /** The round is over. Returns what is to be counted. */
  end(by: number, lamps: number, things: number): Count | null;
  /** It has been counted: a shot, or the end of a round. */
  add(c: Count, of: 'shot' | 'round'): void;
  /** What comes after the round. */
  next(by: number): 'round' | 'market' | 'stall' | 'ask' | 'over';
  ending(by: number): Pick<GameView, 'ending' | 'farewell' | 'best'>;
}

const farewell = (key: 'endWin' | 'endLose' | 'endHome', n: number): Say => (key === 'endLose' ? { key } : { key, parts: { n } });

/** Three rounds, of which the last one decides. `charms`: each shot counts then, for tests. */
export class NormalCourse implements Course {
  points: number;
  readonly way: Way;
  readonly more: readonly number[] = [];
  /** What the player used in this round that costs points. */
  private cost = { teas: 0, matches: 0 };

  constructor(level: Level, public round: Round, readonly charms: readonly Charm[]) {
    this.way = LEVELS[level];
    this.points = charms.length > 0 ? 0 : START;
  }

  private get last(): boolean { return this.round === 3; }

  begin(): Begin {
    this.cost = { teas: 0, matches: 0 };
    return { rules: NORMAL[this.round], more: {}, call: { key: 'roundCall', parts: { r: this.round } }, say: { key: this.last ? 'lastRound' : 'watch' } };
  }
  shot(s: Fired | null): Count | null { return s && this.charms.length > 0 ? countShot({ ...s, streak: 0 }, this.charms) : null; }
  tipped(): null { return null; }
  used(kind: ItemKind): void {
    if (kind === 'tea') this.cost.teas++;
    if (kind === 'matches') this.cost.matches++;
  }
  hit(): void { /* nothing remembers it */ }
  called(by: number): { key: Key; last: boolean } {
    const won = by === 0;
    return { key: this.last ? (won ? 'winMatch' : 'loseMatch') : won ? 'winRound' : 'loseRound', last: this.last };
  }
  end(by: number): Count | null {
    const won = by === 0;
    if (this.charms.length > 0) return null;
    if (this.last && !won) {
      this.points = 0;
      return null;
    }
    const c = countRound({ won, pot: this.points, ...this.cost });
    return c.steps.length > 0 || this.last ? c : null;
  }
  add(c: Count, of: 'shot' | 'round'): void { this.points = of === 'shot' ? this.points + c.total : c.total; }
  next(_by: number): 'round' | 'over' {
    if (this.last) return 'over';
    this.round++;
    return 'round';
  }
  ending(by: number): Pick<GameView, 'ending' | 'farewell'> {
    const won = by === 0;
    return { farewell: farewell(won ? 'endWin' : 'endLose', this.points), ending: { title: { key: won ? 'winMatch' : 'loseMatch' }, lines: [won ? { key: 'keptPoints', parts: { n: this.points } } : { key: 'lostPoints' }] } };
  }
}

/** So many rounds win it between two; three or four play them all. */
const TO_WIN = 2;
/**
 * Two to four friends, each for themselves, by the rules of the normal match. Two: first to two rounds. Three or four: three rounds, and the most won
 * wins; whoever is level then plays one more between them. Who begins is drawn by lot, and after that whoever was out first begins. Nothing is counted.
 */
export class FriendsCourse implements Course {
  round: Round;
  readonly points = 0;
  readonly charms: readonly Charm[] = [];
  get more(): readonly number[] { return []; }
  /** For a turn that the computer plays for somebody who is gone. */
  readonly way: Way = LEVELS.normal;
  readonly wins: number[];
  private first: number;
  /** Who was out in the round before, first to last. */
  private gone: readonly number[] = [];
  /** Those who are level, in the round that decides between them. */
  private level: readonly number[] | null = null;
  /** Rounds that are over. */
  private played: number;

  /** `round`: where it begins, for tests: with a round won by each in turn before it. */
  constructor(rng: Rng, readonly names: readonly string[], round: Round = 1) {
    this.first = Math.floor(rng() * names.length);
    this.round = round;
    this.played = round - 1;
    this.wins = names.map((_, i) => (i < round - 1 ? 1 : 0));
  }

  /** Who plays the next round, or this one. */
  get there(): readonly number[] { return this.level ?? this.names.map((_, i) => i); }
  private get two(): boolean { return this.names.length === 2; }
  private name(i: number): string { return this.names[i] ?? ''; }
  /** Those with the most rounds, if `by` wins this one. */
  private best(by: number): number[] {
    const then = this.wins.map((w, i) => w + (i === by ? 1 : 0));
    return then.flatMap((w, i) => (w === Math.max(...then) ? [i] : []));
  }
  /** Who has won it all, once it is over: not always whoever won the last round. */
  get champion(): number { return this.wins.indexOf(Math.max(...this.wins)); }
  /** With this round it is over. */
  private last(by: number): boolean { return this.two ? this.wins[by]! + 1 >= TO_WIN : this.played >= 2 && this.best(by).length === 1; }

  begin(): Begin {
    const { round, level } = this;
    const rules = NORMAL[round];
    return {
      rules: this.two || round < 3 ? rules : { ...rules, kinds: TEN }, more: {}, first: this.first, ...(level ? { seats: level } : {}),
      call: { key: 'roundCall', parts: { r: this.played + 1 } }, say: level ? { key: 'f_extra' } : { key: 'f_begins', parts: { name: this.name(this.first) } },
    };
  }
  /** Who was out in this round, first to last: to be told before next(). */
  out(order: readonly number[]): void { this.gone = order; }
  shot(_: Fired | null): null { return null; }
  /** What a shot of that seat that went well brings, where there is something to buy. */
  earns(_i: number, _s: Fired): number | null { return null; }
  tipped(_: Fired): null { return null; }
  used(): void { /* nothing costs points here */ }
  hit(): void { /* nothing remembers it */ }
  called(by: number): { key: Key; parts: Say['parts']; last: boolean } {
    const last = this.last(by);
    return { key: last && this.best(by)[0] === by ? 'f_match' : 'f_round', parts: { name: this.name(by) }, last };
  }
  end(_by: number, _lamps: number, _things: number): null { return null; }
  add(): void { /* there is nothing to add */ }
  next(by: number): 'round' | 'market' | 'over' {
    const over = this.last(by);
    this.wins[by]!++;
    this.played++;
    const { gone } = this;
    this.gone = [];
    if (over) return 'over';
    this.level = !this.two && this.played >= 3 ? this.wins.flatMap((w, i) => (w === Math.max(...this.wins) ? [i] : [])) : null;
    const { there } = this;
    this.first = gone.find((i) => there.includes(i)) ?? there.find((i) => i !== by) ?? there[0]!;
    this.round = Math.min(3, this.round + 1) as Round;
    return 'round';
  }
  ending(): Pick<GameView, 'ending'> {
    const by = this.champion;
    const title: Say = { key: 'f_match', parts: { name: this.name(by) } };
    if (this.two) return { ending: { title, lines: [{ key: 'f_score', parts: { name: this.name(by), n: this.wins[by]!, name2: this.name(1 - by), m: this.wins[1 - by]! } }] } };
    const order = this.names.map((_, i) => i).sort((a, b) => this.wins[b]! - this.wins[a]! || a - b);
    return { ending: { title, lines: order.map((i) => ({ key: 'f_rounds', parts: { name: this.name(i), n: this.wins[i]! } })) } };
  }
  /** What the phone of each says then. */
  farewell(i: number): Say {
    const own = this.wins[i]!;
    const most = Math.max(...this.wins);
    if (!this.two) return own === most ? { key: 'f_won', parts: { n: own } } : { key: 'f_lost', parts: { name: this.name(this.wins.indexOf(most)), n: own } };
    const theirs = this.wins[1 - i]!;
    return { key: own > theirs ? 'f_endWin' : 'f_endLose', parts: { n: Math.max(own, theirs), m: Math.min(own, theirs) } }; // the winner's first: "1 rounds" nobody says
  }
}

/** Nights against Dalang, one after the other, until one is lost or the player goes home. */
export class RunCourse implements Course {
  readonly run: Run;
  private night = false;
  private saved = false;

  constructor(private readonly level: Level, private readonly rng: Rng, own: Partial<Run> = {}) {
    const back = (own.night ?? 1) > 1 ? 3 : ((own.round ?? 1) - 1) as 0 | 1 | 2;
    this.run = { ...newRun(rng), shadow: back, ...own };
  }

  get round(): Round { return this.run.round; }
  get points(): number { return this.run.pot; }
  get charms(): readonly Charm[] { return this.run.charms; }
  get masks(): readonly MaskId[] { return this.run.masks; }
  get way(): Way { return wayOf(this.level, this.run.night); }
  get more(): readonly number[] { return [moreThings(this.run), wayOf(this.level, this.run.night).more]; }

  begin(): Begin {
    const { round, night, masks: [m, o], wants } = this.run;
    this.saved = false;
    return {
      ...nextRound(this.run, this.rng),
      call: isDawn(this.run) ? { key: 'dawnCall' } : { key: 'nightCall', parts: { n: night, r: round } },
      say: round === 1 && m ? (o ? { key: 'twoMasks', parts: { m, o } } : { key: 'maskTonight', parts: { m } }) : { key: 'watch' },
      ...(round === 1 && wants ? { later: { key: 'wants', parts: { i: wants } } } : {}),
    };
  }
  shot(s: Fired | null): Count | null {
    if (s) return wentWell(this.run, s);
    missed(this.run);
    return null;
  }
  tipped(s: Fired): Count | null { return has(this.run, 'sisa') ? wentWell(this.run, s) : null; }
  used(): void { /* nothing costs points here */ }
  hit(lost: number, saved: boolean): void {
    if (lost > 0) missed(this.run);
    if (saved) this.saved = true;
  }
  called(by: number): { key: Key; last: boolean } {
    const won = by === 0;
    const boss = this.run.round >= rounds(this.run);
    return { key: won ? (boss ? 'winNight' : 'winRound') : 'loseMatch', last: boss || !won };
  }
  /** All of it is gone with one lost round. */
  end(by: number, lamps: number, things: number): Count | null {
    if (by !== 0) {
      lose(this.run);
      return null;
    }
    const c = roundCount(this.run, lamps);
    this.left = things;
    return c;
  }
  private left = 0;
  add(c: Count, of: 'shot' | 'round'): void {
    if (of === 'shot') scored(this.run, c);
    else this.night = endRound(this.run, c, { left: this.left, saved: this.saved });
  }
  next(by: number): 'stall' | 'ask' | 'over' { return by !== 0 ? 'over' : this.night ? 'ask' : 'stall'; }
  /** To the next night. */
  goOn(): void {
    this.night = false;
    goOn(this.run, this.rng);
  }
  /** What is kept of it: the nights won in any case, the points only if they are taken `home`. */
  best(home: boolean): NonNullable<GameView['best']> { return [{ key: 'points', value: home ? this.run.pot : 0 }, { key: 'night', value: this.run.won }]; }
  ending(by: number): Pick<GameView, 'ending' | 'farewell' | 'best'> {
    const won = by === 0;
    const { pot, won: nights } = this.run;
    return {
      farewell: farewell(won ? 'endHome' : 'endLose', pot),
      ending: {
        title: { key: won ? 'homeTitle' : 'loseMatch' },
        lines: [...(this.run.seat || (won && isDawn(this.run)) ? [{ key: 'sawDawn' }] : []), won ? { key: 'keptPoints', parts: { n: pot } } : { key: 'lostPoints' }, ...(nights > 0 ? [{ key: 'nightsWon', parts: { n: nights } }] : [])],
      },
      best: this.best(won),
    };
  }
}
