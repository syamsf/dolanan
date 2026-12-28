import { Vector3 } from 'three';
import { clamp } from '../../../core/render/ease.ts';
import type { ShellView } from '../match.ts';
import type { Pose } from './camera.ts';
import type { Plan } from './plan.ts';
import { farOf, isFirst, world, worldOf, type Seats, type Who } from './seats.ts';
import type { Sitter } from './sitter.ts';

/** What the camera shows at the table for three and four. */

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const DEG = Math.PI / 180;
/** The shape of the picture that all this is made for. */
const WIDE = 16 / 9;
const headOf = (w: Who): Vector3 => world(w, v3(0, 1.28, -0.03));
/** Half a head and some air, m. */
const ROOM = 0.27;

/** From `at`, looking `down` rad below the level: turned, and as wide as it has to be, so that all of these are in it. */
function holds(at: Vector3, all: readonly Vector3[], down: number, [least, most]: readonly [number, number]): Pose {
  const sides = all.flatMap((p) => {
    const [x, z] = [p.x - at.x, at.z - p.z];
    const [way, half] = [Math.atan2(x, z), Math.asin(clamp(ROOM / Math.hypot(x, z), 0, 1))];
    return [way - half, way + half];
  });
  const [from, to] = [Math.min(...sides), Math.max(...sides)];
  const [mid, half] = [(from + to) / 2, Math.min(1.3, (to - from) / 2)];
  const look = at.clone().add(v3(Math.sin(mid) * Math.cos(down), -Math.sin(down), -Math.cos(mid) * Math.cos(down)));
  return { at: at.toArray(), look: look.toArray(), fov: clamp((2 * Math.atan(Math.tan(half) / WIDE)) / DEG, least, most) };
}

/** With the eyes of the first one. Null: a look at the own hands or things, which is the same at every table. */
export function fromSeat(v: ShellView, { shot }: Plan, { players, dalang }: Seats, me: Sitter): Pose | null {
  const own = players[0]!;
  const who = (slot: number): Who => players[v.seats.findIndex((s) => s.slot === slot)]!;
  const from = (x: number, y: number, z: number): Vector3 => worldOf(me, own, v3(x, y, z));
  switch (shot) {
    case 'seat': case 'tied': return holds(v3(0, 1.62, farOf(own) + 0.3), [...players.slice(1), dalang].map(headOf), 0.33, [68, 75]);
    case 'over': return { at: from(-0.1, 1.74, 0.22).toArray(), look: from(0.07, 1.04, -0.95).toArray(), fov: 52 };
    case 'self': {
      const by = v.aim ? who(v.aim.by) : own;
      const to = isFirst(by) ? world(own, v3(0, 0.95, -1.05)) : world(own, v3(0, 0, 0)).lerp(world(by, v3(0, 0, 0)), 0.55);
      if (!isFirst(by)) to.setY(1.24 - 0.12 * world(own, v3(0, 0, 0)).distanceTo(world(by, v3(0, 0, 0)))); // the closer, the more of their face
      return { at: world(own, v3(0, 1.4, 0.08)).toArray(), look: to.toArray(), fov: 54 };
    }
    case 'him': return holds(world(own, v3(0, 1.46, 0.02)), (v.aim ? [v.aim.by, v.aim.at] : [v.up]).map(who).filter((w) => !isFirst(w)).map(headOf), 0.16, [44, 70]);
    case 'hisSaw': return holds(world(own, v3(0, 1.5, 0)), [world(who(v.up), v3(0, 1, -0.4)), headOf(who(v.up))], 0.3, [52, 70]);
    case 'load': return holds(world(own, v3(0, 1.46, 0.02)), [headOf(dalang), world(dalang, v3(0, 1, -0.45))], 0.26, [54, 62]);
    case 'lean': return { at: world(own, v3(0, 1.42, -0.12)).toArray(), look: [0, 0.8, 0.16], fov: 58 };
    // The die lies close before whoever threw it, between their hands.
    case 'near': return v.move?.part === 'dice' ? { at: from(0, 1.5, -0.06).toArray(), look: from(0, 0.8, -0.47).toArray(), fov: 50 } : null;
    default: return null;
  }
}

/** As all at the screen see them: everyone's face, and a little closer to whoever does something. */
export function fromSide(v: ShellView, { held, cup }: Plan, { players }: Seats): Pose {
  const { name } = v.phase;
  if (cup !== null || name === 'fill') return { at: [2.2, 1.9, 0], look: [-0.3, 0.98, 0], fov: 44 };
  if (name === 'drop') return { at: [2.3, 2.02, 0], look: [-0.02, 0.9, 0], fov: 47 };
  const acts = v.move?.by ?? v.aim?.by;
  const sideOf = (slot: number): number => world(players[v.seats.findIndex((s) => s.slot === slot)]!, v3(0, 0, 0)).z;
  const z = acts === undefined ? 0 : sideOf(acts);
  if (z === 0 || (held === null && !v.move && v.aim?.by !== v.aim?.at)) return { at: [2.62, 2.14, 0], look: [-0.06, 0.92, 0], fov: 43 };
  // Between two at the same side: from the other one, else a head would be before the gun.
  if (v.aim && v.aim.by !== v.aim.at && z * sideOf(v.aim.at) > 0) return { at: [2.4, 2.06, -0.9 * Math.sign(z)], look: [-0.02, 0.98, 0.06 * Math.sign(z)], fov: 48 };
  return { at: [2.5, 2.14, z * 0.14], look: [-0.06, 0.94, z * 0.1], fov: 42 };
}
