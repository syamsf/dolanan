import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';
import { BOWL_AI } from './ai.ts';
import { FIT } from './arm.ts';
import { blendBowling } from './blend.ts';
import { createBowlingBoard } from './board.ts';
import { GRIP, LIMITS, loadPhysics } from './lane.ts';
import { BowlingMatch, HAND } from './match.ts';
import { createBowlingScene } from './render/scene.ts';

/** Everything but the scene. `cfg.length` is the number of frames. */
export const bowlingRules: GameRules = {
  id: 'bowling',
  name: 'Bowling',
  kind: 'sports',
  line: 'Swing, let go, and curve the ball.',
  indonesian: { name: 'Boling', line: 'Ayunkan, lepaskan, dan belokkan bolanya.', special: { title: 'Lintasan', off: 'Biasa', on: 'Rintangan', plus: 'Item' } },
  lengths: [{ value: 3, label: '3 frames' }, { value: 5, label: '5 frames' }, { value: 10, label: '10 frames' }],
  defaultLength: 5,
  lengthTitle: 'Frames',
  special: { title: 'Lane', off: 'Normal', on: 'Obstacles', plus: 'Items' },
  serve: 'swing',
  each: true,
  throws: true,
  keys: 'left and right to move, A and D to turn, Space to throw, Z or X to curve',
  load: loadPhysics,
  guide: [
    { clip: 'bowl', text: 'Hold the big button, arm back, then swing it forward low. The ball goes as your arm passes straight down.' },
  ],
  createMatch: (c) => new BowlingMatch(c),
  blend: blendBowling as SceneBlend,
  tuning: (d) => ({ ai: BOWL_AI[d], limits: LIMITS, fit: FIT, hand: HAND, grip: GRIP }),
};

export const bowling: Game = {
  ...bowlingRules,
  load: () => Promise.all([loadPhysics(), loadPeople('bowler')]).then(() => {}),
  colors: PLAYER_COLORS, createScene: createBowlingScene, createBoard: createBowlingBoard,
};
