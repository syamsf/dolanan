import { Vector3 } from 'three';
import { v3, type Vec3 } from '../../vec.ts';
import { ARM, AT, across, clamp, ease, gripTurn, makePose, shortWay, shoulderOf, smooth, trunkOf, type Pose, type Triple } from './pose.ts';

/** `under` and `lowBack`: from near the floor, on the right and on the left. `serve`: from the hand, below the waist. */
export type SwingKind = 'over' | 'fore' | 'back' | 'under' | 'lowBack' | 'serve';

/**
 * A player's next hit. `sure`: it will happen then and there; otherwise it is the ideal moment, and waits for a
 * person's swing. `serve`: they are about to serve from the hand, at no set time. `miss`: they will swing in vain.
 * `waiting`: they have not seen yet that they have to run.
 */
export interface NextHit { inSec: number; pos: Vec3; sure: boolean; serve?: boolean; miss?: boolean; waiting?: boolean }

/** Heights that decide the swing, m. */
const OVERHEAD = 1.72;
const UNDERHAND = 0.6;

/** The swing that suits a contact at `pos` for a player at `me`. Everyone is right-handed; team 1 faces the other way. */
export function swingKind(pos: Vec3, me: Vec3, team: 0 | 1): SwingKind {
  if (pos.y > OVERHEAD) return 'over';
  const left = (pos.x - me.x) * (team === 0 ? 1 : -1) < -0.1;
  if (pos.y < UNDERHAND) return left ? 'lowBack' : 'under';
  return left ? 'back' : 'fore';
}

/** Ready on the toes, racket up in front. */
export const READY: Pose = makePose({ yaw: 0.12, pitch: 0.2, drop: 0.055 }, [0.27, 1.08, -0.4], [-0.35, 0.85, -0.4], [-0.3, 0.2, -1], [-0.26, 1.04, -0.36]);

interface Contact { yaw: number; pitch: number; roll: number; drop: number; bend: Triple; face: Triple; free: Triple }
interface Swing {
  /** The wind-up, the racket trailing behind the hand, and two of the follow-through; their times are `TIMES`. */
  keys: readonly [Pose, Pose, Pose, Pose];
  /** The trunk at the hit, which way the wrist breaks, where the strings face, and the free hand. */
  hit: Contact;
  /** Where the ball is met: to the player's right and in front (-z) of them. */
  stand: { x: number; z: number };
  /** Which way the racket elbow points. */
  elbow: Triple;
}

/** From the hit, s. A swing comes out of READY at `start` and is back there at `end`. */
const TIMES = { start: -0.55, windUp: -0.3, trail: -0.1, after: 0.1, through: 0.25, end: 0.52 } as const;
/** A person's hit is held wound up here, and let go of this long after the ideal moment. */
const HOLD = { at: -0.13, givenUp: 0.3 } as const;
/** A person's hit has already happened when it is known: the racket gets there this much later. */
const CATCH_UP = 0.05;
/** A planned swing that is about to land; closer than this it waits for the match to say so. */
const ABOUT_TO = -0.015;
/** Lost this close to the hit or closer, the swing is made anyway. */
const COMMITTED = -0.1;
/** A swing in vain comes this much too late, s: the ball is past by then. */
const TOO_LATE = 0.17;
/** Balls above `from` m are jumped for, at most `most` m, from `sec` before to `sec` after the hit. */
const LEAP = { from: 2.42, most: 0.42, sec: 0.26 } as const;
/** A person's hit mostly lands a little after the ideal moment: so does the top of the jump, s. */
const LATE = 0.04;
/** How far the hips go to a ball out of reach. */
const STRETCH = { x: 0.4, z: 0.45, up: 0.06, down: 0.42 } as const;

