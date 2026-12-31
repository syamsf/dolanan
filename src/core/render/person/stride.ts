import { v3, type Vec3 } from '../../vec.ts';
import { clamp, ease, mix, smooth } from '../ease.ts';

/** Runs: the most a player speeds up or brakes, m/s², and their top speed, m/s; with time to spare, `hurry` faster for each m to go. */
export const RUN = { accel: 42, speed: 7.2, unhurried: 3.3, hurry: 0.5, settle: 0.3, atLeast: 0.1 } as const;
/** The match moves a player this far in one frame, m, only to put them somewhere new: they walk there if it is near, and are put there from `far` m. */
const MOVED = { by: 1.5, far: 3.5 } as const;
/** Steps when running (`from` m/s up): how many a second, the part of each stride a foot is down, how high it swings, m, how much of the time down is still ahead of the body when it lands, and how fast a foot may go, m/s. */
const GAIT = { from: 1.1, rate: 3.4, ratePerSpeed: 0.46, down: [0.58, 0.32], lift: 0.07, liftPerSpeed: 0.028, ahead: 0.42, foot: 6, footPerSpeed: 1.8 } as const;
/** A foot in the air goes no further ahead of its place than a leg can reach, m, and up and down no faster than this, m/s. */
const SWING = { ahead: 0.33, lift: 5 } as const;
/** Small steps when standing: one is due with a foot this far from its place, m, and takes this long, s. */
/** The foot rolls over the floor: lands on the heel, and leaves from the toes; rad, in a full run. */
const ROLL = { land: -0.3, off: 0.85 } as const;
const SHUFFLE = { due: 0.12, sec: 0.15, landSec: 0.13, lift: 0.06, turn: 0.12 } as const;
/** The longest step of the sums, s: longer frames are cut up, so a run is the same at any frame rate. */
const TICK = 1 / 120;
const LONGEST_FRAME = 0.1;

/** `at`: its place on the floor, in the court. `yaw`: which way it points, rad. `roll`: how far the heel is up (+) or the toes are (-), rad. */
export interface Foot { at: Vec3; lift: number; yaw: number; planted: boolean; roll: number }

export interface StrideInput {
  /** Where the match has the player. */
  at: Vec3;
  goal: Vec3;
  /** Seconds to get there, or null for no hurry. */
  arriveIn: number | null;
  /** Where foot 0 (right) or 1 (left) belongs with the player at `root`. */
  home: (foot: 0 | 1, root: Vec3) => Vec3;
  yaw: number;
  /** How high off the floor the player is, m. */
  jump: number;
}

interface Step { from: Vec3; done: number; sec: number }

/** Seconds for `far` m with nothing coming. */
export const unhurried = (far: number): number => far / (RUN.unhurried + RUN.hurry * far) + RUN.settle;
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.z - b.z);

/** The part of a stride a foot is on the floor. */
const downAt = (speed: number): number => mix(GAIT.down[0], GAIT.down[1], clamp(speed / 6, 0, 1));
/** How the foot is rolled at `p` of a stride, on the floor until `down`, 1 for a full run. */
function roll(p: number, down: number): number {
  if (p < down) return mix(ROLL.land, 0, smooth(p / (down * 0.3))) + ROLL.off * smooth((p / down - 0.45) / 0.55);
  const k = (p - down) / (1 - down);
  return mix(ROLL.off, ROLL.land, smooth(k * 1.15));
}

/** A player's run and footsteps: smooth starts and stops, and feet that stay where they land. */
export class Stride {
  root = v3(0, 0, 0);
  velocity = v3(0, 0, 0);
  /** The push of the run, smoothed, m/s²: the player leans into it. */
  push = v3(0, 0, 0);
  /** How much of a run this is, 0..1. */
  run = 0;
  /** Where in a stride they are, 0..1; the right foot lands at 0 and the left at 0.5. */
  phase = 0;
  readonly feet: [Foot, Foot] = [0, 1].map(() => ({ at: v3(0, 0, 0), lift: 0, yaw: 0, planted: true, roll: 0 })) as [Foot, Foot];
  private readonly steps: [Step, Step] = [0, 1].map(() => ({ from: v3(0, 0, 0), done: 0, sec: 0 })) as [Step, Step];
  /** Whether `root` says anything yet. */
  placed = false;
  private lastAt = v3(0, 0, 0);
  private goal = v3(0, 0, 0);
  private left = 0;
  /** In strides now, and not in small steps. */
  private going = false;

