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

export function relayPlugin(): Plugin {
  return {
    name: 'phone-tennis-relay',
    configureServer(server) {
      const httpServer = server.httpServer;
      if (!httpServer) return;
      const relay = new Relay();
      const wss = new WebSocketServer({ noServer: true });
      let nextId = 0;

      httpServer.on('upgrade', (req, socket, head) => {
        const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
        if (pathname !== '/ws') return; // leave Vite's own HMR upgrades alone
        wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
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
      server.httpServer?.on('close', () => wss.close());

      server.middlewares.use('/api/info', (req, res, next) => {
        if (req.method !== 'GET') return next();
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ lanIp: lanIp() }));
      });
    },
  };
}
