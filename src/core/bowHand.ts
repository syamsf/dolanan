import type { PhoneMsg } from '../shared/protocol.ts';
import type { BowInput } from './game.ts';

type Quat = readonly [w: number, x: number, y: number, z: number];
/** `upright`: like a bow, its back to the TV. `flat`: like an arrow, its top edge to the TV. */
export type Hold = 'upright' | 'flat';
/** Degrees, + = right and up. */
interface Aim { yaw: number; pitch: number }
/** `speed`: how fast the hand turns, degrees/s. */
interface Reading { t: number; raw: Aim; calm: Aim; speed: Aim }

/** What is to be known about a shot, for tuning. Degrees. `shake`: how unsteady the hand was before it; `jerk`: how far the phone moved as the finger lifted. */
export interface ShotFacts { hold: Hold; pull: number; sec: number; shake: number; jerk: number; /** the last readings: ms before the shot, yaw and pitch */ trace: number[][] }

/** Less of a pull than this and the arrow is put back. */
export const LEAST_PULL = 0.2;
const DEG = 180 / Math.PI;
/** Smoothing: this many Hz while the hand is still, and so many more for each degree/s over `still`, which is only its shake. The speed itself is
 * smoothed at `speed` Hz. In a slow move up or down the aim is some 15 ms late (it was 50 to 70, and that felt like lag: 2026-12-26). */
const CALM = { rest: 1.2, perSpeed: 1.5, still: 1, speed: 2 } as const;
/** Until the next reading comes the aim goes on as fast as the hand did, for so long at most, ms. */
const ON = 40;
/** The aim that counts is from this long before the finger lifts, ms: lifting it shakes the phone. */
const BEFORE = 80;
/** After a break this long in the readings the string was let go, though nobody said so, ms. */
const BREAK = 300;
/** The shake is taken over this long, ms, and so many readings are kept for the log. */
const SHAKE_MS = 500;
const TRACE = 90;

const wrap = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;
const clamp1 = (v: number): number => Math.max(-1, Math.min(1, v));

/** The way the phone's back, or its top edge, points in the world, whose z is up. */
function pointing([w, x, y, z]: Quat, hold: Hold): Aim {
  const [a, b, c] = hold === 'flat' ? [0, 1, 0] : [0, 0, -1];
  const [tx, ty, tz] = [2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)];
  const [px, py, pz] = [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
  return { yaw: Math.atan2(px, py) * DEG, pitch: Math.asin(clamp1(pz)) * DEG };
}

/** Whichever of the two points at the TV and not at the floor or the sky. */
const holdOf = (q: Quat): Hold => (Math.abs(pointing(q, 'flat').pitch) <= Math.abs(pointing(q, 'upright').pitch) ? 'flat' : 'upright');

/** One Euro filter: calm while the hand is nearly still, quick when it moves. */
class Calm {
  private x: number | null = null;
  private raw = 0;
  speed = 0;

  push(v: number, dt: number): number {
    const was = this.raw;
    this.raw = v;
    if (this.x === null) return (this.x = v);
    const part = (hz: number): number => 1 - Math.exp(-2 * Math.PI * hz * dt);
    this.speed += part(CALM.speed) * ((v - was) / dt - this.speed);
    return (this.x += part(CALM.rest + CALM.perSpeed * Math.max(0, Math.abs(this.speed) - CALM.still)) * (v - this.x));
  }
}

/** One pull of the string. The aim is counted from how the phone was held as it began, so slow drift never adds up. */
class Pull {
  readonly hold: Hold;
  readonly readings: Reading[] = [];
  private readonly from: Aim;
  private readonly yaw = new Calm();
  private readonly pitch = new Calm();

  constructor(q: Quat) {
    this.hold = holdOf(q);
    this.from = pointing(q, this.hold);
  }

  get last(): Reading | undefined { return this.readings.at(-1); }

