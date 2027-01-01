import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerInput } from '../../src/core/game.ts';
import { bindKeyboard } from '../../src/core/keyboard.ts';
import { ShellMatch } from '../../src/games/shell/match.ts';

let sent: [number, PlayerInput][] = [];
let unbind = (): void => {};
beforeEach(() => {
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('HTMLButtonElement', class {});
  sent = [];
  unbind = bindKeyboard((slot, i) => sent.push([slot, i]));
});
afterEach(() => { unbind(); vi.unstubAllGlobals(); });

/** True: the page itself does nothing with it. */
const key = (type: 'keydown' | 'keyup', code: string, repeat = false): boolean => {
  return !window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, repeat, shiftKey: false }));
};
const forPlayer = (slot: number): PlayerInput[] => sent.filter(([s]) => s === slot).map(([, i]) => i);

describe('aiming from the keyboard', () => {
  it('says once that a key went down, and once that it came up', () => {
    key('keydown', 'ArrowLeft');
    key('keydown', 'ArrowLeft', true);
    key('keyup', 'ArrowLeft');
    expect(forPlayer(0)).toEqual([{ kind: 'aim', move: -1, turn: 0 }, { kind: 'aim', move: 0, turn: 0 }]);
    expect(forPlayer(2)).toEqual(forPlayer(0)); // whoever's turn it is: the match knows
  });

  it('moves and turns at the same time, and stands still with both directions held', () => {
    key('keydown', 'ArrowRight');
    key('keydown', 'KeyA');
    key('keydown', 'ArrowLeft');
    expect(forPlayer(0)).toEqual([
      { kind: 'aim', move: 1, turn: 0 }, { kind: 'aim', move: 1, turn: -1 }, { kind: 'aim', move: 0, turn: -1 },
    ]);
  });

  it('lets go when the page loses the keyboard', () => {
    key('keydown', 'KeyD');
    window.dispatchEvent(new Event('blur'));
    expect(forPlayer(0).at(-1)).toEqual({ kind: 'aim', move: 0, turn: 0 });
  });

  it('says nothing for keys that do not aim', () => {
    key('keydown', 'ArrowUp');
    key('keyup', 'ArrowUp');
    expect(sent).toEqual([]);
  });
});

it('throws a curve with Z and X, once a press', () => {
  key('keydown', 'KeyZ');
  key('keydown', 'KeyZ', true);
  key('keydown', 'KeyX');
  const [left, right] = forPlayer(0) as Extract<PlayerInput, { kind: 'throw' }>[];
  expect(forPlayer(0)).toHaveLength(2);
  expect(left!.curve).toBeGreaterThan(0);
  expect(right!.curve).toBe(-left!.curve);
});

it('still swings with Space and Enter', () => {
  key('keydown', 'Space');
  key('keydown', 'Enter');
  expect(sent).toEqual([[0, expect.objectContaining({ kind: 'swing' })], [2, expect.objectContaining({ kind: 'swing' })]]);
});

