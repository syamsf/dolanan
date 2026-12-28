import { describe, expect, it } from 'vitest';
import type { Desk } from '../../../src/core/audio.ts';
import type { GameEvent, SoundCue } from '../../../src/core/game.ts';
import { TIMES } from '../../../src/games/shell/match.ts';
import { clack, soundOf, Undertone } from '../../../src/games/shell/sound.ts';
import { COUNTS, ITEMS, type ItemKind } from '../../../src/games/shell/rules.ts';
import { choose, make, night, phase, player, run, see, turnOf, until, whole } from './play.ts';
import { does, two } from './pair.ts';

interface Heard { noises: number[][]; tones: number[][]; hums: number[] }
function listen(cues: readonly (SoundCue | null)[]): Heard {
  const h: Heard = { noises: [], tones: [], hums: [] };
  const desk: Desk = { noise: (...a) => void h.noises.push(a.map(Number)), tone: (...a) => void h.tones.push(a.slice(0, 5).map(Number)), hum: (x) => void h.hums.push(x) };
  for (const c of cues) if (c && typeof c === 'object' && 'own' in c) c.own(desk);
  return h;
}
const fx = (name: string, data: object): GameEvent => ({ type: 'fx', name, data });

describe('at a table of three and four', () => {
  it('a bell rings each time, and twice more when it is done; and who goes out is heard', () => {
    const rings = (e: GameEvent): number => listen([soundOf(e)]).tones.filter(([from]) => from === 1480).length;
    expect(rings(fx('stroke', { by: 0, job: 'bell', k: 0.25, speed: 3 }))).toBe(1);
    expect(rings(fx('use', { by: 0, kind: 'bell' }))).toBe(2);
    expect(listen([soundOf(fx('out', { slot: 1 }))]).tones.length).toBeGreaterThan(0);
  });
});

