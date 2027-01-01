import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { SwordHand } from '../../../src/core/swordHand.ts';
import { blendPenalty } from '../../../src/games/penalty/blend.ts';
import { PenaltyMatch } from '../../../src/games/penalty/match.ts';
import { HAND, P } from '../../../src/games/penalty/rules.ts';
import { draw, FPS, kick, loose, play, pullFor, run, see, setup, SKILLS, swing, turnFor, until } from './play.ts';

const TWO = { controllers: { 0: 'human', 2: 'human' } } as const;
/** The first player has shot, and it is the other one's turn. */
const second = (m: PenaltyMatch): void => { kick(m, 0, 0, 1, 0.3); until(m, (v) => v.who === 1 && v.phase === 'aim' && v.since > 0.4); };

describe('a shot with a phone', () => {
  it('shows a string to pull in one\u2019s turn only, and then a thumb to step aside', () => {
    const m = new PenaltyMatch(setup(TWO));
    run(m, 0.5);
    expect(m.view.pulls).toBe(0);
    expect(m.view.pads!.get(2)).toEqual({ drag: 'stick' });
    second(m);
    expect(m.view.pulls).toBe(2);
    expect(m.view.pads!.has(0)).toBe(true);
  });
  it('is aimed by how the hand turns, from where the pull began', () => {
    const m = new PenaltyMatch(setup());
    run(m, 0.5);
    m.input(0, draw(0.05, 40, -10));
    run(m, 0.05);
    expect(see(m).look).toEqual({ x: 0, y: 1.1 });
    m.input(0, draw(0.05, 40 + turnFor(2, HAND.side), -10 + turnFor(0.6, HAND.up)));
    run(m, 0.05);
    expect(see(m).look.x).toBeCloseTo(2);
    expect(see(m).look.y).toBeCloseTo(1.7);
    expect(see(m).phase).toBe('aim'); // the finger has not gone down yet
  });
  it('begins to run as the finger goes down, may still change, and is shot when it lifts', () => {
    const m = new PenaltyMatch(setup());
    run(m, 0.5);
    m.input(0, draw(0.05));
    for (let i = 1; i < 30; i++) { m.input(0, draw(0.6, -i * 0.4)); run(m, 1 / FPS); }
    expect(see(m)).toMatchObject({ phase: 'run', strikeAt: null, set: false });
    expect(see(m).power).toBeCloseTo((0.6 - HAND.least) / (1 - HAND.least));
    for (let i = 0; i < 40; i++) { m.input(0, draw(0.6, turnFor(2, HAND.side))); run(m, 1 / FPS); }
    m.input(0, loose(0.6, turnFor(2, HAND.side)));
    const all = until(m, (v) => v.phase === 'after');
    expect(see(m).look.x).toBeCloseTo(2);
    expect(all.find((e) => e.type === 'moved')).toMatchObject({ move: { slot: 0, what: 'kick', more: { x: 2, shake: 0.3 } } });
  });
  it('is not made when the finger slides back first, when the phone goes silent, or when the match stops', () => {
    for (const how of ['back', 'let down', 'silent', 'stops'] as const) {
      const m = new PenaltyMatch(setup());
      run(m, 0.5);
      m.input(0, draw(0.05));
      m.input(0, draw(0.7));
      run(m, 0.3);
      expect(see(m).phase).toBe('run');
      if (how === 'back') m.input(0, loose(0.05));
      if (how === 'let down') m.input(0, { kind: 'draw', pull: null, yaw: 0, pitch: 0 });
      if (how === 'stops') { m.setPaused(true); m.input(0, loose(0.7)); m.setPaused(false); }
      run(m, how === 'silent' ? 1 : 0.1);
      expect(see(m).phase, how).toBe('aim');
      run(m, 3);
      expect(see(m).kicks[0], how).toEqual([]);
    }
  });
  it('goes by itself when one waits too long, or does nothing at all', () => {
    const m = new PenaltyMatch(setup());
    run(m, 0.5);
    for (let i = 0; i < FPS * (P.most + 0.5) && see(m).phase !== 'fly'; i++) { m.input(0, draw(0.6)); run(m, 1 / FPS); }
    expect(see(m).phase).toBe('fly');
    const idle = new PenaltyMatch(setup());
    until(idle, (v) => v.phase === 'after', P.waits + 6);
  });
});

