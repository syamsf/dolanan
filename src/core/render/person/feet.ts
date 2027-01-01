import { BODY, SIDES, signOf, type Side } from './bones.ts';
import type { Channels } from './channels.ts';
import { clamp, mix, smooth } from './clay.ts';

/** Where a person stands: the floor under them, how they are turned, rad, and how tall they are against 1.85 m. */
export interface Place { x: number; z: number; turn: number; tall: number }

/** A foot this far from where the pose wants it takes a step: m, with so much more for each m/s, and rad. */
const OFF = { far: 0.07, moving: 0.1, turn: 0.35 } as const;
/** How long a step takes, s: less the faster they go. It lands so long ahead of them, s. */
const STEP = { sec: 0.34, faster: 0.09, least: 0.15, ahead: 0.16 } as const;
/** Further than this and they did not walk there, m. */
const JUMP = 1.2;
/** Shoved faster than the first they are off their feet, which go along with them, until they are slower than the second, m/s; and so high, m. */
const SHOVE = { from: 6, to: 1.5, high: 0.035 } as const;
/** No step reckons with more speed than this, m/s: nobody walks faster, and a shove is soon over. */
const WALKS = 2.4;
/** What a pose has higher than this is off the floor, m. */
const UP = 0.012;
/** How fast what is left of another way of standing goes away, per second. */
const FADE = 16;
/** A leg that has to reach this much further than it is long brings the hips down; less than that, only the heel comes up, m. */
const SPARE = 0.03;
/** ... and how fast, per second. */
const SINK = 14;

type Mode = 'stand' | 'step' | 'air' | 'led';
interface Foot {
  x: number; z: number; turn: number;
  mode: Mode;
  /** How far it is from what leads it, while that is the pose. */
  dx: number; dz: number; dturn: number;
  /** The height and the heel as they were shown, and what is left of the difference to what they should be. */
  y: number; heel: number; ry: number; rheel: number;
  step: { t: number; sec: number; x: number; z: number; turn: number } | null;
  /** Since it landed, s, and how much on the heel. */
  since: number; landed: number;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Keeps the feet where they stand while the body moves above them, and lets them step after it, one at a time. */
export class Feet {
  private feet: Record<Side, Foot> | null = null;
  private last: Place | null = null;
  private speed = { x: 0, z: 0 };
  private shoved = false;
  /** How far the hips are down for legs that reach far, m. */
  private low = 0;
  /** How often a foot has come down after a step: for whoever makes it heard. */
  steps = 0;

  /** What comes next has nothing to do with what was. */
  reset(): void {
    this.feet = this.last = null;
    this.low = 0;
    this.shoved = false;
  }

  /** Changes the feet of `p`, and the hips while they step. */
  step(p: Channels, place: Place, dt: number): void { this.move(p, place, dt, null); }

  /** The pose says where the feet go, as in a throw: from `led`, where the body should be by now. What they were off by goes away while they are in the air. */
  follow(p: Channels, place: Place, dt: number, led: Place = place): void { this.move(p, place, dt, led); }

  private move(p: Channels, place: Place, dt: number, led: Place | null): void {
    const { last } = this;
    if (last && Math.hypot(place.x - last.x, place.z - last.z) > JUMP) this.reset();
    if (this.last && dt > 0) {
      const [x, z] = [(place.x - this.last.x) / dt, (place.z - this.last.z) / dt];
      const now = Math.hypot(x, z);
      const k = this.shoved ? 1 : 1 - Math.exp(-14 * dt);
      this.speed.x += (x - this.speed.x) * k;
      this.speed.z += (z - this.speed.z) * k;
      this.shoved = now > (this.shoved ? SHOVE.to : SHOVE.from);
    } else if (!this.last) this.speed = { x: 0, z: 0 };
    this.last = { ...place };
    const want = { R: wanted(p, 'R', led ?? place), L: wanted(p, 'L', led ?? place) };
    const feet = this.feet ??= { R: fresh(want.R), L: fresh(want.L) };
    if (this.shoved && !led) for (const S of SIDES) want[S].y = Math.max(want[S].y, SHOVE.high);
    const fast = Math.hypot(this.speed.x, this.speed.z);
    const calm = Math.min(1, WALKS / Math.max(fast, 1e-6));
    const ahead = { x: this.speed.x * calm, z: this.speed.z * calm };

    for (const S of SIDES) {
      const [f, w] = [feet[S], want[S]];
      const mode: Mode = led ? 'led' : w.y > UP ? 'air' : f.mode === 'step' ? 'step' : 'stand';
      if (mode !== f.mode) {
        f.mode = mode;
        f.step = null;
        [f.dx, f.dz, f.dturn] = [f.x - w.x, f.z - w.z, wrap(f.turn - w.turn)];
        this.carry(f, 0, w.heel);
        if (mode === 'air' || mode === 'led') this.carry(f, w.y, w.heel);
      }
      f.since += dt;
    }
    if (!led) this.setOff(feet, want, ahead);

    for (const S of SIDES) {
      const [f, w] = [feet[S], want[S]];
      const fade = Math.exp(-FADE * dt);
      f.ry *= fade;
      f.rheel *= fade;
      let [y, heel] = [0, w.heel + f.landed * (1 - smooth(0, 0.09, f.since))];
      if (f.mode === 'air' || f.mode === 'led') {
        if (w.y > UP / 3) [f.dx, f.dz, f.dturn] = [f.dx * fade, f.dz * fade, f.dturn * fade];
        [f.x, f.z, f.turn] = [w.x + f.dx, w.z + f.dz, w.turn + f.dturn];
        [y, heel] = [w.y, w.heel];
        f.landed = 0;
      } else if (f.step) {
        const s = f.step;
        s.t += dt;
        const q = clamp(s.t / s.sec, 0, 1);
        const lead = s.sec - s.t + STEP.ahead;
        const [tx, tz] = [w.x + ahead.x * lead, w.z + ahead.z * lead];
        const k = smooth(0, 1, q);
        [f.x, f.z] = [mix(s.x, tx, k), mix(s.z, tz, k)];
        f.turn = s.turn + wrap(w.turn - s.turn) * k;
        // A long step ahead goes from the toe to the heel; any other only lifts the foot.
        const long = Math.hypot(tx - s.x, tz - s.z);
        const onward = clamp((-Math.sin(w.turn) * (tx - s.x) - Math.cos(w.turn) * (tz - s.z)) / 0.5, 0, 1);
        y = Math.sin(q * Math.PI) ** 0.8 * (0.03 + 0.06 * Math.min(1, long / 0.6));
        const roll = q < 0.15 ? 0.5 * smooth(0, 0.15, q) : q < 0.5 ? 0.5 * (1 - (q - 0.15) / 0.35) : -0.32 * ((q - 0.5) / 0.5);
        heel = mix(0.3 * Math.sin(q * Math.PI), roll, onward) + w.heel * k;
        if (q >= 1) {
          f.step = null;
          f.mode = 'stand';
          f.since = 0;
          f.landed = -0.32 * onward;
          this.steps++;
          y = 0;
        }
      }
      f.y = y + f.ry;
      f.heel = heel + f.rheel;
    }
    if (led) p.hy -= this.low *= Math.exp(-SINK * dt);
    else this.weight(p, feet, place, dt);
    for (const S of SIDES) put(p, S, feet[S], place);
  }

