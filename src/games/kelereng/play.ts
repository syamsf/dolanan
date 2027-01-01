import type { GameParts } from '../../core/lazy.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { blendKelereng } from './blend.ts';
import { createKelerengBoard } from './board.ts';
import { KelerengMatch } from './match.ts';
import { createKelerengScene } from './render/scene.ts';
import { EACH, HAND, K, LEVELS } from './rules.ts';

/** What is needed once it is played. */
export const parts: GameParts = {
  load: () => loadPeople('court'),
  createMatch: (c) => new KelerengMatch(c),
  createScene: createKelerengScene,
  createBoard: createKelerengBoard,
  blend: blendKelereng as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], each: EACH, hand: HAND, ground: K }),
};
