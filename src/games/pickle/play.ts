import type { GameParts } from '../../core/lazy.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { blendRally } from '../../core/rally/blend.ts';
import { LEVELS } from '../../core/rally/brain.ts';
import { RallyMatch } from '../../core/rally/match.ts';
import { RallyScene } from '../../core/rally/render/scene.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { COURT } from './court.ts';
import { PICKLE_SKY, terrace } from './render/place.ts';

/** What is needed once it is played. */
export const parts: GameParts = {
  load: () => loadPeople('court'),
  createMatch: (c) => new RallyMatch(c, COURT),
  createScene: () => new RallyScene(PICKLE_SKY, terrace(), COURT),
  blend: blendRally as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], court: COURT }),
};
