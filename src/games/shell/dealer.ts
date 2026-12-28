export type Mood = 'calm' | 'glad' | 'afraid' | 'think' | 'sure' | 'hurt' | 'sly';

/** How unsure someone is, 0..1, who knows this chance. */
export const doubt = (chanceLive: number): number => 1 - Math.abs(chanceLive - 0.5) * 2;
/** From this much doubt on it is to be seen. */
export const DOUBTS = 0.6;

/** Whom he shoots at, how long he thinks about it, s, and how he looks meanwhile. `toss`: 0..1, for even odds. */
export function decide(chanceLive: number, toss: number): { self: boolean; sec: number; mood: Mood } {
  const unsure = doubt(chanceLive);
  return {
    self: chanceLive === 0.5 ? toss >= 0.5 : chanceLive < 0.5,
    sec: 1.2 + 1.3 * unsure,
    mood: unsure > DOUBTS ? 'think' : 'sure',
  };
}
