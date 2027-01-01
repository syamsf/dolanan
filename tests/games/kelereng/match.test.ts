import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { pack, unpack } from '../../../src/core/online/wire.ts';
import { blendKelereng } from '../../../src/games/kelereng/blend.ts';
import { aimed, KelerengMatch, round } from '../../../src/games/kelereng/match.ts';
import { laysFor, near, reach, strength } from '../../../src/games/kelereng/row.ts';
import { HAND, K, STRAIGHT, TAIL, TIMES, WAIT } from '../../../src/games/kelereng/rules.ts';
import { draw, loose, play, pullFor, run, see, setup, turnOf, until, yawFor } from './play.ts';

const fx = (all: readonly GameEvent[]): string[] => all.flatMap((e) => (e.type === 'fx' ? [e.name] : []));
const moves = (all: readonly GameEvent[]) => all.flatMap((e) => (e.type === 'moved' ? [e.move] : []));
const at = (o: Parameters<typeof setup>[0] = {}, throws: boolean | null = null): KelerengMatch => { const m = new KelerengMatch(setup(o)); turnOf(m, 0, throws); return m; };
const place = (k: number): number => strength(K.line - K.ahead - (K.head - k * K.gap));

describe('suit', () => {
  it('is picked by touch, by a click, or with the arrows, and nobody sees what another one picked', () => {
    const m = new KelerengMatch(setup({ controllers: { 0: 'human', 1: 'human', 2: 'human', 3: 'ai' } }));
    run(m, 0.6);
    m.input(0, { kind: 'choose', what: 'card:2' });
    m.input(2, { kind: 'cut', x: 1, y: 0, strength: 0.9 }); // a phone that is shaken picks nothing
    m.input(1, { kind: 'keys', x: -1, y: 0, pull: false });
    m.input(1, { kind: 'cut', x: -1, y: 0, strength: 0.6 });
    run(m, 0.1);
    expect(see(m)).toMatchObject({ phase: 'suit', picked: [true, true, false, true], signs: null });
    expect(m.view.pads!.has(0)).toBe(false);
    expect(m.view.pads!.get(2)!.buttons).toHaveLength(3);
    m.input(2, { kind: 'keys', x: 0, y: 0, pull: true });
    m.input(2, { kind: 'stab', strength: 0.6 });
    run(m, 0.1);
    expect(see(m).phase).toBe('show');
    expect(see(m).signs!.slice(0, 3)).toEqual([2, 0, 1]);
  });
  it('cannot be changed, and is picked by itself for whoever does not', () => {
    const m = new KelerengMatch(setup());
    m.input(0, { kind: 'choose', what: 'card:2' });
    m.input(0, { kind: 'choose', what: 'card:0' });
    until(m, (v) => v.phase === 'show', 2);
    expect(see(m).signs![0]).toBe(2);
    const idle = new KelerengMatch(setup());
    until(idle, (v) => v.phase === 'show', TIMES.suit + 0.5);
  });
  it('says who throws first, and that one does', () => {
    const m = new KelerengMatch(setup());
    m.input(0, { kind: 'choose', what: 'card:0' });
    const e = until(m, (v) => v.phase === 'aim');
    expect(fx(e).filter((n) => ['beat', 'signs', 'order'].includes(n))).toEqual(['beat', 'beat', 'signs', 'order']);
    expect(see(m).turn).toBe(see(m).order[0]);
  });
});

