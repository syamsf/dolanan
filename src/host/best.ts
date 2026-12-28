import type { GameView } from '../core/game.ts';
import type { Say } from '../core/lang.ts';
import type { Difficulty } from '../core/types.ts';

const KEPT = 'best-so-far';
/** So many are kept, the latest ones. */
const MOST = 200;
type Store = () => Pick<Storage, 'getItem' | 'setItem'>;

/** Keeps the best that was ever `done` under `key` in this browser, and gives the best before: null when this is the first. */
export function best(store: Store, key: string, done: number): number | null {
  let all: [string, number][] = [];
  try {
    const kept: unknown = JSON.parse(store().getItem(KEPT) ?? '[]');
    if (Array.isArray(kept)) all = kept.filter((x): x is [string, number] => Array.isArray(x) && typeof x[0] === 'string' && Number.isFinite(x[1]));
  } catch { /* then nothing is known */ }
  const was = all.find(([k]) => k === key)?.[1] ?? null;
  try {
    store().setItem(KEPT, JSON.stringify([[key, Math.max(was ?? 0, done)], ...all.filter(([k]) => k !== key)].slice(0, MOST)));
  } catch { /* then it is not kept */ }
  return was;
}

/** What the results say about it. */
export function bestLine({ done, of }: NonNullable<GameView['progress']>, was: number | null, level: string): string {
  if (was === null) return done > 0 ? `Your first try on ${level}. Beat it!` : '';
  if (done > was) return `A new best on ${level}! Before: ${was} of ${of}`;
  return `Your best on ${level}: ${was} of ${of}`;
}

/** Keeps the most points and nights of a run, and gives what the results say about it: nothing where nothing is kept. */
export function bestRun(store: Store, key: string, got: NonNullable<GameView['best']>, level: Difficulty): Say[] {
  let isNew = false;
  const [n = 0, m = 0] = ['points', 'night'].map((what) => {
    const done = got.find((x) => x.key === what)?.value ?? 0;
    const was = best(store, `${key} ${what}`, done) ?? 0;
    const now = best(store, `${key} ${what}`, 0) ?? 0;
    if (now > was) isNew = true;
    return now;
  });
  return n + m === 0 ? [] : [...(isNew ? [{ key: 'newBest' }] : []), { key: 'bestRun', parts: { l: level, n, m } }];
}
