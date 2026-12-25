import { Vector3 } from 'three';
import type { CameraPose } from '../../../core/game.ts';
import { clamp, ease, mix, smooth } from '../../../core/render/figure/pose.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import { centreAt, HEDGE } from '../course.ts';
import { EYE, type Aim } from '../flight.ts';
import type { ArcheryView } from '../match.ts';

const RAD = Math.PI / 180;
/** Behind the archer, a little to their right. */
const BEHIND = { pos: v3(1.25, 2.25, 4.7), fov: 38 } as const;
/** The picture in a full pull: for 15 m, and closer still for what is further. */
const FOV = { full: 24, dist: 15, power: 0.62 } as const;
/** From behind the archer into their eyes, s. It sets off at once, as the finger does, and comes to rest softly. */
const INTO = 0.3;
/** How closely the zoom keeps to the string, part of the way per s: only the steps of the phone's messages are smoothed. */
const WITH = 28;
/** In front of the target: towards the archer, to the right and up, m. */
const CLOSE = { back: 4.2, aside: 1.3, up: 0.5, fov: 36 } as const;
/** ... and of a kite with an arrow in it, which falls. */
const AT_KITE = { back: 6.5, aside: 1.2, up: 0.3, down: 0.6 } as const;
/** ... of all the balloons, and of an arrow in the hedge. */
const AT_BALLOONS = { back: 6.8, aside: 1.3, up: 0.35, down: 0.1 } as const;
const AT_HEDGE = { back: 3.8, aside: 1.1, up: 0.7, down: 0.05 } as const;
/** On its way to a target behind the hedge it rises, so far before and after the middle of the hedge, and so high there, m. */
const OVER = { long: 7, up: 1.4 } as const;
/** The arrow in the air stays this close to the middle of the picture, as a part of half its height: to the sides and up and down. */
const KEEP = { x: 1.4, y: 0.75 } as const;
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
const gap = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** How big something `far` m away is in a picture `fov` degrees high. */
const sizeOf = (far: number, fov: number): number => 1 / (far * Math.tan((fov / 2) * RAD));
const near = (a: Vec3, b: Vec3, k: number): Vec3 => v3(mix(a.x, b.x, k), mix(a.y, b.y, k), mix(a.z, b.z, k));

/** Behind the archer, in their eyes as they pull, after the arrow, and close on the target. */
export class RangeCamera {
  private pose: CameraPose | null = null;
  private turn = '';
  private way = 0;
  /** How far the zoom is, 0..1: the pull, a moment later. */
  private zoom = 0;

  /** How far it is from behind the archer into their eyes, 0..1. */
  get inEyes(): number { return 1 - (1 - this.way) ** 2; }

  cut(): void {
    this.pose = null;
    this.turn = '';
  }

  update(v: ArcheryView, dt: number): CameraPose {
    const turn = `${v.slot} ${v.target} ${v.arrow}`;
    if (turn !== this.turn) { // back to the line it cuts
      this.turn = turn;
      this.pose = null;
      this.way = this.zoom = 0;
    }
    if (v.phase === 'over') {
      this.way = 0;
      return this.pose = ALL;
    }
    this.pose = v.phase === 'aim' ? this.aiming(v, dt) : this.after(v, dt);
    return lifted(v, this.pose);
  }

  private aiming(v: ArcheryView, dt: number): CameraPose {
    const pulling = v.human && v.pull !== null; // the computer's sight would tell what the wind does
    this.way = clamp(this.way + (pulling ? dt : -dt) / INTO, 0, 1);
    this.zoom = mix(this.zoom, pulling ? v.pull! : 0, ease(WITH, dt));
    const k = this.inEyes;
    const mid = centreAt(v.spec, 0);
    const way = wayOf(v.aim);
    const far = v.spec.dist;
    const pos = near(BEHIND.pos, EYES, k);
    // The target only ever gets bigger with the pull: as the eye moves, the angle makes up for the way it still is from there.
    const [open, full] = [sizeOf(gap(BEHIND.pos, mid), BEHIND.fov), sizeOf(gap(EYES, mid), FOV.full * (FOV.dist / far) ** FOV.power)];
    const size = open * (full / open) ** this.zoom;
    return {
      pos,
      look: near(v3(mid.x * 0.6, 1.35, mid.z), v3(way.x * far, EYE + way.y * far, way.z * far), k),
      fov: (2 * Math.atan(1 / (gap(pos, mid) * size))) / RAD,
    };
  }

