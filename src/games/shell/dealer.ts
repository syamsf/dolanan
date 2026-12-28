import type { Rng } from '../../core/rng.ts';
import { ahead } from './ahead.ts';
import { isDawn } from './run.ts';
import { chance, type Memory, type Mind } from './mind.ts';
import { asks, beginner, foeOf, others, targets, takeable, whyNot, type Answer, type Copied, type ItemKind, type RoundRules, type Seat, type Table, type Thing } from './rules.ts';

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

/** In a run: how much he remembers and how seldom he overlooks a clear thing, in the first three nights. Fitted, in this order, to how many of 4000 runs a player who counts wins with sensible charms (tests/games/shell/runs.test.ts): on Easy 72, 51 and 34 of 100 for one, two and three nights, on Normal 62, 37 and 17, on Hard 52, 23 and 9. */
const NIGHTS: Record<Level, readonly (readonly [keeps: number, care: number])[]> = {
  easy: [[0.2, 0.07], [0.3, 0.1], [0.4, 0.17]],
  normal: [[0.75, 0.135], [0.8, 0.18], [0.85, 0.32]],
  hard: [[0.95, 0.26], [0.97, 0.335], [1, 0.445]],
};
/** After those he gains so much a night, and gets one thing more at each load every so many nights, up to `most`. Fitted so that on Normal 1 or 2 of 100 win all seven and see the dawn: 1.2; on Easy 5.5, on Hard 0.4. */
const GAINS = { keeps: 0.02, care: 0.03, every: 4, most: 5 };

/** Dalang in a run: sharper each night, and at dawn he forgets and overlooks nothing. `more`: things for him at each load besides. */
export function wayOf(level: Level, night: number): Way & { more: number } {
  const nights = NIGHTS[level];
  const [keeps, care] = nights[Math.min(night, nights.length) - 1]!;
  const on = Math.max(0, night - nights.length);
  const dawn = isDawn({ night });
  return { keeps: dawn ? 1 : Math.min(1, keeps + GAINS.keeps * on), care: dawn ? 1 : Math.min(1, care + GAINS.care * on), honest: LEVELS[level].honest, uses: 'clear', more: Math.min(GAINS.most, Math.floor(on / GAINS.every)) };
}

/** All that is decided from: what is on the table for everyone, and what this one knows. `can`: their things that can be used now; `takes`: what a glove could take, `cuffs`, `chili`: whom those would be for. `begins`: they have the first turn of each load. `last`: the last thing anyone used. Of the other one's trap there is only a cloth. `other`: of several the one they shoot at. */
export interface Sight { mine: Seat; other: Omit<Seat, 'trap'> & { cloth: boolean }; mind: Mind; last: Copied | null; rules: RoundRules; sawn: boolean; thunder: boolean; begins: boolean; can: readonly Thing[]; takes: readonly Thing[]; cuffs: number | null; chili: number | null }
export type Act = { do: 'use'; id: number; take?: number; answer?: Answer } | { do: 'shoot'; at: number };