describe('a phone that is held upright', () => {
  /** Turned about one of its own axes (x to the right, y along it, z out of the screen), 72 degrees in 0.14 s, as the page hears it. */
  const turned = (m: PenaltyMatch, slot: number, tilt: number, axis: readonly [number, number, number]): void => {
    const hand = new SwordHand(320);
    const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (tilt * Math.PI) / 180);
    for (let i = 0; i < 60; i++) {
      const w = i > 40 && i <= 54 ? 515 : 0;
      q.multiply(new Quaternion().setFromAxisAngle(new Vector3(...axis), (w * 0.01 * Math.PI) / 180));
      for (const e of hand.feed({ t: 1000 + i * 10, q: [q.w, q.x, q.y, q.z], step: 10, g: [axis[0] * w, axis[1] * w, axis[2] * w, 0, 0, 0] }, 0.02)) m.input(slot, e);
      if (i % 2) m.step(1 / FPS);
    }
  };
  it('swings to the left and the right for whoever keeps, as one that points ahead does', () => {
    for (const tilt of [0, 45, 90]) for (const side of [-1, 1]) for (const axis of tilt === 90 ? [[0, 0, -side], [0, -side, 0]] as const : [[0, 0, -side]] as const) {
      const m = new PenaltyMatch(setup({ controllers: { 0: 'human', 2: 'human' } }));
      kick(m, 0, -side * 1.6, 0.8, 0.1); // seen from behind the goal it comes to that side
      turned(m, 2, tilt, axis);
      expect(see(m).dive?.side, `${tilt} ${side} ${axis.join()}`).toBe(-side);
    }
  });
  it('bends the ball of whoever has just shot with it', () => {
    for (const side of [-1, 1]) {
      const m = new PenaltyMatch(setup());
      kick(m, 0, 0, 0.8, 0.3);
      turned(m, 0, 90, [0, 0, -side]);
      expect(see(m).bent, String(side)).toBe(true);
    }
  });
});

describe('a ball that is bent', () => {
  const shot = (x: number, side: number | null, power = 0.4): { m: PenaltyMatch; x: number } => {
    const m = new PenaltyMatch(setup({ controllers: { 0: 'human', 2: 'human' } }));
    kick(m, 0, x, 0.8, power);
    run(m, 0.25);
    if (side !== null) m.input(0, swing(side));
    run(m, 0.05);
    return { m, x: see(m).target!.x };
  };
  it('goes to the side of the swing, once, and not past the post by that alone', () => {
    const straight = shot(0.5, null).x;
    const { m, x } = shot(0.5, 1);
    expect(x).toBeGreaterThan(straight + 0.35);
    expect(shot(0.5, -1).x).toBeLessThan(straight - 0.35);
    expect(see(m).bent).toBe(true);
    m.input(0, swing(-1));
    run(m, 0.05);
    expect(see(m).target!.x).toBe(x);
    expect(Math.abs(shot(2.5, 1).x)).toBeLessThan(P.post);
  });
  it('beats somebody who has gone already', () => {
    const goal = (side: number | null): boolean => {
      const m = new PenaltyMatch(setup({ controllers: { 0: 'human', 2: 'human' } }));
      kick(m, 0, 1.2, 0.8, 0.35);
      run(m, 0.3);
      m.input(2, swing(-1));
      run(m, 0.05);
      if (side !== null) m.input(0, swing(side));
      until(m, (v) => v.phase === 'after');
      return see(m).goal!;
    };
    expect([goal(null), goal(-1)]).toEqual([false, true]);
  });
  it('also when the swing came in the run-up; but what the hand does as the finger lifts is no swing', () => {
    for (const [after, is, age] of [[0.3, true, 0.03], [0.05, false, 0.03], [0.17, false, 0.14]] as const) {
      const m = new PenaltyMatch(setup());
      run(m, 0.5);
      m.input(0, draw(0.05));
      for (let i = 0; i < 20; i++) { m.input(0, draw(pullFor(0.3))); run(m, 1 / FPS); }
      m.input(0, loose(pullFor(0.3)));
      run(m, after);
      expect(see(m).phase).toBe('run');
      m.input(0, swing(1, 0, age));
      until(m, (v) => v.phase === 'fly');
      run(m, 0.1);
      expect(see(m).bent, String(after)).toBe(is);
    }
  });
  it('tells the phone how', () => { expect(shot(0, null).m.view.hows!.get(0)![0]).toMatch(/bends/); });
});

