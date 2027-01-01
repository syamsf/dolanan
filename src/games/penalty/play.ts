import type { GameParts } from '../../core/lazy.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { blendPenalty } from './blend.ts';
import { createPenaltyBoard } from './board.ts';
import { PenaltyMatch } from './match.ts';
import { createPenaltyScene } from './render/scene.ts';
import { HAND, LEVELS, P } from './rules.ts';

/** What is needed once it is played. */
export const parts: GameParts = {
  load: () => loadPeople('court'),
  createMatch: (c) => new PenaltyMatch(c),
  createScene: createPenaltyScene,
  createBoard: createPenaltyBoard,
  blend: blendPenalty as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], hand: HAND, field: P }),
};