export function sightOf(t: Table, slot: number, { mind, ids }: Memory): Sight {
  const mine = t.seats.find((s) => s.slot === slot)!;
  // Of several whoever has the fewest lamps, of equals the one whose turn comes first.
  const all = others(t, slot);
  const { trap, ...other } = all.length > 1 ? all.reduce((a, b) => (b.lamps < a.lamps ? b : a)) : foeOf(t, slot);
  return { mine, other: { ...other, cloth: trap !== null }, last: t.last, mind, rules: t.rules, sawn: t.sawn, thunder: t.thunder, begins: beginner(t) === slot, can: mine.items.filter((x) => whyNot(t, slot, x.kind, ids) === null), takes: takeable(t, slot, ids), cuffs: targets(t, slot, 'cuffs')[0]?.slot ?? null, chili: targets(t, slot, 'chili')[0]?.slot ?? null };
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

/** The best to have first: what goes into the bag comes from the end. */
const DEAR: readonly ItemKind[] = [
  'matches', 'cuffs', 'magnifier', 'saw', 'oil', 'remedy', 'glove', 'coin', 'mirror', 'cracker', 'card', 'doll', 'chili', 'chalk', 'dice', 'tea', 'spare', 'bag', 'shaker', 'carbon', 'driver',
];
/** Uses `kind`, their own, by carbon, or by glove. */
function get(s: Sight, kind: ItemKind): Act | null {
  const carbon = s.can.find((x) => x.kind === 'carbon');
  const own = s.can.find((x) => x.kind === kind) ?? (s.last === kind ? carbon : undefined);
  if (own) return answered(s, own.id, kind);
  const glove = s.can.find((x) => x.kind === 'glove') ?? (s.last === 'glove' ? carbon : undefined);
  const there = glove && s.takes.find((x) => x.kind === kind);
  return there ? { ...answered(s, glove.id, kind), take: there.id } : null;
}
/** With what it has to be told: what they think the next shell is, or what they can do without best. */
function answered(s: Sight, id: number, kind: ItemKind): Extract<Act, { do: 'use' }> {
  const asked = asks(kind, null);
  const at = kind === 'cuffs' ? s.cuffs : kind === 'chili' ? s.chili : null;
  if (at !== null) return { do: 'use', id, answer: { at } };
  if (asked === 'kind') return { do: 'use', id, answer: { kind: chance(s.mind) >= 0.5 ? 'live' : 'blank' } };
  if (asked !== 'thing') return { do: 'use', id };
  const worst = s.mine.items.filter((x) => x.id !== id).reduce((a, b) => (DEAR.indexOf(b.kind) > DEAR.indexOf(a.kind) ? b : a));
  return { do: 'use', id, answer: { gives: worst.id } };
}

const allLit = ({ lamps, max }: Seat): boolean => lamps === max;

function any(s: Sight, rng: Rng): Act | null {
  const useless = (kind: ItemKind): boolean => ((kind === 'matches' || kind === 'remedy') && allLit(s.mine)) || (kind === 'magnifier' && s.mind.seen.has(0));
  const pick = (of: readonly Thing[]): Thing | undefined => of[Math.floor(rng() * of.length)];
  const takes = s.takes.filter((x) => !useless(x.kind));
  const thing = pick(s.can.filter(({ kind }) => !useless(kind) && (kind !== 'glove' || takes.length > 0)));
  if (!thing) return null;
  if (thing.kind !== 'glove') return answered(s, thing.id, thing.kind);
  const there = pick(takes)!;
  return { ...answered(s, thing.id, there.kind), take: there.id };
}

/** Surer than 3 to 1 he writes it on the gun. */
const SURER = 0.75;
/** What is clear to anyone, the first thing first. */
const CLEAR: readonly [ItemKind, (s: Sight, live: number) => boolean][] = [
  ['matches', (s) => !allLit(s.mine)],
  ['remedy', ({ mine }) => mine.lamps >= 2 && mine.max - mine.lamps >= 2],
  ['magnifier', ({ mind }, live) => !mind.blind && doubt(live) > 0],
  ['cuffs', ({ mind }) => mind.left >= 2],
  ['card', ({ mind }, live) => !mind.blind && doubt(live) > 0 && mind.left >= 3],
  ['tea', ({ mind }, live) => doubt(live) > DOUBTS && mind.left >= 2],
  ['coin', (_, live) => live === 0],
  ['saw', ({ other, mind }, live) => live === 1 && !mind.salt && other.lamps >= 2],
  // Those of a run.
  ['oil', ({ mine, mind }, live) => !mind.blind && doubt(live) > DOUBTS && mine.lamps >= 3 && mind.left >= 4],
  ['dice', ({ mind }, live) => !mind.blind && doubt(live) > 0 && mind.left >= 4],
  ['shaker', ({ mind }) => mind.theirs && !mind.seen.has(0)],
  ['driver', ({ mind }, live) => doubt(live) > 0 && mind.seen.has(1)],
  ['mirror', ({ mine }) => mine.lamps >= 2],
  ['cracker', ({ mine }) => mine.lamps >= 2],
  ['doll', () => true],
  ['chili', ({ mind }) => mind.left >= 3],
  ['chalk', ({ mind }, live) => !mind.blind && Math.max(live, 1 - live) >= SURER],
  ['bag', ({ mine }) => mine.items.length > 3],
  ['spare', ({ mind }, live) => mind.left <= 3 && doubt(live) > DOUBTS],
];

function clear(s: Sight, { care }: Way, rng: Rng): Act | null {
  const live = chance(s.mind);
  for (const [kind, wanted] of CLEAR) {
    const act = wanted(s, live) ? get(s, kind) : null;
    if (act && rng() < care) return act;
  }
  return null;
}
