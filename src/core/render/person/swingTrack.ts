import type { Vector3 } from 'three';
import { v3, type Vec3 } from '../../vec.ts';
import { clamp, ease } from '../ease.ts';

/** Tennis is hit with the whole body, and on the left with both hands; badminton with the wrist, high up or in a lunge. */
export type Style = 'tennis' | 'badminton';
/**
 * `under` and `lowBack`: from near the floor, on the right and on the left. `volley` and `backVolley`: near the net in tennis.
 * `serve`: from the hand, below the waist. `toss`: the serve of tennis.
 */
export type SwingKind = 'over' | 'fore' | 'back' | 'under' | 'lowBack' | 'serve' | 'toss' | 'volley' | 'backVolley';

/**
 * A player's next hit. `sure`: it will happen then and there; otherwise it is the ideal moment, and waits for a
 * person's swing. `serve`: they are about to serve from the hand, at no set time. `miss`: they will swing in vain.
 * `waiting`: they have not seen yet that they have to run. `seen`: a replay of it.
 */
export interface NextHit { inSec: number; pos: Vec3; sure: boolean; serve?: boolean; miss?: boolean; waiting?: boolean; seen?: boolean }

/** Heights that decide the swing, m. */
const OVERHEAD = 1.72;
const UNDERHAND = 0.6;
/** This close to the net tennis is played with volleys, m. */
const AT_NET = 5;

/** The swing that suits a contact at `pos` for a player at `me`. Everyone is right-handed; team 1 faces the other way. */
export function swingKind(pos: Vec3, me: Vec3, team: 0 | 1, style: Style = 'badminton', tossed = false): SwingKind {
  if (pos.y > OVERHEAD) return tossed ? 'toss' : 'over';
  const left = (pos.x - me.x) * (team === 0 ? 1 : -1) < -0.1;
  if (pos.y < UNDERHAND) return left ? 'lowBack' : 'under';
  if (style === 'tennis' && Math.abs(me.z) < AT_NET) return left ? 'backVolley' : 'volley';
  return left ? 'back' : 'fore';
}

/** Where the ball is met in each swing: to the player's right and in front (-z) of them, m. */
export const STANDS: Record<Style, Record<SwingKind, { x: number; z: number }>> = (() => {
  const badminton = {
    over: { x: 0.2, z: -0.38 }, fore: { x: 0.74, z: -0.42 }, back: { x: -0.6, z: -0.5 }, under: { x: 0.42, z: -0.86 }, lowBack: { x: -0.4, z: -0.86 },
    serve: { x: 0.04, z: -0.58 }, toss: { x: 0.2, z: -0.38 }, volley: { x: 0.6, z: -0.55 }, backVolley: { x: -0.5, z: -0.55 },
  };
  return { badminton, tennis: { ...badminton, over: { x: 0.18, z: -0.4 }, fore: { x: 0.78, z: -0.4 }, back: { x: -0.68, z: -0.42 }, under: { x: 0.6, z: -0.6 }, lowBack: { x: -0.56, z: -0.6 } } };
})();

/** From the hit, s. A swing comes out of being ready at `start` and is back there at `end`. */
export const TIMES = { start: -0.55, windUp: -0.3, trail: -0.1, after: 0.1, through: 0.25, end: 0.52 } as const;
/** A person's hit is held wound up here, and let go of this long after the ideal moment. */
const HOLD = { at: -0.13, givenUp: 0.3 } as const;
/** A person's hit has already happened when it is known: the racket gets there this much later. */
export const CATCH_UP = 0.05;
/** A planned swing that is about to land; closer than this it waits for the match to say so. */
const ABOUT_TO = -0.015;
/** Lost this close to the hit or closer, the swing is made anyway. */
const COMMITTED = -0.1;
/** A swing in vain comes this much too late, s: the ball is past by then. */
const TOO_LATE = 0.17;
/** They swing in vain no lower than this, m. */
const LOWEST_MISS = 0.48;
/** From here on a swing is cut short when the next ball leaves too little time, s: for that one they need this long. */
const CUT = { from: 0.1, need: 0.4 } as const;
/** Balls above `from` m are jumped for, at most `most` m, from `sec` before to `sec` after the hit. */
const LEAP = { from: 2.42, most: 0.42, sec: 0.26 } as const;
/** A person's hit mostly lands a little after the ideal moment: so does the top of the jump, s. */
const LATE = 0.04;
/** The height at which a shuttle dropped from the hand is served, m, and how the server waits. */
export const SERVE = { y: 0.92, wait: -0.24 } as const;
/** So long after the ball has left the hand it may still be the toss that is hit, s. */
const TOSS_SEC = 1.6;

