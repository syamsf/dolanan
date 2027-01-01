import type { Desk } from '../../../core/audio.ts';
import type { SoundCue } from '../../../core/game.ts';

/** What an event tells. `own`: a person's. `place`: from 0. */
export interface Told { slot?: number | null; own?: boolean; place?: number }

const own = (f: (d: Desk) => void): SoundCue => ({ own: f });
const NOTES = [392, 440, 494, 587, 659] as const;
const note = (d: Desk, n: number, late: number, loud: number): void => { const f = NOTES[n % 5]! * 2 ** Math.floor(n / 5); d.tone(f, f, 0.5, loud, late, 'triangle'); };
const whistle = (d: Desk): void => { for (const late of [0, 0.02]) d.tone(2350, 2300, 0.34, 0.1, late, 'triangle'); d.noise(0.34, 2400, 0.16, 12); };

export const SOUNDS: Readonly<Record<string, (e: Told) => SoundCue>> = {
  drum: () => own((d) => { d.tone(150, 62, 0.22, 0.63); d.noise(0.05, 300, 0.35, 0.8); }),
  go: () => own(whistle),
  whistle: () => own(whistle),
  step: () => own((d) => d.tone(110, 60, 0.1, 0.09)),
  plank: ({ own: mine }) => own((d) => { const k = mine ? 0.5 : 0.15; d.tone(240, 150, 0.09, 0.5 * k); d.noise(0.05, 800, 0.3 * k); }),
  hop: ({ own: mine }) => own((d) => { const k = mine ? 1 : 0.3; d.tone(240, 150, 0.09, 0.6 * k); d.tone(1900, 1700, 0.05, 0.14 * k, 0.05, 'triangle'); }),
  /** A marble on hard earth. */
  drop: ({ own: mine }) => own((d) => { const k = mine ? 1 : 0.35; [[900, 0.3, 0], [700, 0.25, 0.13], [560, 0.2, 0.24]].forEach(([f, loud, late]) => d.tone(f!, f! * 0.55, 0.08, loud! * k, late!, 'triangle')); }),
  /** It clinks against the rim, and hangs there. */
  edge: () => own((d) => { for (const late of [0, 0.09, 0.18, 0.27]) d.tone(1900, 1750, 0.05, 0.16, late, 'triangle'); }),
  close: () => own((d) => { for (const late of [0, 0.12]) d.tone(740, 700, 0.07, 0.14, late, 'triangle'); }),
  again: () => own((d) => { d.tone(420, 330, 0.09, 0.2); d.noise(0.05, 1300, 0.14); }),
  pass: () => own((d) => d.tone(660, 640, 0.07, 0.12)),
  /** Out of one spoon into the other. */
  over: ({ own: mine }) => own((d) => { d.tone(1250, 900, 0.06, 0.4, 0, 'triangle'); d.noise(0.03, 3200, 0.4, 1.5); if (mine) { note(d, 4, 0.05, 0.12); note(d, 6, 0.13, 0.12); } }),
  gust: () => own((d) => d.noise(1.6, 500, 0.3, 0.6, 0, 1200)),
  done: ({ own: mine, place = 1 }) => own((d) => { const k = mine ? 0.9 : 0.35; note(d, 4, 0, 0.17 * k); note(d, 6, 0.08, 0.17 * k); note(d, 9, 0.16, 0.17 * k); if (!place) d.noise(0.35, 1400, 0.3, 0.5, 0, 200); }),
};