const SWINGS: Record<SwingKind, Swing> = {
  over: {
    keys: [
      makePose({ yaw: -0.95, pitch: -0.16, roll: 0.1, drop: 0.09 }, [0.44, 1.56, 0.16], [-0.12, 0.8, 0.5], [-1, 0, -0.4], [-0.16, 1.86, -0.38]),
      makePose({ yaw: -0.62, pitch: -0.14, roll: 0.14, drop: 0.03 }, [0.4, 1.68, 0.12], [0.12, -0.45, 0.9], [-0.4, 0.8, 0.4], [-0.3, 1.62, -0.4]),
      makePose({ yaw: 0.5, pitch: 0.36, roll: -0.1, drop: 0.04 }, [0, 1.28, -0.56], [-0.2, -0.35, -0.9], [0, -0.9, 0.35], [-0.3, 1.12, 0.02]),
      makePose({ yaw: 0.72, pitch: 0.4, roll: -0.08, drop: 0.1 }, [-0.26, 0.93, -0.36], [-0.5, -0.75, 0], [0.7, -0.5, 0.4], [-0.34, 1.06, 0.1]),
    ],
    hit: { yaw: 0.06, pitch: 0.12, roll: 0.12, drop: -0.03, bend: [0.75, -0.25, 0.5], face: [0, -0.25, -1], free: [-0.28, 1.26, -0.24] },
    stand: { x: 0.2, z: -0.38 },
    elbow: [0.8, -0.1, 0.5],
  },
  fore: {
    keys: [
      makePose({ yaw: -1.05, pitch: 0.08, drop: 0.12 }, [0.56, 1.2, 0.26], [0.35, 0.72, 0.55], [-0.9, 0.3, 0.2], [-0.02, 1.2, -0.52]),
      makePose({ yaw: -0.62, pitch: 0.1, drop: 0.13 }, [0.58, 1.04, 0.08], [0.6, 0.05, 0.8], [0.7, 0, -0.6], [-0.26, 1.16, -0.44]),
      makePose({ yaw: 0.62, pitch: 0.12, drop: 0.07 }, [0.12, 1.3, -0.56], [-0.6, 0.35, -0.7], [-0.7, 0.1, 0.5], [-0.42, 1.08, -0.1]),
      makePose({ yaw: 0.92, pitch: 0.06, drop: 0.06 }, [-0.24, 1.46, -0.36], [-0.7, 0.5, 0.45], [-0.4, 0, -0.9], [-0.42, 1, 0.08]),
    ],
    hit: { yaw: 0.12, pitch: 0.13, roll: -0.06, drop: 0.1, bend: [0.1, -1, 0.3], face: [0, 0.05, -1], free: [-0.42, 1.12, -0.26] },
    stand: { x: 0.76, z: -0.4 },
    elbow: [0.5, -0.9, 0.5],
  },
  back: {
    keys: [
      makePose({ yaw: 1.1, pitch: 0.1, drop: 0.12 }, [-0.32, 1.22, -0.16], [-0.35, 0.7, 0.6], [-0.9, 0.2, -0.4], [-0.38, 1.3, 0.02]),
      makePose({ yaw: 0.8, pitch: 0.12, drop: 0.13 }, [-0.4, 1.06, -0.26], [-0.8, 0.05, 0.6], [-0.6, 0, -0.8], [-0.5, 1.12, 0.1]),
      makePose({ yaw: -0.1, pitch: 0.1, drop: 0.07 }, [0.3, 1.26, -0.54], [0.55, 0.4, -0.7], [0.8, 0, 0.6], [-0.5, 1.12, 0.14]),
      makePose({ yaw: -0.45, pitch: 0.04, drop: 0.05 }, [0.58, 1.42, -0.22], [0.8, 0.55, 0.2], [0.2, 0, 1], [-0.46, 1.08, 0.12]),
    ],
    hit: { yaw: 0.4, pitch: 0.14, roll: 0.06, drop: 0.1, bend: [0, -1, 0.2], face: [0, 0.05, -1], free: [-0.52, 1.12, 0.12] },
    stand: { x: -0.66, z: -0.44 },
    elbow: [0.5, -0.7, -0.5],
  },
  under: {
    keys: [
      makePose({ yaw: -0.5, pitch: 0.2, drop: 0.16 }, [0.5, 0.92, 0.2], [0.25, -0.1, 0.95], [-0.2, 1, 0.1], [-0.36, 1.14, -0.36]),
      makePose({ yaw: -0.3, pitch: 0.32, roll: -0.04, drop: 0.24 }, [0.44, 0.74, 0], [0.2, -0.72, 0.65], [0, 0.6, 0.8], [-0.46, 1.1, -0.1]),
      makePose({ yaw: 0.14, pitch: 0.2, drop: 0.2 }, [0.22, 1.14, -0.62], [-0.05, 0.7, -0.7], [0, 0.7, 0.7], [-0.5, 1.12, 0.1]),
      makePose({ yaw: 0.38, pitch: 0.02, drop: 0.1 }, [-0.02, 1.52, -0.44], [-0.3, 0.92, 0.2], [0, 0.2, -1], [-0.46, 1.02, 0.1]),
    ],
    hit: { yaw: -0.08, pitch: 0.4, roll: -0.04, drop: 0.28, bend: [0.1, 0.2, 1], face: [0, 0.75, -0.7], free: [-0.52, 1.08, 0.08] },
    stand: { x: 0.42, z: -0.78 },
    elbow: [0.4, -0.3, 0.9],
  },
  lowBack: {
    keys: [
      makePose({ yaw: 1, pitch: 0.26, drop: 0.2 }, [-0.36, 0.98, -0.14], [-0.4, 0.35, 0.75], [-0.8, 0.4, -0.4], [-0.4, 1.12, 0.04]),
      makePose({ yaw: 0.75, pitch: 0.36, drop: 0.28 }, [-0.42, 0.76, -0.2], [-0.6, -0.55, 0.55], [-0.4, 0.5, -0.75], [-0.5, 1, 0.12]),
      makePose({ yaw: 0.05, pitch: 0.2, drop: 0.2 }, [0.16, 1.1, -0.6], [0.35, 0.65, -0.65], [0.3, 0.6, 0.7], [-0.5, 1.08, 0.14]),
      makePose({ yaw: -0.35, pitch: 0.04, drop: 0.1 }, [0.5, 1.42, -0.34], [0.55, 0.85, 0.1], [0.2, 0, 1], [-0.46, 1.04, 0.12]),
    ],
    hit: { yaw: 0.4, pitch: 0.4, roll: 0.05, drop: 0.28, bend: [-0.1, 0.2, 1], face: [0, 0.7, -0.7], free: [-0.52, 1, 0.14] },
    stand: { x: -0.5, z: -0.74 },
    elbow: [0.4, -0.4, -0.3],
  },
  serve: {
    keys: [
      makePose({ yaw: -0.42, pitch: 0.1, drop: 0.05 }, [0.42, 0.96, 0.12], [0.3, -0.4, 0.85], [0, 0.9, 0.3], [-0.2, 1.04, -0.42]),
      makePose({ yaw: -0.26, pitch: 0.12, drop: 0.05 }, [0.38, 0.82, -0.04], [0.15, -0.85, 0.4], [0, 0.4, 0.9], [-0.18, 1.04, -0.42]),
      makePose({ yaw: 0.2, pitch: 0.08, drop: 0.03 }, [0.12, 1.22, -0.58], [-0.1, 0.7, -0.65], [0, 0.7, 0.7], [-0.42, 1.06, -0.12]),
      makePose({ yaw: 0.4, pitch: 0, drop: 0.03 }, [-0.12, 1.5, -0.42], [-0.35, 0.9, 0.2], [0, 0.2, -1], [-0.4, 1, 0]),
    ],
    hit: { yaw: 0, pitch: 0.12, roll: 0, drop: 0.04, bend: [0.3, 0.3, 1], face: [0, 0.6, -0.8], free: [-0.32, 1.06, -0.32] },
    stand: { x: 0.04, z: -0.58 },
    elbow: [0.5, -0.5, 0.8],
  },
};
/** The height at which a shuttle dropped from the hand is served, m, and how the server waits. */
const SERVE = { y: 0.92, wait: -0.24 } as const;