describe('what happens', () => {
  it('is heard, all of it', () => {
    const all: GameEvent[] = [];
    for (let seed = 1; seed < 7; seed++) all.push(...run(whole({ a: 'ai', seed, special: true }), 240, 60).filter((e) => e.type === 'fx'));
    all.push(...run(make({ a: 'ai', seed: 2 }), 90, 60).filter((e) => e.type === 'fx'), fx('blown', { by: 0 }), fx('wasted', { by: 0 }));
    const names = new Set(all.map((e) => (e.type === 'fx' ? e.name : '')));
    expect([...names].sort()).toEqual(['blown', 'dark', 'deal', 'heart', 'in', 'lamp', 'light', 'open', 'pick', 'sawn', 'shot', 'shut', 'skip', 'snap', 'step', 'stroke', 'take', 'total', 'turned', 'use', 'wasted', 'won']);
    for (const e of [...all, fx('back', { by: 0 })]) {
      const h = listen([soundOf(e)]);
      expect(h.noises.length + h.tones.length, JSON.stringify(e)).toBeGreaterThan(0);
      for (const x of [...h.noises, ...h.tones].flat()) expect(Number.isFinite(x), JSON.stringify(e)).toBe(true);
      // A sound that ends at 0 Hz or lasts no time is an error in a browser.
      for (const [from, to, sec] of h.tones) expect(Math.min(from!, to!, sec!)).toBeGreaterThan(0);
    }
    expect(soundOf({ type: 'buzz', slot: 0, kind: 'tick' })).toBeNull();
    expect(soundOf(fx('something new', {}))).toBeNull();
  });

  it('the stall, the mask and the clock are heard too', () => {
    const heard = (name: string, data: object): Heard => listen([soundOf(fx(name, data))]);
    const all: [string, object][] = [
      ['stall', { open: true }], ['stall', { open: false }], ['look', { what: 'good:1' }], ['refuse', { id: 1 }], ['bought', { id: 1, kind: 'charm', what: 'gong', price: 300 }], ['bought', { id: 1, kind: 'charm', what: 'gong', price: 0 }],
      ['fresh', { price: 50 }], ['sold', { what: 'gong', price: 150 }], ['moved', { what: 'gong' }], ['mask', { ids: ['fog'] }], ['steal', { id: 1, kind: 'saw', kept: true }], ['clock', { left: 5 }], ['clock', { left: 1 }], ['saved', { slot: 0 }],
    ];
    for (const [name, data] of all) {
      const h = heard(name, data);
      expect(h.noises.length + h.tones.length, name).toBeGreaterThan(0);
      for (const x of [...h.noises, ...h.tones].flat()) expect(Number.isFinite(x), name).toBe(true);
      for (const [from, to, sec] of h.tones) expect(Math.min(from!, to!, sec!), name).toBeGreaterThan(0);
    }
    const coins = (price: number): number => heard('bought', { price }).tones.length;
    expect(coins(1200), 'more coins for more points, and none for a gift').toBeGreaterThan(coins(100));
    expect(coins(100)).toBeGreaterThan(coins(0));
    expect(heard('clock', { left: 1 }).tones[0]![0], 'it gets more urgent').toBeGreaterThan(heard('clock', { left: 5 }).tones[0]![0]!);
  });

  it('so is all that the things of a run do', () => {
    const all: GameEvent[] = [];
    for (let seed = 1; seed < 9; seed++) {
      const some = (n: number): ItemKind[] => [0, 1, 2, 3, 4, 5].map((i) => ITEMS[(seed * 5 + n + i * 4) % ITEMS.length]!);
      const m = night({ seed, lamps: 4, things: [[some(0), some(1)], [some(2), some(3)], [some(4), some(5)]] });
      const act = player(m, 0.4, 60);
      let heard: GameEvent[] = [];
      for (let i = 0; i < 60 * 90; i++) {
        act(heard);
        all.push(...(heard = m.step(1 / 60)).filter((e) => e.type === 'fx'));
      }
    }
    const names = new Set(all.map((e) => (e.type === 'fx' ? e.name : '')));
    for (const n of ['doll', 'chalk']) expect([...names]).toContain(n);
    const made: GameEvent[] = [
      ...ITEMS.flatMap((kind) => [fx('use', { by: 0, kind, lamps: 1, n: 3 }), fx('stroke', { by: 0, job: kind, k: 0.5, speed: 5 })]),
      fx('burst', { by: 0, id: 1, kind: 'saw', slot: 2 }), fx('mirror', { slot: 2, at: 0 }), fx('flash', { slot: 2, at: 0 }), fx('chalk', { by: 0, right: false }), fx('chalk', { by: 0, right: true }),
      ...(['gold', 'salt', 'honey', 'echo'] as const).flatMap((sort) => [false, true].map((echoed) => fx('shot', { by: 0, at: 2, kind: COUNTS[sort], sort, echoed, heavy: sort === 'gold' }))),
      fx('salted', { from: 2, to: 0, ids: [] }), fx('salted', { from: 2, to: 0, ids: [3] }), fx('honeyed', { slot: 0, lit: 1 }), fx('echo', { on: true }), fx('leech', { slot: 0, lit: 2 }), fx('well', { n: 4 }),
      ...[true, false].flatMap((taken) => [fx('dare', { which: 'self', taken }), fx('bargain', { id: 'sumur', taken })]), fx('dared', { which: 'bare' }), fx('tale', { moment: 'start' }), fx('line', { n: 0 }), fx('piece', { n: 2 }), fx('freed', { id: 'fog' }), fx('dawn', {}), fx('seat', {}), fx('offers', { id: 'sumur' }), fx('backed', { id: 1, kind: 'saw', kept: true }),
    ];
    const seen = new Set<string>();
    for (const e of [...all, ...made]) {
      const key = e.type === 'fx' ? `${e.name} ${JSON.stringify(e.data)}` : '';
      if (seen.has(key)) continue;
      seen.add(key);
      const h = listen([soundOf(e)]);
      expect(h.noises.length + h.tones.length, key).toBeGreaterThan(0);
      for (const x of [...h.noises, ...h.tones].flat()) expect(Number.isFinite(x), key).toBe(true);
      for (const [from, to, sec] of h.tones) expect(Math.min(from!, to!, sec!), key).toBeGreaterThan(0);
    }
  });

  it('a count climbs, step by step, and ends the highest', () => {
    const first = (e: GameEvent): number => listen([soundOf(e)]).tones[0]![0]!;
    const steps = [1, 2, 3, 4, 5, 6].map((n) => first(fx('step', { n, charm: 'kendang' })));
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeGreaterThan(steps[i - 1]!);
    for (const n of [0, 1, 3, 6]) expect(first(fx('total', { total: 300, size: 0.5, n }))).toBeGreaterThan(n ? steps[n - 1]! : 0);
  });

  it('a live shell is far louder than a blank, and a sawn barrel louder still', () => {
    const loud = (kind: string, heavy = false): number => Math.max(...listen([soundOf(fx('shot', { by: 0, at: 2, kind, heavy }))]).noises.map((n) => n[2]!));
    expect(loud('live')).toBeGreaterThan(2 * loud('blank'));
    expect(loud('live', true)).toBeGreaterThan(loud('live'));
  });

  it('a thing sounds like itself, and only what has no sound of its own just ticks', () => {
    const used = (kind: string): Heard => listen([soundOf(fx('use', { by: 0, kind, lamps: 1 }))]);
    expect(used('coin')).toMatchObject({ noises: [], tones: [{}, {}] });
    expect(used('tea').noises).toEqual([]);
    expect(used('saw').noises).toHaveLength(1);
  });

  it('whoever wins has the tune, only not Dalang', () => {
    const notes = (o: object): number => listen([soundOf(fx('won', { slot: 0, last: false, ...o }))]).tones.length;
    expect(notes({ by: 0, dalang: false })).toBeGreaterThan(notes({ by: 1, dalang: true }));
    expect(notes({ by: 1, dalang: false })).toBe(notes({ by: 0, dalang: false }));
    for (const [m, dalang] of [[two({ lamps: 1, load: [['live', 'live', 'blank']] }), false], [whole({ lamps: 1, load: [['live', 'live', 'blank']] }), true]] as const) {
      until(m, (v) => v.phase.name === 'turn' && !v.move);
      const { up } = see(m);
      does(m, up, `at:${up}`);
      expect(until(m, phase('won')).flatMap((e) => (e.type === 'fx' && e.name === 'won' ? [e.data] : []))).toMatchObject([{ by: up === 0 ? 1 : 0, dalang }]);
    }
  });

  it('sawing climbs', () => {
    const at = (k: number): number => listen([soundOf(fx('stroke', { by: 0, job: 'saw', k, speed: 5 }))]).noises[0]![1]!;
    expect(at(0.9)).toBeGreaterThan(at(0.1) * 1.5);
  });

  it('a harder clack is louder, up to a point', () => {
    const loud = (hard: number): number => listen([clack(hard)]).tones[0]![3]!;
    expect(loud(2)).toBeGreaterThan(loud(1));
    expect(loud(90)).toBeLessThan(0.2);
  });
});

