import { describe, expect, it } from 'vitest';
import { Once } from '../../src/core/numbered.ts';
import { parseHostMsg, parsePhoneMsg, type Numbered, type PhoneMsg } from '../../src/shared/protocol.ts';

const swing = (n?: number): PhoneMsg & Numbered => ({ type: 'swing', t: 1, power: 1, side: 'fore', shot: 'flat', ...(n === undefined ? {} : { n }) });
const blade = (n?: number): PhoneMsg & Numbered => ({ type: 'blade', t: 1, q: [1, 0, 0, 0], step: 5, g: [0, 0, 0, 0, 0, 0], ...(n === undefined ? {} : { n }) });

describe('a message that came by two ways', () => {
  it('counts once, whichever copy was first', () => {
    const o = new Once();
    expect([o.fresh(swing(1)), o.fresh(swing(1)), o.fresh(swing(2)), o.fresh(swing(1))]).toEqual([true, false, true, false]);
  });
  it('counts always without a number: such a phone has one way only', () => {
    const o = new Once();
    expect([o.fresh(swing()), o.fresh(swing()), o.fresh(blade()), o.fresh(blade())]).toEqual([true, true, true, true]);
  });
  it('still counts after newer ones if it was not there yet: its direct copy was lost', () => {
    const o = new Once();
    expect([o.fresh(blade(9)), o.fresh(swing(4)), o.fresh(swing(4))]).toEqual([true, true, false]);
  });
  it('is dropped when it only says where something was, and that is known newer', () => {
    const o = new Once();
    expect([o.fresh(blade(9)), o.fresh(blade(8)), o.fresh(blade(9)), o.fresh(blade(10))]).toEqual([true, false, false, true]);
    expect([o.fresh({ type: 'loose', t: 2, pull: 1, n: 20 }), o.fresh({ type: 'draw', t: 1, pull: 1, q: [1, 0, 0, 0], n: 19 })], 'the string was let go since').toEqual([true, false]);
  });
  it('leaves nobody walking: an older step aside does not count after the newer one', () => {
    const o = new Once();
    const aim = (move: -1 | 0 | 1, n: number): PhoneMsg & Numbered => ({ type: 'aim', move, turn: 0, n });
    // The direct copy of the press is lost; its release is here; then the server brings both.
    expect([o.fresh(aim(0, 6)), o.fresh(aim(1, 5)), o.fresh(aim(0, 6)), o.fresh(aim(1, 7))]).toEqual([true, false, false, true]);
  });
  it('is judged only by its own kind: that the arm was let go counts, also after something else', () => {
    const o = new Once();
    expect([o.fresh({ type: 'arm', swing: 1, n: 4 }), o.fresh(swing(6)), o.fresh(blade(7)), o.fresh({ type: 'arm', n: 5 }), o.fresh({ type: 'arm', swing: 1, n: 4 })]).toEqual([true, true, true, true, false]);
    expect([o.fresh({ type: 'slide', t: 1, x: 0.5, n: 9 }), o.fresh({ type: 'slide', t: 1, x: 0.4, n: 8 }), o.fresh({ type: 'slide', t: 2, x: 0, n: 10 })]).toEqual([true, false, true]);
  });
  it('is known for as long as its copy can be on the way', () => {
    const o = new Once();
    for (let n = 1; n <= 3000; n++) expect(o.fresh(swing(n))).toBe(true);
    for (let n = 2501; n <= 3000; n++) expect(o.fresh(swing(n))).toBe(false);
  });
});

describe('the number of a message', () => {
  const read = (more: object) => parsePhoneMsg(JSON.stringify({ ...swing(), ...more }));
  it('is kept by both sides, and a bad one is no reason to lose the swing', () => {
    expect(read({ n: 7 })).toEqual(swing(7));
    for (const n of ['7', -1, 1.5, null, 0]) expect(read({ n }), String(n)).toEqual(swing());
    const hit = (more: object) => parseHostMsg(JSON.stringify({ type: 'toPhone', clientId: 'a', msg: { type: 'hit', quality: 'good', ...more } }));
    expect(hit({ n: 3 })).toEqual({ type: 'toPhone', clientId: 'a', msg: { type: 'hit', quality: 'good', n: 3 } });
    expect(hit({ n: 'x' })).toEqual({ type: 'toPhone', clientId: 'a', msg: { type: 'hit', quality: 'good' } });
  });
});
