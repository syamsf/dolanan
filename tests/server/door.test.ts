import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DOOR, openDoor } from '../../server/door.ts';
import { Relay, type Conn } from '../../server/relay.ts';
import { talk, type Talk } from './ws.ts';

const KEY = 'the-key-in-the-link-0001';
const undo: (() => void)[] = [];
afterEach(() => { for (const f of undo.splice(0).reverse()) f(); });

async function setup(o: { apk?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'pt-door-'));
  undo.push(() => rmSync(root, { recursive: true, force: true }));
  const put = (path: string, text: string): void => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), text); };
  put('dist/index.html', '<!doctype html>the game');
  put('dist/assets/main-1a2b.js', 'console.log("game")');
  put('dist/fonts/f.ttf', 'font');
  put('dist/assets/archer-0-1a2b.bin', 'a player');
  put('dist/notes.map', 'not for anyone');
  put('package.json', '{"secret":1}');
  put('docker/.env', 'POSTGRES_PASSWORD=secret');
  if (o.apk) put('dist-apk/dolanan.apk', 'PK');
  const relay = new Relay({ makeCode: ((l) => () => l.shift()!)(['HOST', 'SCRA', 'SCRB', 'SCRC', 'SCRD']), online: () => ({ stop: () => {} }) });
  const told: any[] = [];
  const host: Conn = { id: 'host', own: true, send: (d) => told.push(JSON.parse(d)), close: () => {} };
  relay.onMessage(host, '{"type":"host"}');
  relay.onMessage(host, '{"type":"online","on":true}');
  const door = await openDoor({ relay, dist: join(root, 'dist'), apk: join(root, 'dist-apk', 'dolanan.apk'), room: 'HOST', key: KEY });
  undo.push(door.close);
  const at = `127.0.0.1:${door.port}`;
  /** Not tidied up on the way, as `fetch` would. */
  const get = (path: string, method = 'GET', headers = {}): Promise<{ status: number; body: string; headers: Record<string, unknown> }> => new Promise((done, fail) => {
    const r = request({ host: '127.0.0.1', port: door.port, path, method, headers }, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; }).on('end', () => done({ status: res.statusCode!, body, headers: res.headers }));
    });
    r.on('error', fail).end();
  });
  const ws = async (key: string | null = KEY, headers = {}): Promise<Talk> => {
    const c = await talk(`ws://${at}/ws${key === null ? '' : `?key=${key}`}`, headers);
    undo.push(() => c.ws.terminate());
    return c;
  };
  return { relay, door, at, get, ws, told, host };
}

