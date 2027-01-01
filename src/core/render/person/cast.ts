/** Who plays: the four people, by slot, and what they wear. */

export type Hair = 'swept' | 'tail' | 'curls' | 'bob';
/** What they wear: for the bow, for the lane, for the foam sword, and for tennis and badminton. */
export type Kit = 'archer' | 'bowler' | 'fighter' | 'court' | 'boxer';
export const KITS: readonly Kit[] = ['archer', 'bowler', 'fighter', 'court', 'boxer'];

/** `tall`: against 1.85 m. The other sizes are against the first one's body. `lash`: 0 or 1, how strong. */
export interface Who {
  skin: string; hair: string; eyes: string; style: Hair; number: number;
  tall: number; shoulders: number; waist: number; hips: number; girth: number; lash: number;
}

export const CAST: readonly Who[] = [
  { skin: '#efb88f', hair: '#4b2a19', eyes: '#5a341c', style: 'swept', number: 7, tall: 1, shoulders: 1.04, waist: 1, hips: 0.98, girth: 1, lash: 0 },
  { skin: '#8a5233', hair: '#1c1518', eyes: '#3a2014', style: 'tail', number: 12, tall: 0.975, shoulders: 0.94, waist: 0.88, hips: 1.02, girth: 0.93, lash: 1 },
  { skin: '#f3c6a5', hair: '#b85a1f', eyes: '#2c6a86', style: 'curls', number: 9, tall: 1.03, shoulders: 1.1, waist: 1.12, hips: 1.05, girth: 1.12, lash: 0 },
  { skin: '#c4835a', hair: '#2a1c22', eyes: '#3c2a1c', style: 'bob', number: 21, tall: 0.95, shoulders: 0.95, waist: 0.92, hips: 1, girth: 0.95, lash: 1 },
];

/** Who can be met in each outfit: the sword duel has two sides only. */
export const WEARS: Record<Kit, readonly number[]> = { archer: [0, 1, 2, 3], bowler: [0, 1, 2, 3], fighter: [0, 2], court: [0, 1, 2, 3], boxer: [0, 1, 2, 3] };
