import { describe, expect, it } from 'vitest';
import { CHARMS } from '../../../src/games/shell/charms.ts';
import { DAWN } from '../../../src/games/shell/run.ts';
import { wayOf, type Level } from '../../../src/games/shell/dealer.ts';
import { playRun, type Buys, type How, type Played } from './pretendRun.ts';

const N = 4000;
const LEVELS = ['easy', 'normal', 'hard'] as const;
const made = new Map<string, Played[]>();
/** Each kind of runs is played once. */
function runs(level: Level, buys: Buys, how: How = {}): Played[] {
  const key = `${level} ${buys} ${JSON.stringify(how)}`;
  if (!made.has(key)) made.set(key, Array.from({ length: N }, (_, seed) => playRun(level, buys, seed, 3, wayOf, how)));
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

describe('dares, black charms and own shells', () => {
  const best = (how: How): number => Math.max(...home(runs('normal', 'sensible', how)));
  const ratio = (a: How, b: How, night: number): number => home(runs('normal', 'sensible', a))[night]! / home(runs('normal', 'sensible', b))[night]!;
  it('neither every dare nor none brings the most home', () => {
    // What is taken home after three nights hangs on a few lucky runs: the nights that are won say it with fewer of them.
    const [wise, all] = [{}, { dares: 'all' } as const].map((how) => wins(runs('normal', 'sensible', how))) as [number[], number[]];
    for (const i of [0, 1]) expect(all[i]!).toBeLessThan(wise[i]! - 0.015);
    for (const dares of ['all', 'none'] as const) expect(ratio({}, { dares }, 0)).toBeGreaterThan(1);
  }, 30_000);
  it('a black charm costs a lamp and is worth it to somebody: the eclipse to who goes home early, the well and the leech to who plays on', () => {
    expect(ratio({ black: 'gerhana' }, {}, 0)).toBeGreaterThan(1.03);
    expect(ratio({ black: 'gerhana' }, {}, 2)).toBeLessThan(1);
    const [none, well, leech] = [{}, { black: 'sumur' } as const, { black: 'lintah' } as const].map((how) => wins(runs('normal', 'sensible', how))) as [number[], number[], number[]];
    for (const w of [well, leech]) {
      expect(w[0]!).toBeLessThan(none[0]! + 0.02);
      expect(w[2]!).toBeGreaterThan(none[2]! - 0.005);
      expect(w[2]!).toBeLessThan(none[2]! + 0.03);
    }
  }, 30_000);
  it('salt, honey and an echo are worth having to somebody', () => {
    expect(ratio({ own: ['salt'], charms: ['kentongan'] }, { charms: ['kentongan'] }, 0)).toBeGreaterThan(1.03);
    expect(ratio({ self: 0.3, own: ['honey'], charms: ['angklung'] }, { self: 0.3, charms: ['angklung'] }, 1)).toBeGreaterThan(1.03);
    expect(ratio({ self: 0.3, own: ['echo'], charms: ['kendang'] }, { self: 0.3, charms: ['kendang'] }, 0)).toBeGreaterThan(1.1);
  }, 30_000);
});

it('one or two of 100 see the dawn on Normal, more on Easy and fewer on Hard, and each night ends some runs', () => {
  const share = (level: Level): number[] => { const all = Array.from({ length: 6000 }, (_, seed) => playRun(level, 'sensible', seed, 8).won); return [3, 4, 5, 6, 7, 8].map((n) => all.filter((w) => w >= n).length / all.length); };
  const [easy, normal, hard] = LEVELS.map(share) as [number[], number[], number[]];
  expect(normal[4]!).toBeGreaterThan(0.008);
  expect(normal[4]!).toBeLessThan(0.02);
  expect(easy[4]!).toBeGreaterThan(normal[4]! * 2);
  expect(hard[4]!).toBeLessThan(normal[4]! * 0.7);
  for (const s of [easy, normal, hard]) for (let i = 1; i < 5; i++) expect(s[i]!).toBeLessThan(s[i - 1]! * 0.8);
}, 60_000);

it.each(LEVELS)('each night is harder than the last on %s, and dawn the hardest', (level) => {
  for (let n = 1; n < 30; n++) if (n !== DAWN) expect(wayOf(level, DAWN).keeps + wayOf(level, DAWN).care).toBeGreaterThanOrEqual(wayOf(level, n).keeps + wayOf(level, n).care);
  for (let n = 1; n < 20; n++) {
    if ([n, n + 1, n + 2].includes(DAWN)) continue;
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
