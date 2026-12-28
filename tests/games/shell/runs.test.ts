import { describe, expect, it } from 'vitest';
import { CHARMS } from '../../../src/games/shell/charms.ts';
import { wayOf, type Level } from '../../../src/games/shell/dealer.ts';
import { playRun, type Buys, type Played } from './pretendRun.ts';

const N = 4000;
const LEVELS = ['easy', 'normal', 'hard'] as const;
const made = new Map<string, Played[]>();
/** Each kind of runs is played once. */
function runs(level: Level, buys: Buys): Played[] {
  const key = `${level} ${buys}`;
  if (!made.has(key)) made.set(key, Array.from({ length: N }, (_, seed) => playRun(level, buys, seed)));
  return made.get(key)!;
}
/** The share that wins one, two and three nights. */
const wins = (all: readonly Played[]): number[] => [1, 2, 3].map((n) => all.filter((r) => r.won >= n).length / all.length);
/** What one takes home on average who always goes after so many nights. */
const home = (all: readonly Played[]): number[] => [0, 1, 2].map((i) => all.reduce((s, r) => s + (r.pots[i] ?? 0), 0) / all.length);

describe('someone who counts and picks sensible charms', () => {
  it('wins one, two and three nights on Normal about as the design says', () => {
    const got = wins(runs('normal', 'sensible'));
    [0.6, 0.35, 0.15].forEach((share, i) => {
      expect(got[i]!).toBeGreaterThan(share - 0.04);
      expect(got[i]!).toBeLessThan(share + 0.04);
    });
  }, 30_000);
  it('wins more on Easy and less on Hard', () => {
    const [easy, normal, hard] = LEVELS.map((l) => wins(runs(l, 'sensible'))) as [number[], number[], number[]];
    for (const i of [0, 1, 2]) {
      expect(easy[i]!).toBeGreaterThan(normal[i]! + 0.05);
      expect(normal[i]!).toBeGreaterThan(hard[i]! + 0.05);
    }
  }, 30_000);
  it.each(LEVELS)('takes more home on %s than who spends everything or nothing, from the second night on', (level) => {
    const [sensible, all, none] = (['sensible', 'all', 'none'] as const).map((b) => home(runs(level, b))) as [number[], number[], number[]];
    const best = Math.max(...sensible);
    expect(best).toBeGreaterThan(Math.max(...all));
    expect(best).toBeGreaterThan(Math.max(...none));
  }, 30_000);
});

it.each(LEVELS)('each night is harder than the last on %s', (level) => {
  for (let n = 1; n < 20; n++) {
    const [a, b] = [wayOf(level, n), wayOf(level, n + 1)];
    expect(b.keeps).toBeGreaterThanOrEqual(a.keeps);
    expect(b.care).toBeGreaterThanOrEqual(a.care);
    expect(b.more).toBeGreaterThanOrEqual(a.more);
    expect(Math.max(b.keeps, b.care)).toBeLessThanOrEqual(1);
    const later = wayOf(level, n + 2);
    if (n < 11) expect(later.keeps + later.care + later.more).toBeGreaterThan(a.keeps + a.care + a.more);
  }
});

it('no charm is needed to do well, and each is of use to somebody', () => {
  const won = runs('normal', 'sensible').filter((r) => r.won >= 2);
  const share = (of: readonly Played[]): number[] => CHARMS.map((id) => of.filter((r) => r.charms[1]!.includes(id)).length / of.length);
  const most = [...won].sort((a, b) => b.pots[1]! - a.pots[1]!).slice(0, won.length / 5);
  for (const all of [won, most]) {
    const sorted = share(all).sort((a, b) => a - b);
    expect(sorted[0]).toBeGreaterThan(0.05);
    expect(sorted.at(-1)).toBeLessThan(2 * sorted[7]!);
  }
}, 30_000);
