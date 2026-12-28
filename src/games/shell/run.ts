import type { Rng } from '../../core/rng.ts';
import { BLACK, HOOKS, type Charm, type CharmId } from './charms.ts';
import { ITEMS, MASKS, type ItemKind, type MaskId, type More, type Round, type RoundRules, type Special } from './rules.ts';
import { countShot, countWon, type Count, type GoodShot } from './score.ts';
import type { Stall } from './stall.ts';

/**
 * One player's nights against Dalang, as plain data: match.ts plays it, tests play thousands of them.
 * `round`: that is played, or comes next. `masks`: those of this night. `worn`: masks that do not come again yet. `won`: nights. `streak`: shots in a row that went well.
 * `counts`: how often the player used each thing; `wants`: the one Dalang goes for in this night. `shadow`: how many of its three pieces are back; `seat`: the player has his chair.
 * `own`: shells of one’s own; `debt`: a lamp less in every round, for a black charm.
 * `market`: it is no run but the purse of a friend: what is sold to them, and how many things fit before them (market.ts).
 * `umbrella`: it is still open this night. `bought`: for the next round. `made`: things for sale so far, for their ids.
 */
export interface Run {
  night: number; round: Round; masks: readonly MaskId[]; worn: MaskId[]; won: number;
  pot: number; streak: number; charms: Charm[]; umbrella: boolean;
  counts: Partial<Record<ItemKind, number>>; wants: ItemKind | null;
  shadow: 0 | 1 | 2 | 3; seat: boolean;
  own: Special[]; debt: 0 | 1;
  bought: { things: ItemKind[]; lamp: boolean };
  stall: Stall | null; made: number;
  market?: { kinds: readonly ItemKind[]; room: number };
}

/** For each thing that is left at the end of a round. */
const SAVED = 5;
/** Things more at each load: out of the well, and in the basket. */
export const WELL = 4;
const BASKET = 1;
/** How often Dalang holds out a black charm. */
const TEMPTS = 0.4;
const LAMPS = [2, 4] as const;
const GIVEN = [1, 5] as const;
const from = ([least, most]: readonly [number, number], rng: Rng): number => least + Math.floor(rng() * (most - least + 1));

/** What is dealt and sold. */
export const KINDS: readonly ItemKind[] = ITEMS;

export const has = (r: Run, id: CharmId): boolean => r.charms.some((c) => c.id === id);

/** The last night has one round, without a mask. */
export const DAWN = 8;
export const isDawn = (r: Pick<Run, 'night'>): boolean => r.night === DAWN;
/** From this night on he wears two. */
const TWO = 6;
/** In these nights he goes for something. */
const GOES = { from: 3, to: 5 } as const;
export const rounds = (r: Pick<Run, 'night'>): 1 | 3 => (isDawn(r) ? 1 : 3);

/** Those of a night, each different. */
function masksOf(night: number, worn: MaskId[], rng: Rng): MaskId[] {
  const masks: MaskId[] = [];
  while (masks.length < (isDawn({ night }) ? 0 : night >= TWO ? 2 : 1)) masks.push(nextMask(worn, rng, masks));
  return masks;
}
/** One that was not there yet; when all were, any but the last one. `not`: those of this night. */
function nextMask(worn: MaskId[], rng: Rng, not: readonly MaskId[]): MaskId {
  const all = worn.length === MASKS.length;
  const last = worn.at(-1);
  const free = MASKS.filter((m) => !not.includes(m) && (all ? m !== last : !worn.includes(m)));
  const mask = free[Math.floor(rng() * free.length)]!;
  if (all) worn.length = 0;
  worn.push(mask);
  return mask;
}

export function newRun(rng: Rng): Run {
  const worn: MaskId[] = [];
  return { night: 1, round: 1, masks: masksOf(1, worn, rng), worn, won: 0, counts: {}, wants: null, shadow: 0, seat: false, pot: 0, streak: 0, charms: [], own: [], debt: 0, umbrella: true, bought: { things: [], lamp: false }, stall: null, made: 0 };
}

