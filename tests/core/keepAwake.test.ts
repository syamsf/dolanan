import { describe, expect, it } from 'vitest';
import { KeepAwake } from '../../src/core/keepAwake.ts';
import { OwnLine } from '../../src/core/ownLine.ts';

/** A line, asked once a second; `take`: how long the next `n` answers take, by whether the page keeps it awake. What it did at the end of each second. */
function set() {
  const line = new OwnLine();
  const awake = new KeepAwake(line);
  let [now, i] = [0, 0];
  const take = (n: number, ms: (i: number, on: boolean) => number, wanted = true): boolean[] => Array.from({ length: n }, () => {
    const trip = ms(i++, awake.on);
    for (let t = now; t <= now + trip; t += 16) line.frame(t);
    line.answered(now, now + trip);
    now += 1000;
    return awake.tick(wanted);
  });
  return { line, awake, take };
}
const dozing = (i: number): number => (i % 4 === 0 ? 118 : 76);
const steady = (): number => 31;

describe('keeping the Wi-Fi awake', () => {
  it('is left alone where the line is steady', () => {
    expect(set().take(200, steady)).not.toContain(true);
  });
  it('begins once the line is known to wobble, and goes on when that helps', () => {
    const { take, line } = set();
    const did = take(200, (i, on) => (on ? steady() : dozing(i)));
    expect(did.indexOf(true)).toBe(19);
    expect(did.slice(19)).not.toContain(false);
    expect(line.ms).toBe(31);
  });
  it('goes on also when it only helps a good part', () => {
    const { take } = set();
    expect(take(200, (i, on) => (on ? (i % 4 === 0 ? 139 : 57) : i % 4 === 0 ? 185 : 134)).at(-1)).toBe(true);
  });
  it('is given up for good when it does not, and the line is judged anew', () => {
    const { take, line } = set();
    const did = take(200, dozing);
    expect([did.filter(Boolean).length, did.at(-1)]).toEqual([20, false]);
    expect(line.unsteady(500_000)).toBe(false);
    expect(line.unsteady(506_000), 'which the lobby then says').toBe(true);
  });
  it('is off as long as it is not wanted, and tried when it is again', () => {
    const { take } = set();
    expect(take(60, dozing, false)).not.toContain(true);
    expect(take(1, dozing)).toEqual([true]);
    expect(take(1, dozing, false)).toEqual([false]);
  });
});