describe('a bow from the keyboard', () => {
  let bow: [number, PlayerInput][] = [];
  beforeEach(() => {
    unbind();
    bow = [];
    unbind = bindKeyboard((slot, i) => { if (i.kind === 'keys' || i.kind === 'draw') bow.push([slot, i]); }, undefined, () => true);
  });
  const last = (slot: number): PlayerInput | undefined => bow.filter(([s]) => s === slot).at(-1)?.[1];

  it('aims for whoever\u2019s turn it is, and pulls only the string of the one whose key it is', () => {
    key('keydown', 'ArrowUp');
    key('keydown', 'ArrowLeft');
    expect(last(0)).toEqual({ kind: 'keys', x: -1, y: 1, pull: false });
    expect(last(2)).toEqual(last(0));
    key('keydown', 'Space');
    expect(last(0)).toEqual({ kind: 'keys', x: -1, y: 1, pull: true });
    expect(last(2)).toEqual({ kind: 'keys', x: -1, y: 1, pull: false });
    key('keyup', 'Space');
    expect(last(0)).toEqual({ kind: 'keys', x: -1, y: 1, pull: false });
  });

  it('says each change once', () => {
    key('keydown', 'Space');
    key('keydown', 'Space', true);
    expect(bow).toEqual([[0, { kind: 'keys', x: 0, y: 0, pull: true }]]);
  });

  it('puts the arrow back when the page loses the keyboard, and shoots nothing', () => {
    key('keydown', 'Enter');
    key('keydown', 'ArrowDown');
    window.dispatchEvent(new Event('blur'));
    const said = bow.filter(([slot]) => slot === 2).map(([, i]) => i);
    expect(said.at(-2)).toEqual({ kind: 'draw', pull: null, yaw: 0, pitch: 0 });
    expect(last(2)).toEqual({ kind: 'keys', x: 0, y: 0, pull: false });
  });
});

describe('a sword from the keyboard', () => {
  beforeEach(() => {
    unbind();
    sent = [];
    unbind = bindKeyboard((slot, i) => { if (i.kind !== 'aim') sent.push([slot, i]); }, undefined, undefined, () => true);
  });
  const near = (v: number): unknown => expect.closeTo(v, 5);

  it('is held by the arrows, two together for a slant, and points ahead without them', () => {
    key('keydown', 'ArrowUp');
    expect(sent).toEqual([[0, { kind: 'hold', x: 0, y: 1 }], [2, { kind: 'hold', x: 0, y: 1 }]]);
    key('keydown', 'ArrowUp', true); // a match that has begun since knows nothing of it yet
    expect(sent.slice(2)).toEqual(sent.slice(0, 2));
    key('keydown', 'ArrowRight');
    expect(forPlayer(0).at(-1)).toEqual({ kind: 'hold', x: near(Math.SQRT1_2), y: near(Math.SQRT1_2) });
    key('keyup', 'ArrowUp');
    key('keyup', 'ArrowRight');
    expect(forPlayer(0).at(-1)).toEqual({ kind: 'hold', x: 0, y: 0 });
  });

  it('swings along the way it is held, or down', () => {
    key('keydown', 'Space');
    expect(forPlayer(0)).toEqual([{ kind: 'cut', x: 0, y: -1, strength: expect.any(Number) }]);
    key('keydown', 'Space', true); // held down: still one swing
    key('keydown', 'ArrowLeft');
    key('keydown', 'Enter');
    expect(forPlayer(0)).toHaveLength(2);
    expect(forPlayer(2).at(-1)).toEqual({ kind: 'cut', x: 1, y: 0, strength: expect.any(Number) });
  });

  it('stabs with S, once a press, for the first player', () => {
    key('keydown', 'KeyS');
    key('keydown', 'KeyS', true);
    expect(sent).toEqual([[0, { kind: 'stab', strength: expect.any(Number) }]]);
  });

  it('is let down when the page loses the keyboard', () => {
    key('keydown', 'ArrowDown');
    window.dispatchEvent(new Event('blur'));
    expect(forPlayer(0).at(-1)).toEqual({ kind: 'hold', x: 0, y: 0 });
    expect(forPlayer(2).at(-1)).toEqual({ kind: 'hold', x: 0, y: 0 });
  });
});

it('knows nothing of swords in the other sports', () => {
  for (const code of ['ArrowUp', 'KeyS', 'Space']) key('keydown', code);
  expect(sent.map(([, i]) => i.kind)).toEqual(['swing']);
});

