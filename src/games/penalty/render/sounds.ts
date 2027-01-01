import type { Desk } from '../../../core/audio.ts';
import type { SoundCue } from '../../../core/game.ts';
import type { End, Side } from '../match.ts';

/** What an event tells. `side`: who shoots; `own`: a person does; `k`: how hard, 0..1 for a kick, m/s for the ball. */
export interface Told { side?: Side; own?: boolean; k?: number; end?: End; won?: Side }

const own = (f: (d: Desk) => void): SoundCue => ({ own: f });
const thud = (d: Desk): void => { d.tone(140, 70, 0.12, 0.7); d.noise(0.1, 500, 0.6, 0.7); };
const soft = (k: number): number => Math.min(1, Math.max(0.25, k / 16));

export const SOUNDS: Readonly<Record<string, (e: Told) => SoundCue | null>> = {
  whistle: () => own((d) => { for (const late of [0, 0.02]) d.tone(2350, 2300, 0.34, 0.1, late, 'triangle'); d.noise(0.34, 2400, 0.16, 12); }),
  run: ({ own: mine }) => (mine ? own((d) => d.tone(210, 260, 0.12, 0.08, 0, 'triangle')) : null),
  kick: ({ k = 0.5 }) => own((d) => { const loud = 0.6 + 0.6 * k; d.tone(210, 70, 0.13, 0.8 * loud); d.noise(0.06, 900, 0.6 * loud, 0.8); }),
  bend: () => own((d) => d.tone(520, 980, 0.22, 0.16, 0, 'triangle')),
  swish: () => own((d) => d.noise(0.18, 900, 0.18, 1.1, 0, 2200)),
  wood: () => own((d) => { d.tone(620, 580, 0.35, 0.4, 0, 'triangle'); d.tone(1240, 1200, 0.2, 0.15); }),
  catch: () => own(thud),
  hand: () => own(thud),
  body: () => own(thud),
  net: ({ k = 10 }) => own((d) => d.noise(0.22, 2000, 0.4 * soft(k), 1.2, 0, 800)),
  grass: ({ k = 1 }) => (k > 1.5 ? own((d) => { d.tone(120, 70, 0.07, 0.3); d.noise(0.05, 900, 0.16); }) : null),
  end: ({ end }) => (end === 'goal' || end === 'saved' ? 'cheer' : null),
};
