import { createSocket } from 'node:dgram';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Store } from '../../server/db.ts';
import { openSite, SITE, sitePass } from '../../server/site.ts';
import { siteSettings } from '../../server/settings.ts';
import { save } from '../shared/matchData.ts';
import { gameFolder, getFrom, NOTHING } from './folder.ts';
import { talk, type Talk } from './ws.ts';

const PASS = 'the-owners-own-secret';
const TAB = 'a-secret-of-this-page';
const undo: (() => void)[] = [];
afterEach(() => { for (const f of undo.splice(0).reverse()) f(); });

async function setup(o: { apk?: boolean; beatMs?: number; firstMs?: number; env?: Record<string, string>; page?: string } = {}) {
  const root = gameFolder(undo, o.apk);
  if (o.page) writeFileSync(join(root, 'dist', 'index.html'), o.page);
  const site = await openSite({ dist: join(root, 'dist'), apk: join(root, 'dist-apk', 'dolanan.apk'), port: 0, settings: siteSettings(o.env ?? {}, PASS), ...(o.beatMs ? { beatMs: o.beatMs } : {}), ...(o.firstMs ? { firstMs: o.firstMs } : {}) });
  undo.push(site.close);
  const at = `127.0.0.1:${site.port}`;
  const ws = async (key?: string, headers = {}): Promise<Talk> => {
    const c = await talk(`ws://${at}/ws${key === undefined ? '' : `?key=${key}`}`, headers);
    undo.push(() => c.ws.terminate());
    return c;
  };
  /** Another page with a room. */
  const host = async (tab = TAB): Promise<Talk & { room: string; key: string }> => {
    const c = await ws(undefined, { origin: `http://${at}` });
    c.ws.send(JSON.stringify({ type: 'host', key: tab, pass: PASS }));
    const { type, room, key } = await c.next();
    expect(type).toBe('roomCreated');
    return { ...c, room, key };
  };
  const phone = async (key: string, room: string, clientId = 'c1'): Promise<Talk> => {
    const c = await ws(key);
    c.ws.send(JSON.stringify({ type: 'join', v: 4, room, name: 'Budi', clientId }));
    return c;
  };
  return { root, site, at, get: getFrom(site.port), ws, host, phone };
}

