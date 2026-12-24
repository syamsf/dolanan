import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerInput } from '../../src/core/game.ts';
import { bindKeyboard } from '../../src/core/keyboard.ts';

let sent: [number, PlayerInput][] = [];
let unbind = (): void => {};
beforeEach(() => {
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('HTMLButtonElement', class {});
  sent = [];
  unbind = bindKeyboard((slot, i) => sent.push([slot, i]));
});
afterEach(() => { unbind(); vi.unstubAllGlobals(); });

const key = (type: 'keydown' | 'keyup', code: string, repeat = false): void => {
  window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, repeat, shiftKey: false }));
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
