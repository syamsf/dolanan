import { describe, it, expect, afterAll } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { WebSocket } from 'ws';
import { connect, type AddressInfo } from 'node:net';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { calibrationFileName, relayPlugin } from '../../server/plugin';

function open(url: string): Promise<{ ws: WebSocket; next: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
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
      const res = await fetch(`http://127.0.0.1:${port}/phone-tennis.apk`);
      expect(res.status).toBe(404);
      expect(await res.text()).toContain('APK not built yet');
    } finally {
      await s.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('streams dist-apk/phone-tennis.apk with the Android package MIME type', async () => {
    const root = mkdtempSync(join(tmpdir(), 'pt-apk-'));
    mkdirSync(join(root, 'dist-apk'));
    const bytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
    writeFileSync(join(root, 'dist-apk', 'phone-tennis.apk'), bytes);
    const s = await createServer({
      configFile: false, logLevel: 'silent', root,
      plugins: [relayPlugin()], server: { host: '127.0.0.1', port: 0 },
    });
    await s.listen();
    try {
      const port = (s.httpServer!.address() as AddressInfo).port;
      const res = await fetch(`http://127.0.0.1:${port}/phone-tennis.apk`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('application/vnd.android.package-archive');
      expect(res.headers.get('content-disposition')).toBe('attachment; filename="phone-tennis.apk"');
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
