import type { GameConfig } from '../../src/core/game.ts';
import { PlainRecorder } from '../../src/core/plainRecorder.ts';
import { GAMES } from '../../src/games/index.ts';

export const NEW = GAMES.filter((g) => g.moves);
for (const g of NEW) await g.code?.();
/** A whole match of computers, with a phone's name on the first seat. */
export function plainMatch(id: string, seed = 1, phone: string | null = null): { head: ReturnType<PlainRecorder['head']>; label: string } {
  const g = NEW.find((x) => x.id === id)!;
  const cfg: GameConfig = { mode: g.two ? 'singles' : 'doubles', length: g.lengths[0]!.value, controllers: {}, difficulty: 'normal', seed };
  const m = g.createMatch(cfg);
  const slots = g.two ? [0, 2] : [0, 1, 2, 3];
  const r = new PlainRecorder({
    game: id, mode: g.each ? 'solo' : cfg.mode, length: cfg.length, difficulty: 'normal', seed, rules: g.tuning?.('normal') ?? null, screenDelayMs: 0, ...(g.each ? { each: true } : {}),
    players: slots.map((slot) => ({ slot, kind: slot || !phone ? 'ai' as const : 'phone' as const, phoneId: slot ? null : phone, name: slot || !phone ? 'AI' : 'Sam', aim: null })),
  });
  for (let i = 0; i < 60 * 900 && m.view.winner === null; i++) { m.step(1 / 60); if (i % 6 === 0 || m.view.winner !== null) r.frame(m.view, 0.1, 16, () => true); }
  m.dispose?.();
  return { head: r.head(), label: m.view.resultLabel };
}
