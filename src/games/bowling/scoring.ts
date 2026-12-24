const PINS = 10;

/** One frame of a player's score sheet. `total` runs on from frame to frame; null while a bonus is still to come. */
export interface Frame { balls: number[]; total: number | null }

/** The frames of a game of `count`, from the pins each ball felled. */
export function frames(rolls: readonly number[], count: number): Frame[] {
  const out: Frame[] = [];
  let at = 0;
  let sum: number | null = 0;
  while (out.length < count && at < rolls.length) {
    const strike = rolls[at] === PINS;
    const spare = !strike && at + 1 < rolls.length && rolls[at]! + rolls[at + 1]! === PINS;
    const counted = strike || spare ? 3 : 2;
    const scored = rolls.slice(at, at + counted);
    sum = sum === null || scored.length < counted ? null : sum + scored.reduce((a, b) => a + b, 0);
    const own: number = out.length === count - 1 ? counted : strike ? 1 : 2;
    out.push({ balls: rolls.slice(at, at + own), total: sum });
    at += own;
  }
  return out;
}

/** `last`: the last frame has a third ball after a strike or a spare. */
export function frameDone({ balls }: Frame, last: boolean): boolean {
  const [a, b] = balls;
  if (a === undefined) return false;
  if (!last) return a === PINS || balls.length === 2;
  const bonus = a === PINS || (b !== undefined && a + b === PINS);
  return balls.length === (bonus ? 3 : 2);
}

/** How the balls are written: X for a strike, / for a spare, – for a miss. */
export function marks({ balls }: Frame): string[] {
  let left = PINS;
  let first = true; // the first ball at this rack
  return balls.map((n) => {
    const strike = first && n === PINS;
    const cleared = n === left;
    left = cleared ? PINS : left - n;
    first = cleared;
    return strike ? 'X' : cleared ? '/' : n === 0 ? '\u2013' : String(n);
  });
}

/** The points that are certain so far. */
export const totalOf = (rolls: readonly number[], count: number): number =>
  frames(rolls, count).reduce((sum, f) => f.total ?? sum, 0);
