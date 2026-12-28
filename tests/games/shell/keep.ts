import type { ActRecorder } from '../../../src/core/actRecorder.ts';
import type { GameEvent } from '../../../src/core/game.ts';
import type { RecordedMatch } from '../../../src/core/tally.ts';
import { shellRules } from '../../../src/games/shell/index.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import type { MatchRecord } from '../../../src/shared/matchData.ts';
import { see } from './play.ts';

export const facts = (over: Partial<RecordedMatch> = {}): RecordedMatch => ({
  game: 'shell', mode: 'solo', length: 1, difficulty: 'normal', seed: 1, rules: shellRules.tuning!('normal'), screenDelayMs: 0, each: true,
  players: [{ slot: 0, kind: 'phone', phoneId: 'a', name: 'Ann', aim: null }, { slot: 2, kind: 'ai', phoneId: null, name: 'AI', aim: null }], ...over,
});
/** Plays it to its end, and keeps the record as the page does. */
export function kept(m: ShellMatch, rec: ActRecorder, step: (heard: readonly GameEvent[]) => void, fps = 60, most = 3600, human: (slot: number) => boolean = () => true): { sent: MatchRecord[]; seen: ShellView[]; events: GameEvent[] } {
  const [sent, seen, events]: [MatchRecord[], ShellView[], GameEvent[]] = [[], [], []];
  let heard: GameEvent[] = [];
  for (let i = 0; i < most * fps && events.at(-1)?.type !== 'match'; i++) {
    step(heard);
    heard = m.step(1 / fps);
    events.push(...heard);
    if (i % 6 === 0 || heard.length > 0) rec.frame(m.view, 1 / fps, 16, human);
    for (const e of heard) {
      if (e.type === 'act') rec.acted(e.act);
      if (e.type === 'run') rec.ran(e.run);
      if (e.type === 'round' || e.type === 'match') { sent.push(...rec.take()); seen.push(see(m)); }
    }
  }
  rec.frame(m.view, 1 / fps, 16, human);
  return { sent, seen, events };
}
