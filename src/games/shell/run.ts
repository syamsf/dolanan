import type { Rng } from '../../core/rng.ts';
import type { Charm, CharmId } from './charms.ts';
import { MASKS, NINE, type ItemKind, type MaskId, type More, type Round, type RoundRules } from './rules.ts';
import { countShot, countWon, type Count, type GoodShot } from './score.ts';
import type { Stall } from './stall.ts';

/**
 * One player's nights against Dalang, as plain data: match.ts plays it, tests play thousands of them.
 * `round`: that is played, or comes next. `mask`: the boss of this night. `worn`: masks that do not come again yet. `won`: nights. `streak`: shots in a row that went well.
 * `umbrella`: it is still open this night. `bought`: for the next round. `made`: things for sale so far, for their ids.
 */
export interface Run {
  night: number; round: Round; mask: MaskId; worn: MaskId[]; won: number;
  pot: number; streak: number; charms: Charm[]; umbrella: boolean;
  bought: { things: ItemKind[]; lamp: boolean };
  stall: Stall | null; made: number;
}

/** For each thing that is left at the end of a round. */
const SAVED = 5;
const LAMPS = [2, 4] as const;
const GIVEN = [1, 5] as const;
const from = ([least, most]: readonly [number, number], rng: Rng): number => least + Math.floor(rng() * (most - least + 1));

/** What is dealt and sold. The other twelve come once the match can use them. */
export const KINDS: readonly ItemKind[] = NINE;

export const has = (r: Run, id: CharmId): boolean => r.charms.some((c) => c.id === id);

/** One that was not there yet; when all were, any but the last one. */
function nextMask(worn: MaskId[], rng: Rng): MaskId {
  const all = worn.length === MASKS.length;
  const last = worn.at(-1);
  const free = MASKS.filter((m) => (all ? m !== last : !worn.includes(m)));
  const mask = free[Math.floor(rng() * free.length)]!;
  if (all) worn.length = 0;
  worn.push(mask);
  return mask;
}

export function newRun(rng: Rng): Run {
  const worn: MaskId[] = [];
  return { night: 1, round: 1, mask: nextMask(worn, rng), worn, won: 0, pot: 0, streak: 0, charms: [], umbrella: true, bought: { things: [], lamp: false }, stall: null, made: 0 };
}

/** The round that begins now. What was bought is used up with it. */
export function nextRound(r: Run, rng: Rng): { rules: RoundRules; more: Required<More> } {
  const { things, lamp } = r.bought;
  r.bought = { things: [], lamp: false };
  return {
    rules: { lamps: from(LAMPS, rng), given: from(GIVEN, rng), kinds: KINDS, loads: [], dark: false, mask: r.round === 3 ? r.mask : null, keep: true },
    more: { lamps: lamp ? 1 : 0, things, umbrella: r.umbrella && has(r, 'payung'), lighter: has(r, 'korek') },
  };
}

/** A shot that went well: one more in the row, and what it is worth. It comes to the pot with scored(). */
export const wentWell = (r: Run, s: Omit<GoodShot, 'streak'>): Count => countShot({ ...s, streak: ++r.streak }, r.charms);
export function scored(r: Run, c: Count): void { r.pot += c.total; }
/** A shot that did not go well, or a lamp less: the row is over. */
export function missed(r: Run): void { r.streak = 0; }

/** What the round that was just won is worth, with so many lamps lit. A boss from the second night on doubles everything. */
export const roundCount = (r: Run, lamps: number): Count => countWon({ pot: r.pot, lamps, double: r.round === 3 && r.night > 1 });

/** The round is won and counted. `left`: things before the player; `saved`: the umbrella had to hold. True when the night is won too. */
export function endRound(r: Run, c: Count, o: { left: number; saved: boolean }): boolean {
  r.pot = c.total;
  if (o.saved) r.umbrella = false;
  const grow = (id: CharmId, n: number): void => { for (const x of r.charms) if (x.id === id) x.grown += n; };
  grow('celengan', SAVED * o.left);
  r.streak = 0; // else Angklung hangs in four of five of the best runs
  if (r.round < 3) {
    r.round++;
    return false;
  }
  grow('batik', 1);
  r.won++;
  return true;
}

/** To the next night. */
export function goOn(r: Run, rng: Rng): void {
  Object.assign(r, { night: r.night + 1, round: 1, mask: nextMask(r.worn, rng), umbrella: true, stall: null } satisfies Partial<Run>);
}