describe('the public site', () => {
  it('serves the page, its files and the app, and nothing else', async () => {
    const { get } = await setup({ apk: true });
    for (const path of ['/', '/index.html', '/?room=HOST&key=x']) expect(await get(path)).toMatchObject({ status: 200, body: '<!doctype html>the game' });
    expect(await get('/assets/main-1a2b.js')).toMatchObject({ status: 200, body: 'console.log("game")', headers: { 'content-type': 'text/javascript; charset=utf-8', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' } });
    const picture = await get('/assets/tile-1a2b.jpg', 'GET', { 'accept-encoding': 'gzip' });
    expect(picture).toMatchObject({ status: 200, body: 'a picture', headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' } });
    expect(picture.headers['content-encoding']).toBeUndefined();
    expect(await get('/dolanan.apk')).toMatchObject({ status: 200, body: 'PK' });
    expect(await get('/dolanan.apk', 'HEAD')).toMatchObject({ status: 200, body: '' });
    expect(await get('/kept')).toMatchObject({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    expect((await get('/kept')).body).toContain('Nothing about you');
    for (const path of NOTHING) expect(await get(path), path).toMatchObject({ status: 404, body: 'Not found' });
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) expect((await get('/', method)).status, method).toBe(404);
  });

  it('tells the page how it is run, and leaves the rest of it as it was built', async () => {
    const page = '<!doctype html><html lang="en"><head></head>the game</html>';
    for (const [env, mark] of [[{}, 'data-site="closed"'], [{ SITE_OPEN: 'yes', SITE_ADDRESS_HEADER: 'cf-connecting-ip' }, 'data-site="open"']] as const) {
      const { get } = await setup({ env, page });
      for (const path of ['/', '/index.html']) expect((await get(path)).body).toBe(page.replace('lang="en"', `lang="en" ${mark} data-keeps="no"`));
    }
  });

  it('has a helper for direct lines when it is told to, and does without when its port is taken', async () => {
    const page = '<html lang="en">';
    const other = createSocket('udp4');
    await new Promise<void>((r) => { other.bind(0, '127.0.0.1', r); });
    const { port } = other.address();
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await (await setup({ env: { SITE_STUN: String(port) }, page })).get('/')).body).not.toContain('data-helper');
    expect(warned.mock.calls[0]![0]).toContain('EADDRINUSE');
    warned.mockRestore();
    await new Promise<void>((r) => { other.close(() => r()); });
    expect((await (await setup({ env: { SITE_STUN: String(port) }, page })).get('/')).body).toContain(`data-helper="${port}"`);
  });

  it('tells everyone in a room how to use the relay, but no app that does not know it', async () => {
    const env = { SITE_RELAY: '3479', SITE_RELAY_IP: '203.0.113.7', SITE_RELAY_SECRET: 'a-secret-of-the-server-itself' };
    const { site, ws, host } = await setup({ env });
    const h = await host();
    const pass = { type: 'relay', ip: '203.0.113.7', port: 3479, user: expect.stringMatching(new RegExp(`^\\d{10}:${h.room}$`)), pass: expect.stringMatching(/^[A-Za-z0-9+/]{27}=$/) };
    expect(await h.next()).toEqual(pass);
    const join = async (clientId: string, app?: string): Promise<Talk> => {
      const c = await ws(h.key);
      c.ws.send(JSON.stringify({ type: 'join', v: 4, room: h.room, name: 'Budi', clientId, ...(app ? { device: { model: 'P', android: '16', app } } : {}) }));
      expect(await c.next()).toMatchObject({ type: 'joined' });
      expect(await h.next()).toMatchObject({ type: 'phoneJoined', clientId });
      return c;
    };
    const told = await join('new', '1.24');
    expect(await told.next()).toEqual(pass);
    const others = [await join('old', '1.23'), await join('silent')];
    const s = await ws(h.key);
    s.ws.send(JSON.stringify({ type: 'screen', v: 4, room: h.room, id: 'there' }));
    expect(await s.next()).toMatchObject({ type: 'screenJoined' });
    expect(await s.next()).toEqual(pass);
    expect(await h.next()).toMatchObject({ type: 'screenJoined' });
    // Every half hour, as a page may stay open for a whole evening.
    site.passes();
    for (const c of [h, told, s]) expect(await c.next()).toEqual(pass);
    // The page of the match was reloaded.
    h.ws.close();
    const again = await ws(undefined);
    again.ws.send(JSON.stringify({ type: 'host', key: TAB, pass: PASS, back: true }));
    expect(await again.next()).toMatchObject({ type: 'roomCreated', room: h.room });
    expect(await again.next()).toEqual(pass);
    for (const [i, c] of others.entries()) {
      again.ws.send(JSON.stringify({ type: 'toPhone', clientId: ['old', 'silent'][i], msg: { type: 'ping', id: 1, h0: 1 } }));
      expect(await c.next()).toMatchObject({ type: 'ping' });
    }
  });

  it('answers an echo at once, and a word that is only to keep the Wi-Fi awake, and only whoever said it', async () => {
    const { ws } = await setup({ beatMs: 60_000 });
    const h = await ws(undefined);
    h.ws.send(JSON.stringify({ type: 'host', key: TAB, pass: PASS }));
    const made = await h.next();
    expect(made).toMatchObject({ type: 'roomCreated', echoes: true });
    const s = await ws(made.key);
    s.ws.send(JSON.stringify({ type: 'screen', v: 4, room: made.room, id: 'there' }));
    expect(await s.next()).toMatchObject({ type: 'screenJoined', echoes: true });
    expect(await h.next()).toMatchObject({ type: 'screenJoined' });
    for (const [c, t] of [[h, 12.5], [s, 99]] as const) {
      c.ws.send('{"type":"awake"}');
      expect(await c.next(), 'it is the answer that wakes it').toEqual({ type: 'awake' });
      c.ws.send(JSON.stringify({ type: 'echo', t }));
      expect(await c.next()).toEqual({ type: 'echo', t });
    }
    s.ws.send(JSON.stringify({ type: 'got', s: 1, at: null, late: 0 }));
    expect(await h.next(), 'nothing of it came here').toMatchObject({ type: 'fromScreen', msg: { type: 'got' } });
  });

  it('says so when it keeps matches, and what a failing database says stays here', async () => {
    const root = gameFolder(undo);
    writeFileSync(join(root, 'dist', 'index.html'), '<html lang="en">');
    const store = { ready: async () => {}, saveMatch: async () => { throw Object.assign(new Error('value of Ann Secretname is too long'), { code: '22001' }); } } as unknown as Store;
    const site = await openSite({ dist: join(root, 'dist'), apk: 'none', port: 0, settings: siteSettings({ SITE_OPEN: 'yes', SITE_ADDRESS_HEADER: 'cf-connecting-ip' }, PASS), store });
    undo.push(site.close);
    expect((await getFrom(site.port)('/')).body).toBe('<html lang="en" data-site="open" data-keeps="yes">');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    undo.push(() => warn.mockRestore());
    const h = await talk(`ws://127.0.0.1:${site.port}/ws`);
    undo.push(() => h.ws.terminate());
    h.ws.send(JSON.stringify({ type: 'host', key: TAB }));
    await h.next();
    h.ws.send(JSON.stringify({ type: 'saveMatch', ...save() }));
    expect(await h.next()).toMatchObject({ type: 'matchSaved', ok: false });
    expect(JSON.stringify(warn.mock.calls)).toContain('22001');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('Secretname');
  });

  it('gives the owner a room with a key, and lets a screen and a phone in with it', async () => {
    const { host, ws, phone } = await setup();
    const h = await host();
    expect(h.key).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    const tv = await ws(h.key);
    tv.ws.send(JSON.stringify({ type: 'screen', v: 4, room: h.room, id: 'tv' }));
    const { type, room } = await tv.next();
    expect(type).toBe('screenJoined');
    expect((await h.next()).type).toBe('screenJoined');
    const p = await phone(h.key, room);
    expect(await p.next()).toEqual({ type: 'joined', room });
    expect(await h.next()).toEqual({ type: 'phoneJoined', clientId: 'c1', name: 'Budi', no: 1, line: 1, screen: 'tv' });
  });

  it('gives nobody else a room', async () => {
    const { ws } = await setup();
    for (const pass of [undefined, '', 'guess', PASS.slice(1), `${PASS}x`]) {
      const c = await ws();
      c.ws.send(JSON.stringify({ type: 'host', key: TAB, pass }));
      expect(await c.next()).toEqual({ type: 'refused', why: 'closed' });
      await c.closed;
    }
  });

  it('knows no other key, and no other page', async () => {
    const { host, ws, at } = await setup();
    const h = await host();
    for (const key of ['', 'wrong', h.key.slice(1), `${h.key}x`, h.room, PASS]) await expect(ws(key), key).rejects.toThrow('403');
    await expect(ws(h.key, { origin: 'https://evil.example' })).rejects.toThrow('403');
    await expect(ws(undefined, { origin: 'https://evil.example' })).rejects.toThrow('403');
    await expect(talk(`ws://${at}/other`)).rejects.toThrow('404');
  });

  it('keeps two games apart', async () => {
    const { host, phone } = await setup();
    const a = await host();
    const b = await host('the-secret-of-another-page');
    expect(b.key).not.toBe(a.key);
    const p = await phone(a.key, b.room);
    expect(await p.next()).toEqual({ type: 'error', reason: 'noRoom' });
    await p.closed;
    expect(await (await phone(b.key, b.room)).next()).toEqual({ type: 'joined', room: b.room });
  });

  it('has a join page for the rooms that are there, with their key, and it says what is true here', async () => {
    const { get, host } = await setup({ apk: true });
    const h = await host();
    const page = await get(`/join?room=${h.room}&key=${h.key}`, 'GET', { host: 'dolanan.example.id' });
    expect(page.status).toBe(200);
    expect(page.body).toContain(`intent://online?host=dolanan.example.id&amp;port=443&amp;room=${h.room}&amp;key=${h.key}#Intent`);
    expect(page.body).toContain('version 1.7');
    expect(page.body).not.toContain('friend');
    expect(page.body).toContain('Nothing about you or the match is kept');
    const as = async (headers: object): Promise<string> => (await get(`/join?room=${h.room}&key=${h.key}`, 'GET', { host: 'dolanan.example.id', ...headers })).body;
    for (const l of ['id-ID,id;q=0.9,en;q=0.8', 'id']) expect(await as({ 'accept-language': l }), l).toContain('<html lang="id">');
    for (const l of ['en-US,en;q=0.9,id;q=0.8', 'fr', '']) expect(await as({ 'accept-language': l }), l).toContain('<html lang="en">');
    expect(await as({ 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' })).toContain('Android phones only');
    for (const path of ['/join', `/join?room=${h.room}`, `/join?room=${h.room}&key=`, `/join?room=${h.room}&key=wrong`]) expect((await get(path)).status, path).toBe(404);
  });

  it('takes 128 KB from a host and 4 KB from a guest', async () => {
    const { host, ws } = await setup();
    const h = await host();
    const tv = await ws(h.key);
    tv.ws.send(JSON.stringify({ type: 'screen', v: 4, room: h.room, id: 'tv' }));
    await tv.next();
    h.ws.send(JSON.stringify({ type: 'toScreen', screen: 'tv', msg: { type: 'moment', x: 'x'.repeat(60_000) } }));
    expect((await tv.next()).x.length).toBe(60_000);
    tv.ws.send('x'.repeat(4097));
    expect(await tv.closed).toBe(1009);
    h.ws.send('x'.repeat(SITE.hostMessage + 1));
    expect(await h.closed).toBe(1009);
  });

  it('takes 40 connections from one address, and another one once one has gone', async () => {
    const { ws } = await setup();
    const home = { 'cf-connecting-ip': '203.0.113.7' };
    const all = await Promise.all(Array.from({ length: 40 }, () => ws(undefined, home)));
    await expect(ws(undefined, home)).rejects.toThrow('503');
    await ws(undefined, { 'cf-connecting-ip': '203.0.113.8' });
    all[0]!.ws.close();
    await all[0]!.closed;
    await ws(undefined, home);
  });

  it('and only so many in all', async () => {
    const { ws } = await setup({ env: { SITE_CONNECTIONS: '2' } });
    await ws(undefined, { 'cf-connecting-ip': '203.0.113.1' });
    await ws(undefined, { 'cf-connecting-ip': '203.0.113.2' });
    await expect(ws(undefined, { 'cf-connecting-ip': '203.0.113.3' })).rejects.toThrow('503');
  });

  it('does not wait for someone who says nothing, but for a phone that holds still', async () => {
    const { ws, host, phone } = await setup({ firstMs: 150 });
    const h = await host();
    const p = await phone(h.key, h.room);
    expect((await p.next()).type).toBe('joined');
    const [silent, guest] = [await ws(), await ws(h.key)];
    await Promise.all([silent.closed, guest.closed]);
    await new Promise((r) => { setTimeout(r, 300); });
    expect([p.ws.readyState, h.ws.readyState]).toEqual([1, 1]);
  });

  it('hears one message of someone it does not know, and no second one when that was nonsense', async () => {
    const { ws, host } = await setup();
    for (const c of [await ws(), await ws((await host()).key)]) {
      for (let i = 0; i < 100; i++) c.ws.send('nonsense');
      let heard = 0;
      c.ws.on('message', () => { heard++; });
      expect(await c.next()).toEqual({ type: 'error', reason: 'badMessage' });
      await c.closed;
      expect(heard, 'it is not answered again and again').toBe(1);
    }
  });

  it('cuts off a page that sends more than any match does', async () => {
    const { host, ws } = await setup();
    const h = await host();
    const big = JSON.stringify({ type: 'toScreen', screen: 'tv', msg: { x: 'x'.repeat(60_000) } });
    for (let i = 0; i < 60; i++) h.ws.send(big);
    h.ws.send(JSON.stringify({ type: 'online', on: 7 }));
    expect(await h.next(), '3.6 MB at once are allowed').toEqual({ type: 'error', reason: 'badMessage' });
    for (let i = 0; i < 40; i++) h.ws.send(big);
    expect(await h.closed).toBe(1006);
    await expect(ws(undefined), 'and does not come back at once').rejects.toThrow('503');
    await ws(undefined, { 'cf-connecting-ip': '203.0.113.9' });
  });

  it('gives anyone a room once it is open', async () => {
    const { ws } = await setup({ env: { SITE_OPEN: 'yes', SITE_ADDRESS_HEADER: 'cf-connecting-ip' } });
    const c = await ws();
    c.ws.send(JSON.stringify({ type: 'host', key: TAB }));
    expect(await c.next()).toMatchObject({ type: 'roomCreated' });
  });

  it('gives five to one address, and says so when that is all', async () => {
    const { ws } = await setup({ env: { SITE_OPEN: 'yes', SITE_ADDRESS_HEADER: 'cf-connecting-ip' } });
    const room = async (i: number, address: string): Promise<string> => {
      const c = await ws(undefined, { 'cf-connecting-ip': address });
      c.ws.send(JSON.stringify({ type: 'host', key: `the-secret-of-page-${i}` }));
      const m = await c.next();
      return m.why ?? m.type;
    };
    for (let i = 0; i < 5; i++) expect(await room(i, '203.0.113.7')).toBe('roomCreated');
    expect(await room(5, '203.0.113.7')).toBe('busy');
    expect(await room(6, '203.0.113.8')).toBe('roomCreated');
  });

  it('keeps so many matches of one address, and what is in them only so fast', async () => {
    const root = gameFolder(undo);
    let kept = 0;
    const store = { ready: async () => {}, saveMatch: async () => { kept++; } } as unknown as Store;
    const site = await openSite({ dist: join(root, 'dist'), apk: 'none', port: 0, settings: siteSettings({}, PASS), store });
    undo.push(site.close);
    const h = await talk(`ws://127.0.0.1:${site.port}/ws`);
    undo.push(() => h.ws.terminate());
    h.ws.send(JSON.stringify({ type: 'host', key: TAB, pass: PASS }));
    await h.next();
    const keep = async (n: number, big = ''): Promise<boolean> => {
      h.ws.send(JSON.stringify({ type: 'saveMatch', ...save({ id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` }), big }));
      return (await h.next()).ok;
    };
    for (let i = 0; i < 20; i++) expect(await keep(i), `match ${i}`).toBe(true);
    expect(await keep(20), 'no real address begins so many at once').toBe(false);
    expect(await keep(19), 'the last it has begun go on').toBe(true);
    let n = 0;
    while (n < 40 && await keep(19, 'x'.repeat(100_000))) n++;
    expect(n, 'some 2 MB at once').toBeGreaterThan(10);
    expect(n).toBeLessThan(21);
    expect(kept).toBe(21 + n);
  });

  it('says to a host now and then that the line is there', async () => {
    const { host } = await setup({ beatMs: 20 });
    expect(await (await host()).next()).toEqual({ type: 'beat' });
  });

  it('writes nothing, whatever it is sent to keep', async () => {
    const { root, host, phone } = await setup();
    const files = (): string[] => (readdirSync(root, { recursive: true }) as string[]).sort().map((f) => `${f} ${statSync(join(root, f)).mtimeMs}`);
    const before = files();
    const h = await host();
    await (await phone(h.key, h.room)).next();
    await h.next();
    h.ws.send(JSON.stringify({ type: 'saveMatch', ...save() }));
    expect(await h.next()).toMatchObject({ type: 'matchSaved', ok: false });
    h.ws.send(JSON.stringify({ type: 'saveCalibration', game: 'tennis', data: { a: 1 }, phoneId: 'c1' }));
    expect(await h.next()).toMatchObject({ type: 'calibrationError', reason: 'unavailable' });
    h.ws.send(JSON.stringify({ type: 'saveAim', game: 'tennis', phoneId: 'c1', profile: null }));
    expect(await h.next()).toMatchObject({ type: 'aimSaved', ok: false });
    expect(files()).toEqual(before);
  });

  it('is on this computer only, and gone once closed', async () => {
    const { site, get, host } = await setup();
    const h = await host();
    site.close();
    expect(await h.closed).toBe(1001);
    await expect(get('/')).rejects.toThrow();
  });
});

describe('the owner\u2019s secret', () => {
  it('is made once, and what else is in .env stays', () => {
    const root = gameFolder(undo);
    const env = join(root, '.env');
    writeFileSync(env, '# mine\nONLINE_URL=https://a.example');
    const pass = sitePass(root);
    expect(pass).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(readFileSync(env, 'utf8')).toBe(`# mine\nONLINE_URL=https://a.example\nSITE_PASS=${pass}\n`);
    expect(sitePass(root)).toBe(pass);
    expect(readFileSync(env, 'utf8').match(/SITE_PASS/g)!.length).toBe(1);
  });
  it('gets a file for itself alone where there is none', () => {
    const root = gameFolder(undo);
    expect(sitePass(root)).toBe(sitePass(root));
    expect(statSync(join(root, '.env')).mode & 0o777).toBe(0o600);
  });
});
