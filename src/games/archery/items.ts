import type { Difficulty, ItemKind } from '../../core/game.ts';
import type { Rng } from '../../core/rng.ts';
import type { Vec3 } from '../../core/vec.ts';
import { rightAim } from './ai.ts';
import { centreAt, RADIUS, rightOf, type Target } from './course.ts';
import { placeAt, reach, type Aim, type Arrow } from './flight.ts';
import type { Air } from './wind.ts';

/** Archery with items: what each does to an arrow, where the box hangs, and how the computer deals with them. How they are won and used is in core/bags.ts. */

export const ITEMS = {
  /** It hangs half way, where an arrow flies that comes down so far from the target's middle, m. An arrow this near its middle has it, m. */
  box: { off: 0.42, near: 0.13 },
  /** How many rings better: one of them, and two. */
  fire: [0, 2, 4],
  /** How far beside the first one another arrow comes down, m. */
  twin: 0.6,
  /** How hard it blows from the start, by distance, m and m/s; and how many times that two of them do. */
  wind: { at: { 15: 14, 25: 8, 30: 8, 40: 9 } as Readonly<Record<number, number>>, twice: 1.4 },
  /** How far the string can be pulled: with none, with one, and with two. */
  glue: [1, 0.75, 0.6],
  /** ... and where the best pull is half of one, at the hedge. */
  glueAtHedge: [1, 0.4, 0.34],
  /** The rain: so many arrows, that come down up to so far from the first one, m, and each counts so much; and when the first is there and how long after each the next, s. */
  rain: { many: 6, around: 0.5, points: 2, first: 0.2, each: 0.1 },
  /** The full pull at the sky that makes the next arrow a great one: how far up, degrees, how much of a pull, and for how long, s. */
  sky: { up: 38, pull: 0.95, hold: 0.4 },
  /** The bar, for each arrow of a game of `arrows`: for a ten, for `good` points or more, for any other, and for the box. */
  fill: { ten: 18, good: 14, other: 15, box: 6, from: 7, arrows: 9 },
  /** Whoever is so many points behind the first is well behind. */
  behind: 12,
  /** The computer: how often it goes for the box when it could, and sees what a rival sent. */
  computer: { easy: { wants: 0.15, sees: 0.4 }, normal: { wants: 0.25, sees: 0.75 }, hard: { wants: 0.4, sees: 0.95 } } satisfies Record<Difficulty, { wants: number; sees: number }>,
} as const;

const RAD = Math.PI / 180;
const times = (items: readonly ItemKind[], kind: ItemKind): 0 | 1 | 2 => Math.min(2, items.filter((k) => k === kind).length) as 0 | 1 | 2;

/** What one's own items do to an arrow. `better`: rings; `beside`: how many more. */
export interface Spell { better: number; burns: boolean; beside: 0 | 1 | 2; rain: boolean }
export const PLAIN: Spell = { better: 0, burns: false, beside: 0, rain: false };
export const spellOf = (items: readonly ItemKind[]): Spell => ({ better: ITEMS.fire[times(items, 'fire')], burns: times(items, 'fire') > 0, beside: times(items, 'twin'), rain: false });

/** What a rival's items do: the air that blows in place of the usual one, and how far the string can be pulled. `blows`: from 0 to 1, to which side. */
export interface Trouble { air: Air | null; most: number; blows: number }
export const CALM: Trouble = { air: null, most: 1, blows: 0 };
export function troubleOf(items: readonly ItemKind[], { dist, kind }: Pick<Target, 'dist' | 'kind'>, blows: number): Trouble {
  const [wind, glue] = [times(items, 'wind'), times(items, 'glue')];
  const side = blows < 0.5 ? -1 : 1;
  const hard = ITEMS.wind.at[dist]! * (wind > 1 ? ITEMS.wind.twice : 1);
  // As strong in the lull as in the gust.
  return { air: wind ? { side, calm: hard, spells: [{ lull: 2, rise: 1, hold: 1, fall: 1, peak: hard }] } : null, most: (kind === 'hedge' ? ITEMS.glueAtHedge : ITEMS.glue)[glue], blows: wind ? side : 0 };
}

/** The aim that comes down so far to the side of the target's middle and above it, in calm air, m. */
function aimBeside(t: Target, x: number, y: number, pull: number): Aim {
  const right = rightOf(t);
  const c = centreAt(t, 0);
  return rightAim(t, 0, 0, pull, () => ({ x: c.x + right.x * x, y: c.y + y, z: c.z + right.z * x }));
}

/** Where the box hangs at a target. `roll`: 0 to 1, where around its middle, always in its upper half. */
export function boxAt(t: Target, roll: number, pull = 1): Vec3 {
  const a = (30 + 120 * roll) * RAD;
  const { off } = ITEMS.box;
  const arrow: Arrow = { aim: aimBeside(t, Math.cos(a) * off, Math.sin(a) * off, pull), pull, wind: 0 };
  return placeAt(arrow, reach(arrow, t.yaw, t.dist / 2)!.t);
}

/** The aim that sends an arrow through the box. */
export function aimAtBox(t: Target, box: Vec3, pull: number, wind: number): Aim {
  const half: Target = { ...t, kind: 'still', dist: t.dist / 2, sway: 0 };
  return rightAim(half, wind, 0, pull, () => box);
}

/** When an arrow is at the box, s after it left; null when it flies past. */
export function throughBox(a: Arrow, t: Target, box: Vec3): number | null {
  const at = reach(a, t.yaw, t.dist / 2);
  if (!at) return null;
  const r = rightOf(t);
  const [x, y] = [(at.pos.x - box.x) * r.x + (at.pos.z - box.z) * r.z, at.pos.y - box.y];
  return Math.hypot(x, y) <= ITEMS.box.near ? at.t : null;
}

/** The arrows beside `a`: the first on the side of the target's middle, seen from where `a` comes down (`dx`), the second on the other. */
export function beside(a: Arrow, t: Target, dx: number | null, many: 0 | 1 | 2): Arrow[] {
  const by = (Math.atan2(ITEMS.twin, t.dist) / RAD) * ((dx ?? 0) > 0 ? -1 : 1);
  return [by, -by].slice(0, many).map((yaw) => ({ ...a, aim: { ...a.aim, yaw: a.aim.yaw + yaw } }));
}

/** One arrow of the rain: where it comes down, from the target's middle, m, and when, s after the first one did. */
export interface Drop { dx: number; dy: number; at: number; hits: boolean; /** the balloon it pops */ pops?: number }
/** Around where the first one crossed the target's plane, evenly, but never the same. */
export function rainAround(dx: number, dy: number, rng: Rng, hits: (x: number, y: number) => boolean = (x, y) => Math.hypot(x, y) <= RADIUS): Drop[] {
  const { many, around, first, each } = ITEMS.rain;
  const from = rng() * 2 * Math.PI;
  return Array.from({ length: many }, (_, i) => {
    const [a, far] = [from + (i / many) * 2 * Math.PI, around * (0.45 + 0.55 * rng())];
    const [x, y] = [dx + Math.cos(a) * far, dy + Math.sin(a) * far];
    return { dx: x, dy: y, at: first + i * each, hits: hits(x, y) };
  });
}

/** How full the bar gets with an arrow that shot so many points, in a game of so many arrows. */
export const filledBy = (points: number, arrows: number): number =>
  (points === 10 ? ITEMS.fill.ten : points >= ITEMS.fill.from ? ITEMS.fill.good : ITEMS.fill.other) * Math.min(1.6, ITEMS.fill.arrows / arrows);
