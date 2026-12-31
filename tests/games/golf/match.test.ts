import { describe, expect, it } from 'vitest';
import { gameConfigFrom, isFull } from '../../../src/core/helpers.ts';
import { Lobby } from '../../../src/core/lobby.ts';
import { blendGolf } from '../../../src/games/golf/blend.ts';
import { Course, far } from '../../../src/games/golf/course.ts';
import { advise, hit, run, solve } from '../../../src/games/golf/flight.ts';
import { pointsFor } from '../../../src/games/golf/holes.ts';
import { golf } from '../../../src/games/golf/index.ts';
import type { GolfView, Links } from '../../../src/games/golf/links.ts';
import { createGolfScene } from '../../../src/games/golf/render/scene.ts';
import { AIM, BALL, CLUB, CLUBS, HOLES, ISLAND, SEA, TARGET, TIMES, type Club } from '../../../src/games/golf/rules.ts';
import { backFor, blade, FPS, holds, holes, lets, matchOf, pins, play, push, see, slid, swing } from './play.ts';

const CALM = { x: 0, z: 0 };
const run2 = (m: Links, sec: number, each: (v: GolfView) => void = () => {}): ReturnType<Links['step']> => { const all = []; for (let i = 0; i < sec * FPS; i++) { each(see(m)); all.push(...m.step(1 / FPS)); } return all; };
const mine = (m: Links): GolfView['golfers'][number] => see(m).golfers[0]!;
/** Feeds one swing; the power it came to, or null when it was none. */
function swings(m: Links, k: number, o: Parameters<typeof swing>[1] = {}): { power: number; bend: number } | null {
  for (const b of swing(k, o)) {
    m.input(0, b);
    m.step(1 / FPS);
    const { swing: s } = (m as unknown as { ones: { swing: { go: { power: number; bend: number } } | null }[] }).ones[0]!;
    if (s) return s.go;
  }
  return null;
}
const ready = (c = pins()): Links => { const m = matchOf(c); while (!mine(m).aims) m.step(1 / FPS); run2(m, 0.5); return m; };

describe('the land', () => {
  it('has a pin on the green, a tee, and hardly any water on good grass', () => {
    for (const d of [...HOLES, ISLAND]) {
      const c = new Course(d);
      expect(c.lie(c.pin.x, c.pin.z)).toBe('green');
      expect(c.lie(0, 0)).toBe('tee');
      let [wet, all] = [0, 0];
      for (let x = c.box.x0; x < c.box.x1; x += 1.5) for (let z = c.box.z0; z < c.box.z1; z += 1.5) if (['green', 'fairway', 'bunker'].includes(c.lie(x, z))) { all++; if (c.high(x, z) < SEA) wet++; }
      expect(wet / all).toBeLessThan(0.01);
    }
  });
});

describe('the ball', () => {
  const c = new Course({ ...HOLES[0]!, hills: 0 });
  it('goes as far as each club says, more or less, and higher with a shorter one', () => {
    const high = (club: Club): number => { const s = hit(c, { x: 0, z: 0 }, club, -0.3, 1); return s.vy / Math.hypot(s.vx, s.vz); };
    expect(CLUBS.map(high)).toEqual([...CLUBS.map(high)].sort((a, b) => a - b).map((_, i, all) => [all[1]!, all[2]!, all[3]!, all[0]!][i]!));
    const s = run(c, hit(c, { x: 0, z: 0 }, 'wedge', 0.02, 1), CALM);
    expect(far(s, { x: 0, z: 0 })).toBeGreaterThan(CLUB.wedge.far * 0.8);
    expect(far(s, { x: 0, z: 0 })).toBeLessThan(CLUB.wedge.far * 1.2);
  });
  it('is carried by the wind, and bent by a crooked swing', () => {
    const x = (wind: number, bend = 0): number => { const s = hit(c, { x: 0, z: 0 }, 'iron', 0, 0.7, bend); for (let i = 0; i < 150; i++) run(c, s, { x: wind, z: 0 }, 0.02 / 1700); return run(c, hit(c, { x: 0, z: 0 }, 'iron', 0, 0.7, bend), { x: wind, z: 0 }).x; };
    expect(x(4) - x(0)).toBeGreaterThan(2);
    expect(x(0, 0.6) - x(0)).toBeGreaterThan(2);
    expect(x(0, -0.6) - x(0)).toBeLessThan(-2);
  });
  it('rolls down a slope, and drops in when it is not too fast', () => {
    const at = { x: c.pin.x, z: c.pin.z + 3 };
    const w = solve(c, at, 'putter', c.pin, CALM);
    expect(run(c, hit(c, at, 'putter', w.turn, w.power), CALM, 0.006).done).toBe('cup');
    expect(run(c, hit(c, at, 'putter', w.turn, 1), CALM, 0.006).done).not.toBe('cup');
  });
  it('is lost in the sea', () => {
    const i = new Course(ISLAND);
    expect(run(i, hit(i, { x: 0, z: 0 }, 'wedge', 0, 0.6), CALM).done).toBe('water');
  });
  it('can be played to the pin from everywhere it may lie', () => {
    for (const d of HOLES) {
      const q = new Course(d);
      for (const [x, z] of d.way) if (q.lie(x, z) !== 'water') { const to = q.pin; const club = advise(q, { x, z }, to); expect(CLUB[club].far).toBeGreaterThan(0); }
    }
  });
});

