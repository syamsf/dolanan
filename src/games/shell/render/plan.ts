import { loaded } from '../mind.ts';
import { pushes, type ShellView } from '../match.ts';
import { clamp } from '../../../core/render/ease.ts';
import type { Part } from '../moves.ts';
import type { Who } from './seats.ts';

export type Shot = 'seat' | 'over' | 'lean' | 'load' | 'him' | 'self' | 'saw' | 'hisSaw' | 'look' | 'drink' | 'strike' | 'light' | 'cuff' | 'read' | 'reach' | 'tied' | 'stall' | 'rack' | 'cloth' | 'mask';
/** What everyone does now, as the picture has it. */
export interface Plan {
  /** Whose turn it is: the gun on its stand turns to them. */
  up: Who;
  /** Who has the gun in their hands, and what for: against the shoulder and pointed, or not; belly up; under the saw. */
  held: { by: Who; how: 'aimed' | 'ready' | 'loading' | 'sawing' } | null;
  /** The gun stays on its stand, and its muzzle is towards the one who shoots. */
  self: Who | null;
  /** What Dalang does with his cup. */
  cup: 'catch' | 'shake' | 'put' | null;
  shot: Shot;
  /** How far the movement is that the camera shows, 0..1. */
  near: number;
}

/** What the camera shows while the player uses something. */
const SHOTS: Partial<Record<Part, Shot>> = { saw: 'saw', magnifier: 'look', tea: 'drink', matches: 'strike', flame: 'light', cuffs: 'cuff', card: 'read', glove: 'reach', remedy: 'drink' };
function nearOf({ part, along, k }: NonNullable<ShellView['move']>): number {
  const there = clamp(along, 0, 1);
  switch (part) {
    case 'magnifier': case 'glove': return there;
    case 'tea': return (there + k) / 2;
    case 'card': return k < 1 ? there : 1; // it is held to be read
    case 'remedy': return k < 1 ? 0 : 1; // it is drunk once it is shaken
    default: return k;
  }
}

/** From so far into the pointing on the camera looks into the muzzle, s: until then it shows who is pointing. */
const INTO = 0.85;

/** That is shown for so long when a round of a run begins, s. */
const RAIL = 1.5;

/** When the last shell is in, s into `fill`. */
const allIn = (v: ShellView): number => {
  const last = pushes(loaded(v.told)).at(-1);
  return last ? last.from + last.sec : 0;
};

export function planOf(v: ShellView): Plan {
  const p = plainly(v);
  return p.shot === 'seat' && v.seats[0]!.tied === 'tied' ? { ...p, shot: 'tied' } : p; // the own hands are to be seen
}
function plainly(v: ShellView): Plan {
  const who = (slot: number): Who => (slot === v.seats[0]!.slot ? 0 : 1);
  const up = who(v.up);
  const plan = (of: Partial<Plan> = {}): Plan => ({ up, held: null, self: null, cup: null, shot: 'seat', near: 0, ...of });
  const { name, t } = v.phase;
  switch (name) {
    case 'drop': return plan({ shot: 'lean' });
    case 'gather': return plan({ cup: 'catch' });
    case 'shake': return plan({ cup: 'shake', shot: 'load' });
    case 'put': return plan({ cup: 'put', shot: 'load' });
    case 'fill': return t < allIn(v) ? plan({ held: { by: 1, how: 'loading' }, shot: 'load' }) : plan();
    case 'turn': {
      if (!v.move) return plan();
      const by = who(v.move.by);
      const { part } = v.move;
      if (part === 'pump') return plan({ held: { by, how: 'ready' }, shot: by ? 'seat' : 'over' }); // after the tea
      const shot = by === 0 ? SHOTS[part] : part === 'saw' ? 'hisSaw' : undefined;
      return plan({ ...(part === 'saw' ? { held: { by, how: 'sawing' } } : {}), ...(shot ? { shot, near: nearOf(v.move) } : {}) });
    }
    case 'aim': case 'shot': case 'count': case 'pump': break;
    case 'stall': return plan({ shot: 'stall' });
    // The mask of the night, or the charms as they hang now.
    case 'round': return plan(v.night === null || t >= RAIL ? {} : v.round === 1 ? { shot: 'cloth' } : v.charms.length > 0 ? { shot: 'rack' } : {});
    case 'mask': return plan({ shot: 'mask' });
    case 'steal': case 'ask': case 'over': return plan();
  }
  if (!v.aim) return plan();
  const [by, at] = [who(v.aim.by), who(v.aim.at)];
  if (name === 'pump') return plan({ held: { by, how: 'ready' }, shot: by ? 'seat' : 'over' });
  if (name === 'count') return by === at ? plan() : plan({ held: { by, how: 'ready' }, shot: by ? 'seat' : 'over' });
  const into = at === 0 && (name === 'shot' || t >= INTO);
  const shot: Shot = into ? 'self' : by === at ? 'seat' : by ? 'him' : 'over';
  return by === at ? plan({ self: by, shot }) : plan({ held: { by, how: 'aimed' }, shot });
}