  private after(v: ArcheryView, dt: number): CameraPose {
    if (v.phase === 'fly' && v.human && v.t < HOLD && this.inEyes > 0.8 && this.pose) return this.pose;
    this.way = this.zoom = 0;
    const to = v.kite && (v.flying?.to === 'kite' || v.result?.kite) ? atKite(v.kite.pos) : intoHedge(v) ? atHedge(v) : atTarget(v);
    const from = this.pose ?? to;
    const k = ease(RATE[v.human ? 0 : 1], dt);
    let pos = near(from.pos, to.pos, k);
    if (v.flying) {
      const [was, now, most] = [away(from.pos), away(pos), away(v.flying.pos) - AFTER];
      if (now > most) pos = near(from.pos, pos, now > was ? clamp((most - was) / (now - was), 0, 1) : 1);
    }
    const pose = { pos, look: near(from.look, to.look, k), fov: mix(from.fov, to.fov, k) };
    return v.phase === 'fly' && v.flying ? { ...pose, look: keeping(lifted(v, pose), v.flying.pos) } : pose;
  }
}

const intoHedge = (v: ArcheryView): boolean => v.flying?.to === 'hedge' || v.result?.hedge === true;

/** Where it is in the hedge, or will be. */
function atHedge(v: ArcheryView): CameraPose {
  let at = v.lost.at(-1)?.pos ?? v3(0, 1, -HEDGE.at);
  if (v.flying) {
    const { pos, way } = v.flying;
    const far = HEDGE.at / Math.hypot(way.x, way.z);
    at = v3(way.x * far, clamp(pos.y, 0.6, HEDGE.high), way.z * far);
  }
  return inFront(at, v.spec.yaw * RAD, AT_HEDGE.back, AT_HEDGE.aside, AT_HEDGE.up, AT_HEDGE.down);
}

/** The same, but on its way over the hedge higher the closer it is to it. */
function lifted(v: ArcheryView, c: CameraPose): CameraPose {
  if (v.spec.kind !== 'hedge' || v.phase === 'aim' || intoHedge(v)) return c;
  const up = OVER.up * smooth(clamp(1 - Math.abs(Math.hypot(c.pos.x, c.pos.z) - HEDGE.at) / OVER.long, 0, 1));
  return { ...c, pos: v3(c.pos.x, c.pos.y + up, c.pos.z) };
}

/** Where to look so that `at` is in the picture too. */
function keeping({ pos, look, fov }: CameraPose, at: Vec3): Vec3 {
  const [eye, to, half] = [new Vector3(pos.x, pos.y, pos.z), new Vector3(at.x, at.y, at.z), Math.tan((fov / 2) * RAD)];
  const mid = new Vector3(look.x, look.y, look.z);
  const [ahead, right, up] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < 4; i++) { // turning to one side moves it a little on the other too
    const far = ahead.copy(mid).sub(eye).length();
    right.crossVectors(ahead.divideScalar(far), UP).normalize();
    up.crossVectors(right, ahead);
    const off = to.clone().sub(eye);
    const deep = off.dot(ahead) * half;
    if (deep <= 0.05) return look; // beside it: nothing to turn to
    const [x, y] = [off.dot(right) / deep, off.dot(up) / deep];
    const over = (n: number, most: number): number => n - clamp(n, -most, most);
    mid.addScaledVector(right, over(x, KEEP.x) * half * far).addScaledVector(up, over(y, KEEP.y) * half * far);
  }
  return v3(mid.x, mid.y, mid.z);
}
const UP = new Vector3(0, 1, 0);

function atTarget(v: ArcheryView): CameraPose {
  if (v.spec.balloons) return inFront(v.centre, v.spec.yaw * RAD, AT_BALLOONS.back, AT_BALLOONS.aside, AT_BALLOONS.up, AT_BALLOONS.down);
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