describe('a swing with the phone', () => {
  it('is as hard as it went back, with the phone to the screen or to the ground', () => {
    for (const down of [false, true]) {
      const m = ready();
      const most = mine(m).most;
      const s = swings(m, 0.5, { down })!;
      expect(s.power / most).toBeCloseTo(0.5, 1);
      expect(Math.abs(s.bend)).toBeLessThan(0.05);
    }
    expect(swings(ready(), 0.9)!.power).toBeGreaterThan(swings(ready(), 0.3)!.power * 2);
  });
  it('shows on the bar how far back it is, and can be let down again', () => {
    const m = ready();
    m.input(0, holds!);
    for (let i = 0; i < 24; i++) { m.input(0, blade(0, 5)); m.step(1 / FPS); }
    for (let i = 1; i <= 40; i++) { m.input(0, blade(backFor(0.6) * (i / 40), 100)); m.step(1 / FPS); }
    expect(mine(m).power / mine(m).most).toBeCloseTo(0.6, 1);
    expect(mine(m).p).toBeLessThan(-0.4);
    for (let i = 40; i >= 0; i--) { m.input(0, blade(backFor(0.6) * (i / 40), 80)); m.step(1 / FPS); }
    run2(m, 0.2, () => m.input(0, blade(0, 5)));
    expect(mine(m).ball).toBeNull();
    expect(mine(m).power).toBe(0);
  });
  it('bends the ball when it comes down beside the way it went back', () => {
    expect(Math.abs(swings(ready(), 0.6, { aside: 1.2 })!.bend)).toBeGreaterThan(0.1);
  });
  it('swings only while the button is held, and lets the club down when it is let go of', () => {
    const m = matchOf(pins());
    run2(m, 1, (v) => m.input(0, blade(Math.sin(v.since * 9) * 0.9, 400)));
    expect([mine(m).ball, mine(m).aims]).toEqual([null, true]);
    m.input(0, holds!);
    for (let i = 0; i <= 30; i++) { m.input(0, blade(backFor(0.6) * (i / 30), 100)); m.step(1 / FPS); }
    expect(mine(m).power).toBeGreaterThan(0.3);
    m.input(0, lets!);
    run2(m, 0.2, () => m.input(0, blade(0, 500)));
    expect([mine(m).ball, mine(m).power]).toEqual([null, 0]);
  });
  it('aims with the thumb: finely when it goes slowly, and not while it swings; the phone may be turned as one likes', () => {
    const by = (widths: number, sec: number): number => {
      const m = ready();
      m.input(0, slid(3));
      m.step(1 / FPS);
      const from = mine(m).turn;
      const n = Math.round(sec * FPS);
      for (let i = 1; i <= n; i++) { m.input(0, slid(3 + (widths * i) / n)); m.input(0, blade(0, 60, { round: 2 })); m.step(1 / FPS); }
      return mine(m).turn - from;
    };
    expect(by(0.4, 2)).toBeCloseTo(0.4 * AIM.slow, 2);
    expect(by(-0.4, 2)).toBeCloseTo(-0.4 * AIM.slow, 2);
    expect(by(0.8, 0.2)).toBeGreaterThan(0.6);
    const m = ready();
    m.input(0, slid(0));
    m.input(0, holds!);
    m.step(1 / FPS);
    const at = mine(m).turn;
    m.input(0, slid(0.9));
    run2(m, 0.2);
    expect(mine(m).turn).toBe(at);
  });
  it('takes another club with its button, and not with a push or a flick', () => {
    const m = ready();
    for (const i of [push, { kind: 'cut', x: 0, y: 1, strength: 0.5, ageSec: 0 } as const]) { m.input(0, blade(0, 5)); m.input(0, i); run2(m, 0.1); }
    expect(mine(m).club).toBe('iron');
    m.input(0, { kind: 'choose', what: 'club' });
    run2(m, 0.1);
    expect(mine(m).club).toBe('wedge');
    expect(m.view.pads!.get(0)!.buttons!.map((b) => b.id)).toEqual(['swing', 'club']);
  });
});

