import type { Difficulty, ItemKind } from '../../core/game.ts';
import { gaussian, type Rng } from '../../core/rng.ts';
import type { Skill } from './ai.ts';
import type { Block } from './course.ts';
import { GOO, LANE, LIMITS, type Goo, type Spell, type Throw } from './lane.ts';

/** Bowling with items: what each does to a ball, where the box stands, and how the computer deals with them. How they are won and used is in core/bags.ts. */

export const ITEMS = {
  /** At the edge of the lane, so far from the middle and from the line, m: a straight ball to where strikes are made goes by it. A ball whose middle comes this near its middle has it. */
  box: { x: 0.46, z: -12, half: 0.21 },
  /** How far beside it a Twin's second ball rolls, m. */
  twin: 0.4,
  /** m/s², and how many times that two of them are. */
  wind: { push: 0.1, twice: 1.5 },
  /** How far down the lane it lies, and up to how far from the middle, m; and how large two of them are. */
  goo: { z: -9, aside: 0.08, twice: 1.25 },
  /** The bar, for each frame of a game of `frames`: by how it went, and for the box. In a shorter game it is more, so that it is full about once in each. */
  fill: { strike: 34, spare: 28, open: 22, box: 8, frames: 5 },
  /** Whoever is so many pins behind the first is well behind. */
  behind: 20,
  /** The golden ball: how fast it rolls, m/s, and how slowly that is shown. It bursts as Fire does. */
  great: { speed: 6.5, slow: 0.6 },
  /** The computer: how often it goes for the box when it could, sees what a rival sent, and how far it steers past where it wants to, m. */
  computer: {
    easy: { wants: 0.15, sees: 0.4, steers: 0.14 },
    normal: { wants: 0.25, sees: 0.7, steers: 0.07 },
    hard: { wants: 0.4, sees: 0.95, steers: 0.025 },
  } satisfies Record<Difficulty, { wants: number; sees: number; steers: number }>,
} as const;

export interface Box { x: number; z: number }
export const boxAt = (roll: number): Box => ({ x: roll < 0.5 ? -ITEMS.box.x : ITEMS.box.x, z: ITEMS.box.z });

/** Whether a ball on the lane came through the box on its way from `a` to `b`. */
export const throughBox = (a: { x: number; z: number }, b: { x: number; z: number }, box: Box): boolean => a.z > box.z && b.z <= box.z && Math.abs(b.x - box.x) < ITEMS.box.half;

const times = (items: readonly ItemKind[], kind: ItemKind): 0 | 1 | 2 => Math.min(2, items.filter((k) => k === kind).length) as 0 | 1 | 2;

/** What one's own items do to the ball that starts at `x`. */
export function spellOf(items: readonly ItemKind[], x: number): Spell {
  const [fire, twin] = [times(items, 'fire'), times(items, 'twin')];
  const inwards = x > 0 ? -ITEMS.twin : ITEMS.twin;
  return { ...(fire ? { burst: fire } : {}), ...(twin ? { beside: twin > 1 ? [inwards, -inwards] : [inwards] } : {}) };
}

/** What a rival's items make of the lane. The two numbers, 0 to 1, say to which side. */
export function troubleOf(items: readonly ItemKind[], [blows, lies]: readonly [number, number]): Pick<Spell, 'wind' | 'goo'> {
  const [wind, glue] = [times(items, 'wind'), times(items, 'glue')];
  return {
    ...(wind ? { wind: ITEMS.wind.push * (wind > 1 ? ITEMS.wind.twice : 1) * (blows < 0.5 ? -1 : 1) } : {}),
    ...(glue ? { goo: [{ x: (lies * 2 - 1) * ITEMS.goo.aside, z: ITEMS.goo.z, size: glue > 1 ? ITEMS.goo.twice : 1 }] } : {}),
  };
}

/** How full the bar gets with a frame that went so, in a game of so many. */
export const filledBy = (how: 'strike' | 'spare' | 'open', frames: number): number => ITEMS.fill[how] * Math.min(1.7, ITEMS.fill.frames / frames);

/** How far the wind takes a ball of that speed until it is at the pins, m. */
const drift = (wind: number, speed: number): number => (wind * (LANE.head / speed) ** 2) / 2;

/** The computer's ball against the wind: turned as far to the other side, for all it can see. */
export const against = (t: Throw, wind: number): Throw => ({ ...t, angle: Math.min(LIMITS.angle, Math.max(-LIMITS.angle, t.angle - drift(wind, t.speed) / LANE.head)) });

/** The glue as things to go around. */
export const asBlocks = (goo: readonly Goo[]): Block[] => goo.flatMap(({ x, z, size }) => [-0.7, 0, 0.7].map((k) => ({ x, z: z + k * GOO.long * size, wide: 2 * GOO.wide * size * (k === 0 ? 1 : 0.7) })));

/** The computer's ball through the box: a curve that comes back to the pins. */
export function boxThrow(box: Box, skill: Skill, rng: Rng): Throw {
  const side = Math.sign(box.x);
  return {
    x: side * LIMITS.x,
    angle: -side * 0.012 + gaussian(rng) * skill.angle * 0.5,
    speed: 7.5 + gaussian(rng) * skill.speed,
    spin: side * 8 + gaussian(rng) * skill.spin,
  };
}
