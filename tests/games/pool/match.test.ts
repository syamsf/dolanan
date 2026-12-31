import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { hasIcon } from '../../../src/core/stage/cards.ts';
import { blendPool } from '../../../src/games/pool/blend.ts';
import { PoolMatch, type PoolView } from '../../../src/games/pool/match.ts';
import { createPoolScene } from '../../../src/games/pool/render/scene.ts';
import { AIM, ALL_CHARMS, MOST, SPIN, T, type Charm } from '../../../src/games/pool/rules.ts';
import { makeBall, roll, strike, stop, type Ball } from '../../../src/games/pool/sim.ts';
import { flick, FPS, play, push, run, see, setup, slid, until } from './play.ts';

/** Until all lie still; what fell in. */
function settle(all: Ball[], rules = {}): Ball[] {
  const fell: Ball[] = [];
  for (let i = 0; i < 9000 && roll(all, 1 / 600, rules, { pot: (b) => fell.push(b) }); i++);
  return fell;
}
const white = (x = 0, z = 0.6): Ball => makeBall(0, null, x, z);
/** A match with a table of one's own. */
function table(cfg: Parameters<typeof setup>[0], balls: [Ball['team'], number, number][]): PoolMatch {
  const m = new PoolMatch(setup({ special: true, ...cfg }));
  m.balls.splice(0, m.balls.length, ...balls.map(([team, x, z], i) => makeBall(i, team, x, z)));
  return m;
}
const said = (all: GameEvent[]): string[] => all.flatMap((e) => (e.type === 'toast' ? [e.text] : []));
const turnTo = (m: PoolMatch, turn: number): void => { (m as unknown as { aimed: number }).aimed = turn; run(m, 0.4); };
const aiming = (m: PoolMatch, slot = 0): GameEvent[] => until(m, (v) => v.phase === 'aim' && v.turn * 2 === slot && v.since > 0.4);
const shoot = (m: PoolMatch, strength = 0.35, slot = 0): GameEvent[] => { m.input(slot, push(strength)); return [...run(m, 0.3), ...until(m, (v) => !['aim', 'strike', 'roll'].includes(v.phase))]; };

describe('the balls', () => {
  it('stop, go straight, and lose speed at a cushion', () => {
    const c = white();
    strike(c, 0, 0.5, 0, 0);
    const v0 = Math.hypot(c.vx, c.vz);
    for (let i = 0; i < 600; i++) roll([c], 1 / 600, {});
    expect(c.x).toBeCloseTo(0, 3);
    expect(Math.hypot(c.vx, c.vz)).toBeLessThan(v0 * 0.7);
    settle([c]);
    expect([c.vx, c.vz, c.wx]).toEqual([0, 0, 0]);
  });
  it('come back after a hit low on the ball, and go on after one high on it', () => {
    const z = (top: number): number => { const all = [white(0, 0.6), makeBall(1, 0, 0, 0.1)]; strike(all[0]!, 0, 0.6, 0, top); for (let i = 0; i < 900; i++) roll(all, 1 / 600, {}); return all[0]!.z; };
    expect(z(-0.9)).toBeGreaterThan(0.35);
    expect(z(0.9)).toBeLessThan(0);
  });
  it('leave a cushion another way with a spin to the side', () => {
    const x = (side: number): number => { const c = white(0, -0.5); strike(c, 0, 0.45, side, 0); for (let i = 0; i < 700; i++) roll([c], 1 / 600, {}); return c.x; };
    expect(x(0.9) - x(-0.9)).toBeGreaterThan(0.1);
    expect(x(0)).toBeCloseTo(0, 2);
  });
  it('keep all the push between them', () => {
    const [a, b] = [white(0, 0), makeBall(1, 0, 0, -T.r * 2 - 0.001)];
    strike(a, 0, 0.5, 0, -0.1);
    const v = a.vz;
    for (let i = 0; i < 4; i++) roll([a, b], 1 / 600, {});
    expect(a.vz + b.vz).toBeCloseTo(v, 1);
    expect(b.vz / v).toBeGreaterThan(0.9);
  });
  it('fall into a pocket, and wider ones or a magnet take more of them', () => {
    const goes = (x: number, rules: object): boolean => { const b = makeBall(1, 0, x, -0.9); b.vz = -0.9; b.vx = (T.x - x) * 1.2; return settle([white(), b], rules).includes(b); };
    const count = (rules: object): number => Array.from({ length: 60 }, (_, i) => goes(0.2 + i * 0.008, rules)).filter(Boolean).length;
    expect(count({})).toBeGreaterThan(2);
    expect(count({ big: true })).toBeGreaterThan(count({}));
    expect(count({ magnet: true })).toBeGreaterThan(count({}));
  });
  it('never leave the table, however hard they are hit', () => {
    let out = 0;
    for (let n = 0; n < 24; n++) {
      const m = new PoolMatch(setup({ length: 7, seed: n + 1 }));
      strike(m.balls[0]!, (n - 12) * 0.07, 1, 0, 0.5);
      for (let i = 0; i < 1200; i++) {
        roll(m.balls, 1 / 300, {});
        for (const b of m.balls) if (!(Math.abs(b.x) < T.x + 0.06 && Math.abs(b.z) < T.z + 0.06 && Number.isFinite(b.vx))) out++;
      }
    }
    expect(out).toBe(0);
  });
});

