import { describe, expect, it } from 'vitest';
import { easePose, soloFocus } from '../../src/core/follow.ts';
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

describe('soloFocus', () => {
  const focus = (contact: Partial<ContactView> | null) => soloFocus({
    players: [{ slot: 0, team: 0, pos: v3(1, 0, 12), swinging: 0, owner: true }],
    contact: contact && { slot: 0, inSec: 1, pos: v3(4, 1, 18), perfectSec: 0.06, swung: false, ...contact },
  } as GameView);
  it('is the player, or as deep as their next contact if that is further back', () => {
    expect(focus(null)).toEqual(v3(1, 0, 12));
    expect(focus({})).toEqual(v3(1, 0, 18));
    expect(focus({ pos: v3(4, 1, 9) })).toEqual(v3(1, 0, 12));
  });
  it("ignores a contact already swung at, and the opponent's", () => {
    expect(focus({ swung: true })).toEqual(v3(1, 0, 12));
    expect(focus({ slot: 2 })).toEqual(v3(1, 0, 12));
  });
});
