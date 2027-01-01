import type { Desk } from '../../../core/audio.ts';
import type { SoundCue } from '../../../core/game.ts';
import type { Side } from '../tug.ts';

/** What an event tells. `side`, `slot`: who it is about; `own`: a person is on that side. */
export interface Told { side?: Side; slot?: number | null; own?: boolean; tired?: boolean; by?: string }

const own = (f: (d: Desk) => void): SoundCue => ({ own: f });
const whistle = (d: Desk): void => { for (const late of [0, 0.02]) d.tone(2350, 2300, 0.34, 0.1, late, 'triangle'); d.noise(0.34, 2400, 0.16, 12); };
const bang = (d: Desk, k: number): void => { d.noise(0.4, 1400, k, 0.5, 0, 200); d.tone(160, 40, 0.4, 0.8 * k); };

export const SOUNDS: Readonly<Record<string, (e: Told) => SoundCue>> = {
  drum: () => own((d) => { d.tone(150, 62, 0.22, 0.63); d.noise(0.05, 300, 0.35, 0.8); }),
  go: () => own(whistle),
  /** One's own hand, or theirs that come. */
  load: ({ own: mine }) => own((d) => { if (mine) d.noise(0.16, 900, 0.2, 1.1, 0, 2200); else for (const late of [0, 0.12]) d.tone(740, 700, 0.07, 0.16, late, 'triangle'); }),
  heave: ({ tired }) => own((d) => { const k = tired ? 0.45 : 0.9; d.noise(0.22, 420, 0.5 * k, 0.9, 0, 180); d.tone(130, 80, 0.18, 0.35 * k, 0, 'sawtooth'); }),
  together: () => own((d) => { d.tone(230, 130, 0.08, 0.32); d.noise(0.06, 420, 0.4); }),
  held: () => own((d) => { d.tone(260, 150, 0.12, 0.5); d.noise(0.06, 700, 0.4); }),
  slip: () => own((d) => { bang(d, 0.5); d.tone(240, 150, 0.09, 0.5); d.noise(0.05, 800, 0.3); d.noise(0.5, 700, 0.35, 0.8, 0.05, 300); }),
  caught: () => own((d) => { d.tone(170, 60, 0.15, 0.42); d.noise(0.09, 520, 0.48, 0.8); }),
  edge: () => own((d) => { for (let i = 0; i < 3; i++) d.tone(110, 100, 0.16, 0.4, i * 0.34); }),
  pull: () => own((d) => { whistle(d); bang(d, 0.8); }),
  mud: () => own((d) => { d.noise(0.3, 500, 0.7, 0.6, 0, 160); d.tone(120, 60, 0.2, 0.4); }),
};
