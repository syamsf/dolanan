import type { Rng } from '../../core/rng.ts';
import type { Say } from '../../core/lang.ts';
import { LEVELS } from './dealer.ts';
import { FriendsCourse, type Begin, type Fired } from './course.ts';
import { ITEMS, NORMAL, type ItemKind, type More, type Round, type RoundRules } from './rules.ts';
import { has, moreThings, newRun, type Run } from './run.ts';
import { countShot } from './score.ts';

/** Friends with the stall: points for daring shots, and between the rounds everyone buys for themselves. */

const WON = 200;
/** For a round lost: whoever leads does not run away. */
const LOST = 150;
const LAMPS: Record<Round, number> = { 1: 2, 2: 4, 3: 4 };
const GIVEN: Record<Round, number> = { 1: 2, 2: 3, 3: 4 };

/** Everything that is dealt and sold; the bell only where there are more than two. */
export const kindsFor = (n: number): readonly ItemKind[] => (n > 2 ? [...ITEMS, 'bell'] : ITEMS);

/** What one of them has: the parts of a run that a stall knows. */
export function purseFor(n: number, room: number, rng: Rng): Run {
  return { ...newRun(rng), masks: [], market: { kinds: kindsFor(n), room } };
}
/** What was earned by shots, spent, and on what. */
export interface Book { earned: number; spent: number; bought: string[] }

export class MarketCourse extends FriendsCourse {
  readonly purses: readonly Run[];
  readonly books: readonly Book[];
  private readonly rules: Record<Round, RoundRules>;

  /** `room`: so many things fit before each. */
  constructor(rng: Rng, names: readonly string[], room: number, round?: Round) {
    super(rng, names, round);
    this.purses = names.map(() => purseFor(names.length, room, rng));
    this.books = names.map(() => ({ earned: 0, spent: 0, bought: [] }));
    const of = (r: Round): RoundRules => ({ ...NORMAL[3], lamps: LAMPS[r], given: GIVEN[r], kinds: kindsFor(names.length), loads: [], dark: false, keep: true });
    this.rules = { 1: of(1), 2: of(2), 3: of(3) };
  }
  override readonly way = LEVELS.normal;
  override get more(): readonly number[] { return this.purses.map(moreThings); }

  override begin(): Begin {
    const { round } = this;
    const brings: More[] = this.purses.map((p) => ({ things: p.bought.things, lighter: has(p, 'korek') }));
    const laters: Say[] = this.purses.flatMap((p, i): Say[] => (p.bought.things.length > 0 && this.there.includes(i) ? [{ key: 'f_bought', parts: { name: this.names[i]!, n: p.bought.things.length } }] : []));
    for (const p of this.purses) p.bought = { things: [], lamp: false };
    return { ...super.begin(), rules: this.rules[round], more: brings, laters };
  }
  /** Shots are paid as in a run, without charms. */
  override earns(i: number, s: Fired): number {
    const { total } = countShot({ ...s, streak: 0 }, []);
    this.purses[i]!.pot += total;
    this.books[i]!.earned += total;
    return total;
  }
  override next(by: number): 'round' | 'market' | 'over' {
    this.purses.forEach((p, i) => { p.pot += i === by ? WON : LOST; });
    return super.next(by) === 'over' ? 'over' : 'market';
  }
}
