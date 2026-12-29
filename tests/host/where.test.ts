import { expect, it } from 'vitest';
import { whereIs } from '../../src/host/where.ts';

it('knows by the page itself whether this is the public site, and how that is run', () => {
  expect(whereIs({})).toEqual({ site: false, open: false, keeps: false });
  expect(whereIs({ site: 'open', keeps: 'yes' })).toEqual({ site: true, open: true, keeps: true });
  expect(whereIs({ site: 'closed', keeps: 'no' })).toEqual({ site: true, open: false, keeps: false });
});
