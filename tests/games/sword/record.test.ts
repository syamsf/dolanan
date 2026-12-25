import { expect, it } from 'vitest';
import { PlainRecorder } from '../../../src/core/plainRecorder.ts';
import { createRng } from '../../../src/core/rng.ts';
import { swordRules } from '../../../src/games/sword/index.ts';
import type { SwordView } from '../../../src/games/sword/match.ts';
import { parseSaveMatch } from '../../../src/shared/matchData.ts';
import { likeTheUser } from './players.ts';

it('a match is kept as a whole, in a form the server takes', () => {
  for (const seed of [1, 2, 3, 4]) {
    const m = swordRules.createMatch({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed });
    const kept = new PlainRecorder({
      game: 'sword', mode: 'singles', length: 2, difficulty: 'normal', seed, rules: swordRules.tuning!('normal'), screenDelayMs: 0,
      players: [{ slot: 0, kind: 'keyboard', phoneId: null, name: 'Ann', aim: null }, { slot: 2, kind: 'ai', phoneId: null, name: 'AI', aim: null }],
    });
    const act = likeTheUser(createRng(seed), 'normal');
    let sec = 0;
    for (; m.view.winner === null && sec < 300; sec += 1 / 60) {
      for (const p of act(m.view.scene as SwordView, 1 / 60)) m.input(0, p);
      m.step(1 / 60);
      kept.frame(m.view, 1 / 60, 16, (slot) => slot === 0);
    }
    const sent = JSON.parse(JSON.stringify({ id: '00000000-0000-4000-8000-000000000001', age: kept.age(), head: kept.head() })) as Record<string, unknown>;
    const taken = parseSaveMatch(sent);
    expect(taken?.head, JSON.stringify(sent)).toMatchObject({ game: 'sword', mode: 'singles', ended: 'finished', winner: m.view.winner, score: m.view.resultLabel });
  }
});
