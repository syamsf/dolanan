import type { GameEvent } from '../../../src/core/game.ts';
import { describe, expect, it } from 'vitest';
import { timeOf } from '../../../src/core/render/person/athlete.ts';
import { createRng } from '../../../src/core/rng.ts';
import { hasIcon } from '../../../src/core/stage/cards.ts';
import { blendGasing } from '../../../src/games/gasing/blend.ts';
import { Bowl, IDLE, type Ev, type In } from '../../../src/games/gasing/bowl.ts';
import { GasingMatch, type GasingView } from '../../../src/games/gasing/match.ts';
import { createGasingScene } from '../../../src/games/gasing/render/scene.ts';
import { THROW } from '../../../src/games/gasing/render/strokes.ts';
import { ALL_CHARMS, CLIPS, G, GAPS, POINTS, SLOW, type Charm, type Kind } from '../../../src/games/gasing/rules.ts';
import { circle, flick, FPS, play, point, thumb, push, see, setup } from './play.ts';

const run = (m: GasingMatch, sec: number, each: (v: GasingView) => void = () => {}): ReturnType<GasingMatch['step']> => { const all = []; for (let i = 0; i < sec * FPS; i++) { each(see(m)); all.push(...m.step(1 / FPS)); } return all; };
/** To the winding of the first round. */
function winding(o: Parameters<typeof setup>[0] = {}): GasingMatch {
  const m = new GasingMatch(setup(o));
  while (see(m).phase !== 'play') { if (see(m).since > 0.6) for (const s of [0, 1, 2, 3]) m.input(s, push); m.step(1 / FPS); }
  return m;
}
/** Four that already spin, and only these: where each is, and how it goes. */
function bowlOf(tops: Partial<Bowl['all'][number]>[], charms: Charm[][] = [], kinds: Kind[] = ['wide', 'wide', 'wide', 'wide']): Bowl {
  const b = new Bowl(kinds, charms, [0, 0, 0, 0], createRng(3));
  b.t = 10;
  b.all.forEach((p, i) => Object.assign(p, { thrown: 5, spin: 0.9, vx: 0, vz: 0, x: 0, z: 0, ...(tops[i] ?? { out: 6, how: 'stop', x: 9, z: 9 }) }));
  return b;
}
const steps = (b: Bowl, sec: number, h: (i: number) => (In | null)[] = () => [IDLE, IDLE, IDLE, IDLE]): Ev[] => { for (let i = 0; i < sec * FPS; i++) b.step(1 / FPS, h(i)); return b.events; };

/** A match of one round: then there is a charm in it at once. With more, the first is played without. */
const one = (o: Parameters<typeof setup>[0] = {}): ReturnType<typeof setup> => setup({ length: 1, ...o });