describe('under it all', () => {
  /** From now until `of`: every sound with the phase it came in. */
  function follow(m: ReturnType<typeof make>, sec: number, u = new Undertone()): { name: string; t: number; h: Heard }[] {
    const all: { name: string; t: number; h: Heard }[] = [];
    for (let i = 0; i < sec * 60; i++) {
      m.step(1 / 60);
      const v = see(m);
      all.push({ name: v.phase.name, t: v.phase.t, h: listen(u.hear(v, 1 / 60)) });
    }
    return all;
  }

  it('the hum stops shortly before the shot, and comes back after it', () => {
    const m = make({ load: [['blank', 'live', 'live']] });
    until(m, turnOf(0));
    const u = new Undertone();
    follow(m, 0.5, u);
    choose(m, 'at:0');
    const hums = follow(m, 5, u).flatMap((x) => x.h.hums.map((level) => ({ ...x, level })));
    expect(hums.map((x) => x.level)).toEqual([0, 1]);
    expect(hums[0]!.name).toBe('aim');
    expect(hums[0]!.t).toBeCloseTo(TIMES.aim - 0.4, 1);
    expect(['count', 'pump']).toContain(hums[1]!.name);
  });

  it('is silent while the match is paused', () => {
    const m = make();
    const u = new Undertone();
    follow(m, 1, u);
    expect(listen(u.hear(see(m), 0)).hums).toEqual([0]);
    for (let i = 0; i < 300; i++) expect(u.hear(see(m), 0)).toEqual([]);
    m.step(1 / 60);
    expect(listen(u.hear(see(m), 1 / 60)).hums).toEqual([1]);
  });

  it('each shell is heard as it falls into the glass', () => {
    const m = whole({ round: 2, load: [['live', 'blank', 'live', 'blank', 'blank']], things: [[['shaker'], []]] });
    until(m, turnOf(0));
    const u = new Undertone();
    follow(m, 0.2, u);
    choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
    choose(m, 'use');
    const all = follow(m, 2.3, u).filter((x) => x.h.tones.length === 1 && x.h.noises.length === 1);
    expect(all).toHaveLength(5);
  });

  it('a gamelan beats, quicker with each lamp that is out', () => {
    const beats = (lost: number): number => {
      const v = see(make());
      const seats = v.seats.map((s, i) => ({ ...s, lamps: s.max - (i ? Math.ceil(lost / 2) : Math.floor(lost / 2)) }));
      const u = new Undertone();
      let n = 0;
      for (let i = 0; i < 60 * 60; i++) n += listen(u.hear({ ...v, seats, phase: { name: 'turn', t: 1 + i / 60, sec: 0 } }, 1 / 60)).tones.length > 0 ? 1 : 0;
      return n;
    };
    const all = [0, 1, 2, 3, 4, 5, 6].map(beats);
    expect(all[0]).toBeGreaterThan(15);
    for (let i = 1; i < all.length; i++) expect(all[i]).toBeGreaterThan(all[i - 1]!);
    expect(all[6]).toBeLessThan(90);
  });

  it('the cup rattles while it is shaken', () => {
    const m = make();
    until(m, phase('gather'));
    const heard = follow(m, 4);
    expect(heard.filter((x) => x.name === 'shake' && x.h.noises.length > 0).length).toBeGreaterThan(7);
  });

  it('starts anew after a cut', () => {
    const [m, u] = [make(), new Undertone()];
    follow(m, 1, u);
    u.reset();
    expect(listen(u.hear(see(m), 1 / 60)).hums).toEqual([1]);
  });
});