describe('the door to the internet', () => {
  it('serves the page, its files, the join page and the app', async () => {
    const { get, at } = await setup({ apk: true });
    for (const path of ['/', '/index.html', `/?room=HOST&key=${KEY}`]) expect(await get(path)).toMatchObject({ status: 200, body: '<!doctype html>the game' });
    expect(await get('/assets/main-1a2b.js')).toMatchObject({ status: 200, body: 'console.log("game")', headers: { 'content-type': 'text/javascript; charset=utf-8' } });
    const packed = await fetch(`http://${at}/assets/main-1a2b.js`);
    expect(packed.headers.get('content-encoding')).toBe('gzip');
    expect(await packed.text()).toBe('console.log("game")');
    const player = await fetch(`http://${at}/assets/archer-0-1a2b.bin`);
    expect([player.status, player.headers.get('content-type'), player.headers.get('content-encoding'), await player.text()]).toEqual([200, 'application/octet-stream', 'gzip', 'a player']);
    expect(await get('/', 'HEAD')).toMatchObject({ status: 200, body: '' });
    expect(await get('/dolanan.apk')).toMatchObject({ status: 200, body: 'PK', headers: { 'cache-control': 'no-store' } });
    expect(await get('/dolanan.apk', 'HEAD')).toMatchObject({ status: 200, body: '' });
    const page = await get(`/join?room=scra&key=${KEY}`, 'GET', { host: 'a-b-c.trycloudflare.com' });
    expect(page.status).toBe(200);
    expect(page.body).toContain(`intent://online?host=a-b-c.trycloudflare.com&amp;port=443&amp;room=SCRA&amp;key=${KEY}#Intent`);
    expect(page.headers['referrer-policy']).toBe('no-referrer');
  });

  it('tells the key to nobody who does not have it', async () => {
    const { get } = await setup({ apk: true });
    for (const path of ['/join', '/join?room=HOST', '/join?room=HOST&key=', '/join?room=HOST&key=wrong', `/join?room=HOST&key=${KEY.slice(1)}`, '/', '/index.html', '/dolanan.apk', '/ws', '/x']) {
      const r = await get(path);
      expect(JSON.stringify([r.body, r.headers]), path).not.toContain(KEY.slice(1));
      if (path.startsWith('/join')) expect(r.status, path).toBe(404);
    }
  });

  it('does not know anything else', async () => {
    const { get } = await setup();
    for (const path of [
      '/package.json', '/src/host/main.ts', '/docker/.env', '/api/info', '/notes.map', '/dist/index.html', '/calibration', '/ws', '/joined', '/join/x', '/assets', '/assets/',
      '/../package.json', '/assets/../../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '//package.json', '/@fs/etc/passwd', '/index.html/', '/\\..\\package.json', '/__proto__', '/constructor',
    ]) {
      const r = await get(path);
      expect(r.status, path).toBe(404);
      expect(r.body).toBe('Not found');
    }
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) expect((await get('/', method)).status, method).toBe(404);
    expect((await get('/dolanan.apk')).status).toBe(404);
  });

  it('needs the right key, and a page of its own', async () => {
    const { ws, at } = await setup();
    for (const key of [null, '', 'wrong', KEY.slice(1), `${KEY}x`]) await expect(ws(key), String(key)).rejects.toThrow('403');
    await expect(ws(KEY, { origin: 'https://evil.example' })).rejects.toThrow('403');
    await expect(talk(`ws://${at}/other?key=${KEY}`)).rejects.toThrow('404');
    await ws(KEY, { origin: `http://${at}` });
    await ws();
  });

  it('lets a friend in as a guest: a screen and a phone, not a host', async () => {
    const { ws, told } = await setup();
    const a = await ws();
    a.ws.send('{"type":"host"}');
    expect(await a.next()).toEqual({ type: 'error', reason: 'badMessage' });
    a.ws.send('{"type":"screen","v":4,"room":"HOST","id":"tv"}');
    expect(await a.next()).toEqual({ type: 'screenJoined', room: 'SCRA' });
    const p = await ws();
    p.ws.send('{"type":"join","v":4,"room":"SCRA","name":"Budi","clientId":"c1"}');
    expect(await p.next()).toEqual({ type: 'joined', room: 'SCRA' });
    expect(told.at(-1)).toEqual({ type: 'phoneJoined', clientId: 'c1', name: 'Budi', screen: 'tv' });
  });

  it('does not shut friends out for the wrong keys of someone else', async () => {
    const { ws } = await setup();
    for (let i = 0; i < 40; i++) await expect(ws('wrong')).rejects.toThrow('403');
    await ws();
  });

  it('gives one try at a room', async () => {
    const { ws } = await setup();
    const c = await ws();
    c.ws.send('{"type":"screen","v":4,"room":"NONE","id":"tv"}');
    expect(await c.next()).toEqual({ type: 'error', reason: 'noRoom' });
    await c.closed;
  });

  it('takes 12 connections, 4 KB a message and 200 messages a second', async () => {
    const { ws } = await setup();
    const all = await Promise.all(Array.from({ length: DOOR.connections }, () => ws()));
    await expect(ws()).rejects.toThrow('503');
    all[0]!.ws.send('x'.repeat(4096));
    expect(await all[0]!.next()).toEqual({ type: 'error', reason: 'badMessage' });
    all[0]!.ws.send('x'.repeat(4097));
    expect(await all[0]!.closed).toBe(1009);
    for (let i = 0; i < DOOR.rate.saved; i++) all[1]!.ws.send('x');
    for (let i = 0; i < DOOR.rate.saved; i++) await all[1]!.next();
    for (let i = 0; i < DOOR.rate.saved * 2; i++) all[1]!.ws.send('x');
    expect(await all[1]!.closed).toBe(1006);
    await ws();
  });

  it('is on this computer only, and gone once closed', async () => {
    const { door, get, ws } = await setup();
    const c = await ws();
    door.close();
    expect(await c.closed).toBe(1001);
    await expect(get('/')).rejects.toThrow();
  });
});