describe('with a phone', () => {
  it('has the string of a bow in one\u2019s turn, and only then', () => {
    const m = at();
    expect([m.view.pulls, m.view.serveWaitSlot]).toEqual([0, 0]);
    m.input(0, draw(0.5));
    m.input(0, loose(0.5));
    run(m, 0.1);
    expect(m.view.pulls).toBeUndefined();
    until(m, (v) => v.phase === 'aim' && v.turn !== 0);
    expect(m.view.pulls).toBeUndefined();
    expect(m.view.hows!.get(0)![0]).toBe('Wait for your turn.');
  });
  it('aims from where the phone was as the pull began, and throws as far as the string is back', () => {
    const m = at({}, true);
    const was = see(m).aim;
    m.input(0, draw(0.3, 40)); // turned far already: that is where it counts from
    expect(see(m).aim).toBe(was);
    m.input(0, draw(pullFor(place(6)), 40 + yawFor(-was)));
    expect(see(m).aim).toBeCloseTo(0, 6);
    expect(reach(see(m).power!)).toBeCloseTo(K.line - K.ahead - (K.head - 6 * K.gap), 5);
    m.input(0, loose(pullFor(place(6)), 40 + yawFor(-was)));
    const e = until(m, (v) => v.phase === 'aim');
    expect(moves(e).find((x) => x.slot === 0)).toMatchObject({ what: 'throw', came: 'row', age: 0.03, more: { place: 6, pts: 6, shake: 0.3 } });
    expect(see(m).points[0]).toBe(6);
  });
  it('swings to and fro while a throw is held back, and the news of letting go counts for when it was', () => {
    const m = at({}, true);
    const seen: number[] = [];
    m.input(0, draw(0.5, 0));
    for (let i = 0; i < 150; i++) { m.input(0, draw(0.5, 0)); m.step(1 / 60); seen.push(reach(see(m).power!)); }
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.5);
    expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(1.1);
    const then = see(m).power!;
    run(m, 0.1, () => m.input(0, draw(0.5, 0)));
    expect(Math.abs(see(m).power! - then)).toBeGreaterThan(0.01);
    m.input(0, { kind: 'loose', pull: 0.5, yaw: 0, pitch: 0, phone: { hold: 'upright', shake: 0, jerk: 0, sec: 2, ageSec: 0.1 } });
    const e = until(m, (v) => v.phase === 'aim' && v.turn !== 0);
    expect(moves(e).find((x) => x.slot === 0 && x.what === 'throw')!.strength).toBeCloseTo(then, 2);
  });
  it('shows less of the way in the last round', () => {
    const m = at({}, true);
    expect(see(m).shown).toBe(1);
    m.game.round = 3;
    expect(see(m).shown).toBeLessThan(0.8);
    const easy = at({ difficulty: 'easy' }, true);
    easy.game.round = 3;
    expect(see(easy).shown).toBe(1);
  });
  it('puts the marble back when the string is let down, and goes on from that aim', () => {
    const m = at();
    m.input(0, draw(0.3, 0));
    m.input(0, draw(0.3, 10));
    const aim = see(m).aim;
    m.input(0, loose(HAND.least / 2, 10));
    run(m, 0.2);
    expect(see(m)).toMatchObject({ phase: 'aim', power: null, turn: 0 });
    expect(see(m).aim).toBeCloseTo(aim, 6);
    m.input(0, draw(0.3, -77));
    expect(see(m).aim).toBeCloseTo(aim, 6);
  });
  it('throws nothing for a pull in another one\u2019s turn, before one is ready, or from a phone that went silent', () => {
    const m = new KelerengMatch(setup());
    m.input(0, { kind: 'choose', what: 'card:0' });
    until(m, (v) => v.phase === 'aim' && v.turn === 0 && v.since < 0.05, 200);
    m.input(0, draw(0.9, 5));
    expect(see(m).power).toBeNull();
    m.input(0, loose(0.9, 5));
    expect(see(m).phase).toBe('aim');
    run(m, 2.2);
    m.input(0, draw(0.9, 5));
    expect(see(m).power).toBeGreaterThan(0.5);
    run(m, HAND.lost + 0.1);
    expect(see(m)).toMatchObject({ phase: 'aim', power: null });
    m.input(0, loose(0.9, 5)); // comes late after all
    expect(see(m).phase).toBe('aim');
    m.input(0, draw(0.9));
    m.input(0, loose(0.9));
    until(m, (v) => v.phase === 'aim' && v.turn !== 0);
    const { turn, aim } = see(m);
    m.input(0, draw(0.9, 30));
    m.input(0, loose(0.9, 30));
    expect(see(m)).toMatchObject({ turn, aim, phase: 'aim' });
  });
  it('follows the hand all the way round to somebody behind one, also while one walks round one\u2019s marble', () => {
    for (const [far, speed] of [[35, 60], [45, 90], [70, 90], [-70, 120]] as const) {
      const m = at();
      Object.assign(m.game.shooters[0]!, { x: 0.8, z: -1, gone: false });
      run(m, 0.1);
      until(m, (v) => v.since > v.ready + 0.1, 5);
      m.input(0, draw(0.5, 0));
      const was = see(m).aim;
      for (let yaw = 0; Math.abs(yaw) < Math.abs(far); yaw += (Math.sign(far) * speed) / 60) {
        m.input(0, draw(0.5, yaw));
        m.step(1 / 60);
        expect(Math.abs(near(see(m).aim, was + aimed(yaw))), `${far} ${yaw}`).toBeLessThan(1e-6);
        expect(see(m).power).not.toBeNull();
      }
    }
  });
  it('goes on from the same aim when the phone was not heard for a moment and counts from 0 again', () => {
    const m = at();
    m.input(0, draw(0.5, 0));
    m.input(0, draw(0.5, 12));
    const aimOf = (): number => (m as unknown as { aim: number }).aim; // without the arm that swings
    const aim = aimOf();
    run(m, 0.35);
    m.input(0, draw(0.5, 0));
    expect(aimOf()).toBeCloseTo(aim, 6);
  });
  it('throws nothing that was pulled when the match stopped', () => {
    const m = at();
    m.input(0, draw(0.9, 4));
    m.setPaused(true);
    m.setPaused(false);
    m.input(0, loose(0.9, 4));
    run(m, 0.2);
    expect(see(m)).toMatchObject({ phase: 'aim', power: null });
  });
  it('turns finely at first, and gets round to somebody behind one', () => {
    expect(aimed(5)).toBeCloseTo((3.5 * Math.PI) / 180, 6);
    expect(aimed(-80)).toBeLessThan(-Math.PI * 0.8);
    for (const a of [-2.5, -0.4, 0.02, 0.3, 1.9]) expect(aimed(yawFor(a))).toBeCloseTo(a, 6);
  });
});

