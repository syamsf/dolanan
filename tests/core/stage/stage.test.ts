import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerInput } from '../../../src/core/game.ts';
import { bindKeyboard } from '../../../src/core/keyboard.ts';
import { flickOf } from '../../../src/core/stage/hand.ts';
import { StageMatch } from '../../../src/core/stage/match.ts';
import { blendPuppet, Puppet } from '../../../src/core/stage/puppet.ts';

const CLIPS = { hit: { from: -0.5, wait: -0.13, to: 0.4 } };
const run = (p: Puppet, sec: number, each: () => void = () => {}): void => { for (let t = 0; t < sec - 1e-9; t += 1 / 60) { each(); p.step(1 / 60); } };

describe('a puppet', () => {
  it('is there in the time it has, and at rest', () => {
    const p = new Puppet(0, CLIPS).put(0, 0, 0);
    p.go(2, -1, 0.8);
    run(p, 0.85);
    expect(Math.hypot(p.x - 2, p.z + 1)).toBeLessThan(0.1);
    run(p, 0.4);
    expect(p.speed).toBeLessThan(0.1);
  });

  it('waits wound up for a swing that has not come, and goes on to its end after it', () => {
    const p = new Puppet(0, CLIPS).put(0, 0, 0);
    run(p, 0.6, () => p.expect('hit', 0.02));
    expect([p.clip, p.u]).toEqual(['hit', -0.13]);
    p.swing('hit', 0.08);
    run(p, 0.1);
    expect(p.u).toBeGreaterThan(0);
    run(p, 0.45);
    expect(p.clip).toBeNull();
  });

  it('is blended along its movement, but not from one into another', () => {
    const p = new Puppet(0, CLIPS).put(0, 0, 0);
    p.play('hit');
    const a = p.view();
    run(p, 0.2);
    const b = p.view();
    expect(blendPuppet(a, b, 0.5).u).toBeCloseTo((a.u + b.u) / 2, 6);
    expect(blendPuppet(b, a, 0.5).u).toBe(b.u);
  });
});

it('a flick is up, down, left, right or ahead, and nothing else is one', () => {
  const way = (x: number, y: number): string => flickOf({ kind: 'cut', x, y, strength: 1 })!.way;
  expect([way(0.2, 1), way(-0.3, -1), way(-1, 0.4), way(1, -0.2), way(0.7, 0.7)]).toEqual(['up', 'down', 'left', 'right', 'up']);
  expect(flickOf({ kind: 'stab', strength: 0.5 })).toMatchObject({ push: true });
  expect(flickOf({ kind: 'hold', x: 1, y: 0 })).toBeNull();
});

describe('the keyboard in a game of quick moves', () => {
  let sent: [number, PlayerInput][] = [];
  let who: number[] = [0];
  let leans = false;
  let unbind = (): void => {};
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('HTMLButtonElement', class {});
    sent = [];
    who = [0];
    leans = false;
    unbind = bindKeyboard((slot, i) => sent.push([slot, i]), undefined, undefined, undefined, undefined, () => (who ? { who, leans } : null));
  });
  afterEach(() => { unbind(); vi.unstubAllGlobals(); });
  const key = (type: 'keydown' | 'keyup', code: string): boolean => window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, repeat: false }));
  const moves = (): string[] => sent.flatMap(([s, i]) => (i.kind === 'cut' ? [`${s} ${i.x} ${i.y}`] : i.kind === 'stab' ? [`${s} ahead`] : []));

  it('is all of one player, who may use either half', () => {
    for (const c of ['ArrowUp', 'KeyA', 'Space', 'Enter']) { key('keydown', c); key('keyup', c); }
    expect(moves()).toEqual(['0 0 1', '0 -1 0', '0 ahead', '0 ahead']);
  });

  it('is shared by two, each with moves of their own', () => {
    who = [0, 2];
    for (const c of ['ArrowDown', 'KeyD', 'Space', 'Enter']) { key('keydown', c); key('keyup', c); }
    expect(moves()).toEqual(['2 0 -1', '0 1 0', '0 ahead', '2 ahead']);
  });

  it('leans and guards with keys of its own where a game wants that', () => {
    leans = true;
    const lean = (): number[][] => sent.flatMap(([s, i]) => (i.kind === 'hold' ? [[s, i.x, i.y]] : []));
    for (const c of ['KeyA', 'KeyS']) { key('keydown', c); key('keyup', c); }
    key('keydown', 'ArrowLeft');
    expect(lean()).toEqual([[0, -1, 0], [0, 0, 0], [0, 0, 1], [0, 0, 0]]);
    expect(moves()).toEqual(['0 -1 0']);
    who = [0, 2];
    sent = [];
    for (const c of ['KeyE', 'Slash', 'KeyA']) { key('keydown', c); key('keyup', c); }
    expect(lean()).toEqual([[0, 1, 0], [0, 0, 0], [2, 0, 1], [2, 0, 0]]);
    expect(moves()).toEqual(['0 -1 0']);
  });

  it('says which keys are held, and that none are when the page loses them', () => {
    key('keydown', 'ArrowLeft');
    key('keydown', 'Space');
    window.dispatchEvent(new Event('blur'));
    const held = sent.flatMap(([, i]) => (i.kind === 'keys' ? [[i.x, i.y, i.pull]] : []));
    expect(held).toEqual([[-1, 0, false], [-1, 0, true], [0, 0, false]]);
  });
  it('says all that is held in a new match, also when a key was let go between two', () => {
    key('keydown', 'ArrowLeft');
    who = null as never;
    key('keyup', 'ArrowLeft');
    who = [0];
    sent = [];
    key('keydown', 'ArrowLeft');
    expect(sent.map(([, i]) => i.kind)).toEqual(['keys', 'cut']);
  });
});

describe('a move that may only be the wind-up', () => {
  /** A ball that is to be hit after 1 s. What counted for it, and how much too early that was, for moves at these times. */
  class OneBall extends StageMatch {
    readonly got: [way: string, early: number][] = [];
    get view(): never { throw new Error('nothing to see'); }
    protected go(): void {
      const left = 1 - this.clock;
      const f = this.got.length === 0 ? this.meant(0, (q) => left + q.ageSec, 0.17, left < -0.14) : null;
      if (f) this.got.push([f.way, Math.round((left + f.ageSec) * 10) / 10 + 0]);
    }
  }
  const after = (...moves: [at: number, x: number, strength: number][]): [string, number][] => {
    const m = new OneBall({ mode: 'singles', length: 5, controllers: { 0: 'human' }, difficulty: 'normal', seed: 1 });
    for (let i = 0; i < 90; i++) {
      for (const [at, x, strength] of moves) if (i === Math.round(at * 60)) m.input(0, { kind: 'cut', x, y: 0, strength });
      m.step(1 / 60);
    }
    return m.got;
  };
  it('waits for the real one', () => { expect(after([0.7, 1, 0.3], [1, -1, 0.9])).toEqual([['left', 0]]); });
  it('counts after all if none comes, as early as it was', () => { expect(after([0.7, 1, 0.3])).toEqual([['right', 0.3]]); });
  it('is forgotten once it is long ago', () => { expect(after([0.2, 1, 0.3])).toEqual([]); });
  it('counts at once when it is strong, or comes in time', () => {
    expect(after([0.7, 1, 0.6], [1, -1, 0.9])).toEqual([['right', 0.3]]);
    expect(after([1, 1, 0.3])).toEqual([['right', 0]]);
  });
});