/** The player used that. */
export function usedBy(r: Run, kind: ItemKind): void { r.counts[kind] = (r.counts[kind] ?? 0) + 1; }
/** What they used most; of equal ones the first in the list. */
const favourite = ({ counts }: Run): ItemKind | null => ITEMS.reduce<ItemKind | null>((a, b) => ((counts[b] ?? 0) > (a ? counts[a] ?? 0 : 0) ? b : a), null);

/** The round that begins now. What was bought is used up with it. */
export function nextRound(r: Run, rng: Rng): { rules: RoundRules; more: Required<More> } {
  const { things, lamp } = r.bought;
  r.bought = { things: [], lamp: false };
  const lamps = from(LAMPS, rng);
  return {
    rules: { lamps: isDawn(r) ? LAMPS[1] : lamps, given: from(GIVEN, rng), kinds: KINDS, loads: [], dark: false, masks: r.round === 3 ? r.masks : [], wants: r.wants, keep: true, gold: r.night > 1 || r.round > 1 },
    more: { lamps: (lamp ? 1 : 0) - r.debt, things, umbrella: r.umbrella && has(r, 'payung'), lighter: has(r, 'korek') },
  };
}

export const moreThings = (r: Run): number => (has(r, 'sumur') ? WELL : 0) + (has(r, 'keranjang') ? BASKET : 0);

/** A shot that went well: one more in the row, and what it is worth. It comes to the pot with scored(). */
export const wentWell = (r: Run, s: Omit<GoodShot, 'streak'>): Count => countShot({ ...s, streak: ++r.streak }, r.charms);
export function scored(r: Run, c: Count): void { r.pot += c.total; }
/** A shot that did not go well, or a lamp less: the row is over. */
export function missed(r: Run): void { r.streak = 0; }

/** What the round that was just won is worth, with so many lamps lit. A boss from the second night on doubles everything. */
export const roundCount = (r: Run, lamps: number): Count => countWon({ pot: r.pot, lamps, double: r.round >= rounds(r) && r.night > 1 });

/** The round is won and counted. `left`: things before the player; `saved`: the umbrella had to hold. True when the night is won too. */
export function endRound(r: Run, c: Count, o: { left: number; saved: boolean }): boolean {
  r.pot = c.total;
  if (o.saved) r.umbrella = false;
  const grow = (id: CharmId, n: number): void => { for (const x of r.charms) if (x.id === id) x.grown += n; };
  grow('celengan', SAVED * o.left);
  r.streak = 0; // else Angklung hangs in four of five of the best runs
  if (r.night === 1) r.shadow = r.round;
  if (r.round < rounds(r)) {
    r.round++;
    return false;
  }
  grow('batik', 1);
  r.won++;
  return true;
}

/** The one of their own shells that goes into the next load. */
export const nextOwn = (r: Run, rng: Rng): Special | null => (r.own.length > 0 ? r.own[Math.floor(rng() * r.own.length)]! : null);

/** After a round that was won, but not a boss: the black charm that Dalang offers, if he does. Once one was taken he does not again. */
export function tempts(r: Run, rng: Rng): CharmId | null {
  if (r.debt > 0 || r.charms.length >= HOOKS || rng() >= TEMPTS) return null;
  return BLACK[Math.floor(rng() * BLACK.length)]!;
}
export function accept(r: Run, id: CharmId): void {
  r.charms.push({ id, grown: 0 });
  r.debt = 1;
}

/** A round is lost: he keeps the points, and the shadow. */
export function lose(r: Run): void {
  r.pot = 0;
  r.shadow = 0;
}

/** To the next night. After dawn that is from his chair. */
export function goOn(r: Run, rng: Rng): void {
  const night = r.night + 1;
  const goes = night >= GOES.from && night <= GOES.to;
  Object.assign(r, { night, round: 1, masks: masksOf(night, r.worn, rng), wants: goes ? favourite(r) : null, seat: r.seat || isDawn(r), umbrella: true, stall: null } satisfies Partial<Run>);
}