describe('a table from the keyboard', () => {
  let at: [number, PlayerInput][] = [];
  let on: number[] | null = [0];
  beforeEach(() => {
    unbind();
    at = [];
    on = [0];
    unbind = bindKeyboard((slot, i) => at.push([slot, i]), () => {}, () => false, () => false, () => on);
  });
  const said = (k: string, down: boolean): [number, PlayerInput] => [0, { kind: 'key', key: k, down } as PlayerInput];

  it.each([['ArrowLeft', 'left'], ['ArrowUp', 'left'], ['ArrowRight', 'right'], ['ArrowDown', 'right'], ['Tab', 'tab'], ['Space', 'act'], ['Enter', 'act'], ['Backspace', 'back']])('%s is %s, down once and up, and nothing else', (code, k) => {
    key('keydown', code);
    key('keydown', code, true);
    key('keyup', code);
    expect(at).toEqual([said(k, true), said(k, false)]);
  });
  it('has nothing for the other keys', () => {
    for (const code of ['KeyS', 'KeyA', 'KeyZ', 'KeyD']) { key('keydown', code); key('keyup', code); }
    expect(at).toEqual([]);
  });
  it('lets go without a shot when the page loses the keyboard', () => {
    key('keydown', 'Space');
    window.dispatchEvent(new Event('blur'));
    expect(at).toEqual([said('act', true), said('back', true), said('act', false)]);
    window.dispatchEvent(new Event('blur'));
    expect(at).toHaveLength(3); // nothing was held any more
  });
  it('two at one keyboard have a side of it each, and lose nothing of each other', () => {
    on = [0, 2];
    for (const [code, slot, k] of [['KeyA', 0, 'left'], ['KeyD', 0, 'right'], ['KeyW', 0, 'tab'], ['Space', 0, 'act'], ['KeyQ', 0, 'back'], ['ArrowLeft', 2, 'left'], ['ArrowRight', 2, 'right'], ['ArrowUp', 2, 'tab'], ['Enter', 2, 'act'], ['Backspace', 2, 'back']] as const) {
      at = [];
      key('keydown', code);
      key('keyup', code);
      expect(at, code).toEqual([true, false].map((down) => [slot, { kind: 'key', key: k, down }]));
    }
    at = [];
    expect(key('keydown', 'Tab'), 'it must not take the keys out of the page').toBe(true);
    expect(at).toEqual([]);
    key('keydown', 'Space');
    key('keydown', 'Enter');
    window.dispatchEvent(new Event('blur'));
    expect(at.slice(2).map(([slot, i]) => [slot, (i as { key: string }).key])).toEqual([[0, 'back'], [2, 'back'], [0, 'act'], [2, 'act']]);
  });
  it('one at the keyboard has all of it, whichever player that is', () => {
    on = [2];
    for (const code of ['ArrowLeft', 'Space', 'Backspace']) { key('keydown', code); key('keyup', code); }
    expect(at.map(([slot]) => slot)).toEqual([2, 2, 2, 2, 2, 2]);
  });
  it('lets go of a key also when the match is over by then', () => {
    key('keydown', 'Space');
    on = null;
    key('keyup', 'Space');
    expect(at.at(-1)).toEqual(said('act', false));
    key('keydown', 'Space');
    expect(at.at(-1)![1]).toMatchObject({ kind: 'swing' });
  });
});

describe('a game of quick moves with leans, for one player', () => {
  let all: PlayerInput[] = [];
  let off = (): void => {};
  beforeEach(() => { all = []; off = bindKeyboard((_, i) => all.push(i), undefined, undefined, undefined, undefined, () => ({ who: [0], leans: true })); });
  afterEach(() => off());
  const keys = (): PlayerInput[] => all.filter((i) => i.kind === 'keys');

  it('A and D only lean, also while another key goes down', () => {
    key('keydown', 'KeyA');
    key('keydown', 'Space');
    key('keydown', 'ArrowRight');
    expect(all.filter((i) => i.kind === 'hold')).toEqual([{ kind: 'hold', x: -1, y: 0 }]);
    expect(keys()).toEqual([{ kind: 'keys', x: 0, y: 0, pull: true }, { kind: 'keys', x: 1, y: 0, pull: true }]);
  });
  it('lets a pull down, and not go, when the page loses the keyboard', () => {
    key('keydown', 'Space');
    all = [];
    window.dispatchEvent(new Event('blur'));
    expect(all).toEqual([{ kind: 'draw', pull: null, yaw: 0, pitch: 0 }, { kind: 'keys', x: 0, y: 0, pull: false }]);
  });
});

