import type { CameraPose } from '../../../core/game.ts';
import { clamp, ease, mix, smooth } from '../../../core/render/figure/pose.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import { centreAt } from '../course.ts';
import { EYE, type Aim } from '../flight.ts';
import type { ArcheryView } from '../match.ts';

const RAD = Math.PI / 180;
/** Behind the archer, a little to their right. */
const BEHIND = { pos: v3(1.25, 2.25, 4.7), fov: 38 } as const;
/** The picture as the string begins to move, and closer in a full pull: for 15 m, and closer still for what is further. */
const FOV = { open: 50, full: 24, dist: 15, power: 0.62 } as const;
/** From behind the archer into their eyes, s. */
const INTO = 0.35;
/** In front of the target: towards the archer, to the right and up, m. */
const CLOSE = { back: 4.2, aside: 1.3, up: 0.5, fov: 36 } as const;
/** ... and of a kite with an arrow in it, which falls. */
const AT_KITE = { back: 6.5, aside: 1.2, up: 0.3, down: 0.6 } as const;
/** How fast it goes after the arrow, part of the way per s: after a person's, and after the computer's. */
const RATE = [5.5, 8] as const;
/** The eye stays with the bow for so long after a person's arrow left, to see it go, s. */
const HOLD = 0.12;
/** It never overtakes the arrow, but stays so far behind it, m. */
const AFTER = 2.6;
/** On everyone, once it is over. */
const ALL: CameraPose = { pos: v3(0.2, 1.75, -6.4), look: v3(0.2, 1.05, 0.8), fov: 38 };

export const EYES = v3(0, EYE, 0);
export const wayOf = ({ yaw, pitch }: Aim): Vec3 =>
  v3(Math.sin(yaw * RAD) * Math.cos(pitch * RAD), Math.sin(pitch * RAD), -Math.cos(yaw * RAD) * Math.cos(pitch * RAD));
const near = (a: Vec3, b: Vec3, k: number): Vec3 => v3(mix(a.x, b.x, k), mix(a.y, b.y, k), mix(a.z, b.z, k));

/** Behind the archer, in their eyes as they pull, after the arrow, and close on the target. */
export class RangeCamera {
  private pose: CameraPose | null = null;
  private turn = '';
  private way = 0;

  /** How far it is from behind the archer into their eyes, 0..1. */
  get inEyes(): number { return this.way; }

  cut(): void {
    this.pose = null;
    this.turn = '';
  }

  update(v: ArcheryView, dt: number): CameraPose {
    const turn = `${v.slot} ${v.target} ${v.arrow}`;
    if (turn !== this.turn) { // back to the line it cuts
      this.turn = turn;
      this.pose = null;
      this.way = 0;
    }
    if (v.phase === 'over') {
      this.way = 0;
      return this.pose = ALL;
    }
    return this.pose = v.phase === 'aim' ? this.aiming(v, dt) : this.after(v, dt);
  }

  private aiming(v: ArcheryView, dt: number): CameraPose {
    const pulling = v.human && v.pull !== null; // the computer's sight would tell what the wind does
    this.way = clamp(this.way + (pulling ? dt : -dt) / INTO, 0, 1);
    const k = smooth(this.way);
    const mid = centreAt(v.spec, 0);
    const from: CameraPose = { pos: BEHIND.pos, look: v3(mid.x * 0.6, 1.35, mid.z), fov: BEHIND.fov };
    const way = wayOf(v.aim);
    const far = v.spec.dist;
    const full = FOV.full * (FOV.dist / far) ** FOV.power;
    const fov = pulling ? mix(FOV.open, full, smooth(v.pull!)) : from.fov;
    return {
      pos: near(from.pos, EYES, k),
      look: near(from.look, v3(way.x * far, EYE + way.y * far, way.z * far), k),
      fov: this.pose ? mix(this.pose.fov, fov, ease(8, dt)) : fov,
    };
  }

  private after(v: ArcheryView, dt: number): CameraPose {
    if (v.phase === 'fly' && v.human && v.t < HOLD && this.way > 0.8 && this.pose) return this.pose;
    this.way = 0;
    const to = v.kite && (v.flying?.kite || v.result?.kite) ? atKite(v.kite.pos) : atTarget(v);
    const from = this.pose ?? to;
    const k = ease(RATE[v.human ? 0 : 1], dt);
    let pos = near(from.pos, to.pos, k);
    if (v.flying) {
      const [was, now, most] = [away(from.pos), away(pos), away(v.flying.pos) - AFTER];
      if (now > most) pos = near(from.pos, pos, now > was ? clamp((most - was) / (now - was), 0, 1) : 1);
    }
    return { pos, look: near(from.look, to.look, k), fov: mix(from.fov, to.fov, k) };
  }
}

function atTarget(v: ArcheryView): CameraPose {
  const back = v.result && !v.result.stuck ? CLOSE.back * 1.7 : CLOSE.back;
  return inFront(v.centre, v.spec.yaw * RAD, back, CLOSE.aside, CLOSE.up, 0.05);
}
const atKite = (k: Vec3): CameraPose => inFront(k, Math.atan2(k.x, -k.z), AT_KITE.back, AT_KITE.aside, AT_KITE.up, AT_KITE.down);

/** How far down the range, m. */
const away = (p: Vec3): number => -p.z;

/** Close to `c`, which is `yaw` rad to the side of straight ahead, from where the archer is, looking a little under it. */
function inFront(c: Vec3, yaw: number, back: number, aside: number, up: number, under: number): CameraPose {
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  return { pos: v3(c.x - sin * back + cos * aside, c.y + up, c.z + cos * back + sin * aside), look: v3(c.x, c.y - under, c.z), fov: CLOSE.fov };
}
