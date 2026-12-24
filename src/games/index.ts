import type { Game } from '../core/game.ts';
import { archery } from './archery/index.ts';
import { badminton } from './badminton/index.ts';
import { bowling } from './bowling/index.ts';
import { tennis } from './tennis/index.ts';

export { archery, badminton, bowling, tennis };
export const GAMES: readonly Game[] = [tennis, badminton, bowling, archery];
