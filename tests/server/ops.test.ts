import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Store } from '../../server/db.ts';
import { ask, openOps, Tallies } from '../../server/ops.ts';
import { siteSettings } from '../../server/settings.ts';
import { openSite } from '../../server/site.ts';
import { save } from '../shared/matchData.ts';
import { gameFolder, getFrom } from './folder.ts';
import { talk, type Talk } from './ws.ts';

const undo: (() => void)[] = [];
afterEach(() => { for (const f of undo.splice(0).reverse()) f(); });

async function running(env: Record<string, string> = {}, store?: Store) {
  const root = gameFolder(undo);
  const tallies = new Tallies();
  const site = await openSite({ dist: join(root, 'dist'), apk: 'none', port: 0, settings: siteSettings({ SITE_OPEN: 'yes', SITE_ADDRESS_HEADER: 'x-real-ip', ...env }, 'the-owners-own-secret'), tallies, ...(store ? { store } : {}) });
  undo.push(site.close);
  const ops = await openOps({ port: 0, site });
  undo.push(ops.close);
  const ws = async (from = '203.0.113.7'): Promise<Talk> => { const c = await talk(`ws://127.0.0.1:${site.port}/ws`, { 'x-real-ip': from }); undo.push(() => c.ws.terminate()); return c; };
  const host = async (n: number, from?: string): Promise<Talk> => { const c = await ws(from); c.ws.send(JSON.stringify({ type: 'host', key: `the-secret-of-page-${n}` })); return c; };
  return { site, ops, tallies, ws, host };
}

describe('what only the server itself may ask of the site', () => {
  it('whether it is well, what is on, and to make ready for an update', async () => {
    const { ops, host } = await running();
    const h = await host(1);
    await h.next();
    h.ws.send('{"type":"playing"}');
    expect(await ask('health', ops.port)).toEqual({ ok: true, text: 'ok' });
    await expect.poll(async () => JSON.parse((await ask('counts', ops.port)).text)).toEqual({ rooms: 1, matches: 1, phones: 0, screens: 0 });
    expect((await ask('drain', ops.port)).ok).toBe(true);
    expect(await h.next()).toEqual({ type: 'updating' });
    expect((await ask('finish', ops.port)).ok).toBe(true);
    expect(await h.next()).toEqual({ type: 'refused', why: 'updating' });
  });

  it('is told when the site does not answer', async () => {
    const { site, ops } = await running();
    site.close();
    expect((await ask('health', ops.port)).ok).toBe(false);
    ops.close();
    expect((await ask('health', ops.port)).ok).toBe(false);
  });

  it('is not to be had by anyone else, nor by a link in a browser', async () => {
    const { site, ops } = await running();
    for (const path of ['/health', '/counts', '/drain', '/finish']) expect((await getFrom(site.port)(path)).status, path).toBe(404);
    expect((await getFrom(ops.port)('/drain')).status, 'only by POST').toBe(404);
    expect((await getFrom(ops.port)('/else', 'POST')).status).toBe(404);
    expect((await getFrom(ops.port)('/drain', 'POST', { host: 'evil.example' })).status).toBe(404);
  });

  it('is asked by a word of the program, which knows no other', () => {
    const run = (word: string) => spawnSync(process.execPath, ['--experimental-transform-types', '--no-warnings', 'server/site-main.ts', 'ask', word], { encoding: 'utf8', env: { PATH: process.env.PATH, SITE_OPS_PORT: '1' } });
    expect(run('health').status).toBe(1);
    expect(run('else').status).toBe(1);
    expect(run('else').stderr).toContain('health, counts, drain or finish');
  });
});

describe('the line of each hour', () => {
  it('says what there was, and begins anew', () => {
    const t = new Tallies();
    t.saw({ rooms: 18, matches: 9, phones: 30, screens: 4 });
    for (const why of ['busy', 'full', 'full', 'flood'] as const) t.refused(why);
    for (let i = 0; i < 34; i++) t.kept();
    const now = { rooms: 12, matches: 5, phones: 21, screens: 3 };
    expect(t.line(now)).toBe('[site] rooms 12 (most 18), matches 5, phones 21, screens 3; refused: busy 1, full 2, flood 1; kept 34 matches');
    expect(t.line(now)).toBe('[site] rooms 12 (most 12), matches 5, phones 21, screens 3; refused: busy 0, full 0, flood 0; kept 0 matches');
  });

  it('counts whom the site sends away, and names nobody', async () => {
    const said: unknown[] = [];
    for (const f of ['log', 'warn', 'error'] as const) { const s = vi.spyOn(console, f).mockImplementation((...a) => { said.push(a); }); undo.push(() => s.mockRestore()); }
    const { tallies, host, ws, site } = await running({ SITE_ROOMS_EACH: '1', SITE_CONNECTIONS_EACH: '3' }, { ready: async () => {}, saveMatch: async () => {} } as unknown as Store);
    const h = await host(1);
    await h.next();
    expect(await (await host(2)).next()).toMatchObject({ why: 'busy' });
    for (const no of [1, 2]) { h.ws.send(JSON.stringify({ type: 'saveMatch', ...save({ age: no }) })); await h.next(); }
    await Promise.all([ws(), ws()]);
    await expect(ws()).rejects.toThrow('503');
    const f = await host(3, '203.0.113.9');
    await f.next();
    for (let i = 0; i < 1500; i++) f.ws.send('{"type":"playing"}');
    await f.closed;
    const line = tallies.line(site.counts());
    expect(line).toMatch(/rooms \d \(most 2\).*refused: busy 1, full 1, flood 1; kept 1 matches$/);
    expect(line + JSON.stringify(said)).not.toMatch(/203\.0\.113|the-secret|Sam/);
  });
});
