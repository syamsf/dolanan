import type { GoodShot } from './score.ts';

export const CHARMS = ['kendang', 'kentongan', 'kelereng', 'kerupuk', 'angklung', 'kunang', 'payon', 'gong', 'celengan', 'batik', 'keranjang', 'payung', 'korek', 'sisa', 'cermin'] as const;
/** Not for sale: Dalang offers one of them, and it costs a lamp in every round. */
export const BLACK = ['gerhana', 'sumur', 'lintah'] as const;
export type Sold = (typeof CHARMS)[number];
export type CharmId = Sold | (typeof BLACK)[number];
export const isBlack = (id: CharmId): id is (typeof BLACK)[number] => (BLACK as readonly CharmId[]).includes(id);
/** A charm on the rail. `grown`: what the piggy bank (points) and batik (bosses) have gathered. */
export interface Charm { id: CharmId; grown: number }
/** So many hang on the rail at most. */
export const HOOKS = 5;

/** `add`: points; `mul`: added to the multiplier; `times`: the multiplier so many times. */
export interface Does { add?: number; mul?: number; times?: number }
const add = (n: number): Does | null => (n > 0 ? { add: n } : null);
const mul = (n: number): Does | null => (n > 0 ? { mul: n } : null);
const times = (yes: boolean, n: number): Does | null => (yes ? { times: n } : null);

/** What each does when a shot went well; null: nothing this time. Those that never count only change the rules, and the mirror does what its neighbour does. */
const EFFECT: Record<Exclude<CharmId, 'cermin'>, (s: GoodShot, grown: number) => Does | null> = {
  kendang: (s) => mul(s.at === 'self' ? 2 : 0),
  kentongan: (s) => mul(s.at === 'other' ? 2 : 0),
  kelereng: (s) => add(10 * s.spent),
  kerupuk: (s) => add(25 * s.used),
  angklung: (s) => mul(s.streak),
  kunang: (s) => times(s.lastLamp, 2),
  payon: (s) => times(s.first, 2),
  gong: (s) => times(s.wins, 3),
  celengan: (_, grown) => add(grown),
  batik: (_, grown) => mul(grown),
  keranjang: () => null,
  payung: () => null,
  korek: () => null,
  sisa: () => null,
  gerhana: () => ({ times: 3 }),
  sumur: () => null,
  lintah: () => null,
};

/** All that have something to say to this shot, from left to right. */
export function effects(s: GoodShot, charms: readonly Charm[]): ({ charm: CharmId } & Does)[] {
  return charms.flatMap(({ id }, i) => {
    const of = id === 'cermin' ? charms[i + 1] : charms[i];
    const does = of && of.id !== 'cermin' ? EFFECT[of.id](s, of.grown) : null;
    return does ? [{ charm: id, ...does }] : [];
  });
}
