import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/core/game.ts';
import type { ToScreen } from '../../src/core/online/messages.ts';
import { Screens } from '../../src/host/screens.ts';
import { byItself } from '../../src/games/shell/moves.ts';
import { does, table, two } from '../games/shell/pair.ts';
import { see, until } from '../games/shell/play.ts';

function setup() {
  const sent: { to: string; m: ToScreen }[] = [];
  const dark: [string, boolean][] = [];
  const s = new Screens((to, m) => sent.push({ to, m }), (id, d) => dark.push([id, d]));
  return { s, sent, dark };
}
const got = (at: number | null, late = 120) => ({ type: 'got' as const, s: 1, at, late });

describe('a screen with a direct line', () => {
  const view = { phase: 'x' } as never;
  function two() {
    const [server, direct]: [ToScreen[], ToScreen[]] = [[], []];
    const s = new Screens((_, m) => server.push(m), () => {}, (_, m) => { direct.push(m); });
    s.joined('tv', 0);
    return { s, server, direct };
  }
  /** `near`: the newest moment that the screen says it has by the direct line, or that it says nothing there. */
  const run = ({ s, server }: ReturnType<typeof two>, from: number, to: number, near: ((t: number) => number | null) | null): void => {
    for (let t = from; t < to; t += 1000 / 60) {
      s.frame(t, () => view, []);
      if (Math.round(t) % 200 >= 17) continue;
      s.got('tv', got(server.findLast((m) => m.type === 'moment')?.at ?? null), t);
      if (near) s.got('tv', got(near(t)), t, true);
    }
  };
  const moments = (all: ToScreen[]): number => all.filter((m) => m.type === 'moment').length;

  it('gets the picture that way, and a third of it by the server too', () => {
    const at = two();
    const { server, direct } = at;
    run(at, 0, 3000, (t) => t);
    expect(moments(direct)).toBeGreaterThan(80);
    expect(moments(server)).toBeGreaterThan(25);
    expect(moments(server)).toBeLessThan(40);
  });
  it('gets all of it by the server as long as nothing arrives directly, also when it can be heard there', () => {
    for (const near of [null, () => null, () => 40]) {
      const at = two();
      run(at, 0, 3000, near);
      expect(moments(at.server)).toBeGreaterThan(75); // of 90; one that had something at first gets a third for half a second
    }
  });
  it('gets all of it by the server again within half a second', () => {
    const at = two();
    run(at, 0, 3000, (t) => t);
    const before = moments(at.server);
    run(at, 3000, 4000, null);
    expect(moments(at.server) - before).toBeGreaterThan(18); // 10 a second at first, then 30
  });
  it('gets every event both ways, what stands around the match by the server only, and each clock where it asked', () => {
    const { s, server, direct } = two();
    s.frame(0, () => view, [{ type: 'toast', text: 'a' }]);
    s.about(() => ({ game: 'x' }) as never);
    s.got('tv', { type: 'got', s: 7, at: null, late: 100 }, 5, true);
    const kinds = (all: ToScreen[]): string[] => all.map((m) => m.type).sort();
    expect([kinds(server), kinds(direct)]).toEqual([['about', 'events', 'moment'], ['clock', 'events', 'moment']]);
    expect(s.reach('tv', null, false).delay).toBe(0.1);
  });
  it('is not given up while it is heard there', () => {
    const { s } = two();
    for (let t = 0; t <= 9000; t += 200) { s.got('tv', got(null), t, true); s.tick(t); }
    expect(s.isDark('tv')).toBe(false);
    s.tick(12_500);
    expect(s.isDark('tv')).toBe(true);
  });
});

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
    expect(s.reach('tv', 40, false)).toMatchObject({ delay: 0.1, waits: true, stands: false });
    s.got('tv', got(null, 260), 0);
    expect(s.reach('tv', 40, true).delay).toBe(0.26);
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
    s.frame(0, () => ({}) as never, [toast, { type: 'buzz', slot: 0, kind: 'pins' }, { type: 'round' }, { type: 'act', act: {} as never }, { type: 'run', run: {} as never }]);
    expect(sent.flatMap(({ m }) => (m.type === 'events' ? m.events : []))).toEqual([toast]);
  });

  it('are not told what one of four at a table has seen, also when two of the others look at that screen, or one moves there', () => {
    const { s, sent } = setup();
    s.joined('friend', 0);
    const m = table(4, { seed: 3, round: 2, keys: [0], load: [['live', 'blank', 'blank', 'live']], things: [[['magnifier'], ['magnifier'], ['magnifier'], ['magnifier']]] });
    until(m, (v) => v.phase.name === 'turn');
    const { up } = see(m);
    does(m, up, `item:${see(m).seats.find((x) => x.slot === up)!.items[0]!.id}`);
    does(m, up, 'use');
    until(m, (v) => v.used?.kind === 'magnifier' && v.move === null, 30, () => { const { move } = see(m); if (move) m.input(up, { kind: 'reach', along: byItself(move.part, move.age) }); });
    expect(m.view.phones!.get(up)!.known).toHaveLength(1);
    for (let t = 0; t < 2000; t += 20) {
      if (t === 1000) s.joined('late', t);
      m.step(0.02);
      s.frame(t, () => m.view, []);
      for (const id of ['friend', 'late']) s.got(id, { type: 'got', s: t, at: null, late: 0 }, t);
    }
    const all = sent.filter((x) => x.m.type === 'moment').map((x) => JSON.stringify(x.m));
    expect(new Set(sent.map((x) => x.to))).toEqual(new Set(['friend', 'late']));
    for (const one of all) expect(one).not.toMatch(/"place"|"phones"|elsewhere/);
  });
  it.each([['by phone', []], ['by keyboard, at the first screen', [0, 2]]] as [string, number[]][])('are not told what one of two at a table has seen, who play %s', (_, keys) => {
    const { s, sent } = setup();
    s.joined('friend', 0);
    const m = two({ seed: 3, round: 2, keys, load: [['live', 'blank', 'blank', 'live']], things: [[['magnifier'], ['magnifier']]] });
    until(m, (v) => v.phase.name === 'turn');
    const { up } = see(m);
    does(m, up, `item:${see(m).seats.find((x) => x.slot === up)!.items[0]!.id}`);
    does(m, up, 'use');
    const knows = (): boolean => m.view.phones!.get(up)!.known !== undefined;
    for (let i = 0; i < 1200 && !(knows() && i % 60 === 0); i++) { const { move } = see(m); if (move) m.input(up, { kind: 'reach', along: byItself(move.part, move.age) }); m.step(1 / 120); }
    expect(knows()).toBe(true);
    for (let t = 0; t < 1000; t += 20) { m.step(0.02); s.frame(t, () => m.view, []); s.got('friend', { type: 'got', s: t, at: null, late: 0 }, t); }
    const all = sent.filter((x) => x.m.type === 'moment').map((x) => JSON.stringify(x.m));
    expect(all.length).toBeGreaterThan(3);
    for (const one of all) expect(one).not.toMatch(/"place"|"phones"|elsewhere/);
    expect(all.at(-1)).toContain('"friends"');
  });
});