describe('billiards', () => {
  it('is played to its end by two computers, the same way for the same seed, with four balls or seven, with charms or without', () => {
    const go = (o: Parameters<typeof setup>[0]): string => { const { m, sec } = play(setup({ controllers: {}, ...o }), { off: 0 }); return `${m.view.winner} ${m.view.resultLabel} ${sec.toFixed(1)}`; };
    for (const o of [{ seed: 1 }, { seed: 2, length: 7 }, { seed: 3, special: true }, { seed: 4, difficulty: 'hard' as const }]) { expect(go(o)).toBe(go(o)); expect(go(o)).toMatch(/^[01] \d\u2013\d /); }
  });

  it('lets both choose a charm, and does not wait for ever', () => {
    const m = new PoolMatch(setup({ controllers: { 0: 'human', 2: 'human' } }));
    run(m, 0.5);
    const [a, b] = see(m).offers;
    m.input(0, flick(1, 0));
    run(m, 0.1);
    m.input(0, push(0.5));
    run(m, 0.1);
    expect(see(m).held[0]).toEqual([a![2]]);
    expect(see(m).phase).toBe('pick');
    until(m, (v) => v.phase === 'aim');
    expect(see(m).held[1]).toEqual([b![1]]);
  });

  /** The cue turned by so much for a thumb that goes so far in so many seconds. */
  const aims = (widths: number, sec: number, each: (m: PoolMatch) => void = () => {}): number => {
    const m = table({}, [[null, 0, 0.6], [0, 0, -0.4], [1, 0.4, -0.4], [8, -0.4, -0.4]]);
    aiming(m);
    m.input(0, slid(7));
    run(m, 0.1);
    const from = see(m).shot.turn;
    const n = Math.round(sec * FPS);
    for (let i = 1; i <= n; i++) { m.input(0, slid(7 + (widths * i) / n)); each(m); m.step(1 / FPS); }
    return see(m).shot.turn - from;
  };
  it('has the cue turn with the thumb: finely when it goes slowly, far when it is quick, and not on its own', () => {
    expect(aims(0.5, 2)).toBeCloseTo(0.5 * AIM.slow, 2);
    expect(aims(-0.5, 2)).toBeCloseTo(-0.5 * AIM.slow, 2);
    expect(aims(0.8, 0.2)).toBeGreaterThan(1.2);
    // Until 2027 it was aimed by turning the phone, and went on turning for whoever held it askew.
    expect(aims(0, 3, (m) => m.input(0, { kind: 'blade', way: { x: 0.8, y: 0, z: -0.6 }, spin: { x: 0, y: 0, z: 0 }, speed: 10, sweep: null, aimed: true, ageSec: 0 }))).toBe(0);
  });

  it('strikes where it was aimed before the push, harder for a quicker one', () => {
    const speed = (k: number): number => {
      const m = table({}, [[null, 0, 0.6], [0, 0.5, -0.4], [1, 0.4, -0.4], [8, -0.4, -0.4]]);
      aiming(m);
      m.input(0, slid(0));
      run(m, 1);
      const was = see(m).shot.turn;
      let x = 0;
      run(m, 0.15, () => m.input(0, slid((x += 0.02))));
      m.input(0, push(k));
      until(m, (v) => v.phase === 'roll');
      expect(see(m).shot.turn).toBeCloseTo(was, 2);
      return see(m).fast;
    };
    expect(speed(0.9)).toBeGreaterThan(speed(0.2) * 2);
  });

  it('may be struck with the button, which is held for the power, and has buttons for the spin and the charms', () => {
    const m = table({}, [[null, 0, 0.6], [0, 0, -0.4], [1, 0.4, -0.4], [8, -0.4, -0.4]]);
    aiming(m);
    expect(m.view.pads!.get(0)).toMatchObject({ drag: 'turn', buttons: [{ id: 'hit', hold: true }, { id: 'spin' }] });
    m.input(0, { kind: 'choose', what: 'spin' });
    run(m, 0.1);
    expect(see(m).shot.top).toBeGreaterThan(0.5);
    m.input(0, { kind: 'choose', what: 'hit:down' });
    run(m, 0.6);
    expect([see(m).phase, see(m).shot.power > 0.4]).toEqual(['aim', true]);
    m.input(0, { kind: 'choose', what: 'hit:up' });
    run(m, 0.2);
    expect(see(m).phase).toBe('roll');
    expect(m.view.pads!.has(0)).toBe(false);
  });

  it('is played from the keyboard: arrows turn, Space held is the power, and the push it also says is none', () => {
    const m = table({}, [[null, 0, 0.6], [0, 0, -0.4], [1, 0.4, -0.4], [8, -0.4, -0.4]]);
    aiming(m);
    const from = see(m).shot.turn;
    m.input(0, { kind: 'keys', x: -1, y: 0, pull: false });
    m.input(0, flick(-1, 0));
    run(m, 0.3);
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: false });
    expect(see(m).shot.turn).toBeLessThan(from - 0.05);
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: true });
    m.input(0, push(0.6));
    run(m, 0.6);
    expect(see(m).phase).toBe('aim');
    expect(see(m).shot.power).toBeCloseTo(0.52, 1);
    m.input(0, { kind: 'keys', x: 0, y: 0, pull: false });
    run(m, 0.2);
    expect(see(m).phase).toBe('roll');
  });

  it('has a spin chosen with flicks up and down, never beyond the edge', () => {
    const m = table({}, [[null, 0, 0.6], [0, 0, -0.4], [1, 0.4, -0.4], [8, -0.4, -0.4]]);
    aiming(m);
    for (let i = 0; i < 5; i++) { m.input(0, flick(0, 1)); run(m, 0.1); }
    m.input(0, flick(1, 0));
    run(m, 0.1);
    const { side, top } = see(m).shot;
    expect(side).toBeGreaterThan(0.2);
    expect(Math.hypot(side, top)).toBeLessThanOrEqual(SPIN.most + 1e-9);
  });

  it('goes on after a ball of one\u2019s own, and changes after a miss', () => {
    const m = table({ controllers: { 0: 'human', 2: 'human' } }, [[null, 0.3, -1], [0, 0.55, -1.25], [0, -0.5, 0.5], [1, -0.4, 0.2], [8, -0.4, -0.4]]);
    aiming(m);
    turnTo(m, Math.atan2(0.42, 0.44));
    const e = shoot(m, 0.2);
    expect(said(e)).toContain('In! Once more');
    aiming(m, 0);
    expect(see(m).left).toEqual([1, 1]);
    turnTo(m, Math.PI / 2);
    shoot(m, 0);
    aiming(m, 2);
  });

  it('knows a foul: no ball, the wrong ball, or the white one in; and gives the other one a charm for it', () => {
    const at = (balls: [Ball['team'], number, number][], turn: number, k = 0.3): { text: string[]; m: PoolMatch } => {
      const m = table({ special: false, controllers: { 0: 'human', 2: 'human' } }, balls);
      run(m, 0.6);
      for (const s of [0, 2]) m.input(s, push(0.5));
      aiming(m);
      turnTo(m, turn);
      return { text: said(shoot(m, k)), m };
    };
    const rest: [Ball['team'], number, number][] = [[0, -0.5, 1], [1, 0, 0], [8, 0.5, 1.2]];
    expect(at([[null, 0, 0.6], ...rest], Math.PI / 2, 0).text).toContain('No ball was hit');
    const wrong = at([[null, 0, 0.6], ...rest], 0);
    expect(wrong.text).toContain('Wrong ball first');
    expect(see(wrong.m).held[1].length).toBe(2);
    const { m, text } = at([[null, 0.4, 0], ...rest], Math.PI / 2, 0.2);
    expect(text).toContain('The white ball went in');
    expect(see(m).balls[0]!.in).toBeNull();
  });

  it('is won with the black ball last, and lost with it too early', () => {
    const black = (more: [Ball['team'], number, number][]): PoolMatch => {
      const m = table({}, [[null, 0.3, -1], [8, 0.55, -1.25], [1, -0.4, 0.2], ...more]);
      aiming(m);
      turnTo(m, Math.atan2(0.42, 0.44));
      shoot(m, 0.2);
      return m;
    };
    expect(black([]).view.winner).toBe(0);
    expect(black([[0, -0.5, 0.5]]).view.winner).toBe(1);
  });

  it('has charms that do what they say, once', () => {
    const with1 = (c: Charm, balls: [Ball['team'], number, number][], turn = 0, k = 0.4): { m: PoolMatch; text: string[] } => {
      const m = table({ special: false, controllers: { 0: 'human', 2: 'human' } }, balls);
      run(m, 0.6);
      for (const s of [0, 2]) m.input(s, push(0.5));
      aiming(m);
      (m as unknown as { held: Charm[][] }).held[0] = [c];
      m.input(0, flick(1, 0));
      run(m, 0.05);
      expect(see(m).used).toBe(c);
      turnTo(m, turn);
      const text = said(shoot(m, k));
      expect(see(m).held[0]).not.toContain(c);
      return { m, text };
    };
    const line: [Ball['team'], number, number][] = [[null, 0, 0.6], [1, 0, 0.2], [0, 0, -0.3], [8, 0.6, 1.2]];
    expect(with1('sight', line).text).toContain('Wrong ball first');
    expect(with1('ghost', line).text).not.toContain('Wrong ball first');
    const beside = see(with1('bomb', [[null, 0, 0.6], [0, 0, 0.2], [1, 0.2, 0.2], [8, 0.6, 1.2]], 0, 0).m).balls[2]!;
    expect(Math.hypot(beside.x - 0.2, beside.z - 0.2)).toBeGreaterThan(0.05);
    const again = with1('again', [[null, 0, 0.6], [0, 0, -0.3], [1, 0.5, 0.2], [8, 0.6, 1.2]], 0, 0.2);
    expect(again.text).toContain('One more go');
    aiming(again.m, 0);
    const shaky = with1('shaky', [[null, 0, 0.6], [0, 0, -0.3], [1, 0.5, 0.2], [8, 0.6, 1.2]], 0, 0.05).m;
    aiming(shaky, 2);
    const turns = new Set<string>();
    run(shaky, 1, (v) => turns.add(v.shot.turn.toFixed(3)));
    expect(turns.size).toBeGreaterThan(20);
  });

  it('gives no one more charms than they can hold, and each has a picture', () => {
    for (let seed = 1; seed < 8; seed++) { const m = new PoolMatch(setup({ controllers: {}, seed })); run(m, 90, (v) => { for (const h of v.held) { expect(h.length).toBeLessThanOrEqual(MOST); expect(new Set(h).size).toBe(h.length); } }); }
    for (const c of ALL_CHARMS) expect(hasIcon(c), c).toBe(true);
  });

  it('goes on with the computer in a seat that is left, gives it back, and shows nothing a friend\u2019s screen could not be sent', () => {
    const m = new PoolMatch(setup({ seed: 2 }));
    run(m, 0.5);
    m.setController(0, 'ai');
    until(m, (v) => v.shots >= 3);
    expect(JSON.parse(JSON.stringify(m.view.scene))).toEqual(m.view.scene);
    until(m, () => m.view.atServeBoundary);
    m.setController(0, 'human');
    until(m, () => m.view.serveWaitSlot === 0, 90);
  });

  it('is harder on each level', () => {
    const won = (['easy', 'hard'] as const).map((difficulty) => Array.from({ length: 16 }, (_, i) => (play(setup({ difficulty, seed: i + 1 }), { off: 0.07 }).m.view.winner === 0 ? 1 : 0)).reduce((a: number, b) => a + b, 0) / 16);
    expect(won[0]).toBeGreaterThan(0.5);
    expect(won[0]! - won[1]!).toBeGreaterThan(0.2);
  }, 60_000);
});

