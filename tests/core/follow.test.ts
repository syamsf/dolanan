import { describe, expect, it } from 'vitest';
import { easePose, focusOn, turn, widen } from '../../src/core/follow.ts';
import type { ContactView, GameView } from '../../src/core/game.ts';
import { v3 } from '../../src/core/vec.ts';

const a = { pos: v3(0, 4, 10), look: v3(0, 0, 0), fov: 40 };
const b = { pos: v3(2, 5, 12), look: v3(1, 0, -1), fov: 50 };

describe('easePose', () => {
  it('moves part of the way, and gets there', () => {
    const one = easePose(a, b, 1 / 60);
    expect(one.pos.x).toBeGreaterThan(0);
    expect(one.pos.x).toBeLessThan(1);
    let p = a;
    for (let i = 0; i < 180; i++) p = easePose(p, b, 1 / 60);
    expect(p.pos.x).toBeCloseTo(2, 2);
    expect(p.look.z).toBeCloseTo(-1, 2);
    expect(p.fov).toBeCloseTo(50, 1);
  });
  it('covers the same ground at any frame rate', () => {
    const slow = easePose(a, b, 1 / 30);
    const fast = easePose(easePose(a, b, 1 / 60), b, 1 / 60);
    expect(slow.pos.x).toBeCloseTo(fast.pos.x, 6);
  });
  it('does not move without time', () => expect(easePose(a, b, 0)).toEqual(a));
});

describe('focusOn', () => {
  const focus = (contact: Partial<ContactView> | null) => focusOn({
    players: [{ slot: 0, team: 0, pos: v3(1, 0, 12), swinging: 0, owner: true }],
    contact: contact && { slot: 0, inSec: 1, pos: v3(4, 1, 18), perfectSec: 0.06, swung: false, ...contact },
  } as GameView, 0);
  it('is the player, or as deep as their next contact if that is further back', () => {
    expect(focus(null)).toEqual(v3(1, 0, 12));
    expect(focus({})).toEqual(v3(1, 0, 18));
    expect(focus({ pos: v3(4, 1, 9) })).toEqual(v3(1, 0, 12));
  });
  it("ignores a contact already swung at, and the opponent's", () => {
    expect(focus({ swung: true })).toEqual(v3(1, 0, 12));
    expect(focus({ slot: 2 })).toEqual(v3(1, 0, 12));
  });
  it('is the middle of a pair and their next contact, as deep as the deepest', () => {
    const players = [{ slot: 0, team: 0, pos: v3(3, 0, 12) }, { slot: 1, team: 0, pos: v3(-2, 0, 4) }, { slot: 2, team: 1, pos: v3(9, 0, -20) }];
    expect(focusOn({ players, contact: null } as unknown as GameView, 0)).toEqual(v3(0.5, 0, 12));
    const contact = { slot: 0, inSec: 1, pos: v3(5, 1, 18), perfectSec: 0.06, swung: false };
    expect(focusOn({ players, contact } as unknown as GameView, 0)).toEqual(v3(1.5, 0, 18));
  });
  it('is the same for both sides of a turned court', () => {
    const at = (side: 0 | 1) => focusOn({
      players: [{ slot: side * 2, team: side, pos: turn(v3(1, 0, 12), side) }, { slot: 2 - side * 2, team: 1 - side, pos: turn(v3(4, 0, -9), side) }],
      contact: { slot: side * 2, inSec: 1, pos: turn(v3(4, 1, 18), side), perfectSec: 0.06, swung: false },
    } as unknown as GameView, side);
    expect(at(1)).toEqual(at(0));
    expect(at(0)).toEqual(v3(1, 0, 18));
  });
});

describe('widen', () => {
  const across = (fov: number, aspect: number): number => Math.tan((fov * Math.PI) / 360) * aspect;
  it('keeps the width on a narrower picture, and does nothing on a wider one', () => {
    expect(widen(56, 1, 8 / 9)).toBe(56);
    expect(widen(56, 8 / 9, 8 / 9)).toBe(56);
    expect(widen(56, 0.6, 8 / 9)).toBeGreaterThan(56);
    expect(across(widen(56, 0.6, 8 / 9), 0.6)).toBeCloseTo(across(56, 8 / 9), 6);
  });
});
