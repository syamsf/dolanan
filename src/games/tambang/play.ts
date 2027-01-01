import type { GameParts } from '../../core/lazy.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { blendTambang } from './blend.ts';
import { createTambangBoard } from './board.ts';
import { TambangMatch } from './match.ts';
import { createTambangScene } from './render/scene.ts';
import { LEVELS, T } from './rules.ts';

/** What is needed once it is played. */
export const parts: GameParts = {
  load: () => loadPeople('court'),
  createMatch: (c) => new TambangMatch(c),
  createScene: createTambangScene,
  createBoard: createTambangBoard,
  blend: blendTambang as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], rope: T }),
};