describe('its picture', () => {
  it('has both hands on the cue, wherever the white ball lies', () => {
    for (const [x, z, turn] of [[0, 0.7, 0], [0.5, 1.2, -0.6], [-0.6, -1.2, 2.4], [0, 0, 1.5], [0.6, 0, -2.8]] as const) {
      const m = new PoolMatch(setup({ controllers: {}, special: true }));
      const scene = createPoolScene();
      m.step(1 / FPS);
      const v: PoolView = { ...see(m), phase: 'aim', since: 1, stand: turn, shot: { turn, power: 0.3, side: 0, top: 0 } };
      v.balls = v.balls.map((b, i) => (i ? b : { ...b, x, z }));
      for (let i = 0; i < 4 * FPS; i++) scene.update({ ...v, since: 1 + i / FPS }, 1 / FPS);
      const p = scene.players[0];
      const along = new Vector3(0, 0, 1).applyQuaternion(p.cue.cue.quaternion);
      const off = p.body.hand('R').sub(p.cue.cue.position);
      expect(off.addScaledVector(along, -off.dot(along)).length(), `${x} ${z}`).toBeLessThan(0.12);
    }
  });
  it('is seen along the cue by whoever sits there, and from beside it by the other one', () => {
    const m = new PoolMatch(setup({ controllers: { 0: 'human', 2: 'human' }, special: true }));
    aiming(m);
    const look = (side: 0 | 1): { x: number; y: number; z: number } => { const s = createPoolScene(); s.from({ side, camera: 'solo' }); s.update(see(m), 1 / FPS); return s.camera(see(m), 1 / FPS).pos; };
    expect(look(0).y).toBeLessThan(1.5);
    expect(look(1).y).toBeGreaterThan(1.8);
  });
  it('is blended while the balls roll; and whoever aims here sees their cue as it is now', () => {
    const m = new PoolMatch(setup({ controllers: {}, special: true }));
    until(m, (v) => v.phase === 'roll');
    const a = structuredClone(see(m));
    m.step(0.05);
    const b = structuredClone(see(m));
    expect(blendPool(a, b, 0.5, b).balls[0]!.z).toBeCloseTo((a.balls[0]!.z + b.balls[0]!.z) / 2, 6);
    const aim = (turn: number): PoolView => ({ ...a, phase: 'aim', shot: { ...a.shot, turn } });
    expect(blendPool(aim(0), aim(0.1), 0.5, aim(0.4), [0]).shot.turn).toBe(0.4);
    expect(blendPool(aim(0), aim(0.1), 0.5, aim(0.4), [2]).shot.turn).toBeCloseTo(0.05, 6);
    for (const x of m.balls) stop(x);
  });
});