it('with keys the arrows aim, and Space fills the power until it is let go', () => {
  const m = new PenaltyMatch(setup());
  run(m, 0.5);
  m.input(0, { kind: 'keys', x: 1, y: 0, pull: false });
  m.input(0, { kind: 'cut', x: 1, y: 0, strength: 0.6 });
  run(m, 0.5);
  expect(see(m).look.x).toBeCloseTo(1.5, 1);
  m.input(0, { kind: 'keys', x: 0, y: 0, pull: true });
  run(m, 0.6);
  expect(see(m)).toMatchObject({ phase: 'run' });
  expect(see(m).power).toBeGreaterThan(0.4);
  m.input(0, { kind: 'keys', x: 0, y: 0, pull: false });
  run(m, 1);
  expect(['fly', 'after']).toContain(see(m).phase);
});

describe('the keeper', () => {
  const faces = (x: number): PenaltyMatch => { const m = new PenaltyMatch(setup(TWO)); kick(m, 0, x, 0.8, 0.15); return m; };
  it('goes where they swing, as they see it from behind the goal', () => {
    for (const x of [-1.6, 1.6]) {
      const m = faces(x);
      run(m, 0.15);
      m.input(2, swing(-Math.sign(x)));
      run(m, 0.05);
      expect(see(m).dive!.side).toBe(Math.sign(x));
      until(m, (v) => v.phase === 'after');
      expect(see(m).goal).toBe(false);
    }
  });
  it('is beaten when they go the other way, or not at all', () => {
    const m = faces(1.8);
    run(m, 0.15);
    m.input(2, swing(1));
    expect(until(m, (v) => v.phase === 'after')).toContainEqual(expect.objectContaining({ type: 'moved', move: expect.objectContaining({ slot: 2, what: 'dive', came: 'goal' }) }));
    const n = faces(1.8);
    expect(until(n, (v) => v.phase === 'after')).toContainEqual(expect.objectContaining({ type: 'moved', move: expect.objectContaining({ slot: 2, what: 'dive', came: 'missed' }) }));
  });
  it('has the time to see it and swing: 0.7 s as a clock on the wall says are enough for most shots', () => {
    let [kept, all] = [0, 0];
    for (let seed = 1; seed <= 24; seed++) {
      const m = new PenaltyMatch(setup({ seed, controllers: { 0: 'human', 2: 'ai' } }));
      kick(m, 0, 0, 1, 0.3);
      until(m, (v) => v.who === 1 && v.phase === 'fly');
      run(m, 0.7);
      const v = see(m);
      expect(v.phase, 'the ball is still on its way').toBe('fly');
      m.input(0, swing(-(v.target!.x - v.step), v.target!.y - 1.05, 0.05));
      until(m, (q) => q.phase === 'after');
      all++;
      if (!see(m).goal) kept++;
    }
    expect(kept / all).toBeGreaterThan(0.5); // none of four was even heard (played 2027-01-01)
  });
  it('may guess just before the kick, but a swing long before it counts for nothing', () => {
    for (const [before, is] of [[0.15, true], [0.7, false]] as const) {
      const m = new PenaltyMatch(setup(TWO));
      run(m, 0.5);
      m.input(0, draw(0.05));
      m.input(0, draw(pullFor(0.3)));
      run(m, 0.2);
      m.input(0, loose(pullFor(0.3)));
      until(m, (v) => v.strikeAt !== null && v.t >= v.strikeAt - before);
      m.input(2, swing(1));
      until(m, (v) => v.phase === 'fly');
      expect(see(m).dive !== null, String(before)).toBe(is);
    }
  });
  it('steps aside with the thumb, to their own right', () => {
    const m = new PenaltyMatch(setup(TWO));
    run(m, 0.3);
    m.input(2, { kind: 'pad', x: 1, y: 0 });
    run(m, 2);
    expect(see(m).step).toBe(-P.step);
  });
  it('that is a computer is fooled by a look the other way', () => {
    const kept = (trick: boolean): number => {
      let n = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const m = new PenaltyMatch(setup({ seed }));
        run(m, 0.5);
        m.input(0, draw(0.01));
        for (let i = 0; i < 80; i++) { m.input(0, draw(Math.min(0.6, i / 50), turnFor(trick && i < 66 ? -2 : 2, HAND.side))); run(m, 1 / FPS); }
        m.input(0, loose(0.6, turnFor(2, HAND.side)));
        until(m, (v) => v.phase === 'after');
        if (!see(m).goal) n++;
      }
      return n;
    };
    expect(kept(true)).toBeLessThan(kept(false) * 0.6);
  });
});

