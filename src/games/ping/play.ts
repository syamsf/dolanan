import type { GameParts } from '../../core/lazy.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { blendPing } from './blend.ts';
import { LEVELS, PingMatch, TIMING } from './match.ts';
import { createPingScene } from './render/scene.ts';

/** What is needed once it is played. */
export const parts: GameParts = {
  load: () => loadPeople('court'),
  createMatch: (c) => new PingMatch(c),
  createScene: createPingScene,
  blend: blendPing as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], timing: TIMING }),
};
