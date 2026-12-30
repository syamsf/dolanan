// How a game with items goes: two computers of one level, over simulated games:
//   npm run balance:turns -- [bowling|archery] [easy|normal|hard] [games]
// How often each item is used, what it is worth, how often the bar is full, and what comes of the box.
import type { Difficulty, GameEvent, GameMatch } from '../src/core/game.ts';
import { archeryRules } from '../src/games/archery/index.ts';
import { bowlingRules } from '../src/games/bowling/index.ts';

const [sport = 'bowling', level = 'normal', games = '20'] = process.argv.slice(2);
const rules = sport === 'archery' ? archeryRules : bowlingRules;
await rules.load?.();
const length = rules.defaultLength;
const count = new Map<string, number>();
const add = (what: string, n = 1): void => { count.set(what, (count.get(what) ?? 0) + n); };
let [sum, off] = [0, 0];
/** Points by what the ball or arrow was sent with, or met; bowling: of first balls. */
const worth = new Map<string, { n: number; sum: number }>();
const play = (seed: number, on: boolean): number => {
  const way = !on ? {} : sport === 'archery' ? { special: true } : { items: true as const };
  const m: GameMatch = rules.createMatch({ mode: 'singles', length, difficulty: level as Difficulty, seed, controllers: { 0: 'ai', 2: 'ai' }, ...way });
  let now: string[] = [];
  const seen = (e: GameEvent): void => {
    if (e.type === 'fx' && on) {
      const d = e.data as { items: string[]; great: boolean; to: number | null; item: string };
      if (e.name === 'sent') now.push(...d.items);
      if (e.name === 'used') { now.push(...(d.great ? ['great'] : d.items.filter((k) => k === 'fire' || k === 'twin'))); for (const k of d.great ? ['great'] : d.items) add(`used ${k}`); }
      if (e.name === 'box') add('box');
      if (e.name === 'full') add('full');
    }
    const points = e.type === 'arrow' ? e.arrow.points : e.type === 'thrown' && e.throw.fresh ? e.throw.stood.length - e.throw.left.filter(Boolean).length : null;
    if (points !== null && on) { const w = now.sort().join('+') || 'nothing'; const x = worth.get(w) ?? { n: 0, sum: 0 }; worth.set(w, { n: x.n + 1, sum: x.sum + points }); }
    if (e.type === 'arrow' || e.type === 'thrown') now = [];
  };
  while (m.view.winner === null) for (const e of m.step(1 / 30)) seen(e);
  const total = [...m.view.totals!.values()].reduce((a, b) => a + b, 0) / 2;
  m.dispose?.();
  return total;
};
for (let g = 0; g < Number(games); g++) { sum += play(g + 1, true); off += play(g + 1, false); }
const per = (n: number): string => (n / Number(games) / 2).toFixed(2);
console.log(`${sport}, ${level}: ${(sum / Number(games)).toFixed(1)} a player with items, ${(off / Number(games)).toFixed(1)} without`);
console.log(`  a game and player: ${[...count].sort().map(([k, n]) => `${k} ${per(n)}`).join(', ')}`);
for (const [k, { n, sum: s }] of [...worth].sort((a, b) => b[1].n - a[1].n).slice(0, 9)) console.log(`  ${k}: ${(s / n).toFixed(1)} (${n})`);