describe('with keys', () => {
  it('Space held fills the power, and let go it throws', () => {
    const m = at();
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: true });
    run(m, 0.8);
    expect(see(m).power).toBeGreaterThan(0.3);
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: false });
    run(m, 0.05);
    expect(see(m).phase).toBe(see(m).tossed ? 'swing' : 'roll');
  });
  it('a key that was let go because the window or the match stopped does not throw', () => {
    for (const stop of ['blur', 'pause'] as const) {
      const m = at();
      m.input(0, { kind: 'keys', x: 0, y: 0, pull: true });
      run(m, 0.5);
      if (stop === 'blur') m.input(0, { kind: 'draw', pull: null, yaw: 0, pitch: 0 }); // as bindKeyboard says it
      else m.setPaused(true);
      m.input(0, { kind: 'keys', x: 0, y: 0, pull: false });
      m.setPaused(false);
      run(m, 0.3);
      expect(see(m), stop).toMatchObject({ phase: 'aim', power: null });
    }
  });
  it('a key that is still held from before does not throw', () => {
    const m = new KelerengMatch(setup());
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: true });
    turnOf(m, 0);
    run(m, 1);
    expect(see(m)).toMatchObject({ phase: 'aim', power: null });
  });
  it('the arrows aim, and A and D step along the line, or to the next one to aim at', () => {
    const m = at({}, true);
    const was = see(m).aim;
    m.input(0, { kind: 'keys', x: 1, y: 0, pull: false });
    run(m, 0.5);
    expect(see(m).aim).toBeGreaterThan(was + 0.03);
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: false });
    m.input(0, { kind: 'hold', x: 1, y: 0 });
    run(m, 0.5);
    expect(see(m).from.x).toBeGreaterThan(0.3);
    m.input(0, { kind: 'hold', x: 0, y: 0 });
    run(m, 0.05);
    const g = m.game;
    Object.assign(g.shooters[0]!, { x: 1, z: 1, gone: false });
    Object.assign(g.shooters[1]!, { x: 2, z: 1, gone: false });
    Object.assign(g.marbles[11]!, { won: 1, gone: true });
    g.armed[0] = true;
    (m as unknown as { aim: number }).aim = -1.2;
    m.input(0, { kind: 'hold', x: 1, y: 0 });
    run(m, 0.1);
    expect(Math.abs(near(see(m).aim, Math.PI / 2))).toBeLessThan(0.1);
  });
});

describe('a match', () => {
  it('of computers goes on to its end, with everyone where they can walk', () => {
    for (const seed of [1, 2, 3]) {
      const m = new KelerengMatch(setup({ seed, controllers: {} }));
      const e: GameEvent[] = [];
      let [most, sec] = [0, 0];
      for (; m.view.winner === null && sec < 600; sec += 1 / 30) {
        e.push(...m.step(1 / 30));
        const v = m.view;
        most = Math.max(most, pack({ type: 'view', at: sec, view: v }).length);
        for (const p of see(m).men) expect(Math.hypot(p.x, p.z)).toBeLessThan(6.2);
        for (const o of see(m).own) if (!o.gone) expect(Math.abs(o.x) <= K.side + K.edge + 0.6 && o.z > TAIL - K.back - K.edge - 0.6).toBe(true);
        if (Math.round(sec * 30) % 20 === 0) expect(unpack(pack(v))).toEqual(v);
      }
      expect(m.view.winner).toBe(0);
      expect(sec).toBeLessThan(300);
      expect(most).toBeLessThan(4096 * 0.95);
      expect(e.filter((x) => x.type === 'round')).toHaveLength(3);
      expect(e.filter((x) => x.type === 'match')).toHaveLength(1);
      const all = [...m.view.totals!.values()];
      expect(m.view.winners!.every((s) => all[s] === Math.max(...all))).toBe(true);
    }
  });
  it('is played to its end by a person with a phone', () => {
    const { m, events } = play(setup({ seed: 4 }), 0.1);
    expect(m.view.winner).toBe(0);
    expect(moves(events).filter((x) => !x.ai && (x.what === 'throw' || x.what === 'flick')).length).toBeGreaterThan(4);
  });
  it('goes on with a computer for whoever leaves, and with them again', () => {
    const m = at();
    m.input(0, draw(0.6));
    m.setController(0, 'ai');
    expect(m.view.pulls).toBeUndefined();
    run(m, 0.5);
    expect(see(m).phase).toBe('aim'); // it draws back before it throws
    until(m, (v) => v.turn !== 0 || v.phase !== 'aim', 6);
    m.setController(0, 'human');
    turnOf(m, 0);
    expect(m.view.pulls).toBe(0);
  });
  it('tells whoever is robbed, and whoever robs', () => {
    const m = at({ controllers: { 0: 'human', 1: 'human' } });
    const g = m.game;
    Object.assign(g.shooters[0]!, { x: 1.2, z: 2.2, gone: false });
    Object.assign(g.shooters[1]!, { x: 1.2, z: 1, gone: false });
    for (const k of [9, 10]) Object.assign(g.marbles[k]!, { won: 1, gone: true });
    g.armed[0] = true;
    (m as unknown as { aim: number }).aim = 0;
    m.input(0, draw(0.9));
    m.input(0, loose(0.9));
    const e = run(m, 1);
    expect(e.flatMap((x) => (x.type === 'buzz' ? [`${x.slot} ${x.kind}`] : []))).toEqual(expect.arrayContaining(['0 strike', '1 struck']));
    expect(see(m).news).toMatchObject({ is: 'steal', by: 0, whose: 1, n: 2 });
    expect(see(m).men[1]!.sad).not.toBeNull();
    expect(moves(e)).toContainEqual(expect.objectContaining({ slot: 1, what: 'out', came: 'hit' }));
  });
});

