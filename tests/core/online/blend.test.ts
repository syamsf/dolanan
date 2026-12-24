import { describe, expect, it } from 'vitest';
import type { GameView } from '../../../src/core/game.ts';
import { blendViews } from '../../../src/core/online/blend.ts';
import { pack, unpack } from '../../../src/core/online/wire.ts';

const view = (o: Partial<GameView> = {}, x = 0): GameView => ({
  phase: 'rally', serveWaitSlot: null, atServeBoundary: false, paused: false,
  players: [{ slot: 0, team: 0, pos: { x, y: 0, z: 9 }, swinging: 0, owner: true, stumble: 0 }],
  scoreLabel: '', hudScore: { games: null, points: ['3', '4'], serving: 0 }, resultLabel: '', winner: null,
  ball: { x, y: 1, z: 0 }, contact: null, landing: null, threat: null, scene: null, ...o,
});

describe('packing', () => {
  it('keeps Maps, also inside other things', () => {
    const v = { a: new Map([[2, [1, 2]], [0, []]]), b: [{ c: new Map() }], d: null };
    expect(unpack(pack(v))).toEqual(v);
  });
  it('gives nothing for what it cannot read', () => expect(unpack('{"a":')).toBeNull());
});

describe('blending two moments', () => {
  it('is half way when half the time has gone', () => {
    const contact = (inSec: number) => ({ slot: 0, inSec, pos: { x: 1, y: 1, z: 8 }, perfectSec: 0.06, swung: false });
    const v = blendViews(view({ contact: contact(0.2) }), view({ contact: contact(0.1) }, 1), 0.5);
    expect(v.players[0]!.pos.x).toBe(0.5);
    expect(v.ball!.x).toBe(0.5);
    expect(v.contact!.inSec).toBeCloseTo(0.15);
  });

  it('is the first one at 0', () => {
    const a = view();
    expect(blendViews(a, view({}, 1), 0)).toEqual(a);
  });

  it('lets nobody slide when a new point begins', () => {
    const a = view({ phase: 'pointOver' });
    const v = blendViews(a, view({ phase: 'serveWait', atServeBoundary: true, serveWaitSlot: 0 }, 5), 0.9);
    expect(v.players).toEqual(a.players);
    expect(v.ball).toEqual(a.ball);
  });

  it('runs a swing up and a stumble down, and never back', () => {
    const p = (swinging: number, stumble: number): GameView => view({ players: [{ ...view().players[0]!, swinging, stumble }] });
    const at = (a: GameView, b: GameView) => blendViews(a, b, 0.5).players[0]!;
    expect(at(p(0.2, 1), p(0.4, 0.8))).toMatchObject({ swinging: 0.30000000000000004, stumble: 0.9 });
    expect(at(p(0.9, 0), p(0, 1))).toMatchObject({ swinging: 0.9, stumble: 0 });
  });

  it('does not run a ring from one ball on to the next', () => {
    const c = (inSec: number, x: number) => ({ slot: 0, inSec, pos: { x, y: 1, z: 8 }, perfectSec: 0.06, swung: false });
    expect(blendViews(view({ contact: c(0, 1) }), view({ contact: c(1, 2) }), 0.5).contact!.inSec).toBe(0);
  });
});
