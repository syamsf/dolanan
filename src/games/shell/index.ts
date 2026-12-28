import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { createShellBoard } from './board.ts';
import { blendShell } from './blend.ts';
import { TableHand } from './hands.ts';
import { ShellMatch } from './match.ts';
import { createShellScene } from './render/scene.ts';
import { WORDS } from './words.ts';

/** Everything but the scene. */
export const shellRules: GameRules = {
  id: 'shell',
  name: 'Last Shell',
  lengths: [],
  defaultLength: 1,
  serve: 'swing',
  table: { hand: () => new TableHand() },
  quiet: true,
  trial: true,
  special: { title: 'Play', off: 'Three rounds', on: 'Last round only', solo: true },
  keys: 'arrows choose, Tab goes to the gun and back, Space uses a thing, hold it to shoot, Backspace puts back',
  guide: [
    { clip: 'saw', text: 'To saw, hold it like the handle of a saw, its top end to the front, and move it forward and back.' },
    { clip: 'pump', text: 'After a shot, pull it back once and push it forward again: the empty shell flies out.' },
  ],
  words: WORDS,
  createMatch: (c) => new ShellMatch(c),
  blend: blendShell as SceneBlend,
};

export const shell: Game = {
  ...shellRules,
  load: () => loadPeople('bowler'),
  createScene: createShellScene,
  createBoard: () => createShellBoard(),
};