it('two who meet on their way walk round each other, and both get there', () => {
  let [near, where] = [9, ''];
  for (let seed = 1; seed <= 6; seed++) {
    const m = new KelerengMatch(setup({ seed, controllers: {}, length: 1 }));
    for (let i = 0; i < 60 * 200 && m.view.winner === null; i++) {
      m.step(1 / 60);
      const v = see(m);
      if (v.phase !== 'aim') continue;
      if (v.since > v.ready && Math.hypot(v.men[v.turn]!.x - v.stand.x, v.men[v.turn]!.z - v.stand.z) > 0.25 && v.since < v.ready + 0.02) throw new Error(`${v.turn} is not there yet: ${JSON.stringify([v.men[v.turn], v.stand, v.ready])}`);
      for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) { const d = Math.hypot(v.men[a]!.x - v.men[b]!.x, v.men[a]!.z - v.men[b]!.z); if (d < near) { near = d; where = JSON.stringify([seed, v.round, v.since, v.turn, a, b, v.men, v.stand]); } }
    }
  }
  expect(near, where).toBeGreaterThan(0.3);
});

it('nobody walks over the row, however it lies', () => {
  const lays = [STRAIGHT, ...laysFor(3, createRng(6)), ...laysFor(3, createRng(9))];
  for (const l of lays) for (const [x, z] of WAIT) for (const [tx, tz] of WAIT) {
    let [px, pz] = [x as number, z as number];
    for (let i = 0; i < 400 && Math.hypot(tx - px, tz - pz) > 0.02; i++) {
      const [gx, gz] = round(px, pz, tx, tz, l);
      const d = Math.hypot(gx - px, gz - pz) || 1;
      const k = Math.min(1, 0.05 / d);
      const side = (qx: number, qz: number): number => (qx - l.x) * Math.cos(l.turn) + (qz - l.z) * Math.sin(l.turn);
      const was = side(px, pz);
      [px, pz] = [px + (gx - px) * k, pz + (gz - pz) * k];
      const now = side(px, pz);
      const on = K.head - (px - l.x) * Math.sin(l.turn) + (pz - l.z) * Math.cos(l.turn);
      if (was * now <= 0 && was !== now) expect(on > K.head + 0.3 || on < TAIL - 0.3).toBe(true);
    }
    expect(Math.hypot(tx - px, tz - pz)).toBeLessThan(0.03);
  }
});

it('on another screen one\u2019s own aim is as it is now, and the rest as it was', () => {
  const m = at();
  const a = see(m);
  const b = { ...a, aim: a.aim + 1, since: a.since + 0.1, men: a.men.map((p) => ({ ...p, x: p.x + 1 })) };
  const now = { ...b, aim: 9 };
  expect(blendKelereng(a, b, 0.5, now, [0])).toMatchObject({ aim: 9, men: a.men.map((p) => ({ x: p.x + 0.5 })) });
  expect(blendKelereng(a, b, 0.5, now, [2]).aim).toBeCloseTo(a.aim + 0.5, 6);
  expect(blendKelereng(a, { ...b, turn: 2 }, 0.5, now, [0]).aim).toBe(a.aim);
});
