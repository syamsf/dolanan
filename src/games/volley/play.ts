import type { GameParts } from '../../core/lazy.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { blendVolley } from './blend.ts';
import { VolleyMatch } from './match.ts';
import { createVolleyScene } from './render/scene.ts';
import { LEVELS, TIMING } from './rules.ts';

/** What is needed once it is played. */
export const parts: GameParts = {
  load: () => loadPeople('court'),
  createMatch: (c) => new VolleyMatch(c),
  createScene: createVolleyScene,
  blend: blendVolley as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], timing: TIMING }),
};
