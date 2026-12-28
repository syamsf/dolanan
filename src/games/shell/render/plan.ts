import { pushes, RISES, type ShellView } from '../match.ts';
import type { Pose } from './camera.ts';
import { clamp } from '../../../core/render/ease.ts';
import type { Part } from '../moves.ts';
import { inAll } from './loading.ts';
import { isFirst, type Player, type Who } from './seats.ts';
import { emptied } from './uses/mixing.ts';

export type Shot = 'seat' | 'over' | 'lean' | 'load' | 'him' | 'self' | 'saw' | 'hisSaw' | 'look' | 'drink' | 'strike' | 'light' | 'cuff' | 'read' | 'reach' | 'tied' | 'stall' | 'rack' | 'cloth' | 'mask'
  | 'drive' | 'pour' | 'write' | 'empty' | 'mix' | 'refill' | 'add' | 'hisDrive' | 'hisPour' | 'hisWrite' | 'hisMix' | 'hisAdd'
  | 'side' | 'offer' | 'tale' | 'hands' | 'lay' | 'rubs' | 'hug' | 'near' | 'tear' | 'fling' | 'hisLay' | 'hisRubs' | 'hisHug' | 'hisNear';
/** What everyone does now, as the picture has it. */
export interface Plan {
  /** Whose turn it is: the gun on its stand turns to them. */
  up: Player;
  /** Who has the gun in their hands, and what for: against the shoulder and pointed, or not; belly up; over a glass; under the saw; its side up. */
  held: { by: Player; how: 'aimed' | 'ready' | 'emptied' | 'sawing' | 'working' } | { by: Who; how: 'loading' } | null;
  /** The gun stays on its stand, and its muzzle is towards the one who shoots. */
  self: Player | null;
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
function working(v: ShellView, { part, k, age, over }: NonNullable<ShellView['move']>, by: Player): Partial<Plan> | null {
  const front = isFirst(by);
  if (part === 'spare') return { held: { by, how: 'loading' }, shot: front ? 'add' : 'hisAdd', near: k };
  if (part === 'shaker') {
    if (k >= 1) return { held: over < JAR_DOWN ? null : { by, how: 'loading' }, shot: front ? 'refill' : 'hisMix' };
    const under = age < emptied(inAll(v));
    return { held: under ? { by, how: 'emptied' } : null, shot: !front ? 'hisMix' : under ? 'empty' : 'mix' };
  }
  const at = AT_GUN[part];
  return at ? (over < at.stays ? { held: { by, how: 'working' }, shot: at.shots[front ? 0 : 1], near: k } : {}) : null;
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

/** `him`: where Dalang sits, who loads; `players`: where everyone else does. */
export function planOf(v: ShellView, him: Who = 1, players: readonly Who[] = [0, 1]): Plan {
  const p = plainly(v, him, players);
  return p.shot === 'seat' && v.seats[0]!.tied === 'tied' ? { ...p, shot: 'tied' } : p; // the own hands are to be seen
}
function plainly(v: ShellView, him: Who, players: readonly Who[]): Plan {
  const who = (slot: number): Player => players[v.seats.findIndex((s) => s.slot === slot)]!;
  const up = who(v.up);
  const plan = (of: Partial<Plan> = {}): Plan => ({ up, held: null, self: null, cup: null, shot: 'seat', near: 0, ...of });
  const { name, t } = v.phase;
  switch (name) {
    case 'drop': return plan({ shot: 'lean' });
    case 'gather': return plan({ cup: 'catch' });
    case 'shake': return plan({ cup: 'shake', shot: 'load' });
    case 'put': return plan({ cup: 'put', shot: 'load' });
    case 'fill': return t < allIn(v) ? plan({ held: { by: him, how: 'loading' }, shot: 'load' }) : plan();
    case 'turn': {
      if (!v.move) return plan();
      const by = who(v.move.by);
      const front = isFirst(by);
      const { part } = v.move;
      if (part === 'pump') return plan({ held: { by, how: 'ready' }, shot: front ? 'over' : 'seat' }); // after the tea
      const works = working(v, v.move, by);
      if (works) return plan(works);
      const hands = IN_HAND[part];
      if (hands && front && v.move.age < REACHES) return plan();
      if (hands) return plan(v.move.over < hands.stays || (front && part === 'dice') ? { shot: hands.shots[front ? 0 : 1] } : {});
      const shot = front ? SHOTS[part] : part === 'saw' ? 'hisSaw' : undefined;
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
  const front = isFirst(by);
  if (name === 'pump') return plan({ held: { by, how: 'ready' }, shot: front ? 'over' : 'seat' });
  // Whoever is hit by their own shot lets go of the gun.
  if (name === 'mirror') return t < RISES ? plan({ held: { by, how: 'ready' }, shot: front ? 'over' : 'him' }) : plan();
  if (name === 'count') return by === at ? plan() : plan({ held: { by, how: 'ready' }, shot: front ? 'over' : 'seat' });
  if (name === 'shot' && t >= DOES && (v.fired === 'salt' || v.fired === 'honey')) return by === at ? plan({ self: by }) : plan({ held: { by, how: 'aimed' } });
  const into = isFirst(at) && (name === 'shot' || t >= INTO);
  const shot: Shot = into ? 'self' : by === at ? 'seat' : front ? 'over' : 'him';
  return by === at ? plan({ self: by, shot }) : plan({ held: { by, how: 'aimed' }, shot });
}

/** Two friends as all at the screen see them: across from Dalang, the whole table, and a little closer to whoever does something. */
export function sideOf(v: ShellView, { held, cup }: Plan): Pose {
  const { name } = v.phase;
  const loads = cup !== null || name === 'fill';
  const acts = v.move?.by ?? v.aim?.by;
  const z = acts === undefined ? 0 : acts === v.seats[0]!.slot ? 1 : -1;
  if (loads) return { at: [1.72, 1.7, 0], look: [-0.28, 0.94, 0], fov: 41 };
  if (name === 'drop') return { at: [1.86, 1.84, 0], look: [0.02, 0.9, 0], fov: 47 };
  if (z === 0 || (held === null && !v.move && v.aim?.by !== v.aim?.at)) return { at: [2.1, 1.86, 0], look: [0, 0.9, 0], fov: 45 };
  return v.aim ? { at: [2, 1.72, 0], look: [0, 0.95, 0], fov: 43 } : { at: [1.86, 1.78, z * 0.24], look: [0, 0.9, z * 0.16], fov: 42 };
}
/** ... and how he is seen from the seat of one of them while he loads, at their left or right. */
export const besideOf = (him: Who): Pose => ({ at: [him === 2 ? 0.24 : -0.24, 1.46, 0.8], look: [him === 2 ? -0.5 : 0.5, 1.02, 0.02], fov: 56 });