it('somebody who leaves in the middle of their kick is played by the computer, and gets it back', () => {
  const m = new PenaltyMatch(setup());
  run(m, 0.5);
  m.input(0, draw(0.05));
  m.input(0, draw(0.7));
  run(m, 0.2);
  m.setController(0, 'ai');
  until(m, (v) => v.who === 1);
  m.setController(0, 'human');
  until(m, (v) => v.who === 0 && v.phase === 'aim');
  expect(m.view.pulls).toBe(0);
});

it('ends with a winner, in turns, and tells it once', () => {
  for (const length of [3, 5]) {
    const { m, events } = play(setup({ length, seed: 3 }), SKILLS.good);
    const { kicks } = see(m);
    expect(Math.abs(kicks[0].length - kicks[1].length)).toBeLessThan(2);
    expect(events.filter((e) => e.type === 'match')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'round')).toHaveLength(kicks[0].length + kicks[1].length);
    expect(m.view.winner).not.toBe(null);
  }
});
it('a good player wins more often than a careless one', () => {
  const won = (k: keyof typeof SKILLS): number => Array.from({ length: 20 }, (_, i) => play(setup({ seed: i + 1 }), SKILLS[k]).m.view.winner === 0).filter(Boolean).length;
  expect(won('good')).toBeGreaterThan(won('careless') + 8);
}, 30_000);

it('a view for another screen is small, and shows one\u2019s own aim at once', () => {
  const m = new PenaltyMatch(setup());
  run(m, 0.5);
  const a = see(m);
  m.input(0, draw(0.05));
  m.input(0, draw(0.05, 5));
  run(m, 0.05);
  const b = see(m);
  expect(JSON.stringify(b).length).toBeLessThan(1500);
  expect(blendPenalty(a, b, 0.5, b, [0]).look.x).toBe(b.look.x);
  expect(blendPenalty(a, b, 0.5, b, [2]).look.x).toBeCloseTo(b.look.x / 2);
});

it('the aim does not jump when the phone counts from 0 again after a short break', () => {
  const m = new PenaltyMatch(setup());
  run(m, 0.5);
  m.input(0, draw(0.05));
  m.input(0, draw(0.6, 12));
  run(m, 0.3);
  const { x } = see(m).look;
  expect(x).toBeGreaterThan(1.5);
  m.input(0, draw(0.6, 0));
  run(m, 0.05);
  expect(see(m).look.x).toBeCloseTo(x);
  m.input(0, draw(0.6, 2));
  run(m, 0.05);
  expect(see(m).look.x).toBeGreaterThan(x);
});
it('a finger that is put back leaves the keeper where they are, and does not stall for ever', () => {
  const m = new PenaltyMatch(setup(TWO));
  run(m, 0.3);
  m.input(2, { kind: 'pad', x: 1, y: 0 });
  run(m, 1);
  const { step } = see(m);
  m.input(0, draw(0.05));
  m.input(0, draw(0.7));
  run(m, 0.3);
  m.input(0, loose(0.05));
  m.input(2, { kind: 'pad', x: 0, y: 0 });
  run(m, 0.1);
  expect(see(m)).toMatchObject({ phase: 'aim', step });
  for (let i = 0; i < 60 && see(m).phase !== 'fly'; i++) { m.input(0, draw(0.05)); m.input(0, draw(0.7)); run(m, 0.3); m.input(0, loose(0.05)); run(m, 0.1); }
  expect(['run', 'fly', 'after']).toContain(see(m).phase);
  until(m, (v) => v.kicks[0].length === 1, 5);
});
it('two people who do nothing get to an end', () => {
  const m = new PenaltyMatch(setup({ ...TWO, length: 3 }));
  until(m, () => m.view.winner !== null, 1500);
});
it('tells somebody at the keyboard which keys', () => {
  const m = new PenaltyMatch(setup({ keys: [0] }));
  run(m, 0.5);
  expect(see(m).keys).toEqual([0]);
});
