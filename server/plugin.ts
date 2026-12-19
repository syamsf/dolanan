import { networkInterfaces } from 'node:os';
import type { Plugin } from 'vite';
import { WebSocketServer, type WebSocket } from 'ws';
import { Relay, type Conn } from './relay.ts';

function lanIp(): string | null {
  for (const addrs of Object.values(networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family === 'IPv4' && !a.internal) return a.address;
    }
  }
  return null;
}

export interface RelayPluginOptions {
  /** How often every socket is pinged (ms). */
  pingIntervalMs?: number;
  /** A socket with no pong for this long is terminated (ms). */
  pongTimeoutMs?: number;
}

export function relayPlugin(opts: RelayPluginOptions = {}): Plugin {
  const pingIntervalMs = opts.pingIntervalMs ?? 2000;
  const pongTimeoutMs = opts.pongTimeoutMs ?? 5000;
  return {
    name: 'phone-tennis-relay',
    configureServer(server) {
      const httpServer = server.httpServer;
      if (!httpServer) return;
      const relay = new Relay();
      const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
      let nextId = 0;
      const lastPong = new WeakMap<WebSocket, number>();

      // A phone that vanishes silently (no TCP close) is found by missing pongs.
      const heartbeat = setInterval(() => {
        const now = Date.now();
        for (const ws of wss.clients) {
          if (now - (lastPong.get(ws) ?? now) > pongTimeoutMs) ws.terminate();
          else ws.ping();
        }
      }, pingIntervalMs);

      httpServer.on('upgrade', (req, socket, head) => {
        const pathname = (req.url ?? '').split('?')[0];
        if (pathname !== '/ws') return; // leave Vite's own HMR upgrades alone
        wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
          lastPong.set(ws, Date.now());
          ws.on('pong', () => lastPong.set(ws, Date.now()));
          const conn: Conn = {
            id: String(++nextId),
            send: (data) => { if (ws.readyState === ws.OPEN) ws.send(data); },
            close: () => ws.close(),
          };
          relay.onConnect(conn);
          ws.on('message', (data) => relay.onMessage(conn, data.toString()));
          ws.on('close', () => relay.onClose(conn));
          ws.on('error', () => ws.terminate());
        });
      });
      httpServer.on('close', () => { clearInterval(heartbeat); wss.close(); });

      server.middlewares.use('/api/info', (req, res, next) => {
        if (req.method !== 'GET') return next();
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ lanIp: lanIp() }));
      });
    },
  };
}
