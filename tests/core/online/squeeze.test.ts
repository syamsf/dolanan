import { beforeAll, describe, expect, it } from 'vitest';
import { MatchSession } from '../../../src/core/session.ts';
import { squeeze, unsqueeze } from '../../../src/core/online/squeeze.ts';
import { packShort, unpack } from '../../../src/core/online/wire.ts';
import { GAMES } from '../../../src/games/index.ts';
import { loadPhysics } from '../../../src/games/bowling/lane.ts';

for (const g of GAMES) await g.code?.();

/** What fits into one packet of a data channel, with everything that goes around it. */
const PACKET = 1150;
beforeAll(loadPhysics);

describe('a moment that is made small', () => {
  it('comes out as it went in', () => {
    const text = JSON.stringify({ a: 'Ann \u2019 \u{1F3F8}', b: [1, 2, 3], c: 'x'.repeat(3000) });
    const small = squeeze(text);
    expect(small.byteLength).toBeLessThan(200);
    expect(unsqueeze(small.buffer)).toBe(text);
  });

  it('is never unpacked into more than a moment can be, nor from nonsense', () => {
    for (const n of [262_144, 3_000_000]) expect(() => unsqueeze(squeeze('x'.repeat(n)).buffer), String(n)).toThrow();
    expect(() => unsqueeze(new ArrayBuffer(70_000))).toThrow();
    expect(() => unsqueeze(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer)).toThrow();
    expect(() => unsqueeze(squeeze(JSON.stringify({ a: 'y'.repeat(500), b: 'zq' })).slice(0, 12).buffer)).toThrow();
    expect(unsqueeze(squeeze('fine').buffer), 'and it goes on').toBe('fine');
  });

  it('has shorter numbers, but its own time to the last digit', () => {
    const m = { type: 'moment', at: 123456.78912345, view: { x: 1.23456789, y: -0.00001234, n: 7, big: 123456789, s: '1.23456789', map: new Map([[1, 0.33333333]]) } };
    expect(unpack(packShort(m as never))).toEqual({ type: 'moment', at: 123456.78912345, view: { x: 1.2346, y: 0, n: 7, big: 123456789, s: '1.23456789', map: new Map([[1, 0.3333]]) } });
  });

  it('fits into one packet in every game', () => {
    for (const [g, way] of GAMES.flatMap((game) => [[game, {}], ...(game.special?.items ? [[game, { special: true }] as const] : game.special?.plus ? [[game, { items: true as const }] as const] : [])] as const)) {
      const s = new MatchSession(g, { mode: g.two || g.table ? 'singles' : 'doubles', length: g.defaultLength, controllers: {}, difficulty: 'hard', seed: 5, ...way }, {});
      let most = 0;
      for (let i = 0; i < 60 * 20; i++) {
        s.step(1 / 60);
        if (i % 60) continue;
        const { phones: _, elsewhere, ...view } = s.view;
        most = Math.max(most, squeeze(packShort({ type: 'moment', at: 123456.7 + i, view: elsewhere === undefined ? view : { ...view, scene: elsewhere } })).byteLength);
      }
      expect(most, g.id).toBeGreaterThan(100);
      expect(most, g.id).toBeLessThan(PACKET);
    }
  }, 60_000);
});