describe('tops in a bowl', () => {
  it('stay in the bowl and slow down, a wide one last', () => {
    const last = (kind: Kind, charms: Charm[] = []): number => { const b = bowlOf([{ x: 0.3 }], [charms], [kind, kind, kind, kind]); b.all[1]!.out = null; b.all[1]!.x = -1; b.all[1]!.spin = 99; for (let i = 0; b.all[0]!.out === null; i++) b.step(1 / 30, [IDLE, IDLE, IDLE, IDLE]); return b.t; };
    expect(last('wide')).toBeGreaterThan(last('heavy'));
    expect(last('heavy', ['nail'])).toBeGreaterThan(last('heavy'));
    expect(last('heavy', ['second'])).toBeGreaterThan(last('heavy'));
  });
  it('are out through a gap, and only there; whoever hit it has the points', () => {
    const at = (a: number, by: number | null): Bowl => { const b = bowlOf([{ x: Math.cos(a) * 1.4, z: Math.sin(a) * 1.4, vx: Math.cos(a) * 5, vz: Math.sin(a) * 5, by, byAt: 9.6 }, { x: 0.2 }, { x: -0.6 }]); steps(b, 0.4); return b; };
    expect(at(GAPS[1], 1).all[0]!.how).toBe('gap');
    expect(at(GAPS[1], 1).all[1]!.pts).toBe(POINTS.gap);
    expect(at(GAPS[1] + 1, 1).all[0]!.out).toBeNull();
  });
  it('ride the rail when they lunge along it, and come off it at another one', () => {
    const b = bowlOf([{ x: 1.35, z: 0 }, { x: -0.5 }, { x: -0.6, z: 0.6 }]);
    const e = steps(b, 1.6, (i) => [{ ...IDLE, dash: i === 0 ? { x: 0.6, y: -1 } : null }, IDLE, IDLE, IDLE]).map((q) => `${q.name} ${q.slot}`);
    expect(e).toContain('ride 0');
    expect(e).toContain('fling 0');
    expect(e.indexOf('ride 0')).toBeLessThan(e.indexOf('fling 0'));
  });
  it('crack when they are hit, less with a rim of rubber, more by thorns, and burst', () => {
    const crack = (mine: Charm[], theirs: Charm[]): number => { const b = bowlOf([{ x: 0 }, { x: -0.8, vx: 4 }], [mine, theirs]); steps(b, 0.3); return b.all[0]!.crack; };
    expect(crack([], [])).toBeGreaterThan(1);
    expect(crack(['rubber'], [])).toBeLessThan(crack([], []));
    expect(crack([], ['thorns'])).toBeGreaterThan(crack([], []));
    const b = bowlOf([{ x: 0, crack: 99.9 }, { x: -0.8, vx: 4 }, { x: 1 }]);
    expect(steps(b, 0.4).find((q) => q.name === 'burst')).toMatchObject({ slot: 0, by: 1, pts: POINTS.burst });
  });
  it('are pushed less when they are heavy, or with an anchor', () => {
    const far = (kind: Kind, charms: Charm[] = []): number => { const b = bowlOf([{ x: 0 }, { x: -0.8, vx: 4 }], [charms], [kind, 'wide', 'wide', 'wide']); let most = 0; for (let i = 0; i < 30; i++) { b.step(1 / 60, [IDLE, IDLE, IDLE, IDLE]); most = Math.max(most, Math.hypot(b.all[0]!.vx, b.all[0]!.vz)); } return most; };
    expect(far('heavy')).toBeLessThan(far('light'));
    expect(far('light', ['anchor'])).toBeLessThan(far('light'));
  });
  it('have a special move each, once the fury is full', () => {
    const go = (kind: Kind): Bowl => { const b = bowlOf([{ x: 0, fury: 100 }, { x: 0.7 }, { x: -0.7, z: 0.2 }], [], [kind, 'wide', 'wide', 'wide']); steps(b, 1.2, (i) => [{ ...IDLE, power: i === 0 }, IDLE, IDLE, IDLE]); return b; };
    for (const kind of ['heavy', 'wide', 'light'] as const) { const b = go(kind); expect(b.events.filter((e) => e.name === 'special')).toMatchObject([{ slot: 0, kind }]); expect(b.all[0]!.fury).toBeLessThan(80); }
    expect(go('light').events.filter((e) => e.name === 'dash' && e.slot === 0).length).toBe(3);
  });
  it('never go where nothing can be drawn', () => {
    for (let seed = 1; seed < 6; seed++) {
      const { m } = play(setup({ controllers: {}, length: 1, seed }), { rate: 0, off: 0, sharp: 0 });
      for (const p of m.game.all) expect([p.x, p.z, p.spin, p.vx].every(Number.isFinite)).toBe(true);
    }
  });
});

