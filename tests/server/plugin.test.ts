import { describe, it, expect, afterAll } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { WebSocket } from 'ws';
import { connect, type AddressInfo } from 'node:net';
import { relayPlugin } from '../../server/plugin';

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
    phone.ws.send(JSON.stringify({ type: 'join', room: created.room, name: 'Ann', clientId: 'c1' }));
    expect(await phone.next()).toEqual({ type: 'joined', room: created.room });
    expect(await host.next()).toEqual({ type: 'phoneJoined', clientId: 'c1', name: 'Ann' });

    const res = await fetch(`http://127.0.0.1:${port}/api/info`);
    const info = (await res.json()) as { lanIp: string | null };
    expect(info.lanIp === null || typeof info.lanIp === 'string').toBe(true);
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
});
