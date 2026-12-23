import { describe, expect, it } from 'vitest';
import { aidsFor } from '../../src/core/aids.ts';
import type { ContactView, GameView } from '../../src/core/game.ts';
import { v3 } from '../../src/core/vec.ts';

const human = (slot: number): boolean => slot === 0;
const contact = (over: Partial<ContactView> = {}): ContactView => ({ slot: 0, inSec: 0.5, pos: v3(1, 2, 3), perfectSec: 0.06, swung: false, ...over });
const view = (over: Partial<GameView> = {}): GameView => ({
  phase: 'rally', serveWaitSlot: null, atServeBoundary: false, paused: false,
  players: [{ slot: 0, team: 0, pos: v3(0, 0, 3), swinging: 0, owner: true }, { slot: 2, team: 1, pos: v3(0, 0, -3), swinging: 0, owner: false }],
  scoreLabel: '', hudScore: { games: null, points: ['0', '0'], serving: 0 }, ball: null, resultLabel: '', winner: null, scene: null,
  contact: null, landing: null, threat: null, ...over,
});
const ring = (over: Partial<ContactView>) => aidsFor(view({ contact: contact(over) }), human).ring;

describe('timing ring', () => {
  it('sits at the contact and closes at a steady rate, meeting the inner ring at 0', () => {
    expect(ring({})!.pos).toEqual(v3(1, 2, 3));
    const [a, b, c] = [1, 0.5, 0].map((inSec) => ring({ inSec })!.scale);
    expect(c).toBe(1);
    expect(a! - b!).toBeCloseTo(b! - c!);
    expect(b!).toBeGreaterThan(c!);
    expect(ring({ inSec: -0.05 })!.scale).toBe(1);
  });
  it('shows from 1 s before to 0.1 s after', () => {
    expect(ring({ inSec: 1.01 })).toBeNull();
    expect(ring({ inSec: 0.99 })).not.toBeNull();
    expect(ring({ inSec: -0.09 })).not.toBeNull();
    expect(ring({ inSec: -0.11 })).toBeNull();
  });
  it('is far, then near within 0.15 s, then now within the perfect window', () => {
    expect([0.16, 0.14, 0.07, 0.05, 0, -0.05, -0.07].map((inSec) => ring({ inSec })!.tone)).toEqual(['far', 'near', 'near', 'now', 'now', 'now', 'near']);
    expect(ring({ inSec: 0.07, perfectSec: 0.08 })!.tone).toBe('now');
  });
  it('is gone once the swing is made, and never shows for an AI player', () => {
    expect(ring({ swung: true })).toBeNull();
    expect(ring({ slot: 2 })).toBeNull();
  });
});

describe('landing spot and smash warning', () => {
  it('shows the landing only on a side with a human', () => {
    expect(aidsFor(view({ landing: { team: 0, pos: v3(1, 0, 4) } }), human).landing).toEqual(v3(1, 0, 4));
    expect(aidsFor(view({ landing: { team: 1, pos: v3(1, 0, -4) } }), human).landing).toBeNull();
  });
  it('warns only a human on the other side', () => {
    const threat = { slot: 2, inSec: 0.3 };
    expect(aidsFor(view({ threat }), human).warn).toBe(2);
    expect(aidsFor(view({ threat }), () => false).warn).toBeNull();
    expect(aidsFor(view({ threat: { slot: 0, inSec: 0.3 } }), human).warn).toBeNull();
  });
  it('shows nothing while the match is paused', () => {
    const v = view({ paused: true, contact: contact(), landing: { team: 0, pos: v3(0, 0, 0) }, threat: { slot: 2, inSec: 0.3 } });
    expect(aidsFor(v, human)).toEqual({ ring: null, landing: null, warn: null });
  });
});