describe('from the keyboard', () => {
  it('is aimed with left and right, up and down change the club, and Space is held for the power', () => {
    const m = ready();
    const from = mine(m).turn;
    m.input(0, { kind: 'keys', x: 1, y: 0, pull: false });
    m.input(0, { kind: 'cut', x: 1, y: 0, strength: 0.6 });
    run2(m, 0.5);
    expect(mine(m).turn).toBeGreaterThan(from + 0.05);
    m.input(0, { kind: 'keys', x: 0, y: 1, pull: false });
    m.input(0, { kind: 'cut', x: 0, y: 1, strength: 0.6 });
    run2(m, 0.1);
    expect(mine(m).club).toBe('wood');
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: true });
    m.input(0, { kind: 'stab', strength: 0.6 });
    run2(m, 0.75);
    expect(mine(m).club).toBe('wood');
    expect(mine(m).power / mine(m).most).toBeCloseTo(0.5, 1);
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: false });
    run2(m, 0.5);
    expect(mine(m).ball).not.toBeNull();
  });
});

describe('nearest the pin', () => {
  it('is played to its end by four computers, the same way for the same seed', () => {
    const go = (seed: number): string => { const { m, sec } = play(pins({ controllers: {}, seed }), { off: 0, wind: 0 }); return `${m.view.winners} ${m.view.resultLabel} ${sec.toFixed(1)}`; };
    for (const seed of [1, 2]) expect(go(seed)).toBe(go(seed));
  });
  it('gives a ball its points by the rings, most in the hole, and none in the sea', () => {
    const m = matchOf(pins());
    const worth = (d: number, done = 'still'): number => (m as unknown as { worth(o: object): number }).worth({ shot: { x: ISLAND.pin[0] + d, z: ISLAND.pin[1], done } });
    expect([worth(0, 'cup'), worth(1), worth(3), worth(7), worth(9), worth(0, 'water')]).toEqual([TARGET.hole, 5, 3, 1, 0, 0]);
  });
  it('does not wait for whoever does nothing', () => {
    const m = matchOf(pins({ length: 1 }));
    run2(m, TIMES.ball + 14);
    expect(m.view.winner).toBe(0);
  });
});

describe('three holes', () => {
  it('are played to their end, the same way for the same seed, by two or by four', () => {
    const go = (o: Parameters<typeof holes>[0]): string => { const { m, sec } = play(holes({ controllers: {}, ...o }), { off: 0, wind: 0 }); return `${m.view.winners} ${m.view.resultLabel} ${sec.toFixed(1)}`; };
    for (const o of [{ seed: 1 }, { seed: 2, mode: 'doubles' as const }, { seed: 3, mode: 'doubles' as const, slots: [0, 1, 3] }]) expect(go(o)).toBe(go(o));
  });
  it('begin on the tee one after another, and then whoever is furthest from the pin goes', () => {
    const m = matchOf(holes({ controllers: {}, seed: 4 }));
    const turns: { who: number; left: number[]; strokes: number[] }[] = [];
    let last = '';
    run2(m, 60, (v) => { const key = `${v.course} ${v.golfers.map((o) => o.strokes)}`; if (v.phase === 'aim' && key !== last && v.course === 0) { last = key; turns.push({ who: v.who!, left: v.golfers.map((o) => (o.in ? -1 : o.left)), strokes: v.golfers.map((o) => o.strokes) }); } });
    expect(turns.slice(0, 2).map((t) => t.who)).toEqual([0, 2]);
    for (const t of turns.slice(2)) expect(t.left[t.who ? 1 : 0]).toBe(Math.max(...t.left));
  });
  it('count points by strokes against par, more for fewer', () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => pointsFor(n, 3))).toEqual([6, 3, 2, 1, 0, 0]);
    expect(pointsFor(2, 4)).toBe(4);
  });
  it('cost a stroke in the water, and go on from land', () => {
    const m = matchOf(holes({ seed: 1 }));
    while (!mine(m).aims) m.step(1 / FPS);
    const o = (m as unknown as { ones: { turn: number }[] }).ones[0]!;
    run2(m, 0.4);
    o.turn = Math.PI / 2;
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: true });
    run2(m, 1);
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: false });
    const e = run2(m, 8);
    expect(e.some((q) => q.type === 'toast' && ['Into the water', 'Lost'].includes(q.text))).toBe(true);
    expect(mine(m).strokes).toBe(2);
    expect(new Course(HOLES[0]!).lie(mine(m).at.x, mine(m).at.z)).not.toBe('water');
  });
});

