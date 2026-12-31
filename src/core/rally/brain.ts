import type { Rng } from '../rng.ts';
import type { Difficulty } from '../types.ts';
import type { Chance, Court } from './ball.ts';
import { clipFor } from './moves.ts';
import { SHOTS, type Shot } from './shots.ts';

/** What a player of the computer's does with the ball: when, what, where to (+ = right in the world), and whether they get to it. */
export interface Plan { chance: Chance; shot: Shot; x: number; miss: boolean; clip: string }

/** How often they go wrong, as a part of how hard the ball was; how often they smash what can be smashed; and how well they aim away from people. `mate`: beside a person. */
export const LEVELS: Readonly<Record<Difficulty | 'mate', { slips: number; attacks: number; aims: number }>> = {
  easy: { slips: 1.1, attacks: 0.45, aims: 0.3 }, normal: { slips: 0.62, attacks: 0.7, aims: 0.55 }, hard: { slips: 0.27, attacks: 1, aims: 0.9 }, mate: { slips: 0.95, attacks: 0.6, aims: 0.6 },
};

/** One against one: so much steadier it is, as nobody makes good for it. */
const ALONE: Readonly<Record<Difficulty, number>> = { easy: 1.1, normal: 1.1, hard: 0.7 };

/** Between walls a mistake comes back to be smashed, so there it makes more of its own. */
const GLASS: Readonly<Record<Difficulty, number>> = { easy: 1.9, normal: 1.75, hard: 1.15 };

interface Body { slot: number; x: number; z: number }

export function think(o: {
  court: Court; rng: Rng; me: Body; foes: readonly Body[]; came: Shot; fine: boolean; hits: number; chances: readonly Chance[]; theyAre: 'net' | 'back'; level: Difficulty; /** a person plays beside them */ partner: boolean; /** one against one */ alone: boolean;
}): Plan | null {
  const { court, rng, me, came } = o;
  if (o.chances.length === 0) return null;
  const { walls } = court;
  const skill = LEVELS[o.partner ? 'mate' : o.level];
  const high = o.chances.find((c) => c.is === 'over' && (walls || Math.abs(c.p.z) < 4.4));
  const chance = high ?? o.chances.find((c) => c.is === 'air') ?? o.chances.find((c) => c.is === 'glass') ?? o.chances[0]!;
  const run = Math.max(0, Math.hypot(chance.p.x - me.x, (chance.p.z - me.z) * 0.7) - 1.1) / Math.max(0.35, chance.t);
  const tired = Math.min(0.3, Math.max(0, o.hits - 3) * (walls ? 0.007 : 0.011));
  // A smash is hard for anyone; the levels differ more in all that is soft.
  const own = (SHOTS[came].hard > 0.3 ? (skill.slips + 1) / 2 : skill.slips) * (walls ? GLASS[o.level] : 1) * (o.alone ? ALONE[o.level] : 1);
  const slips = came === 'three' ? 1 : Math.min(0.9, Math.max(0, (SHOTS[came].hard + (o.fine ? 0.16 : 0) + run * 0.05) * own * (high ? 0.4 : 1) + tired));
  const slip = rng() < slips;
  const miss = slip && rng() < (SHOTS[came].hard > 0.3 ? 0.7 : 0.2);
  const middle = o.foes.reduce((n, f) => n + f.x, 0) / Math.max(1, o.foes.length);
  const any = (): number => (rng() - 0.5) * 1.7;
  const away = (): number => (rng() < skill.aims ? (middle > 0 ? -1 : 1) * (0.45 + rng() * 0.5) : any());
  const side = (): number => (rng() < 0.5 ? -1 : 1);
  const pick = (): [shot: Shot, x: number] => {
    if (slip) return ['pop', any()];
    const u = rng();
    if (chance.is === 'over' || chance.p.y > 1.5) {
      const close = Math.abs(chance.p.z) < (walls ? 3.6 : 4.2);
      if (close && u < skill.attacks * (walls ? 0.55 : 1)) return ['smash', away()];
      return [walls ? 'tray' : 'deep', away()];
    }
    if (walls) {
      if (o.hits < 2) return u < 0.55 ? ['lob', any()] : ['corner', side()];
      if (o.theyAre === 'net') return u < 0.46 ? ['lob', any()] : u < 0.72 ? ['feet', any()] : ['corner', side()];
      return chance.is === 'air' || u < 0.7 ? ['corner', side()] : ['lob', any()];
    }
    if (o.hits < 2) return ['deep', any()];
    if (Math.abs(chance.p.z) >= 3.4) return [u < 0.72 ? 'drop' : 'drive', any()];
    if (chance.is === 'air' && chance.p.y > 0.95) return [u < skill.attacks * 0.6 ? 'speed' : 'deep', away()];
    // Alone they have more room to be hurried in, and are.
    if (o.alone) return u < 0.34 ? ['dink', any()] : u < 0.58 ? ['wide', side()] : u < 0.58 + skill.attacks ** 2 * 0.38 ? ['speed', away()] : ['lob', any()];
    return u < 0.54 ? ['dink', any()] : u < 0.8 ? ['wide', side()] : u < 0.8 + skill.attacks * 0.16 ? ['speed', away()] : ['lob', any()];
  };
  const [shot, x] = pick();
  return { chance, shot, x, miss, clip: clipFor(chance, (chance.p.x - me.x) * (me.slot < 2 ? 1 : -1), shot) };
}
