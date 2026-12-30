import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';
import { ARCHERY_AI } from './ai.ts';
import { blendArchery } from './blend.ts';
import { createArcheryBoard } from './board.ts';
import { FULL_SPEED, GRAVITY, PUSH } from './flight.ts';
import { ArcheryMatch } from './match.ts';
import { createArcheryScene } from './render/scene.ts';

/** Everything but the scene. `cfg.length` is the number of targets. */
export const archeryRules: GameRules = {
  id: 'archery',
  name: 'Archery',
  kind: 'sports',
  line: 'Pull the string and mind the wind.',
  indonesian: { name: 'Panahan', line: 'Tarik talinya dan perhatikan anginnya.', special: { title: 'Item', off: 'Mati', on: 'Nyala' } },
  lengths: [{ value: 2, label: '2 targets' }, { value: 3, label: '3 targets' }, { value: 4, label: '4 targets' }],
  defaultLength: 3,
  lengthTitle: 'Targets',
  special: { title: 'Items', off: 'Off', on: 'On', items: true },
  serve: 'swing',
  each: true,
  bow: true,
  keys: 'hold Space to pull the string, arrows to aim, let go to shoot',
  guide: [
    { clip: 'bow', text: 'Hold it up like a bow, its back to this screen. Slide the dot down to pull, aim, and lift your finger to shoot.' },
  ],
  createMatch: (c) => new ArcheryMatch(c),
  blend: blendArchery as SceneBlend,
  tuning: (d) => ({ ai: ARCHERY_AI[d], golden: true, arrow: { speed: FULL_SPEED, gravity: GRAVITY, push: PUSH } }),
};

export const archery: Game = {
  ...archeryRules,
  load: () => loadPeople('archer'),
  colors: PLAYER_COLORS, createScene: createArcheryScene, createBoard: createArcheryBoard,
};
