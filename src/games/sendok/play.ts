import type { GameParts } from '../../core/lazy.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { blendSendok } from './blend.ts';
import { createSendokBoard } from './board.ts';
import { SendokMatch } from './match.ts';
import { createSendokScene } from './render/scene.ts';
import { HAND, LEVELS, S, SKILLS } from './rules.ts';

/** What is needed once it is played. */
export const parts: GameParts = {
  load: () => loadPeople('court'),
  createMatch: (c) => new SendokMatch(c),
  createScene: createSendokScene,
  createBoard: createSendokBoard,
  blend: blendSendok as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], skills: SKILLS, hand: HAND, spoon: S }),
};
