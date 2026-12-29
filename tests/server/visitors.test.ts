import type { IncomingMessage } from 'node:http';
import { expect, it } from 'vitest';
import { addressOf, Visitors } from '../../server/visitors.ts';

const from = (socket: string | undefined, said?: string): IncomingMessage => ({ socket: { remoteAddress: socket }, headers: said === undefined ? {} : { 'x-real-ip': said } }) as unknown as IncomingMessage;
const said = (a: string): string => addressOf(from('127.0.0.1', a), 'x-real-ip');

it('knows where someone comes from, and a home with IPv6 by its network', () => {
  expect(said('203.0.113.7')).toBe('203.0.113.7');
  expect(said('::ffff:203.0.113.7')).toBe('203.0.113.7');
  expect(said('2001:db8:1:2:aaaa::1')).toBe(said('2001:db8:1:2::9'));
  expect(said('2001:DB8:1:2::9')).toBe(said('2001:0db8:0001:0002:0:0:0:3'));
  expect(said('2001:db8:1:3::9')).not.toBe(said('2001:db8:1:2::9'));
  expect(said('::1')).toBe(said('::2'));
});

it('believes the header only when it is told to, and only when it holds an address', () => {
  expect(addressOf(from('10.0.0.9', '203.0.113.7'), null)).toBe('10.0.0.9');
  for (const s of [undefined, '', 'nonsense', '203.0.113.7, 10.0.0.1']) expect(addressOf(from('10.0.0.9', s), 'x-real-ip'), String(s)).toBe('10.0.0.9');
  expect(addressOf(from(undefined), null)).toBe('unknown');
});

it('counts them, in all and for each address', () => {
  const v = new Visitors(3, 2);
  const a = [v.enter('a'), v.enter('a')];
  expect(v.enter('a')).toBeNull();
  const b = v.enter('b');
  expect(b).not.toBeNull();
  expect(v.enter('c'), 'full').toBeNull();
  a[0]!();
  a[0]!();
  expect(v.enter('c')).not.toBeNull();
  expect(v.enter('d'), 'letting go twice counts once').toBeNull();
  b!();
  expect(v.enter('a')).not.toBeNull();
});

it('lets nobody new in from where someone was cut off, for a while', () => {
  let now = 0;
  const v = new Visitors(9, 9, () => now);
  const before = v.enter('a');
  v.shut('a');
  expect([v.enter('a'), v.enter('b') !== null]).toEqual([null, true]);
  now = 9999;
  expect(v.enter('a')).toBeNull();
  now = 10_000;
  expect(v.enter('a')).not.toBeNull();
  before!();
});

it('lets someone come and go, but not a hundred times a second', () => {
  let now = 0;
  const v = new Visitors(100, 5, () => now);
  const visit = (a: string): boolean => { const left = v.enter(a); left?.(); return left !== null; };
  expect(Array.from({ length: 12 }, () => visit('a')).filter(Boolean).length, 'twice as many as may be there at once').toBe(10);
  expect(visit('b')).toBe(true);
  now = 1000;
  expect(Array.from({ length: 9 }, () => visit('a')).filter(Boolean).length, 'and then four a second').toBe(4);
  now = 60_000;
  expect(Array.from({ length: 12 }, () => visit('a')).filter(Boolean).length).toBe(10);
});
