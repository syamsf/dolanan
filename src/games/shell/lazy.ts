import { onDemand } from '../../core/lazy.ts';
import { about } from './about.ts';

/** Last Shell is a third of all games together. */
export const shell = onDemand(about, () => import('./index.ts'), true);
