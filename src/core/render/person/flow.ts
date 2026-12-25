import { between, CHANNELS, type Channels } from './channels.ts';
import { smooth } from './clay.ts';

/** How a part of the body gets to where it is wanted: how quickly, per second, and how much it is held back; under 1 it goes a little too far and settles. */
interface Pull { quick: number; drag: number }
const HIPS: Pull = { quick: 15, drag: 1 };
const CHEST: Pull = { quick: 13.5, drag: 0.85 };
const HEAD: Pull = { quick: 14, drag: 0.85 };
const ARMS: Pull = { quick: 12, drag: 0.74 };
const HAND: Pull = { quick: 18, drag: 1 };
const FACE: Pull = { quick: 17, drag: 1 };

const PULLS = CHANNELS.map((n): Pull => {
  // The feet go with the hips, or legs would get longer and shorter in a jump.
  if (n[0] === 'h' && n !== 'hook') return HIPS;
  if (/^[RL]/.test(n)) return HIPS;
  if (n[0] === 'c' || n === 'shrug') return CHEST;
  if (/^n(yaw|bend|tilt)$/.test(n)) return HEAD;
  if (n === 'rg' || n === 'lg' || n === 'hook') return HAND;
  if (/^[rl](e?[xyz])$/.test(n)) return ARMS;
  return FACE;
});
/** Worked out in steps no longer than this, s. */
const STEP = 1 / 240;
/** How long they take to get into an act, s. */
const INTO = 0.45;

/** From pose to pose: the hips set off first, the chest and the arms come after them, go a little too far and settle. A new pose starts from where they are and how fast they move. */
export class Flow {
  now: Channels;
  private readonly speed = new Float64Array(CHANNELS.length);

  constructor(at: Channels) { this.now = { ...at }; }

  /** At rest in a pose, whatever was. */
  put(at: Channels): void {
    this.now = { ...at };
    this.speed.fill(0);
  }

  step(to: Channels, dt: number): Channels {
    const n = Math.max(1, Math.ceil(dt / STEP));
    const h = dt / n;
    const now = { ...this.now };
    CHANNELS.forEach((c, i) => {
      const { quick, drag } = PULLS[i]!;
      let [x, v] = [now[c], this.speed[i]!];
      for (let k = 0; k < n; k++) {
        v = (v + quick * quick * (to[c] - x) * h) / (1 + 2 * drag * quick * h);
        x += v * h;
      }
      now[c] = x;
      this.speed[i] = v;
    });
    return this.now = now;
  }

  /** An act, `age` s after it began: they get into it as into any pose, and then do all of it, also what is quick. */
  act(p: Channels, age: number, dt: number): Channels {
    const now = this.now;
    const out = between(this.step(p, dt), p, smooth(0, INTO, age));
    this.now = now;
    this.follow(out, dt);
    return out;
  }

  /** Something else moves them now: this only keeps up, to go on from there. */
  follow(p: Channels, dt: number): void {
    if (dt > 0) CHANNELS.forEach((c, i) => { this.speed[i] = Math.max(-MOST, Math.min(MOST, (p[c] - this.now[c]) / dt)); });
    this.now = { ...p };
  }
}
/** What was moving faster than this did not move, but was put somewhere else; m/s or rad/s. */
const MOST = 6;
