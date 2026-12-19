import type { Game } from '../core/game.ts';
import { badminton } from './badminton/index.ts';
import { tennis } from './tennis/index.ts';

export { badminton, tennis };
export const GAMES: readonly Game[] = [tennis, badminton];
