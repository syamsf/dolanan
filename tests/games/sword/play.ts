import { SPECIAL, type StrikeRow } from '../../../src/shared/matchData.ts';
import { createRng } from '../../../src/core/rng.ts';
import { StrikeRecorder } from '../../../src/core/strikeRecorder.ts';
import { swordRules } from '../../../src/games/sword/index.ts';
import type { SwordView } from '../../../src/games/sword/match.ts';
import { likeTheUser } from './players.ts';

const DT = 1 / 60;

/** A match by a phone in slot 0, against the computer or, with two `phones`, another person who swings now and then. `aiFrom`: when the computer takes over from `drops`, by itself slot 0, s. */
export function playSword(o: { seed: number; phones?: string[]; sec?: number; aiFrom?: number; drops?: 0 | 2; special?: boolean }) {
  const people = o.phones?.length ?? 1;
  const human = (slot: number): boolean => slot === 0 || people === 2;
  const m = swordRules.createMatch({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: human(2) ? 'human' : 'ai' }, difficulty: 'normal', seed: o.seed, ...(o.special ? { special: true } : {}) });
  const rec = new StrikeRecorder({
    game: 'sword', mode: `singles${o.special ? SPECIAL : ''}`, length: o.special ? 6 : 2, difficulty: 'normal', seed: o.seed, rules: swordRules.tuning!('normal', o.special), screenDelayMs: 0,
    players: [0, 2].map((slot, i) => ({ slot, kind: human(slot) ? 'phone' as const : 'ai' as const, phoneId: human(slot) ? (o.phones?.[i] ?? `phone-${slot}`) : null, name: `P${slot}`, aim: null })),
  });
  const act = likeTheUser(createRng(o.seed), 'normal');
  const rng = createRng(o.seed + 77);
  const rounds: StrikeRow[][] = [];
  const keep = (): void => { for (const r of rec.take()) rounds.push(r.strikes); };
  const drops = o.drops ?? 0;
  let taken = false;
  for (let t = 0; t < (o.sec ?? 400) && m.view.winner === null; t += DT) {
    for (const p of act(m.view.scene as SwordView, DT)) m.input(0, p);
    if (human(2) && rng() < 0.03) { const a = rng() * 7; m.input(2, { kind: 'cut', x: Math.cos(a), y: Math.sin(a), strength: rng(), ageSec: 0.05 }); }
    if (o.aiFrom !== undefined && !taken && t >= o.aiFrom) { taken = true; m.setController(drops, 'ai'); }
    for (const e of m.step(DT)) {
      if (e.type === 'strike') rec.struck(e.strike);
      if (e.type === 'point' || e.type === 'match') keep();
    }
    rec.frame(m.view, DT, 17, (slot) => human(slot) && !(slot === drops && taken));
  }
  return { rounds, strikes: rounds.flat(), head: rec.head(), age: rec.age(), view: m.view };
}
