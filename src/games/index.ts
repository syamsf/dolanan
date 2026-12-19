import type { Game } from '../core/game.ts';
import { tennis } from './tennis/index.ts';

export { tennis };
export const GAMES: readonly Game[] = [tennis];