it('keeps a held trigger from firing when the page loses the keyboard', () => {
  const m = new ShellMatch({ mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 });
  unbind();
  unbind = bindKeyboard((slot, i) => m.input(slot, i), () => {}, () => false, () => false, () => [0]);
  const run = (sec: number): void => { for (let i = 0; i < sec * 60; i++) m.step(1 / 60); };
  while (m.view.phase !== 'turn') m.step(1 / 60);
  key('keydown', 'ArrowLeft');
  key('keyup', 'ArrowLeft');
  key('keydown', 'Space');
  run(0.4);
  window.dispatchEvent(new Event('blur'));
  run(3);
  expect(m.view.phase).toBe('turn');
});

describe('a key pressed on a button', () => {
  const on = (code: string, more = {}): void => {
    const e = Object.assign(new Event('keydown', { cancelable: true }), { code, repeat: false, shiftKey: false, ...more });
    Object.defineProperty(e, 'target', { value: new HTMLButtonElement() });
    window.dispatchEvent(e);
  };
  it('is the button\u2019s, but K adds a player there too', () => {
    unbind();
    const add = vi.fn();
    unbind = bindKeyboard((slot, i) => sent.push([slot, i]), add);
    on('Space');
    on('ArrowLeft');
    expect(sent).toEqual([]);
    on('KeyK');
    expect(add).toHaveBeenCalledTimes(1);
    on('KeyK', { repeat: true });
    on('KeyK', { ctrlKey: true });
    expect(add).toHaveBeenCalledTimes(1);
  });
});

it('E and P say that the next hit uses the items of the first and the second', () => {
  for (const code of ['KeyE', 'KeyP', 'KeyR', 'KeyO']) { key('keydown', code); key('keydown', code, true); key('keyup', code); }
  expect(sent).toEqual([[0, { kind: 'use' }], [2, { kind: 'use' }], [0, { kind: 'power' }], [2, { kind: 'power' }]]);
});

describe('a game where a key winds up', () => {
  it('makes the move when the key is let go, the harder the longer it was held, and none when the page loses the keyboard', () => {
    unbind();
    let now = 1000;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    unbind = bindKeyboard((slot, i) => sent.push([slot, i]), () => {}, () => false, () => false, () => null, () => ({ who: [0], leans: true, winds: true }));
    const moves = (): unknown[] => sent.filter(([, i]) => i.kind === 'cut' || i.kind === 'stab').map(([, i]) => i);
    const held = (code: string, ms: number): void => { key('keydown', code); now += ms; key('keyup', code); };
    key('keydown', 'ArrowLeft');
    expect(moves()).toEqual([]);
    expect(sent).toContainEqual([0, { kind: 'keys', x: -1, y: 0, pull: false }]);
    now += 60;
    key('keyup', 'ArrowLeft');
    held('ArrowUp', 300);
    held('Space', 900);
    expect(moves()).toEqual([{ kind: 'cut', x: -1, y: 0, strength: 0, keyed: true }, { kind: 'cut', x: 0, y: 1, strength: 0.5, keyed: true }, { kind: 'stab', strength: 1, keyed: true }]);
    key('keydown', 'Space');
    window.dispatchEvent(new Event('blur'));
    key('keyup', 'Space');
    expect(moves()).toHaveLength(3);
    key('keydown', 'KeyS');
    expect(sent.at(-1)).toEqual([0, { kind: 'hold', x: 0, y: 1 }]);
    clock.mockRestore();
  });
});