  /** Forget the run: the next update puts the player down where the match has them. */
  reset(): void {
    this.placed = false;
  }

  update(o: StrideInput, frame: number): void {
    if (!this.placed || (apart(o.at, this.lastAt) > MOVED.by && apart(o.at, this.root) > MOVED.far)) this.place(o);
    this.lastAt = { ...o.at };
    const dt = Math.min(frame, LONGEST_FRAME);
    const n = Math.max(1, Math.ceil(dt / TICK - 1e-6));
    if (dt <= 0) return;
    for (let i = 0; i < n; i++) {
      this.move(o, (o.arriveIn ?? 0) - (i * dt) / n, dt / n);
      this.walk(o, dt / n);
    }
  }

  private place(o: StrideInput): void {
    this.placed = true;
    this.root = v3(o.at.x, 0, o.at.z);
    this.velocity = v3(0, 0, 0);
    this.push = v3(0, 0, 0);
    this.goal = { ...this.root };
    this.run = this.left = 0;
    this.feet.forEach((f, i) => Object.assign(f, { at: o.home(i as 0 | 1, this.root), lift: 0, yaw: o.yaw, planted: true, roll: 0 }));
  }

  /** The push that ends the run at the goal, at rest, just as the time is up. */
  private move(o: StrideInput, arriveIn: number, h: number): void {
    const far = apart(o.goal, this.root);
    if (apart(o.goal, this.goal) > 0.12) {
      this.goal = { ...o.goal };
      this.left = unhurried(far);
    }
    this.left = Math.max(0, this.left - h);
    const calm = o.arriveIn === null ? this.left : Math.min(arriveIn, unhurried(far));
    const t = Math.max(RUN.atLeast, calm);
    const { root, velocity: v, push } = this;
    let ax = (6 * (o.goal.x - root.x)) / t ** 2 - (4 * v.x) / t;
    let az = (6 * (o.goal.z - root.z)) / t ** 2 - (4 * v.z) / t;
    const cut = Math.min(1, RUN.accel / Math.max(1e-9, Math.hypot(ax, az)));
    ax *= cut;
    az *= cut;
    v.x += ax * h;
    v.z += az * h;
    const slow = Math.min(1, RUN.speed / Math.max(1e-9, Math.hypot(v.x, v.z)));
    v.x *= slow;
    v.z *= slow;
    root.x += v.x * h;
    root.z += v.z * h;
    push.x = mix(push.x, ax, ease(14, h));
    push.z = mix(push.z, az, ease(14, h));
  }

  private walk(o: StrideInput, h: number): void {
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    this.run = mix(this.run, clamp((speed - 0.5) / 3.5, 0, 1), ease(16, h));
    const going = this.going;
    this.going = o.jump <= 0.03 && speed > GAIT.from;
    if (o.jump > 0.03) return this.fly(o, h);
    if (this.going) {
      if (!going && this.feet.every((f) => f.planted)) this.setOff(speed);
      return this.stride(o, speed, h);
    }
    this.feet.forEach((f, i) => {
      this.land(o, i as 0 | 1, h);
      f.roll *= 1 - ease(16, h);
    });
    if (!this.feet.every((f) => f.planted)) return;
    // one small step at a time, the foot that is further out first
    const off = this.feet.map((f, i) => apart(f.at, o.home(i as 0 | 1, this.root)) + Math.abs(f.yaw - o.yaw) * SHUFFLE.turn);
    const i = off[0]! > off[1]! ? 0 : 1;
    if (off[i]! > SHUFFLE.due) this.lift(i, SHUFFLE.sec);
  }

