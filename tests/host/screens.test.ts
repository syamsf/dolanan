import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/core/game.ts';
import type { ToScreen } from '../../src/core/online/messages.ts';
import { Screens } from '../../src/host/screens.ts';

function setup() {
  const sent: { to: string; m: ToScreen }[] = [];
  const dark: [string, boolean][] = [];
  const s = new Screens((to, m) => sent.push({ to, m }), (id, d) => dark.push([id, d]));
  return { s, sent, dark };
}
const got = (at: number | null, late = 120) => ({ type: 'got' as const, s: 1, at, late });

describe('the other screens', () => {
  it('are given up after 3 s, and welcome again', () => {
    const { s, dark } = setup();
    s.joined('tv', 0);
    s.got('tv', got(null), 1000);
    s.left('tv');
    expect(s.count).toBe(0);
    s.tick(3900);
    expect(dark).toEqual([]);
    s.tick(4100);
    s.tick(5000);
    expect(dark).toEqual([['tv', true]]);
    expect(s.isDark('tv')).toBe(true);
    s.joined('tv', 9000);
    expect(dark).toEqual([['tv', true], ['tv', false]]);
  });

  it('may be away for a moment without anyone noticing', () => {
    const { s, dark } = setup();
    s.joined('tv', 0);
    s.left('tv');
    s.joined('tv', 3000);
    s.tick(6000);
    expect(dark).toEqual([]);
  });

  it('count as gone when they say nothing for 3 s, until they speak again', () => {
    const { s, dark } = setup();
    s.joined('tv', 0);
    s.got('tv', got(null), 1000);
    s.tick(3900);
    expect(dark).toEqual([]);
    s.tick(4100);
    s.got('tv', got(null), 5000);
    expect(dark).toEqual([['tv', true], ['tv', false]]);
  });

  it('say how late their players see the match', () => {
    const { s } = setup();
    s.joined('tv', 0);
    expect(s.reach('tv', 40)).toMatchObject({ delay: 0.1, waits: true });
    s.got('tv', got(null, 260), 0);
    expect(s.reach('tv', 40).delay).toBe(0.26);
  });

  it('do not hold each other up', () => {
    const { s, sent } = setup();
    s.joined('good', 0);
    s.joined('bad', 0);
    for (let t = 0; t < 3000; t += 20) {
      s.frame(t, () => ({}) as never, []);
      s.got('good', got(t), t);
    }
    const n = (id: string): number => sent.filter((x) => x.to === id && x.m.type === 'moment').length;
    expect(n('good')).toBeGreaterThan(70);
    expect(n('bad')).toBeLessThan(20);
  });

  it('are not told what is only for the record or for a phone', () => {
    const { s, sent } = setup();
    s.joined('tv', 0);
    const toast: GameEvent = { type: 'toast', text: 'x' };
    s.frame(0, () => ({}) as never, [toast, { type: 'buzz', slot: 0, kind: 'pins' }]);
    expect(sent.flatMap(({ m }) => (m.type === 'events' ? m.events : []))).toEqual([toast]);
  });
});
