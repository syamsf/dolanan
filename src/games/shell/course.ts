import type { GameView } from '../../core/game.ts';
import type { Say } from '../../core/lang.ts';
import type { Charm } from './charms.ts';
import type { Rng } from '../../core/rng.ts';
import { LEVELS, wayOf, type Level, type Way } from './dealer.ts';
import { NORMAL, type ItemKind, type MaskId, type More, type Round, type RoundRules } from './rules.ts';
import { endRound, goOn, isDawn, has, lose, missed, moreThings, newRun, nextRound, roundCount, rounds, scored, wentWell, type Run } from './run.ts';
import { countRound, countShot, START, type Count, type GoodShot } from './score.ts';
import type { Key } from './words.ts';

export type Fired = Omit<GoodShot, 'streak'>;
/** What a round begins with, and what is called and said then; `later`: and after that. `first`: the seat that begins, when it is not always the player. */
export interface Begin { rules: RoundRules; more: More; call: Say; say: Say; later?: Say; first?: number }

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
  next(by: number): 'round' | 'stall' | 'ask' | 'over';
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

/** So many rounds win it. */
const TO_WIN = 2;
/** Two friends: first to two rounds, by the rules of the normal match. Who begins is drawn by lot, and after that whoever lost begins. Nothing is counted. */
export class FriendsCourse implements Course {
  round: Round;
  readonly points = 0;
  readonly charms: readonly Charm[] = [];
  readonly more: readonly number[] = [];
  /** For a turn that the computer plays for somebody who is gone. */
  readonly way: Way = LEVELS.normal;
  readonly wins: [number, number];
  private first: number;

  /** `round`: where it begins, for tests: with a round won by each in turn before it. */
  constructor(rng: Rng, readonly names: readonly [string, string], round: Round = 1) {
    this.first = rng() < 0.5 ? 0 : 1;
    this.round = round;
    this.wins = [round > 1 ? 1 : 0, round > 2 ? 1 : 0];
  }

  private name(i: number): string { return this.names[i] ?? ''; }
  /** With this round they have won it all. */
  private last(by: number): boolean { return this.wins[by]! + 1 >= TO_WIN; }

  begin(): Begin {
    return { rules: NORMAL[this.round], more: {}, first: this.first, call: { key: 'roundCall', parts: { r: this.round } }, say: { key: 'f_begins', parts: { name: this.name(this.first) } } };
  }
  shot(_: Fired | null): null { return null; }
  tipped(_: Fired): null { return null; }
  used(): void { /* nothing costs points here */ }
  hit(): void { /* nothing remembers it */ }
  called(by: number): { key: Key; parts: Say['parts']; last: boolean } {
    const last = this.last(by);
    return { key: last ? 'f_match' : 'f_round', parts: { name: this.name(by) }, last };
  }
  end(_by: number, _lamps: number, _things: number): null { return null; }
  add(): void { /* there is nothing to add */ }
  next(by: number): 'round' | 'over' {
    const over = this.last(by);
    this.wins[by]!++;
    this.first = 1 - by;
    if (over) return 'over';
    this.round = (this.round + 1) as Round;
    return 'round';
  }
  ending(by: number): Pick<GameView, 'ending'> {
    return { ending: { title: { key: 'f_match', parts: { name: this.name(by) } }, lines: [{ key: 'f_score', parts: { name: this.name(by), n: this.wins[by]!, name2: this.name(1 - by), m: this.wins[1 - by]! } }] } };
  }
  /** What the phone of either says then. */
  farewell(i: number): Say {
    const [own, theirs] = [this.wins[i]!, this.wins[1 - i]!];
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
