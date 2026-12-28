import { pushes, RISES, type ShellView } from '../match.ts';
import { clamp } from '../../../core/render/ease.ts';
import type { Part } from '../moves.ts';
import { inAll } from './loading.ts';
import type { Who } from './seats.ts';
import { emptied } from './uses/mixing.ts';

export type Shot = 'seat' | 'over' | 'lean' | 'load' | 'him' | 'self' | 'saw' | 'hisSaw' | 'look' | 'drink' | 'strike' | 'light' | 'cuff' | 'read' | 'reach' | 'tied' | 'stall' | 'rack' | 'cloth' | 'mask'
  | 'drive' | 'pour' | 'write' | 'empty' | 'mix' | 'refill' | 'add' | 'hisDrive' | 'hisPour' | 'hisWrite' | 'hisMix' | 'hisAdd'
  | 'offer' | 'tale' | 'hands' | 'lay' | 'rubs' | 'hug' | 'near' | 'tear' | 'fling' | 'hisLay' | 'hisRubs' | 'hisHug' | 'hisNear';
/** What everyone does now, as the picture has it. */
export interface Plan {
  /** Whose turn it is: the gun on its stand turns to them. */
  up: Who;
  /** Who has the gun in their hands, and what for: against the shoulder and pointed, or not; belly up; over a glass; under the saw; its side up. */
  held: { by: Who; how: 'aimed' | 'ready' | 'loading' | 'emptied' | 'sawing' | 'working' } | null;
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

/** The new things that are used without the gun: what the camera shows of the player, and of Dalang, until so long after it is done, s. */
const IN_HAND: Partial<Record<Part, { shots: readonly [Shot, Shot]; stays: number }>> = {
  mirror: { shots: ['lay', 'hisLay'], stays: 0.25 }, cracker: { shots: ['lay', 'hisLay'], stays: 0.25 }, carbon: { shots: ['rubs', 'hisRubs'], stays: 1.5 }, doll: { shots: ['hug', 'hisHug'], stays: 0.2 },
  dice: { shots: ['near', 'hisNear'], stays: 0.12 }, bag: { shots: ['tear', 'hisNear'], stays: 0.3 }, chili: { shots: ['fling', 'hisNear'], stays: 0.1 },
};
/** The camera comes closer once the own arm has reached for a thing, s: before that it would look into the sleeve. */
const REACHES = 0.36;
/** What is done to the gun: it is held for so long after that, s; and what the camera shows of the player, and of Dalang. */
const AT_GUN: Partial<Record<Part, { stays: number; shots: readonly [Shot, Shot] }>> = {
  driver: { stays: 1.15, shots: ['drive', 'hisDrive'] }, oil: { stays: 0.45, shots: ['pour', 'hisPour'] }, chalk: { stays: 0.3, shots: ['write', 'hisWrite'] },
};
/** The glass is on the table so long after it was shaken, s: then the gun is wanted again. */
const JAR_DOWN = 0.4;
/** Somebody works on the gun. */
function working(v: ShellView, { part, k, age, over }: NonNullable<ShellView['move']>, by: Who): Partial<Plan> | null {
  if (part === 'spare') return { held: { by, how: 'loading' }, shot: by ? 'hisAdd' : 'add', near: k };
  if (part === 'shaker') {
    if (k >= 1) return { held: over < JAR_DOWN ? null : { by, how: 'loading' }, shot: by ? 'hisMix' : 'refill' };
    const under = age < emptied(inAll(v));
    return { held: under ? { by, how: 'emptied' } : null, shot: by ? 'hisMix' : under ? 'empty' : 'mix' };
  }
  const at = AT_GUN[part];
  return at ? (over < at.stays ? { held: { by, how: 'working' }, shot: at.shots[by], near: k } : {}) : null;
}

/** From so far into the pointing on the camera looks into the muzzle, s: until then it shows who is pointing. */
const INTO = 0.85;

/** The camera goes along with a black charm that was taken so soon, s. */
const TAKEN = 0.3;
/** Salt and honey do something on the table: the camera looks there so long after the shot, s. */
const DOES = 0.45;

/** The last piece has come to the table, s. */
const FLOWN = 1;
/** What the camera shows of the story: the cloth, but for what is told of him, of the table and of the player's own hands. */
function tellsOf({ moment, keys, at }: NonNullable<ShellView['tale']>, t: number): Shot {
  if (keys[at] === 'back3') return t < FLOWN ? 'tale' : 'hands';
  if (moment === 'dawn') return (['tale', 'hands', 'him'] as const)[at] ?? 'him';
  return moment === 'stay' || moment === 'after' || moment === 'seat' ? 'him' : 'tale';
}

/** That is shown for so long when a round of a run begins, s. */
const RAIL = 1.5;

/** When the last shell is in, s into `fill`. */
const allIn = (v: ShellView): number => {
  const last = pushes(v.shown.length).at(-1); // the player's own one too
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
      const works = working(v, v.move, by);
      if (works) return plan(works);
      const hands = IN_HAND[part];
      if (hands && by === 0 && v.move.age < REACHES) return plan();
      if (hands) return plan(v.move.over < hands.stays || (by === 0 && part === 'dice') ? { shot: hands.shots[by] } : {});
      const shot = by === 0 ? SHOTS[part] : part === 'saw' ? 'hisSaw' : undefined;
      return plan({ ...(part === 'saw' ? { held: { by, how: 'sawing' } } : {}), ...(shot ? { shot, near: nearOf(v.move) } : {}) });
    }
    case 'aim': case 'shot': case 'count': case 'pump': break;
    case 'stall': return plan({ shot: 'stall' });
    case 'dare': return plan({ shot: 'him' });
    case 'tale': return plan({ shot: v.tale ? tellsOf(v.tale, t) : 'seat' });
    // What he holds out; and once it is taken, where it hangs from now on.
    case 'bargain': return plan({ shot: v.bargain?.taken && t >= TAKEN ? 'rack' : 'offer' });
    // The mask of the night, or the charms as they hang now.
    case 'round': return plan(v.night === null || t >= RAIL ? {} : v.round === 1 ? { shot: 'cloth' } : v.charms.length > 0 ? { shot: 'rack' } : {});
    case 'mask': return plan({ shot: 'mask' });
    case 'steal': case 'ask': case 'over': case 'chalk': return plan();
  }
  if (!v.aim) return plan();
  const [by, at] = [who(v.aim.by), who(v.aim.at)];
  if (name === 'pump') return plan({ held: { by, how: 'ready' }, shot: by ? 'seat' : 'over' });
  // Whoever is hit by their own shot lets go of the gun.
  if (name === 'mirror') return t < RISES ? plan({ held: { by, how: 'ready' }, shot: by ? 'him' : 'over' }) : plan();
  if (name === 'count') return by === at ? plan() : plan({ held: { by, how: 'ready' }, shot: by ? 'seat' : 'over' });
  if (name === 'shot' && t >= DOES && (v.fired === 'salt' || v.fired === 'honey')) return by === at ? plan({ self: by }) : plan({ held: { by, how: 'aimed' } });
  const into = at === 0 && (name === 'shot' || t >= INTO);
  const shot: Shot = into ? 'self' : by === at ? 'seat' : by ? 'him' : 'over';
  return by === at ? plan({ self: by, shot }) : plan({ held: { by, how: 'aimed' }, shot });
}
