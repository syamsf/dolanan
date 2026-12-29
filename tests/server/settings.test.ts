import { expect, it } from 'vitest';
import { siteSettings } from '../../server/settings.ts';

const PASS = 'the-owners-own-secret';

it('is closed, keeps nothing and has its usual limits when nothing is said', () => {
  expect(siteSettings({}, PASS)).toEqual({
    open: false, pass: PASS, db: null, header: 'cf-connecting-ip', rooms: 200, roomsEach: 5, connections: 2000, connectionsEach: 40, idleMinutes: 30, matches: 50_000, dbMb: 5000, stun: null,
  });
});

it('goes by what is said', () => {
  expect(siteSettings({ SITE_OPEN: 'yes', SITE_DB: 'site', SITE_ADDRESS_HEADER: 'X-Real-IP', SITE_ROOMS: '20', SITE_ROOMS_EACH: '2', SITE_CONNECTIONS: '100', SITE_CONNECTIONS_EACH: '9', SITE_IDLE_MINUTES: '5', SITE_MATCHES: '7', SITE_DB_MB: '9', SITE_STUN: '3478' }, PASS))
    .toEqual({ open: true, pass: PASS, db: 'site', header: 'x-real-ip', rooms: 20, roomsEach: 2, connections: 100, connectionsEach: 9, idleMinutes: 5, matches: 7, dbMb: 9, stun: 3478 });
  expect(siteSettings({ SITE_ADDRESS_HEADER: 'none' }, PASS).header).toBeNull();
  for (const v of ['', 'no', 'true', '1', 'Yes ']) expect(siteSettings({ SITE_OPEN: v }, PASS).open, v).toBe(false);
});

it('does not open to everyone before it is told where their addresses stand: all limits go by those', () => {
  expect(() => siteSettings({ SITE_OPEN: 'yes' }, PASS)).toThrow('SITE_ADDRESS_HEADER');
  expect(siteSettings({ SITE_OPEN: 'yes', SITE_ADDRESS_HEADER: 'none' }, PASS)).toMatchObject({ open: true, header: null });
  expect(siteSettings({ SITE_OPEN: 'yes', SITE_ADDRESS_HEADER: 'cf-connecting-ip' }, PASS)).toMatchObject({ open: true, header: 'cf-connecting-ip' });
});

it('refuses what cannot be meant, and says which line it is', () => {
  for (const v of ['0', '-1', '1.5', 'many', '1e3']) expect(() => siteSettings({ SITE_ROOMS: v }, PASS), v).toThrow('SITE_ROOMS');
  for (const v of ['0', '80', '70000', '3478.5', 'yes']) expect(() => siteSettings({ SITE_STUN: v }, PASS), v).toThrow('SITE_STUN');
  for (const v of ['game', 'postgres', 'template1', 'Site', 'a b', '1a', 'x;drop']) expect(() => siteSettings({ SITE_DB: v }, PASS), v).toThrow('SITE_DB');
  for (const v of ['short', 'with+and&and%-0001', 'x'.repeat(65)]) expect(() => siteSettings({}, v), v).toThrow('SITE_PASS');
  expect(() => siteSettings({ SITE_ADDRESS_HEADER: 'a b' }, PASS)).toThrow('SITE_ADDRESS_HEADER');
});