describe('golf', () => {
  it('goes on with the computer in a seat that is left, gives it back, and shows nothing a friend\u2019s screen could not be sent', () => {
    for (const c of [pins(), holes()]) {
      const m = matchOf(c);
      while (!mine(m).aims) m.step(1 / FPS);
      m.setController(0, 'ai');
      run2(m, 8);
      expect(mine(m).strokes).toBeGreaterThan(0);
      expect(JSON.parse(JSON.stringify(m.view.scene))).toEqual(m.view.scene);
      m.setController(0, 'human');
      for (let i = 0; i < 60 * FPS && !mine(m).aims; i++) m.step(1 / FPS);
      expect(mine(m).aims).toBe(true);
    }
  });
  it('has four on the tee at nearest the pin, and only who is there on the three holes', () => {
    const l = new Lobby();
    l.gameId = 'golf';
    l.length = 5;
    l.join('a', 'Ann');
    expect(gameConfigFrom(l, 1, 0, golf.special, golf.full)).toMatchObject({ mode: 'doubles', controllers: { 0: 'human', 1: 'ai', 2: 'ai', 3: 'ai' } });
    l.special = true;
    expect(gameConfigFrom(l, 1, 0, golf.special, golf.full)).toMatchObject({ mode: 'singles', special: true, length: 3, controllers: { 0: 'human', 2: 'ai' } });
    expect([isFull(true, true), isFull('usual', true), isFull('usual', false), isFull(undefined, false)]).toEqual([true, false, true, false]);
  });
});

describe('its picture', () => {
  it('has both hands on the club and its head at the ball, whichever it is', () => {
    const m = matchOf(holes({ controllers: {} }));
    while (see(m).phase !== 'aim') m.step(1 / FPS);
    const scene = createGolfScene();
    for (const club of CLUBS) {
      const v = structuredClone(see(m));
      Object.assign(v.golfers[0]!, { club, p: 0 });
      for (let i = 0; i < 30; i++) scene.update(v, 1 / FPS);
      const { golfer, ball } = scene.ones.get(0)!;
      const head = golfer.group.children[CLUBS.indexOf(club)]!.children.at(-1)!;
      expect(head.getWorldPosition(ball.position.clone()).distanceTo(ball.position), club).toBeLessThan(0.16);
      const [R, L] = [golfer.who.hand('R'), golfer.who.hand('L')];
      expect(R.distanceTo(L), club).toBeLessThan(0.2);
    }
  });
  it('can be drawn through whole matches', () => {
    for (const c of [pins({ controllers: {}, length: 1 }), holes({ controllers: {} })]) {
      const m = matchOf(c);
      const scene = createGolfScene();
      for (let i = 0; i < 40 * 20 && m.view.winner === null; i++) {
        for (const e of m.step(1 / 20)) { scene.onEvent(e); scene.sound(e); }
        scene.update(see(m), 1 / 20);
        const p = scene.camera(see(m), 1 / 20);
        expect(Number.isFinite(p.pos.x + p.pos.y + p.look.z)).toBe(true);
      }
    }
  });
  it('is blended while a ball flies; and whoever aims here sees their club as it is now', () => {
    const m = matchOf(pins({ controllers: {} }));
    while (!see(m).golfers.some((o) => o.ball && !o.ball.done && o.ball.t > 0.5)) m.step(1 / FPS);
    const a = structuredClone(see(m));
    m.step(0.05);
    const b = structuredClone(see(m));
    const i = a.golfers.findIndex((o) => o.ball && !o.ball.done);
    expect(blendGolf(a, b, 0.5, b).golfers[i]!.ball!.z).toBeCloseTo((a.golfers[i]!.ball!.z + b.golfers[i]!.ball!.z) / 2, 6);
    const q = matchOf(pins());
    const now = structuredClone(see(q));
    const newest = structuredClone(now);
    newest.golfers[0]!.turn = 0.7;
    expect(blendGolf(now, now, 0.5, newest, [0]).golfers[0]!.turn).toBe(0.7);
    expect(blendGolf(now, now, 0.5, newest, [2]).golfers[0]!.turn).toBe(now.golfers[0]!.turn);
  });
  it('knows how big a ball is', () => expect(BALL).toBeLessThan(0.05));
});
