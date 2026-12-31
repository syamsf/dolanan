import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { about } from './about.ts';
import { createShellBoard } from './board.ts';
import { LEVELS } from './dealer.ts';
import { heard, hears } from './first.ts';
import { blendShell } from './blend.ts';
import { TableHand } from './hands.ts';
import { ShellMatch } from './match.ts';
import { createShellScene } from './render/scene.ts';
import { WORDS } from './words.ts';

/** Everything but the scene. */
export const shellRules: GameRules = {
  ...about,
  table: { hand: () => new TableHand() },
  tuning: (d) => ({ ai: LEVELS[d] }),
  words: WORDS,
  createMatch: (c) => new ShellMatch(c, { story: heard() ? 'heard' : 'all', heard: hears }),
  blend: blendShell as SceneBlend,
};

/** What is needed once it is played. */
export const parts: Game = {
  ...shellRules,
  load: () => loadPeople('bowler'),
  createScene: createShellScene,
  createBoard: () => createShellBoard(),
};
