/**
 * What a phone's measurements of an arm come to. `slow` and `fast`: deg/s of the arm for the slowest and the fastest
 * ball. `still`: a wrist that turns less than this many degrees throws straight; `full`: the most curve. `crooked`:
 * how far a swing to one side turns the ball, rad for each degree, and `most`: the degrees that count. It is little, as the
 * phone's word for the direction is not good: it jumped by 25 to 100 degrees from one straight throw to the next.
 * From the first 21 real throws, by two people on 2026-12-24: 227 to 399 deg/s and a few up to 623; a meant twist was 33 to 65 degrees.
 */
export const FIT = { slow: 200, fast: 550, still: 25, full: 55, crooked: 0.00004, most: 25 } as const;

/** A swing this many degrees from the last ones is not crooked: the player, or the phone's compass, has turned. */
const TURNED = 40;
const COMPARED = 5;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const wrap = (deg: number): number => ((((deg + 180) % 360) + 360) % 360) - 180;

export function ballFrom({ dps, twist }: { dps: number; twist: number }): { power: number; curve: number } {
  const { slow, fast, still, full } = FIT;
  // Gently at both ends: a small twist too many does not spoil a straight ball, and a firm one is always the same curve.
  const k = clamp((Math.abs(twist) - still) / (full - still), 0, 1);
  return {
    power: clamp((dps - slow) / (fast - slow), 0, 1),
    curve: Math.sign(twist) * k * k * (3 - 2 * k),
  };
}

/** One player's swings: a crooked one is unlike the ones before it. */
export class Headings {
  private last: number[] = [];

  /** How far a swing in the direction `dir` turns the ball, rad, + to the right. */
  off(dir: number | undefined): number {
    if (dir === undefined) return 0;
    const first = this.last[0] ?? dir;
    const usual = this.last.reduce((sum, d) => sum + wrap(d - first), 0) / (this.last.length || 1);
    const off = wrap(dir - first - usual);
    if (Math.abs(off) > TURNED) {
      this.last = [dir];
      return 0;
    }
    this.last = [...this.last, dir].slice(-COMPARED);
    return clamp(off, -FIT.most, FIT.most) * FIT.crooked;
  }
}

/** How far into the bowler's throw, s, an arm is: `swing` from 0, ready, to 1, fully back, and towards 2, forward. */
export function armTime(swing: number): number {
  const s = clamp(swing, 0, 2);
  return s <= 1 ? s * 0.86 : 0.86 + (s - 1) * 0.24;
}
