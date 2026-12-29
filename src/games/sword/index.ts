import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { SWORD_HAND } from '../../core/swordHand.ts';
import { SWORD_AI } from './ai.ts';
import { blendSword } from './blend.ts';
import { createSwordBoard } from './board.ts';
import { RIVALS, rivalSkill } from './challenge.ts';
import { SwordMatch } from './match.ts';
import { CHARGE, PUSH, TIMELY, TIRED } from './rules.ts';
import { createSwordScene } from './render/scene.ts';

/** Everything but the scene. `cfg.length` is the number of rounds to win. */
export const swordRules: GameRules = {
  id: 'sword',
  name: 'Sword duel',
  kind: 'sports',
  line: 'One against one, on a platform in the water.',
  indonesian: { name: 'Duel pedang', line: 'Satu lawan satu, di panggung di atas air.' },
  lengths: [{ value: 2, label: 'First to 2' }, { value: 3, label: 'First to 3' }],
  defaultLength: 2,
  lengthTitle: 'First to',
  special: { title: 'Play', off: 'One duel', on: 'Challenge', solo: true, length: RIVALS.length },
  serve: 'swing',
  sword: true,
  two: true,
  keys: 'arrows hold the sword (two together for a slant), Space swings along it, S stabs',
  guide: [
    { clip: 'sword', text: 'Hold it like the handle of a sword: the top end is the blade. Point it at the other one and hold still, then swing to hit.' },
  ],
  createMatch: (c) => new SwordMatch(c),
  blend: blendSword as SceneBlend,
  // The strength of a hit too: with another scale the levels are not as hard as they were.
  tuning: (d, special) => ({ ai: special ? RIVALS.map(({ then }, i) => [rivalSkill(i, 0, d), ...(then ? [rivalSkill(i, 1, d)] : [])]) : SWORD_AI[d], full: SWORD_HAND.strong, fight: { push: PUSH, charge: CHARGE, timely: TIMELY, tired: TIRED } }),
};

export const sword: Game = {
  ...swordRules,
  load: () => loadPeople('fighter'),
  createScene: createSwordScene, createBoard: createSwordBoard,
};