/** One player's swings: when to wind up, where to stand, and a racket that is on the ball at the hit. */
export class SwingTrack {
  kind: SwingKind = 'fore';
  /** Seconds from the hit (negative before it); null between swings. */
  private u: number | null = null;
  /** Where the ball is met, in the court. */
  private target: Vec3 | null = null;
  /** On its way through: nothing stops it now. */
  private made = false;
  /** The match has just said the ball is hit: the next frame shows it. */
  private struck = false;
  private wasSwinging = false;
  /** What was certain in the last frame: a hit, or a swing in vain. */
  private wasSure: 'hit' | 'miss' | null = null;
  /** The jump is this far ahead of the swing, s: it goes by the ball, and does not wait for a person. */
  private ahead = 0;
  private readonly face: 1 | -1;

  constructor(private readonly team: 0 | 1) {
    this.face = team === 0 ? 1 : -1;
  }

  reset(): void {
    this.u = this.target = null;
    this.made = this.struck = this.wasSwinging = false;
    this.wasSure = null;
    this.ahead = 0;
  }

  /** The ball has just left the racket at `pos`. */
  hit(pos: Vec3): void {
    // served from the hand, it is dropped in front of the player, and not where the match keeps it
    if (this.kind !== 'serve' || !this.target) this.target = { ...pos };
    this.struck = this.u !== null && this.u >= ABOUT_TO - 1 / 30;
    if (!this.struck) this.release(-CATCH_UP);
    this.made = true;
  }