describe('gasing', () => {
  it('is played to its end by four computers, the same way for the same seed', () => {
    const go = (seed: number): string => { const { m, sec } = play(setup({ controllers: {}, seed }), { rate: 0, off: 0, sharp: 0 }); return `${m.view.winners} ${m.view.resultLabel} ${sec.toFixed(1)}`; };
    for (const seed of [1, 2]) expect(go(seed)).toBe(go(seed));
  });

  it('lets everyone choose a top and then a charm, and does not wait for ever', () => {
    const m = new GasingMatch(one({ controllers: { 0: 'human', 1: 'human', 2: 'ai', 3: 'ai' } }));
    run(m, 0.7);
    m.input(0, flick(-1, 0));
    run(m, 0.05);
    m.input(0, push);
    run(m, 0.1);
    expect(see(m).tops[0]!.kind).toBe('heavy');
    expect(see(m).phase).toBe('top');
    run(m, 20);
    expect(see(m).phase).toBe('charm');
    const [mine] = see(m).offers;
    run(m, 21);
    expect(see(m).phase).toBe('play');
    expect(see(m).charms.map((c) => c.length)).toEqual([1, 1, 1, 1]);
    expect(see(m).charms[0]).toEqual([mine![1]]);
  });

  it('is wound by small circles, not by shaking, and by a key', () => {
    const wound = (each: (t: number) => Parameters<GasingMatch['input']>[1]): number => { const m = winding(); run(m, 3, (v) => m.input(0, each(v.t))); return see(m).tops[0]!.wound; };
    expect(wound((t) => circle(t, 2))).toBeGreaterThan(0.8);
    expect(wound((t) => circle(-t, 2, 0.1))).toBeGreaterThan(0.8);
    expect(wound((t) => point(Math.sin(t * 14) * 0.3, 0, 260))).toBeLessThan(0.35);
    expect(wound(() => point(0.2, 0.1))).toBe(0);
    const m = winding();
    for (let i = 0; i < 12; i++) { m.input(0, { kind: 'keys', x: 0, y: 0, pull: true }); m.input(0, push); run(m, 0.2); }
    expect(see(m).tops[0]!.wound).toBeGreaterThan(0.95);
  });

  it('is thrown with a flick down, best when the ring is closed, counted by when it was made', () => {
    const throwAt = (off: number, age = 0): number => {
      const m = winding();
      run(m, G.wind + G.beat + off + age - see(m).t + 0.001);
      m.input(0, flick(0, -1, age));
      run(m, 0.05);
      expect(see(m).tops[0]!.thrown).not.toBeNull();
      return m.game.all[0]!.well;
    };
    expect(throwAt(0)).toBeGreaterThan(0.9);
    expect(throwAt(0, 0.15)).toBeGreaterThan(0.9);
    expect(throwAt(0.2)).toBeLessThan(0.5);
    const m = winding();
    run(m, 11);
    expect(see(m).tops[0]!.thrown).not.toBeNull(); // it does not wait for ever
  });

  /** One's own top spins alone in the middle. */
  const alone = (): GasingMatch => {
    const m = winding();
    run(m, G.wind + G.beat - see(m).t);
    m.input(0, flick(0, -1));
    run(m, 3);
    for (const p of m.game.all) Object.assign(p, p.slot ? { x: 1.2 * (p.slot - 2), z: 1.2, vx: 0, vz: 0, spin: 5, crack: -1e4 } : { x: 0, z: -0.4, vx: 0, vz: 0, crack: -1e4, rest: 0 });
    return m;
  };
  it('is steered with where the phone points, from where it was when it began, and with keys', () => {
    const leans = (x: number, y: number): { x: number; z: number } => { const m = alone(); m.input(0, thumb(x, y)); run(m, 0.4); const t = see(m).tops[0]!; return { x: t.tx, z: t.tz }; };
    expect(leans(1, 0).x).toBeGreaterThan(0.8);
    expect(leans(-1, 0).x).toBeLessThan(-0.8);
    expect(leans(0, 1).z).toBeLessThan(-0.8); // up is away
    expect(Math.hypot(...Object.values(leans(0, 0)))).toBeLessThan(0.1);
    const m = alone();
    m.input(0, { kind: 'keys', x: 1, y: 1, pull: false });
    m.input(0, flick(1, 0));
    run(m, 0.4);
    expect(see(m).tops[0]!.tx).toBeGreaterThan(0.6);
    expect(see(m).tops[0]!.tz).toBeLessThan(-0.6);
    expect(m.game.all[0]!.rest).toBe(0); // an arrow does not lunge
  });
  it('lunges the way of a flick, and lets the special go with one up when the fury is full', () => {
    const m = alone();
    m.input(0, flick(1, 0));
    run(m, 0.05);
    expect(see(m).tops[0]!.vx).toBeGreaterThan(1.5);
    m.game.all[0]!.fury = 100;
    m.input(0, flick(0, 1));
    const e = run(m, 0.05);
    expect(e.some((q) => q.type === 'fx' && q.name === 'special')).toBe(true);
    expect(see(m).slow).toBe(true);
  });

  it('counts the points of all rounds, and is won by whoever has the most', () => {
    const { m, events } = play(setup({ seed: 4 }), { rate: 2, off: 0.08, sharp: 0.9 });
    const totals = m.view.totals!;
    expect(m.view.winners).toEqual([0, 1, 2, 3].filter((s) => totals.get(s) === Math.max(...totals.values())));
    expect([...totals.values()].reduce((a, b) => a + b)).toBeGreaterThanOrEqual(3 * POINTS.last);
    expect(events.filter((e) => e.type === 'round').length).toBe(3);
  });

  it('goes on with the computer in a seat that is left, gives it back, and shows nothing a friend\u2019s screen could not be sent', () => {
    const m = winding();
    m.setController(0, 'ai');
    run(m, 7);
    expect(see(m).tops[0]!.wound).toBeGreaterThan(0.1);
    expect(JSON.parse(JSON.stringify(m.view.scene))).toEqual(m.view.scene);
    m.setController(0, 'human');
    run(m, 60, () => m.input(0, push));
    expect(see(m).round).toBeGreaterThan(0);
  });

  it('is harder on each level', () => {
    const own = (['easy', 'hard'] as const).map((difficulty) => Array.from({ length: 16 }, (_, i) => play(setup({ difficulty, seed: i + 1 }), { rate: 1.6, off: 0.18, sharp: 0.65 }).m.view.totals!.get(0)!).reduce((a, b) => a + b, 0) / 16);
    expect(own[0]!).toBeGreaterThan(own[1]! * 1.4);
  }, 60_000);
});

