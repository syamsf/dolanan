import type { Run } from './run.ts';
import { DAWN } from './run.ts';
import { WORDS, type Key } from './words.ts';

/** When something is told: before the first round; a piece of the shadow comes back; a mask is beaten; after the first night; before and after dawn; in his chair; on the way home; the run is lost. */
export type Moment = 'start' | 'back' | 'freed' | 'stay' | 'dawn' | 'after' | 'seat' | 'home' | 'lost';

const PIECES = ['back1', 'back2', 'back3'] as const;
/** The lines for it, one after the other. */
export function lines(m: Moment, r: Pick<Run, 'night' | 'masks' | 'shadow'>): Key[] {
  switch (m) {
    case 'start': return ['s1', 's2', 's3', 's4'];
    case 'back': return [PIECES[Math.max(1, r.shadow) - 1]!];
    case 'freed': return [...r.masks.map((id): Key => `freed_${id}`), ...(r.night === 1 ? ['back3' as const] : [])];
    case 'stay': return ['stay'];
    case 'dawn': return ['dawn1', 'dawn2', 'dawn3'];
    case 'after': return ['after1', 'after2'];
    case 'seat': return ['seat1'];
    case 'home': return [r.night >= DAWN ? 'homeDawn' : 'home'];
    case 'lost': return ['lost'];
  }
}

/** So long a line stands before the next one comes by itself, s: the longer of its two languages decides, as nobody here knows which one is read. */
export const standsFor = (key: Key): number => 2.6 + 0.045 * Math.max(...WORDS[key].map((x) => x.length));