  push(t: number, q: Quat): Aim {
    const { last } = this;
    if (last && t <= last.t) return last.calm;
    const p = pointing(q, this.hold);
    const raw = { yaw: wrap(p.yaw - this.from.yaw), pitch: p.pitch - this.from.pitch };
    const dt = last ? (t - last.t) / 1000 : 0.016;
    const calm = { yaw: this.yaw.push(raw.yaw, dt), pitch: this.pitch.push(raw.pitch, dt) };
    this.readings.push({ t, raw, calm, speed: { yaw: this.yaw.speed, pitch: this.pitch.speed } });
    return calm;
  }

  /** The aim at `t`, also between two readings and a little after the last one. */
  aimAt(t: number): Aim {
    const { readings } = this;
    const i = readings.findLastIndex((r) => r.t <= t);
    const [a, b] = [readings[Math.max(0, i)]!, readings[i + 1]];
    if (i < 0) return a.calm;
    const sec = Math.min(t - a.t, ON) / 1000;
    const k = b ? (t - a.t) / (b.t - a.t) : 0;
    const go = (of: 'yaw' | 'pitch'): number => a.calm[of] + (b ? k * (b.calm[of] - a.calm[of]) : sec * a.speed[of]);
    return { yaw: go('yaw'), pitch: go('pitch') };
  }

  at(t: number): Reading { return this.readings.findLast((r) => r.t <= t) ?? this.readings[0]!; }
}

/** Turns what one phone measures while its player holds the string into what the match understands. */
export class BowHand {
  private pull: Pull | null = null;
  /** How far the string is pulled, by the last reading. */
  private drawn: number | null = null;
  /** When the last shot left, on the phone's clock, ms. */
  private shotAt = -Infinity;
  /** About the last shot. */
  last: ShotFacts | null = null;

  /** Null for a reading that is not of a pull any more. */
  draw({ t, pull, q }: Extract<PhoneMsg, { type: 'draw' }>): BowInput | null {
    if (t <= this.shotAt) return null; // made before the shot, though it came after it
    if (this.pull?.last && t - this.pull.last.t > BREAK) this.pull = null;
    this.pull ??= new Pull(q);
    this.drawn = pull;
    return { kind: 'draw', pull, ...this.pull.push(t, q) };
  }

  /** What to show in a picture drawn at `now` on the phone's clock, ms. Readings come unevenly, none for one picture and two for the next: shown as they
   * come, the whole picture stutters, as it turns with the aim. Null while the string is not held. */
  shown(now: number): BowInput | null {
    const last = this.pull?.last;
    if (!last || now - last.t > BREAK) return null;
    return { kind: 'draw', pull: this.drawn, ...this.pull!.aimAt(now) };
  }

  /** When the last reading was made, on the phone's clock, ms. */
  get heard(): number | null { return this.pull?.last?.t ?? null; }

  loose({ t, pull }: Extract<PhoneMsg, { type: 'loose' }>): BowInput | null {
    const p = this.pull;
    this.pull = null;
    this.shotAt = t;
    if (!p) return null;
    const shot = p.at(t - BEFORE);
    this.last = facts(p, t, pull, shot);
    return { kind: 'loose', pull, ...shot.calm };
  }
}

function facts({ hold, readings }: Pull, t: number, pull: number, shot: Reading): ShotFacts {
  const part = readings.filter((r) => r.t <= shot.t && r.t >= shot.t - SHAKE_MS).map((r) => r.raw);
  const mean = (of: (a: Aim) => number): number => part.reduce((sum, a) => sum + of(a), 0) / part.length;
  const [yaw, pitch] = [mean((a) => a.yaw), mean((a) => a.pitch)];
  const end = readings.at(-1)!.raw;
  const round = (v: number): number => Math.round(v * 1000) / 1000;
  return {
    hold, pull: round(pull), sec: round((t - readings[0]!.t) / 1000),
    shake: round(Math.sqrt(mean((a) => (a.yaw - yaw) ** 2 + (a.pitch - pitch) ** 2))),
    jerk: round(Math.hypot(end.yaw - shot.raw.yaw, end.pitch - shot.raw.pitch)),
    trace: readings.slice(-TRACE).map((r) => [Math.round(t - r.t), round(r.raw.yaw), round(r.raw.pitch)]),
  };
}