  /** `me`: where the player is, or is running to. `swinging`: the match has them in a swing. */
  follow(next: NextHit | null, me: Vec3, swinging: boolean, dt: number): void {
    const begun = swinging && !this.wasSwinging;
    this.wasSwinging = swinging;
    // The computer missed: its swing goes through, though the ball may still be there.
    const from = this.wasSure === 'miss' ? COMMITTED - TOO_LATE : COMMITTED;
    if (this.wasSure && !next?.sure && this.u !== null && this.u > from) this.made = true;
    this.wasSure = next?.sure ? (next.miss ? 'miss' : 'hit') : null;
    if (this.made) return this.goOn(dt);
    if (next?.serve) {
      this.kind = 'serve';
      this.target = this.from(me, SWINGS.serve.stand, SERVE.y);
      this.u = SERVE.wait;
    } else if (next) this.expect(next, me, dt);
    // Lost at the last moment, or swung at with nothing coming: the arm goes through.
    if (next?.sure) return;
    if (begun || (!next && this.u !== null && this.u > COMMITTED)) this.swingAnyway(me);
    else if (!next) this.u = this.target = null;
  }

  private goOn(dt: number): void {
    const u = this.u!;
    // Never past the hit without showing it.
    this.u = this.struck || (u < 0 && u + dt > -1e-3) ? 0 : u + dt;
    this.struck = false;
    if (this.u <= TIMES.end) return;
    this.made = false;
    this.u = this.target = null;
  }

  private expect({ inSec, pos, sure, miss }: NextHit, me: Vec3, dt: number): void {
    const moved = this.target && Math.hypot(pos.x - this.target.x, pos.y - this.target.y, pos.z - this.target.z) > 0.6;
    if (!this.target || this.kind === 'serve' || moved) {
      this.kind = swingKind(pos, me, this.team);
      this.ahead = 0;
    }
    this.target = { ...pos };
    if (sure) {
      this.u = Math.min(-inSec - (miss ? TOO_LATE : 0), ABOUT_TO);
      this.ahead *= 1 - ease(14, dt);
    } else if (-inSec > HOLD.givenUp) this.u = null;
    else {
      this.u = Math.min(-inSec, HOLD.at);
      this.ahead = -inSec - LATE - this.u;
    }
  }

  private swingAnyway(me: Vec3): void {
    if (!this.target) {
      this.kind = 'fore';
      this.target = this.from(me, SWINGS.fore.stand, 1.2);
    }
    this.release(Math.max(this.u ?? -CATCH_UP, -CATCH_UP));
    this.made = true;
  }

  /** On with the swing from `u`, and with the jump from where it is. */
  private release(u: number): void {
    this.ahead = this.u === null ? 0 : this.ahead + this.u - u;
    this.u = u;
  }

  private from(me: Vec3, off: { x: number; z: number }, y: number): Vec3 {
    return v3(me.x + off.x * this.face, y, me.z + off.z * this.face);
  }

  /** Where to stand for the ball, until it is well away; null when there is none, or no need to move. */
  stand(): Vec3 | null {
    if (!this.target || this.kind === 'serve' || (this.u ?? 0) > 0.12) return null;
    const { x, z } = SWINGS[this.kind].stand;
    return v3(this.target.x - x * this.face, 0, this.target.z - z * this.face);
  }

  /** Seconds from the hit, or null when no swing shows. */
  get time(): number | null {
    return this.u !== null && this.target && this.u > TIMES.start ? this.u : null;
  }

  /** How high the player is off the floor, m. */
  jump(): number {
    const u = this.time;
    return u === null ? 0 : this.leap(u);
  }

  /** How high at `u` s from the hit. */
  private leap(u: number): number {
    if (this.kind !== 'over' || !this.target) return 0;
    return clamp(this.target.y - LEAP.from, 0, LEAP.most) * Math.max(0, 1 - ((u + this.ahead) / LEAP.sec) ** 2);
  }

  /** Which way the racket elbow points, going back to `rest` between swings. */
  elbow(rest: Triple): Vector3 {
    const u = this.time;
    return new Vector3(...SWINGS[this.kind].elbow).lerp(new Vector3(...rest), u === null ? 1 : smooth(Math.abs(u) / 0.4));
  }