describe('its picture', () => {
  it('has a throw as long as the match thinks, and a picture for each charm and top', () => {
    expect(timeOf(THROW)).toMatchObject({ from: CLIPS.throw.from, to: CLIPS.throw.to });
    for (const k of [...ALL_CHARMS, 'topHeavy', 'topWide', 'topLight']) expect(hasIcon(k), k).toBe(true);
  });
  it('can be drawn through a whole match', () => {
    const m = new GasingMatch(setup({ controllers: {}, length: 1 }));
    const scene = createGasingScene();
    for (let i = 0; i < 90 * 20 && m.view.winner === null; i++) {
      for (const e of m.step(1 / 20)) { scene.onEvent(e); scene.sound(e); }
      scene.update(see(m), 1 / 20);
      const c = scene.camera(see(m), 1 / 20);
      expect(Number.isFinite(c.pos.x + c.look.z)).toBe(true);
    }
    expect(scene.tops).toHaveLength(4);
  });
  it('is blended while they spin, and not from a hand into the bowl', () => {
    const m = winding({ controllers: {} });
    run(m, 7);
    const a = structuredClone(see(m));
    m.step(0.05);
    const b = structuredClone(see(m));
    expect(blendGasing(a, b, 0.5).tops[2]!.x).toBeCloseTo((a.tops[2]!.x + b.tops[2]!.x) / 2, 6);
    expect(blendGasing({ ...a, tops: a.tops.map((t) => ({ ...t, thrown: null })) }, b, 0.5).tops[2]!.x).toBe(a.tops[2]!.x);
  });
});

describe('choosing', () => {
  const fresh = (): GasingMatch => { const m = new GasingMatch(one()); run(m, 0.5); return m; };
  it('goes sideways from card to card and takes one with a swing down; a swing up is none', () => {
    const m = fresh();
    m.input(0, flick(1, 0));
    run(m, 0.05);
    expect(see(m).at[0]).toBe(2);
    m.input(0, flick(0, 1));
    run(m, 0.05);
    expect(see(m).phase).toBe('top');
    m.input(0, flick(0, -1));
    run(m, 0.3);
    expect(see(m).tops[0]!.kind).toBe('light');
    expect(see(m).phase).toBe('charm');
  });
  it('takes the card that is clicked on', () => {
    const m = fresh();
    m.input(0, { kind: 'choose', what: 'card:0' });
    run(m, 0.3);
    expect(see(m).tops[0]!.kind).toBe('heavy');
    m.input(0, { kind: 'choose', what: 'card:7' });
    run(m, 0.5);
    expect(see(m).phase).toBe('charm');
  });
  it('is said on the phone, and what comes after it too', () => {
    const m = fresh();
    const how = (): string => m.view.hows!.get(0)![0];
    expect(how()).toContain('Touch the one');
    while (see(m).phase !== 'play') { if (see(m).since > 0.5) m.input(0, push); m.step(1 / FPS); }
    expect(how()).toContain('Draw circles');
    run(m, G.wind);
    expect(how()).toContain('Press Throw');
  });
});
it('says when the special move is ready: a ring over the top, a buzz, the phone; up or down lets it go, and sideways is still a lunge', () => {
  for (const y of [1, -1]) {
    const m = winding();
    run(m, G.wind + G.beat - see(m).t);
    m.input(0, flick(0, -1));
    run(m, 1.5);
    Object.assign(m.game.all[0]!, { fury: 100, crack: -1e4, rest: 0 });
    const e = run(m, 0.05);
    expect(e.some((q) => q.type === 'buzz' && q.slot === 0 && q.kind === 'full')).toBe(true);
    expect(see(m).rings).toMatchObject([{ slot: 0, way: 'up' }]);
    expect(m.view.hows!.get(0)![0]).toContain('special is ready');
    m.input(0, flick(1, 0));
    expect(run(m, 0.05).some((q) => q.type === 'fx' && q.name === 'special')).toBe(false);
    m.input(0, flick(0, y));
    expect(run(m, 0.05).some((q) => q.type === 'fx' && q.name === 'special')).toBe(true);
  }
});

