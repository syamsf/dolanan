import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { SWORD_AI } from './ai.ts';
import { blendSword } from './blend.ts';
import { createSwordBoard } from './board.ts';
import { SwordMatch } from './match.ts';
import { createSwordScene } from './render/scene.ts';

/** Everything but the scene. `cfg.length` is the number of rounds to win. */
export const swordRules: GameRules = {
  id: 'sword',
  name: 'Sword duel',
  lengths: [{ value: 2, label: 'First to 2' }, { value: 3, label: 'First to 3' }],
  defaultLength: 2,
  lengthTitle: 'Rounds',
  serve: 'swing',
  sword: true,
  two: true,
  keys: 'arrows hold the sword (two together for a slant), Space swings along it, S stabs',
  createMatch: (c) => new SwordMatch(c),
  blend: blendSword as SceneBlend,
  tuning: (d) => ({ ai: SWORD_AI[d] }),
};

export const sword: Game = { ...swordRules, createScene: createSwordScene, createBoard: createSwordBoard };
