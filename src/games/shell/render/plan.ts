import { pushes, type ShellView } from '../match.ts';
import type { Who } from './seats.ts';

export type Shot = 'seat' | 'over' | 'lean' | 'load' | 'him' | 'self' | 'saw' | 'hisSaw';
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
}

/** From so far into the pointing on the camera looks into the muzzle, s: until then it shows who is pointing. */
const INTO = 0.85;

/** When the last shell is in, s into `fill`. */
const loaded = (v: ShellView): number => {
  const last = pushes(v.told.live + v.told.blank).at(-1);
  return last ? last.from + last.sec : 0;
};

export function planOf(v: ShellView): Plan {
  const who = (slot: number): Who => (slot === v.seats[0]!.slot ? 0 : 1);
  const up = who(v.up);
  const plan = (of: Partial<Plan> = {}): Plan => ({ up, held: null, self: null, cup: null, shot: 'seat', ...of });
  const { name, t } = v.phase;
  switch (name) {
    case 'drop': return plan({ shot: 'lean' });
    case 'gather': return plan({ cup: 'catch' });
    case 'shake': return plan({ cup: 'shake', shot: 'load' });
    case 'put': return plan({ cup: 'put', shot: 'load' });
    case 'fill': return t < loaded(v) ? plan({ held: { by: 1, how: 'loading' }, shot: 'load' }) : plan();
    case 'turn': {
      if (v.move?.job !== 'saw') return plan();
      const by = who(v.move.by);
      return plan({ held: { by, how: 'sawing' }, shot: by ? 'hisSaw' : 'saw' });
    }
    case 'aim': case 'shot': case 'count': case 'pump': break;
    case 'over': return plan();
  }
  if (!v.aim) return plan();
  const [by, at] = [who(v.aim.by), who(v.aim.at)];
  if (name === 'pump') return plan({ held: { by, how: 'ready' }, shot: by ? 'seat' : 'over' });
  if (name === 'count') return by === at ? plan() : plan({ held: { by, how: 'ready' }, shot: by ? 'seat' : 'over' });
  const into = at === 0 && (name === 'shot' || t >= INTO);
  const shot: Shot = into ? 'self' : by === at ? 'seat' : by ? 'him' : 'over';
  return by === at ? plan({ self: by, shot }) : plan({ held: { by, how: 'aimed' }, shot });
}