describe('the thumb and the buttons of a phone', () => {
  const press = (what: string) => ({ kind: 'choose', what }) as const;
  it('chooses with a touch, winds with a thumb that goes round, throws, steers and lunges', () => {
    const m = new GasingMatch(one({ seed: 4 }));
    const ids = (): string[] => m.view.pads!.get(0)?.buttons?.map((b) => b.id) ?? [];
    const go = (sec: number, each: (t: number) => void = () => {}): GameEvent[] => { const e: GameEvent[] = []; for (let i = 0; i < sec * FPS; i++) { each(i / FPS); e.push(...m.step(1 / FPS)); } return e; };
    expect(ids()).toEqual(['card:0', 'card:1', 'card:2']);
    m.input(0, press('card:2'));
    go(0.8);
    expect([see(m).phase, see(m).tops[0]!.kind]).toEqual(['charm', 'light']);
    m.input(0, press('card:0'));
    go(0.8);
    expect([see(m).phase, m.view.pads!.get(0)]).toEqual(['play', { drag: 'stick' }]);
    go(G.wind, (t) => m.input(0, thumb(Math.cos(t * 9), Math.sin(t * 9))));
    expect(see(m).tops[0]!.wound).toBeGreaterThan(0.9);
    expect(ids()).toEqual(['throw']);
    for (let i = 0; i < 300 && !(see(m).rings.some((r) => r.slot === 0 && r.in <= 0.01) && see(m).t > G.wind + 0.4); i++) go(1 / FPS);
    m.input(0, press('throw'));
    const e = go(0.3);
    expect(e.find((q) => q.type === 'hit' && q.slot === 0)).toMatchObject({ quality: 'perfect', label: expect.stringMatching(/^Perfect: \d+% spin$/) });
    go(1);
    expect(ids()).toEqual(['lunge', 'special']);
    m.input(0, thumb(1, 0));
    m.input(0, press('lunge'));
    const was = see(m).tops[0]!.vx;
    go(0.05);
    expect(see(m).tops[0]!.vx).toBeGreaterThan(was + 0.5);
  });
});
it('never stands nearly still when only one is left', () => {
  for (const seed of [1, 2, 3]) {
    const { events, m } = play(setup({ seed, length: 1 }), { rate: 1.6, off: 0.18, sharp: 0.5 });
    expect(events.some((e) => e.type === 'match')).toBe(true);
    expect(m.view.winner).not.toBeNull();
  }
  expect(SLOW).toBeGreaterThan(0.5);
});

describe('what it says', () => {
  it('has no charm in the first of several rounds, and one before each of the others', () => {
    const m = new GasingMatch(setup({ controllers: {}, length: 3 }));
    const phases: string[] = [];
    for (let i = 0; i < 60 * 400 && m.view.winner === null; i++) { m.step(1 / FPS); const { phase } = see(m); if (phases.at(-1) !== phase) phases.push(phase); }
    expect(phases).toEqual(['top', 'play', 'point', 'charm', 'play', 'point', 'charm', 'play', 'point', 'over']);
  });
  it('tells whoever plays alone what matters, and after a round how each top ended and by whom', () => {
    const tips = new Set<string>();
    for (const seed of [1, 2, 3]) {
      const m = new GasingMatch(setup({ seed }));
      m.input(0, { kind: 'choose', what: 'card:1' });
      for (let i = 0; i < 60 * 90 && see(m).phase !== 'point'; i++) { m.step(1 / FPS); const { tip } = see(m); if (tip) tips.add(tip); }
      const ends = see(m).tops;
      expect(ends.every((t) => t.how !== null || t.pts >= POINTS.last)).toBe(true);
      for (const t of ends) if (t.by !== null) expect(ends[t.by]!.pts).toBeGreaterThan(0);
    }
    expect([...tips]).toContain('tipGoal');
    expect(tips.size).toBeGreaterThan(1);
  });
});