  /** Whatever is shown now goes on from here, though it should be `y` and `heel`. */
  private carry(f: Foot, y: number, heel: number): void { [f.ry, f.rheel] = [f.y - y, f.heel - heel]; }

  /** The foot that is furthest off steps, unless the other one is in the air. */
  private setOff(feet: Record<Side, Foot>, want: Record<Side, Foot>, ahead: { x: number; z: number }): void {
    const fast = Math.hypot(ahead.x, ahead.z);
    if (SIDES.some((S) => feet[S].mode !== 'stand')) return;
    const off = SIDES.map((S) => {
      const [f, w] = [feet[S], want[S]];
      const far = Math.hypot(w.x + ahead.x * STEP.ahead - f.x, w.z + ahead.z * STEP.ahead - f.z);
      return Math.max(far / (OFF.far + OFF.moving * fast), Math.abs(wrap(w.turn - f.turn)) / OFF.turn);
    }) as [number, number];
    const n = off[0] >= off[1] ? 0 : 1;
    if (off[n] < 1) return;
    const f = feet[SIDES[n]!];
    f.mode = 'step';
    f.step = { t: 0, sec: Math.max(STEP.least, STEP.sec - STEP.faster * fast), x: f.x, z: f.z, turn: f.turn };
    this.carry(f, 0, 0);
  }

  /** The weight goes over the foot that stands, and the hips come down as far as the legs need. */
  private weight(p: Channels, feet: Record<Side, Foot>, place: Place, dt: number): void {
    for (const S of SIDES) {
      const { step } = feet[S];
      if (!step) continue;
      const k = Math.sin(clamp(step.t / step.sec, 0, 1) * Math.PI);
      p.hx -= signOf(S) * 0.018 * k;
      p.htilt -= signOf(S) * 0.03 * k;
    }
    let drop = 0;
    for (const S of SIDES) {
      const f = feet[S];
      if (f.mode === 'air') continue;
      const { x, z } = inside(f, place);
      const s = signOf(S);
      const far = Math.hypot(x - p.hx - s * BODY.hipX * Math.cos(p.hyaw), z - p.hz + s * BODY.hipX * Math.sin(p.hyaw));
      const long = BODY.thigh + BODY.shin;
      const high = BODY.hip + p.hy - BODY.ankle - f.y;
      drop = Math.max(drop, high - Math.sqrt(Math.max(0.09, long * long - far * far)) - SPARE);
    }
    this.low += (Math.min(drop, 0.3) - this.low) * (1 - Math.exp(-SINK * dt));
    p.hy -= this.low;
  }
}

const fresh = (w: Foot): Foot => ({ ...w });

/** Where the pose has a foot, in the world. */
function wanted(p: Channels, S: Side, { x, z, turn, tall }: Place): Foot {
  const [fx, fz, y, w, heel] = S === 'R' ? [p.Rx, p.Rz, p.Ry, p.Rw, p.Rh] : [p.Lx, p.Lz, p.Ly, p.Lw, p.Lh];
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  return {
    x: x + tall * (cos * fx + sin * fz), z: z + tall * (cos * fz - sin * fx), turn: turn + w, y, heel,
    mode: 'stand', dx: 0, dz: 0, dturn: 0, ry: 0, rheel: 0, step: null, since: 1, landed: 0,
  };
}

/** And back. */
function inside(f: Foot, { x, z, turn, tall }: Place): { x: number; z: number } {
  const [sin, cos, dx, dz] = [Math.sin(turn), Math.cos(turn), (f.x - x) / tall, (f.z - z) / tall];
  return { x: cos * dx - sin * dz, z: sin * dx + cos * dz };
}

function put(p: Channels, S: Side, f: Foot, place: Place): void {
  const { x, z } = inside(f, place);
  const w = wrap(f.turn - place.turn);
  const y = Math.max(0, f.y);
  if (S === 'R') [p.Rx, p.Rz, p.Ry, p.Rw, p.Rh] = [x, z, y, w, f.heel];
  else [p.Lx, p.Lz, p.Ly, p.Lw, p.Lh] = [x, z, y, w, f.heel];
}
