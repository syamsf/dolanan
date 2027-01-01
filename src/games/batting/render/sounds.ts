import type { Desk } from '../../../core/audio.ts';
import type { SoundCue } from '../../../core/game.ts';
import type { Side } from '../match.ts';

/** What an event tells. `side`: who bats; `own`: a person does; `k`: how hard or how well, 0..1; `at`: the base. */
export interface Told { side?: Side; own?: boolean; k?: number; at?: number; n?: number; close?: boolean; home?: boolean; won?: Side }

const own = (f: (d: Desk) => void): SoundCue => ({ own: f });
const NOTES = [392, 440, 494, 587, 659] as const;
const note = (d: Desk, n: number, late: number, loud: number): void => { const f = NOTES[n % 5]! * 2 ** Math.floor(n / 5); d.tone(f, f, 0.5, loud, late, 'triangle'); };
const good = (d: Desk): void => { note(d, 4, 0, 0.15); note(d, 6, 0.08, 0.15); note(d, 9, 0.16, 0.15); };
const sad = (d: Desk): void => { note(d, 2, 0, 0.12); note(d, 0, 0.14, 0.12); };

export const SOUNDS: Readonly<Record<string, (e: Told) => SoundCue>> = {
  tick: () => own((d) => d.tone(660, 640, 0.05, 0.1)),
  throw: () => own((d) => d.noise(0.14, 700, 0.2, 1, 0, 1500)),
  swing: ({ k = 0.5 }) => own((d) => d.noise(0.24, 500, 0.4 * (0.7 + k * 0.5), 1, 0, 2400)),
  crack: ({ k = 1 }) => own((d) => { const loud = 0.5 + k * 0.7; d.tone(1500, 500, 0.07, 0.6 * loud, 0, 'triangle'); d.noise(0.06, 2600, 0.8 * loud, 1); d.tone(220, 90, 0.12, 0.45 * loud); }),
  mitt: () => own((d) => { d.tone(180, 90, 0.09, 0.6); d.noise(0.07, 700, 0.5, 0.9); }),
  grass: () => own((d) => { d.tone(120, 70, 0.07, 0.28); d.noise(0.05, 900, 0.16); }),
  strike: () => own((d) => { d.tone(1500, 1050, 0.05, 0.4, 0, 'triangle'); d.noise(0.035, 2300, 0.45, 2.2); }),
  out: ({ own: mine }) => own(mine ? sad : good),
  safe: ({ own: mine }) => own(mine ? good : sad),
  run: ({ own: mine }) => own(mine ? good : sad),
  boom: () => own((d) => { d.noise(0.5, 900, 0.7, 0.5, 0, 200); for (let i = 0; i < 6; i++) d.tone(1400 + i * 260, 900, 0.09, 0.14, 0.08 + i * 0.06, 'triangle'); }),
  whistle: () => own((d) => { for (const late of [0, 0.02]) d.tone(2350, 2300, 0.34, 0.1, late, 'triangle'); d.noise(0.34, 2400, 0.16, 12); }),
};
