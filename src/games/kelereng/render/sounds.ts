import type { Desk } from '../../../core/audio.ts';
import type { SoundCue } from '../../../core/game.ts';

/** What an event tells. `k`: how hard; `n`: how many marbles; `by`: whose doing; `own`: a person's. */
export interface Told { k?: number; n?: number; by?: number; whose?: number; own?: boolean; over?: boolean; all?: readonly number[] }

const own = (f: (d: Desk) => void): SoundCue => ({ own: f });
const NOTES = [392, 440, 494, 587, 659] as const;
const note = (d: Desk, n: number, late: number, loud: number): void => { const f = NOTES[n % 5]! * 2 ** Math.floor(n / 5); d.tone(f, f, 0.5, loud, late, 'triangle'); };
const won = (loud: number): SoundCue => own((d) => { note(d, 4, 0, 0.17 * loud); note(d, 6, 0.08, 0.17 * loud); note(d, 9, 0.16, 0.17 * loud); });

export const SOUNDS: Readonly<Record<string, (e: Told) => SoundCue>> = {
  /** Two fists and a sign. */
  beat: () => own((d) => { d.tone(1500, 1050, 0.05, 0.5, 0, 'triangle'); d.noise(0.035, 2300, 0.55, 2.2); }),
  signs: () => own((d) => { d.tone(420, 330, 0.09, 0.28); d.noise(0.05, 1300, 0.2); }),
  order: () => own((d) => { note(d, 5, 0, 0.14); note(d, 7, 0.1, 0.14); }),
  tick: () => own((d) => d.tone(1250, 1100, 0.03, 0.12, 0, 'triangle')),
  turn: () => own((d) => d.tone(660, 640, 0.07, 0.14)),
  swish: ({ k = 1 }) => own((d) => d.noise(0.16, 900, 0.22 * k, 1.1, 0, 2200)),
  flick: ({ k = 1 }) => own((d) => { d.tone(900, 500, 0.06, 0.4 * k, 0, 'triangle'); d.noise(0.03, 1800, 0.4 * k); }),
  /** Glass on glass. */
  click: ({ k = 1 }) => own((d) => { d.tone(2300, 2150, 0.05, 0.42 * k, 0, 'triangle'); d.noise(0.02, 4600, 0.5 * k, 1.5); }),
  /** Glass on a stone. */
  stone: ({ k = 1 }) => own((d) => { d.tone(1150, 800, 0.06, 0.4 * k, 0, 'triangle'); d.noise(0.04, 1500, 0.5 * k, 1); }),
  land: ({ k = 1 }) => own((d) => { d.tone(120, 70, 0.07, 0.35 * k); d.noise(0.05, 900, 0.2 * k); }),
  head: () => own((d) => { d.tone(740, 700, 0.07, 0.16, 0, 'triangle'); d.tone(740, 700, 0.07, 0.16, 0.12, 'triangle'); }),
  row: ({ own: mine }) => won(mine ? 0.9 : 0.4),
  rest: () => won(0.7),
  steal: () => own((d) => { d.noise(0.4, 1400, 1, 0.5, 0, 200); d.tone(160, 40, 0.4, 0.8); for (let i = 0; i < 5; i++) d.tone(1800 + i * 300, 1500, 0.05, 0.16, 0.1 + i * 0.05, 'triangle'); }),
  /** Into the pocket. */
  safe: () => own((d) => { d.tone(330, 120, 0.2, 0.5); d.noise(0.25, 380, 0.4, 0.8, 0.08); }),
  bell: () => own((d) => { for (const f of [880, 1320, 2230]) d.tone(f, f * 0.995, 1.3, 0.16); }),
};
