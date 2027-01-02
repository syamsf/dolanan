import type { Difficulty } from '../../core/types.ts';
import { LEVELS, type Blow, type Hand, type Level, type Punch } from './rules.ts';

/** Three to box against, each with a way of their own and something that beats it; and who they are: one of the four people (`body`, core/render/person/cast.ts), so many times as tall, in their colour. */
export interface Foe {
  id: string; name: string;
  /** What beats them, in both languages: in the lobby, and as they come. */
  line: readonly [en: string, id: string];
  color: string; body: number; tall: number; look?: { skin?: string; hair?: string };
  /** How lively they bob about, against the others. */ pace: number;
  /** What they make of a level. */
  of(l: Level, d: Difficulty): Level;
}

const b = (kind: Punch, hand: Hand, wind: number, o: Partial<Blow> = {}): Blow => ({ kind, hand, wind, ...o });
const H = { heavy: true } as const;
/** One that is not meant, and looks it. */
const F = { heavy: true, feint: true } as const;

/** Light ones in a row: whoever stands still guards them all, and whoever punches meanwhile is hit in between. */
const FLURRIES: readonly (readonly Blow[])[] = [
  [b('straight', 'L', 0.34, { then: 0.02 }), b('straight', 'R', 0.28, { then: 0.02 }), b('hook', 'L', 0.3, { then: 0.02 }), b('straight', 'R', 0.28)],
  [b('straight', 'L', 0.34, { then: 0.02 }), b('straight', 'L', 0.26, { then: 0.05 }), b('hook', 'R', 0.58, H)],
  [b('body', 'L', 0.36, { then: 0.02 }), b('hook', 'R', 0.3, { then: 0.02 }), b('straight', 'L', 0.28, { then: 0.05 }), b('upper', 'R', 0.6, H)],
  [b('hook', 'L', 0.34, { then: 0.02 }), b('hook', 'R', 0.3, { then: 0.02 }), b('straight', 'L', 0.26)],
  [b('straight', 'L', 0.34, { then: 0.02 }), b('straight', 'R', 0.28)],
];
/** One at a time, and all of them hard. */
const HAMMERS: readonly (readonly Blow[])[] = [
  [b('hook', 'R', 1, H)], [b('straight', 'R', 0.95, H)], [b('upper', 'R', 1.02, H)], [b('hook', 'L', 0.95, H)], [b('body', 'L', 0.92, { ...H, then: 0.3 }), b('hook', 'R', 0.95, H)],
];
const TRICKS: readonly (readonly Blow[])[] = [
  [b('straight', 'R', 0.6, { ...F, then: 0.1 }), b('hook', 'L', 0.62, H)], [b('hook', 'R', 0.6, { ...F, then: 0.1 }), b('body', 'L', 0.64, H)], [b('upper', 'R', 0.6, { ...F, then: 0.1 }), b('straight', 'R', 0.62, H)],
  [b('straight', 'L', 0.4, { then: 0.1 }), b('hook', 'R', 0.74, H)], [b('straight', 'R', 0.74, H)], [b('body', 'R', 0.44, { then: 0.12 }), b('upper', 'L', 0.74, H)], [b('hook', 'L', 0.74, H)],
];

export const FOES: readonly Foe[] = [
  {
    id: 'sari', name: 'Sari', line: ['Quick and light. Stand still while the punches rain, then hit back.', 'Cepat dan ringan. Diam saat dihujani pukulan, lalu balas.'], color: '#d6337f', body: 1, tall: 0.97, pace: 1.5,
    of: (l, d) => ({ ...l, most: l.most * 0.9, rest: l.rest * 0.65, hurts: l.hurts * 0.9, stings: d === 'hard' ? 1.25 : 1.9, plans: FLURRIES, spent: 1 }),
  },
  {
    id: 'bima', name: 'Bima', line: ['Slow, and hits very hard. Dodge, then take your time to hit.', 'Lambat, tapi pukulannya keras sekali. Hindari, lalu balas.'], color: '#2456c9', body: 2, tall: 1.12, look: { skin: '#b98058', hair: '#1f1714' }, pace: 0.7,
    of: (l) => ({ ...l, most: l.most * 1.1, rest: l.rest * 1.35, hurts: l.hurts * 1.15, daze: l.daze * 0.9, slips: 0, learns: l.learns * 0.5, plans: HAMMERS, reels: 1.5 }),
  },
  {
    id: 'rani', name: 'Rani', line: ['Feints, and covers what you use most. Wait, and vary your punches.', 'Suka menipu dan hafal pukulanmu. Sabar, dan ganti-ganti pukulan.'], color: '#7a3fe0', body: 3, tall: 1.02, pace: 1.15,
    of: (l, d) => ({ ...l, rest: l.rest * 0.95, learns: Math.min(0.85, l.learns + 0.3), slips: Math.min(0.34, l.slips + (d === 'easy' ? 0.06 : 0.14)), plans: TRICKS }),
  },
];
/** All of them, one after the other. */
export const RUN = { name: ['All 3', 'Semua'], line: ['Sari, Bima and Rani, one after the other. One defeat ends it.', 'Sari, Bima, lalu Rani, satu per satu. Sekali kalah, selesai.'] } as const;

/** How `foe` fights at that level; null is nobody in particular. */
export const levelOf = (foe: Foe | null, d: Difficulty): Level => foe?.of(LEVELS[d], d) ?? LEVELS[d];