  /** How far the hips go to the ball at the hit, for the feet to go along. */
  stretch(seen: (p: Vec3) => Vector3, racket: number): { x: number; z: number } {
    const u = this.time;
    if (u === null || u < TIMES.windUp || u > 0.2 || this.kind === 'serve') return { x: 0, z: 0 };
    const p = this.contact(seen(this.target!), racket);
    return { x: p[AT.x]!, z: p[AT.z]! };
  }

  /** The pose now, or null between swings. `seen`: a place in the court, as the player sees it. `racket`: from the hand to the middle of its head, m. */
  pose(seen: (p: Vec3) => Vector3, racket: number): Pose | null {
    const u = this.time;
    if (u === null) return null;
    const [windUp, trail, after, through] = SWINGS[this.kind].keys;
    const keys: { at: number; p: Pose }[] = [
      { at: TIMES.start, p: READY }, { at: TIMES.windUp, p: windUp }, { at: TIMES.trail, p: trail },
      { at: 0, p: this.contact(seen(this.target!), racket) }, { at: TIMES.after, p: after }, { at: TIMES.through, p: through }, { at: TIMES.end, p: READY },
    ];
    for (let i = 1; i < keys.length; i++) keys[i]!.p = shortWay(keys[i - 1]!.p, keys[i]!.p);
    return between(keys, u);
  }

  /** The pose with the middle of the racket on the ball at `ball`. If the arm is too short, the body goes to it. */
  private contact(ball: Vector3, racket: number): Pose {
    const { hit } = SWINGS[this.kind];
    const p: Pose = [hit.yaw, hit.pitch, hit.roll, hit.drop, 0, 0, 0, 0, 0, 0, 0, 0, 1, ...hit.free];
    const reach = ARM + racket - 0.03;
    const shoulder = (): Vector3 => shoulderOf(trunkOf(p, this.leap(0)), 1);
    for (let i = 0; i < 3; i++) {
      const gap = ball.clone().sub(shoulder());
      const short = gap.length() - reach;
      if (short <= 0) break;
      gap.setLength(short);
      p[AT.x] = clamp(p[AT.x]! + gap.x, -STRETCH.x, STRETCH.x);
      p[AT.z] = clamp(p[AT.z]! + gap.z, -STRETCH.z, STRETCH.z);
      p[AT.drop] = clamp(p[AT.drop]! - gap.y, -STRETCH.up, STRETCH.down);
    }
    // The arm and the racket are two sides of a triangle from the shoulder to the ball.
    const from = shoulder();
    const to = ball.clone().sub(from);
    const d = clamp(to.length(), 0.25, reach + 0.02);
    const dir = to.lengthSq() > 1e-6 ? to.normalize() : new Vector3(0, 0, -1);
    const arm = clamp(d < 0.75 ? racket - d * 0.35 : 0.5, Math.abs(d - racket) + 0.01, ARM);
    const along = (arm ** 2 - racket ** 2 + d ** 2) / (2 * d);
    const out = Math.sqrt(Math.max(0, arm ** 2 - along ** 2));
    const hand = from.addScaledVector(dir, along).addScaledVector(across(new Vector3(...hit.bend), dir, new Vector3(1, 0, 0)), out);
    const turn = gripTurn(ball.clone().sub(hand), new Vector3(...hit.face));
    p.splice(AT.hand, 7, hand.x, hand.y, hand.z, turn.x, turn.y, turn.z, turn.w);
    return p;
  }
}

/** The pose at `u` on a smooth path through `keys`, which it passes without stopping. */
function between(keys: { at: number; p: Pose }[], u: number): Pose {
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1]!.at) i++;
  const [a, b] = [keys[i]!, keys[i + 1]!];
  const h = b.at - a.at;
  const t = clamp((u - a.at) / h, 0, 1);
  /** How fast number `n` changes at key `j`; at its fastest through the ball. */
  const slope = (j: number, n: number): number => {
    const [p, q] = [keys[j - 1], keys[j + 1]];
    return p && q ? ((q.p[n]! - p.p[n]!) / (q.at - p.at)) * (keys[j]!.at === 0 ? 1 : 0.7) : 0;
  };
  const [t2, t3] = [t * t, t ** 3];
  return a.p.map((v, n) =>
    (2 * t3 - 3 * t2 + 1) * v + (t3 - 2 * t2 + t) * h * slope(i, n) + (3 * t2 - 2 * t3) * b.p[n]! + (t3 - t2) * h * slope(i + 1, n));
}
