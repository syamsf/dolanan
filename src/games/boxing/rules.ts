import type { Difficulty } from '../../core/types.ts';
import type { ClipTime } from '../../core/stage/puppet.ts';

export type Punch = 'straight' | 'hook' | 'upper' | 'body';
export type Hand = 'R' | 'L';
/** How a boxer covers up: the face, the body, or neither. */
export type Cover = 'high' | 'low' | 'open' | 'none';
/** How long until it lands, s, at the computer and at a person, who has to see it come; what it takes from the other one, and from one's own breath. */
export const PUNCHES: Readonly<Record<Punch, { hit: number; seen: number; hurt: number; cost: number }>> = {
  straight: { hit: 0.12, seen: 0.26, hurt: 2.7, cost: 8 }, body: { hit: 0.14, seen: 0.3, hurt: 3, cost: 10 }, hook: { hit: 0.17, seen: 0.34, hurt: 4.2, cost: 14 }, upper: { hit: 0.2, seen: 0.4, hurt: 5.6, cost: 21 },
};
export const ROUND = { sec: 40, count: 8, beat: 0.5, rest: 2.6, ready: 1.3, /** to get up again */ rise: 1.35 } as const;
/** Holding on to the other one: how long, s, how long until one may again, and how much breath both get back from it, whoever did it more. */
export const CLINCH = { sec: 1.7, again: 7, own: 45, theirs: 15 } as const;
/** Leaning this far away, 0..1, a punch goes past; and then its boxer stands open for so long, s. */
export const LEAN = 0.4;
export const OPEN = 1;
/** The same punch so often in a row is seen coming. */
export const READ = 3;
/** So many falls lose the match. */
export const FALLS = 2;
export const LEVELS: Readonly<Record<Difficulty, { wind: number; pause: number; twice: number; hurts: number; takes: number; cover: number }>> = {
  easy: { wind: 0.86, pause: 1.35, twice: 0.12, hurts: 1.5, takes: 0.72, cover: 1.25 }, normal: { wind: 0.66, pause: 0.95, twice: 0.32, hurts: 2.25, takes: 0.52, cover: 0.9 }, hard: { wind: 0.5, pause: 0.6, twice: 0.5, hurts: 2.6, takes: 0.44, cover: 0.65 },
};
const time = (from: number, to: number): ClipTime => ({ from, wait: -0.14, to });
export const CLIPS: Readonly<Record<string, ClipTime>> = {
  straightR: time(-0.62, 0.36), straightL: time(-0.62, 0.3), hookR: time(-0.66, 0.42), hookL: time(-0.66, 0.42), upperR: time(-0.7, 0.46), upperL: time(-0.7, 0.46), bodyR: time(-0.64, 0.4), bodyL: time(-0.64, 0.4),
};
/** What a cover stops. */
export function stops(cover: Cover, p: Punch): boolean { return cover === 'high' ? p === 'straight' || p === 'upper' : cover === 'low' && p === 'body'; }
