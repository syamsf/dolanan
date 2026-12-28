import type { GameView } from '../../core/game.ts';
import type { Say } from '../../core/lang.ts';
import type { Charm } from './charms.ts';
import { LEVELS, type Level, type Way } from './dealer.ts';
import { NORMAL, type ItemKind, type More, type Round, type RoundRules } from './rules.ts';
import { countRound, countShot, START, type Count, type GoodShot } from './score.ts';
import type { Key } from './words.ts';

export type Fired = Omit<GoodShot, 'streak'>;
/** What a round begins with, and what is called and said then. */
export interface Begin { rules: RoundRules; more: More; call: Say; say: Say }

/** What comes after what: the three rounds of the normal match, or the nights of a run. It also keeps the points. It knows no time: that is match.ts. */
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
  called(won: boolean): { key: Key; last: boolean };
  /** The round is over. Returns what is to be counted. */
  end(won: boolean, lamps: number, things: number): Count | null;
  /** It has been counted: a shot, or the end of a round. */
  add(c: Count, of: 'shot' | 'round'): void;
  /** What comes after the round. */
  next(won: boolean): 'round' | 'over';
  ending(won: boolean): Pick<GameView, 'ending'>;
}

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
  called(won: boolean): { key: Key; last: boolean } {
    return { key: this.last ? (won ? 'winMatch' : 'loseMatch') : won ? 'winRound' : 'loseRound', last: this.last };
  }
  end(won: boolean): Count | null {
    if (this.charms.length > 0) return null;
    if (this.last && !won) {
      this.points = 0;
      return null;
    }
    const c = countRound({ won, pot: this.points, ...this.cost });
    return c.steps.length > 0 || this.last ? c : null;
  }
  add(c: Count, of: 'shot' | 'round'): void { this.points = of === 'shot' ? this.points + c.total : c.total; }
  next(): 'round' | 'over' {
    if (this.last) return 'over';
    this.round++;
    return 'round';
  }
  ending(won: boolean): Pick<GameView, 'ending'> {
    return { ending: { title: { key: won ? 'winMatch' : 'loseMatch' }, lines: [won ? { key: 'keptPoints', parts: { n: this.points } } : { key: 'lostPoints' }] } };
  }
}
