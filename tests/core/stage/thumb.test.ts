import { expect, it } from 'vitest';
import { Thumb } from '../../../src/core/stage/thumb.ts';
import { parsePhoneMsg } from '../../../src/shared/protocol.ts';

it('a stick is where the thumb is, and nowhere once it is let go of', () => {
  const t = new Thumb();
  expect([t.used, t.hears({ kind: 'pad', x: 0.4, y: -2 })]).toEqual([false, true]);
  expect([t.x, t.y, t.used]).toEqual([0.4, -1, true]);
  t.hears({ kind: 'pad', x: 0, y: 0 });
  expect([t.x, t.y, t.used]).toEqual([0, 0, true]);
});
it('turning goes by how far the thumb went, also when a message was lost, and not by where a phone begins', () => {
  const t = new Thumb();
  for (const x of [5, 5.1, 5.4]) t.hears({ kind: 'pad', x, y: 0 });
  expect(t.turned()).toBeCloseTo(0.4);
  expect(t.turned()).toBe(0);
  t.hears({ kind: 'pad', x: 0, y: 0 }); // the app was opened anew
  t.hears({ kind: 'pad', x: -0.2, y: 0 });
  expect(t.turned()).toBeCloseTo(-0.2);
});
it('buttons are pressed once, and some are held', () => {
  const t = new Thumb();
  for (const what of ['pass', 'swing:down', 'card:2']) t.hears({ kind: 'choose', what });
  expect([t.holds('swing'), t.press(), t.press(), t.press(), t.press()]).toEqual([true, 'pass', 'swing', 'card:2', null]);
  t.hears({ kind: 'choose', what: 'swing:up' });
  expect([t.holds('swing'), t.press()]).toEqual([false, null]);
  expect(t.hears({ kind: 'stab', strength: 1 })).toBe(false);
});
it('the phone may say no more than that', () => {
  const said = (m: object): unknown => parsePhoneMsg(JSON.stringify(m));
  expect(said({ type: 'pad', t: 1, x: 0.5, y: -1 })).toEqual({ type: 'pad', t: 1, x: 0.5, y: -1 });
  expect([said({ type: 'pad', t: 1, x: 'a', y: 0 }), said({ type: 'pad', t: 1, x: 1e9, y: 0 }), said({ type: 'choose', what: 'swing:sideways' })]).toEqual([null, null, null]);
  expect(said({ type: 'choose', what: 'swing:down' })).toEqual({ type: 'choose', what: 'swing:down' });
});
