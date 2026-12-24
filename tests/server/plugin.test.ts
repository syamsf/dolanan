import { describe, it, expect, afterAll, afterEach } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { WebSocket } from 'ws';
import { connect, type AddressInfo } from 'node:net';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_CALIBRATION_FILES, calibrationFileName, openStore, relayPlugin, writeCalibrationFile } from '../../server/plugin';
import { fromHome, originAllowed } from '../../server/live';
import { CalibrationFullError } from '../../server/relay';
import { talk } from './ws.ts';

function open(url: string, origin?: string): Promise<{ ws: WebSocket; next: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, origin === undefined ? {} : { origin });
    const queue: any[] = [];
    const waiters: ((v: any) => void)[] = [];
    ws.on('message', (d) => {
      const m = JSON.parse(d.toString());
      const w = waiters.shift();
      if (w) w(m); else queue.push(m);
    });
    ws.on('error', reject);
    ws.on('open', () =>
      resolve({ ws, next: () => (queue.length ? Promise.resolve(queue.shift()) : new Promise((r) => waiters.push(r))) }));
  });
}

describe('relayPlugin', () => {
  let server: ViteDevServer;
  const sockets: WebSocket[] = [];

  afterAll(async () => {
    sockets.forEach((s) => s.terminate());
    await server?.close();
  });

  it('relays host and phone over /ws and serves /api/info', async () => {
    server = await createServer({
      configFile: false,
      logLevel: 'silent',
      plugins: [relayPlugin()],
      server: { host: '127.0.0.1', port: 0 },
    });
    await server.listen();
    const port = (server.httpServer!.address() as AddressInfo).port;

    const host = await open(`ws://127.0.0.1:${port}/ws`);
    sockets.push(host.ws);
    host.ws.send(JSON.stringify({ type: 'host' }));
    const created = await host.next();
    expect(created.type).toBe('roomCreated');

    const phone = await open(`ws://127.0.0.1:${port}/ws`);
    sockets.push(phone.ws);
    phone.ws.send(JSON.stringify({ type: 'join', v: 4, room: created.room, name: 'Ann', clientId: 'c1' }));
    expect(await phone.next()).toEqual({ type: 'joined', room: created.room });
    expect(await host.next()).toEqual({ type: 'phoneJoined', clientId: 'c1', name: 'Ann' });

    const res = await fetch(`http://127.0.0.1:${port}/api/info`);
    const info = (await res.json()) as { lanIp: string | null };
    expect(info.lanIp === null || typeof info.lanIp === 'string').toBe(true);
  });

  it('refuses a /ws upgrade from a page on another origin, and takes a same-origin one', async () => {
    const port = (server.httpServer!.address() as AddressInfo).port;
    const status = await new Promise<number>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { origin: 'http://evil.example' });
      ws.on('unexpected-response', (_req, res) => { resolve(res.statusCode ?? 0); ws.terminate(); });
      ws.on('open', () => { ws.terminate(); reject(new Error('opened')); });
      ws.on('error', () => {});
    });
    expect(status).toBe(403);
    await expect(talk(`ws://127.0.0.1:${port}/ws`, { host: `evil.example:${port}`, origin: `http://evil.example:${port}` })).rejects.toThrow('403');
    const same = await open(`ws://127.0.0.1:${port}/ws`, `http://127.0.0.1:${port}`);
    sockets.push(same.ws);
    same.ws.send(JSON.stringify({ type: 'host' }));
    expect((await same.next()).type).toBe('roomCreated');
  });

  it('saves a calibration file under the project root over /ws', async () => {
    const root = mkdtempSync(join(tmpdir(), 'pt-cal-'));
    const s = await createServer({
      configFile: false, logLevel: 'silent', root,
      plugins: [relayPlugin()], server: { host: '127.0.0.1', port: 0 },
    });
    await s.listen();
    try {
      const port = (s.httpServer!.address() as AddressInfo).port;
      const host = await open(`ws://127.0.0.1:${port}/ws`);
      sockets.push(host.ws);
      host.ws.send(JSON.stringify({ type: 'host' }));
      await host.next();
      host.ws.send(JSON.stringify({ type: 'saveCalibration', game: 'tennis', data: { a: 1 } }));
      const reply = await host.next();
      expect(reply.type).toBe('calibrationSaved');
      expect(reply.path).toMatch(/^calibration\/tennis-\d{8}-\d{6}\.json$/);
      expect(readFileSync(join(root, reply.path), 'utf8')).toBe('{"a":1}');
      host.ws.send(JSON.stringify({ type: 'saveCalibration', game: 'tennis', data: { a: 2 } }));
      expect(await host.next()).toEqual({ type: 'calibrationError', reason: 'tooSoon' });
      expect(readdirSync(join(root, 'calibration'))).toHaveLength(1);
    } finally {
      await s.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('closes a socket that sends an oversized frame', async () => {
    const port = (server.httpServer!.address() as AddressInfo).port;
    const c = await open(`ws://127.0.0.1:${port}/ws`);
    sockets.push(c.ws);
    const closed = new Promise<number>((r) => c.ws.on('close', (code) => r(code)));
    c.ws.send('x'.repeat(2 * 256 * 1024 + 1));
    expect(await closed).toBe(1009);
  });

  it('terminates a phone that stops answering pings, so the host gets phoneLeft', async () => {
    const hb = await createServer({
      configFile: false,
      logLevel: 'silent',
      plugins: [relayPlugin({ pingIntervalMs: 30, pongTimeoutMs: 120 })],
      server: { host: '127.0.0.1', port: 0 },
    });
    await hb.listen();
    try {
      const port = (hb.httpServer!.address() as AddressInfo).port;
      const host = await open(`ws://127.0.0.1:${port}/ws`);
      sockets.push(host.ws);
      host.ws.send(JSON.stringify({ type: 'host' }));
      const { room } = await host.next();
      const mute = await new Promise<WebSocket>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { autoPong: false });
        ws.on('error', reject);
        ws.on('open', () => resolve(ws));
      });
      sockets.push(mute);
      mute.send(JSON.stringify({ type: 'join', v: 4, room, name: 'Ann', clientId: 'c1' }));
      expect(await host.next()).toEqual({ type: 'phoneJoined', clientId: 'c1', name: 'Ann' });
      expect(await host.next()).toEqual({ type: 'phoneLeft', clientId: 'c1' });
      // the host answers pings (autoPong default) and is still connected
      expect(host.ws.readyState).toBe(WebSocket.OPEN);
    } finally {
      await hb.close();
    }
  });

  it('survives a malformed upgrade URL', async () => {
    const port = (server.httpServer!.address() as AddressInfo).port;
    await new Promise<void>((resolve) => {
      const sock = connect(port, '127.0.0.1', () => {
        sock.write('GET //[ HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
        setTimeout(() => { sock.destroy(); resolve(); }, 100);
      });
      sock.on('error', () => {});
    });
    const ok = await open(`ws://127.0.0.1:${port}/ws`);
    sockets.push(ok.ws);
    ok.ws.send(JSON.stringify({ type: 'host' }));
    expect((await ok.next()).type).toBe('roomCreated');
  });

  it('serves the /join landing page with the uppercased room', async () => {
    const port = (server.httpServer!.address() as AddressInfo).port;
    const res = await fetch(`http://127.0.0.1:${port}/join?room=abcd`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toContain('room=ABCD');
  });

  it('answers 404 with a hint when the APK is not built', async () => {
    const root = mkdtempSync(join(tmpdir(), 'pt-noapk-'));
    const s = await createServer({
      configFile: false, logLevel: 'silent', root,
      plugins: [relayPlugin()], server: { host: '127.0.0.1', port: 0 },
    });
    await s.listen();
    try {
      const port = (s.httpServer!.address() as AddressInfo).port;
      const res = await fetch(`http://127.0.0.1:${port}/dolanan.apk`);
      expect(res.status).toBe(404);
      expect(await res.text()).toContain('APK not built yet');
    } finally {
      await s.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('streams dist-apk/dolanan.apk with the Android package MIME type', async () => {
    const root = mkdtempSync(join(tmpdir(), 'pt-apk-'));
    mkdirSync(join(root, 'dist-apk'));
    const bytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
    writeFileSync(join(root, 'dist-apk', 'dolanan.apk'), bytes);
    const s = await createServer({
      configFile: false, logLevel: 'silent', root,
      plugins: [relayPlugin()], server: { host: '127.0.0.1', port: 0 },
    });
    await s.listen();
    try {
      const port = (s.httpServer!.address() as AddressInfo).port;
      const res = await fetch(`http://127.0.0.1:${port}/dolanan.apk`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('application/vnd.android.package-archive');
      expect(res.headers.get('content-disposition')).toBe('attachment; filename="dolanan.apk"');
      expect(Buffer.from(await res.arrayBuffer()).equals(bytes)).toBe(true);
    } finally {
      await s.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('calibrationFileName', () => {
  it('uses local time, zero padded', () => {
    expect(calibrationFileName('tennis', new Date(2026, 11, 20, 7, 5, 9))).toBe(
      'calibration/tennis-20261220-070509.json',
    );
  });
});

describe('originAllowed', () => {
  it('takes a request with no Origin (the native app sends none)', () => {
    expect(originAllowed(undefined, '192.168.1.5:5173')).toBe(true);
  });

  it('takes an Origin whose host:port matches Host', () => {
    expect(originAllowed('http://192.168.1.5:5173', '192.168.1.5:5173')).toBe(true);
    expect(originAllowed('http://localhost:5173', 'LOCALHOST:5173')).toBe(true);
    expect(originAllowed('http://example.test', 'example.test:80')).toBe(true);
    expect(originAllowed('https://example.test', 'example.test')).toBe(true);
  });

  it('refuses an Origin on another host or port', () => {
    expect(originAllowed('http://evil.example', '192.168.1.5:5173')).toBe(false);
    expect(originAllowed('http://192.168.1.5:8080', '192.168.1.5:5173')).toBe(false);
    expect(originAllowed('http://192.168.1.5', '192.168.1.5:5173')).toBe(false);
  });

  it('refuses an Origin it cannot read, or one with no Host to match', () => {
    expect(originAllowed('null', '192.168.1.5:5173')).toBe(false);
    expect(originAllowed('', '192.168.1.5:5173')).toBe(false);
    expect(originAllowed('http://192.168.1.5:5173', undefined)).toBe(false);
  });
});

describe('fromHome', () => {
  it('takes the addresses and names of a home network', () => {
    for (const host of ['localhost:5173', '127.0.0.1:5173', '192.168.1.5:5173', '192.168.1.5', '[::1]:5173', 'laptop.local:5173', 'laptop:5173']) expect(fromHome({ host }), host).toBe(true);
  });
  it('refuses a name from the internet, and whatever a tunnel or a proxy passes on', () => {
    for (const host of [undefined, '', 'evil.example', 'evil.example:5173', 'a-b.trycloudflare.com', '127.0.0.1.evil.example', '127.0.0.1.nip.io:5173', 'local.evil.example']) expect(fromHome({ host }), String(host)).toBe(false);
    for (const h of ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'forwarded']) expect(fromHome({ host: 'localhost:5173', [h]: '1.2.3.4' }), h).toBe(false);
  });
});

describe('writeCalibrationFile', () => {
  const at = new Date(2026, 11, 20, 7, 5, 9);
  let root = '';
  const fresh = () => { root = mkdtempSync(join(tmpdir(), 'pt-calw-')); return root; };
  afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = ''; });

  it('writes calibration/<game>-<stamp>.json under the root', async () => {
    fresh();
    expect(await writeCalibrationFile(root, 'tennis', '{"a":1}', at)).toBe('calibration/tennis-20261220-070509.json');
    expect(readFileSync(join(root, 'calibration/tennis-20261220-070509.json'), 'utf8')).toBe('{"a":1}');
  });

  it('never overwrites: a taken name gets -2, -3, ... before .json', async () => {
    fresh();
    expect(await writeCalibrationFile(root, 'tennis', '1', at)).toBe('calibration/tennis-20261220-070509.json');
    expect(await writeCalibrationFile(root, 'tennis', '2', at)).toBe('calibration/tennis-20261220-070509-2.json');
    expect(await writeCalibrationFile(root, 'tennis', '3', at)).toBe('calibration/tennis-20261220-070509-3.json');
    expect(readFileSync(join(root, 'calibration/tennis-20261220-070509.json'), 'utf8')).toBe('1');
    expect(readFileSync(join(root, 'calibration/tennis-20261220-070509-3.json'), 'utf8')).toBe('3');
  });

  it(`refuses to write once the folder holds ${MAX_CALIBRATION_FILES} files`, async () => {
    expect(MAX_CALIBRATION_FILES).toBe(200);
    fresh();
    await writeCalibrationFile(root, 'tennis', '1', at, 2);
    await writeCalibrationFile(root, 'tennis', '2', at, 2);
    await expect(writeCalibrationFile(root, 'badminton', '3', at, 2)).rejects.toBeInstanceOf(CalibrationFullError);
    expect(existsSync(join(root, 'calibration/badminton-20261220-070509.json'))).toBe(false);
    expect(readdirSync(join(root, 'calibration'))).toHaveLength(2);
  });
});

describe('openStore', () => {
  it('is none without docker/.env, so the relay saves files only', () => {
    const root = mkdtempSync(join(tmpdir(), 'pt-store-'));
    try {
      expect(openStore(root)).toBeNull();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('opens a pool from docker/.env without connecting yet', async () => {
    const root = mkdtempSync(join(tmpdir(), 'pt-store-'));
    try {
      mkdirSync(join(root, 'docker'));
      writeFileSync(join(root, 'docker', '.env'), 'POSTGRES_USER=game\nPOSTGRES_PASSWORD=pw\nPOSTGRES_DB=game\nDB_PORT=1\n');
      const opened = openStore(root);
      expect(opened).not.toBeNull();
      await opened!.close();
      await expect(opened!.close()).resolves.toBeUndefined(); // a second close (a Vite restart) must not reject and crash the server
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