const apart = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** When one player swings, at what, and where they should stand for it. How it looks is for strokes.ts. */
export class SwingTrack {
  kind: SwingKind = 'fore';
  /** Seconds from the hit (negative before it); null between swings. */
  private u: number | null = null;
  /** Where the ball is met, in the court. */
  private target: Vec3 | null = null;
  /** This one is a swing in vain. */
  vain = false;
  /** On its way through: nothing stops it now, but another ball. */
  private made = false;
  /** The match has just said the ball is hit: the next frame shows it. */
  private struck = false;
  private wasSwinging = false;
  /** What was certain in the last frame: a hit, or a swing in vain. */
  private wasSure: 'hit' | 'miss' | null = null;
  /** The jump is this far ahead of the swing, s: it goes by the ball, and does not wait for a person. */
  private ahead = 0;
  /** What is left of the time for a ball they had in the hand to be hit as a toss, s. */
  private toss = 0;
  private readonly face: 1 | -1;

  constructor(private readonly team: 0 | 1, readonly style: Style = 'badminton') {
    this.face = team === 0 ? 1 : -1;
  }

  reset(): void {
    this.u = this.target = null;
    this.made = this.struck = this.wasSwinging = this.vain = false;
    this.wasSure = null;
    this.ahead = this.toss = 0;
  }

  /** The ball has just left the racket at `pos`. */
  hit(pos: Vec3): void {
    this.vain = false;
    // served from the hand, it is dropped in front of the player, and not where the match keeps it
    if (this.kind !== 'serve' || !this.target) this.target = { ...pos };
    this.struck = this.u !== null && this.u >= ABOUT_TO - 1 / 30 && this.u <= 0;
    if (!this.struck) this.release(-CATCH_UP);
    this.made = true;
    this.toss = 0;
  }

  /** `me`: where the player is, or is running to. `swinging`: the match has them in a swing. `holding`: they have the ball in the hand. */
  follow(next: NextHit | null, me: Vec3, swinging: boolean, dt: number, holding = false): void {
    this.toss = holding ? TOSS_SEC : Math.max(0, this.toss - dt);
    const begun = swinging && !this.wasSwinging;
    this.wasSwinging = swinging;
    // The computer missed: its swing goes through, though the ball may still be there.
    const from = this.wasSure === 'miss' ? COMMITTED - TOO_LATE : COMMITTED;
    if (this.wasSure && !next?.sure && this.u !== null && this.u > from) this.made = true;
    this.wasSure = next?.sure ? (next.miss ? 'miss' : 'hit') : null;
    if (this.made && !this.another(next)) return this.goOn(dt);
    if (this.made) {
      this.made = false;
      this.u = this.target = null;
    }
    if (next?.serve) {
      this.kind = 'serve';
      this.target = this.from(me, STANDS[this.style].serve, SERVE.y);
      this.u = SERVE.wait;
    } else if (next) this.expect(next, me, dt);
    // Lost at the last moment, or swung at with nothing coming: the arm goes through.
    if (next?.sure) return;
    if (begun || (!next && this.u !== null && this.u > COMMITTED)) this.swingAnyway(me);
    else if (!next) this.u = this.target = null;
  }

  /** The next ball is coming so soon that this swing has to end now. */
  private another(next: NextHit | null): boolean {
    if (!next || next.serve || next.waiting || this.struck || this.u! < CUT.from || !this.target) return false;
    return next.inSec > 0 && next.inSec < TIMES.end - this.u! + CUT.need && apart(next.pos, this.target) > 0.05;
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

  private expect({ inSec, pos, sure, miss, seen }: NextHit, me: Vec3, dt: number): void {
    if (!this.target || this.kind === 'serve' || apart(pos, this.target) > (this.vain ? 1 : 0.6)) {
      this.kind = swingKind(pos, me, this.team, this.style, this.style === 'tennis' && this.toss > 0);
      this.ahead = 0;
    }
    this.vain = miss === true;
    // Over a ball near the floor, and not into it as it lies there.
    this.target = miss ? { ...pos, y: Math.max(pos.y, LOWEST_MISS) } : { ...pos };
    if (sure) {
      this.u = Math.min(-inSec - (miss ? TOO_LATE : 0), seen ? 0 : ABOUT_TO);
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
      this.target = this.from(me, STANDS[this.style].fore, 1.2);
    }
    this.release(Math.max(this.u ?? -CATCH_UP, -CATCH_UP));
    this.made = true;
  }

  /** On with the swing from `u`, and with the jump from where it is. */
  private release(u: number): void {
    this.ahead = this.u === null || this.u > 0 ? 0 : this.ahead + this.u - u;
    this.u = u;
  }

  private from(me: Vec3, off: { x: number; z: number }, y: number): Vec3 {
    return v3(me.x + off.x * this.face, y, me.z + off.z * this.face);
  }

  /** Where the ball is met, in the court. */
  get ball(): Vec3 | null { return this.target; }

  /** Where to stand for the ball, until it is well away; null when there is none, or no need to move. */
  stand(): Vec3 | null {
    if (!this.target || this.kind === 'serve' || (this.u ?? 0) > 0.12) return null;
    const { x, z } = STANDS[this.style][this.kind];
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
  leap(u: number): number {
    if ((this.kind !== 'over' && this.kind !== 'toss') || !this.target) return 0;
    return clamp(this.target.y - LEAP.from, 0, LEAP.most) * Math.max(0, 1 - ((u + this.ahead) / LEAP.sec) ** 2);
  }
}

/** A place in the court, as the player sees it, m. */
export type Seen = (p: Vec3) => Vector3;
