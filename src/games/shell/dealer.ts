import type { Rng } from '../../core/rng.ts';
import { ahead } from './ahead.ts';
import { chance, type Memory, type Mind } from './mind.ts';
import { beginner, takeable, whyNot, type ItemKind, type RoundRules, type Seat, type Table, type Thing } from './rules.ts';

export type Mood = 'calm' | 'glad' | 'afraid' | 'think' | 'sure' | 'hurt' | 'sly';
export type Level = 'easy' | 'normal' | 'hard';
/** `keeps`: how much of what was fired is remembered; `honest`: how often his face is; `care`: how often a clear thing is not overlooked. All 0..1. `uses`: anything that is not useless, the clear things, or what the next moves may bring. */
export interface Way { keeps: number; honest: number; care: number; uses: 'any' | 'clear' | 'ahead' }
/** `keeps` and `honest` are the design's; `care` was fitted to how often a player who counts should win (tests/games/shell/levels.test.ts). */
export const LEVELS: Record<Level, Way> = {
  easy: { keeps: 0.6, honest: 1, care: 1, uses: 'any' },
  normal: { keeps: 0.9, honest: 0.8, care: 0.75, uses: 'clear' },
  hard: { keeps: 1, honest: 0.6, care: 1, uses: 'ahead' },
};

/** All that is decided from: what is on the table for everyone, and what this one knows. `can`: their things that can be used now; `takes`: what a glove could take. `begins`: they have the first turn of each load. */
export interface Sight { mine: Seat; other: Seat; mind: Mind; rules: RoundRules; sawn: boolean; thunder: boolean; begins: boolean; can: readonly Thing[]; takes: readonly Thing[] }
export type Act = { do: 'use'; id: number; take?: number } | { do: 'shoot'; at: number };

export function sightOf(t: Table, slot: number, { mind, ids }: Memory): Sight {
  const mine = t.seats.find((s) => s.slot === slot)!;
  const other = t.seats.find((s) => s.slot !== slot)!;
  return { mine, other, mind, rules: t.rules, sawn: t.sawn, thunder: t.thunder, begins: beginner(t) === slot, can: mine.items.filter((x) => whyNot(t, slot, x.kind, ids) === null), takes: takeable(t, slot, ids) };
}

/** How unsure someone is, 0..1, who knows this chance. */
export const doubt = (chanceLive: number): number => 1 - Math.abs(chanceLive - 0.5) * 2;
/** From this much doubt on it is to be seen. */
export const DOUBTS = 0.6;
/** So long he looks at the table before he takes a thing, s. */
const TAKES = 0.9;

/** Whom one shoots at who only goes by the odds, how long that takes to think over, s, and how it looks. `toss`: 0..1, for even odds. */
export function odds(chanceLive: number, toss: number): { self: boolean; sec: number; mood: 'think' | 'sure' } {
  const unsure = doubt(chanceLive);
  return {
    self: chanceLive === 0.5 ? toss >= 0.5 : chanceLive < 0.5,
    sec: 1.2 + 1.3 * unsure,
    mood: unsure > DOUBTS ? 'think' : 'sure',
  };
}

export function decide(s: Sight, way: Way, rng: Rng): { act: Act; sec: number; mood: Mood } {
  const [toss, bluff] = [rng(), rng()];
  const { self, sec, mood } = odds(chance(s.mind), toss);
  const face = bluff < way.honest ? mood : mood === 'sure' ? 'think' : 'sure';
  const shot: Act = { do: 'shoot', at: self ? s.mine.slot : s.other.slot };
  const act = way.uses === 'ahead' ? ahead(s, shot) : (way.uses === 'any' ? any(s, rng) : clear(s, way, rng)) ?? shot;
  return { act, sec: act.do === 'use' ? TAKES : sec, mood: face };
}

/** Uses `kind`, their own or by glove. */
function get(s: Sight, kind: ItemKind): Act | null {
  const own = s.can.find((x) => x.kind === kind);
  if (own) return { do: 'use', id: own.id };
  const glove = s.can.find((x) => x.kind === 'glove');
  const there = glove && s.takes.find((x) => x.kind === kind);
  return there ? { do: 'use', id: glove.id, take: there.id } : null;
}

const allLit = ({ lamps, max }: Seat): boolean => lamps === max;

function any(s: Sight, rng: Rng): Act | null {
  const useless = (kind: ItemKind): boolean => ((kind === 'matches' || kind === 'remedy') && allLit(s.mine)) || (kind === 'magnifier' && s.mind.seen.has(0));
  const pick = (of: readonly Thing[]): Thing | undefined => of[Math.floor(rng() * of.length)];
  const takes = s.takes.filter((x) => !useless(x.kind));
  const thing = pick(s.can.filter(({ kind }) => !useless(kind) && (kind !== 'glove' || takes.length > 0)));
  if (!thing) return null;
  return thing.kind === 'glove' ? { do: 'use', id: thing.id, take: pick(takes)!.id } : { do: 'use', id: thing.id };
}

/** What is clear to anyone, the first thing first. */
const CLEAR: readonly [ItemKind, (s: Sight, live: number) => boolean][] = [
  ['matches', (s) => !allLit(s.mine)],
  ['remedy', ({ mine }) => mine.lamps >= 2 && mine.max - mine.lamps >= 2],
  ['magnifier', (_, live) => doubt(live) > 0],
  ['cuffs', ({ mind }) => mind.left >= 2],
  ['card', ({ mind }, live) => doubt(live) > 0 && mind.left >= 3],
  ['tea', ({ mind }, live) => doubt(live) > DOUBTS && mind.left >= 2],
  ['coin', (_, live) => live === 0],
  ['saw', ({ other }, live) => live === 1 && other.lamps >= 2],
];

function clear(s: Sight, { care }: Way, rng: Rng): Act | null {
  const live = chance(s.mind);
  for (const [kind, wanted] of CLEAR) {
    const act = wanted(s, live) ? get(s, kind) : null;
    if (act && rng() < care) return act;
  }
  return null;
}
