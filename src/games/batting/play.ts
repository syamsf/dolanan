import type { GameParts } from '../../core/lazy.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { blendBatting } from './blend.ts';
import { createBattingBoard } from './board.ts';
import { BattingMatch } from './match.ts';
import { createBattingScene } from './render/scene.ts';
import { B, LEVELS } from './rules.ts';

/** What is needed once it is played. */
export const parts: GameParts = {
  load: () => loadPeople('court'),
  createMatch: (c) => new BattingMatch(c),
  createScene: createBattingScene,
  createBoard: createBattingBoard,
  blend: blendBatting as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], field: B }),
};