  /** From standing, the foot that is behind goes first. */
  private setOff(speed: number): void {
    const back = ({ at }: Foot): number => at.x * this.velocity.x + at.z * this.velocity.z;
    this.phase = (downAt(speed) + (back(this.feet[0]) <= back(this.feet[1]) ? 0 : 0.5)) % 1;
  }

  private lift(i: 0 | 1, sec: number): void {
    this.feet[i].planted = false;
    this.steps[i] = { from: { ...this.feet[i].at }, done: 0, sec };
  }

  private fly(o: StrideInput, h: number): void {
    this.feet.forEach((f, i) => {
      const home = o.home(i as 0 | 1, this.root);
      const k = ease(14, h);
      f.at = v3(mix(f.at.x, home.x, k), 0, mix(f.at.z, home.z, k));
      f.lift = o.jump;
      f.roll = mix(f.roll, 0.6, k);
      f.planted = false;
      this.steps[i as 0 | 1] = { from: { ...f.at }, done: 0, sec: 0 };
    });
  }

  private stride(o: StrideInput, speed: number, h: number): void {
    const rate = (GAIT.rate + GAIT.ratePerSpeed * speed) / 2;
    const down = downAt(speed);
    this.phase = (this.phase + rate * h) % 1;
    this.feet.forEach((f, n) => {
      const i = n as 0 | 1;
      const p = (this.phase + n * 0.5) % 1;
      f.roll = mix(f.roll, this.run * roll(p, down), ease(40, h));
      if (p < down) {
        f.lift = f.lift < 0.05 ? 0 : Math.max(0, f.lift - h * 1.6);
        f.planted = f.lift === 0;
        return;
      }
      if (f.planted) this.lift(i, 0);
      const k = (p - down) / (1 - down);
      const ahead = ((1 - k) * (1 - down) + down * GAIT.ahead) / rate; // s until the body is over where it lands
      this.carry(o, i, smooth(k), ahead, h);
      // After a jump the stride may begin anywhere: the foot gets there, and is not there at once.
      f.lift += clamp(Math.sin(Math.PI * k) * (GAIT.lift + GAIT.liftPerSpeed * speed) - f.lift, -SWING.lift * h, SWING.lift * h);
      f.yaw = mix(f.yaw, o.yaw, ease(16, h));
    });
  }

  /** `k` of the way from where the foot left the floor to where it belongs in `ahead` s. */
  private carry(o: StrideInput, i: 0 | 1, k: number, ahead: number, h: number): void {
    const home = o.home(i, this.root);
    const { from } = this.steps[i];
    const foot = this.feet[i];
    const to = v3(mix(from.x, home.x + this.velocity.x * ahead, k), 0, mix(from.z, home.z + this.velocity.z * ahead, k));
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    const over = speed > 0.1 ? ((to.x - home.x) * this.velocity.x + (to.z - home.z) * this.velocity.z) / speed - SWING.ahead : 0;
    if (over > 0) {
      to.x -= (this.velocity.x / speed) * over;
      to.z -= (this.velocity.z / speed) * over;
    }
    // After a jump it may be anywhere in its stride: no faster than a leg can swing.
    const near = Math.min(1, ((GAIT.foot + GAIT.footPerSpeed * speed) * h) / Math.max(1e-9, apart(to, foot.at)));
    foot.at = v3(mix(foot.at.x, to.x, near), 0, mix(foot.at.z, to.z, near));
  }

  /** Finish a step, or set down a foot that a run or a jump left in the air. */
  private land(o: StrideInput, i: 0 | 1, h: number): void {
    const f = this.feet[i];
    if (f.planted) return;
    if (this.steps[i].sec === 0) this.lift(i, SHUFFLE.landSec);
    const s = this.steps[i];
    s.done = Math.min(1, s.done + h / s.sec);
    this.carry(o, i, smooth(s.done), 0.06, h);
    f.yaw = mix(f.yaw, o.yaw, ease(18, h));
    f.planted = s.done >= 1;
    f.lift = f.planted ? 0 : Math.max(f.lift * (1 - ease(12, h)), Math.sin(Math.PI * s.done) * SHUFFLE.lift);
  }
}
