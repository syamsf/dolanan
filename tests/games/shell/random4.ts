import { expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import type { ShellMatch } from '../../../src/games/shell/match.ts';
import type { Table } from '../../../src/games/shell/rules.ts';
import { PHONE_KEYS } from '../../../src/games/shell/words.ts';
import { night, phone, player, see } from './play.ts';

const hidden = (m: ShellMatch): Table => (m as unknown as { table: Table }).table;

/** A quarter of 200 random runs: a file for each, so that they run beside each other. */
export const runs = (part: 0 | 1 | 2 | 3): void => { it(`adds up, and can always be ended, whatever is chosen: part ${part + 1}`, () => {
  const met = new Set<string>();
  for (let seed = 1 + part; seed <= 200; seed += 4) {
    const m = night({ seed, level: (['easy', 'normal', 'hard'] as const)[seed % 3], run: { round: (1 + (seed % 3)) as 1 | 2 | 3, own: seed % 2 ? ['salt', 'honey', 'echo'] : [], pot: 500 } });
    const p = player(m, 0.8, 30);
    let heard: GameEvent[] = [];
    let over = false;
    for (let i = 0; i < 240 * 30 && !over; i++) {
      p(heard);
      heard = m.step(1 / 30);
      const v = see(m);
      met.add(v.phase.name);
      over = v.phase.name === 'over';
      if (i % 3) continue;
      const t = hidden(m);
      for (const s of v.seats) {
        expect(s.lamps).toBeGreaterThanOrEqual(0);
        expect(s.lamps).toBeLessThanOrEqual(s.max);
        expect(s.items.length).toBeLessThanOrEqual(20);
      }
      const ids = v.seats.flatMap((s) => s.items.map((x) => x.id));
      expect(new Set(ids).size).toBe(ids.length);
      expect(t.shells.length).toBeLessThanOrEqual(9);
      if (t.shells.length > 0) expect(t.shells.length + t.spent.length).toBe(v.shown.length + v.more.length);
      expect(v.points).toBeGreaterThanOrEqual(0);
      expect(Number.isSafeInteger(v.points)).toBe(true);
      expect(PHONE_KEYS).toContain(phone(m).say!.key);
    }
  }
  for (const name of ['dare', 'bargain', 'over', 'stall', 'mask']) expect(met).toContain(name);
}, 60_000); };
