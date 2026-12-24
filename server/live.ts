import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Conn, Relay } from './relay.ts';

/**
 * Whether a /ws upgrade may proceed: a request with no Origin (the native app sends none) or one whose
 * Origin host:port matches its Host header (the host page). A browser always sends Origin, so a page
 * on any other site cannot open the relay.
 */
export function originAllowed(origin: string | undefined, host: string | undefined): boolean {
  if (origin === undefined) return true;
  if (!host) return false;
  try {
    const o = new URL(origin);
    if (o.protocol !== 'http:' && o.protocol !== 'https:') return false;
    return o.host === new URL(`${o.protocol}//${host}`).host;
  } catch {
    return false;
  }
}

/**
 * Whether a /ws upgrade is from home: asked for by an address or a name that only works here, and not passed on by a tunnel or a proxy.
 * Otherwise a site that points its name at this computer, or a tunnel to this port, would have all the rights of the host's page.
 */
export function fromHome(headers: IncomingMessage['headers']): boolean {
  if (['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'forwarded'].some((h) => headers[h] !== undefined)) return false;
  const name = (headers.host ?? '').replace(/:\d+$/, '').toLowerCase();
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(name) || /^\[[0-9a-f:.]+\]$/.test(name) || /^[a-z0-9-]+(\.local|\.localhost)?$/.test(name);
}

export function refuse(socket: Duplex, status: string): void {
  socket.on('error', () => {});
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export interface LiveOptions {
  /** The largest message, bytes; one that is larger ends its connection. */
  maxPayload: number;
  /** How often every socket is pinged (ms). */
  pingIntervalMs?: number;
  /** A socket with no pong for this long is terminated (ms). */
  pongTimeoutMs?: number;
  /** How many messages a second a connection may send, and how many it may have saved up. */
  rate?: { perSecond: number; saved: number };
}

let nextId = 0;

/** The live connections of one server, each handed to the relay. */
export class Live {
  private readonly wss: WebSocketServer;
  private readonly lastPong = new WeakMap<WebSocket, number>();
  private readonly heartbeat: ReturnType<typeof setInterval>;

  constructor(private readonly relay: Relay, private readonly opts: LiveOptions) {
    this.wss = new WebSocketServer({ noServer: true, maxPayload: opts.maxPayload });
    const timeout = opts.pongTimeoutMs ?? 5000;
    // A phone that vanishes silently (no TCP close) is found by missing pongs.
    this.heartbeat = setInterval(() => {
      const now = Date.now();
      for (const ws of this.wss.clients) {
        if (now - (this.lastPong.get(ws) ?? now) > timeout) ws.terminate();
        else ws.ping();
      }
    }, opts.pingIntervalMs ?? 2000);
  }

  get count(): number {
    return this.wss.clients.size;
  }

  /** `guest`: see Conn. */
  accept(req: IncomingMessage, socket: Duplex, head: Buffer, guest?: string): void {
    const own = guest === undefined && req.socket.remoteAddress !== undefined && req.socket.remoteAddress === req.socket.localAddress;
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.lastPong.set(ws, Date.now());
      ws.on('pong', () => this.lastPong.set(ws, Date.now()));
      const conn: Conn = {
        id: String(++nextId),
        send: (data) => { if (ws.readyState === ws.OPEN) ws.send(data); },
        close: () => ws.close(),
        ...(guest !== undefined ? { guest } : { own }),
      };
      const { rate } = this.opts;
      let left = rate?.saved ?? 0;
      let at = Date.now();
      this.relay.onConnect(conn);
      ws.on('message', (data) => {
        if (rate) {
          const now = Date.now();
          left = Math.min(rate.saved, left + ((now - at) / 1000) * rate.perSecond) - 1;
          at = now;
          if (left < 0) return ws.terminate();
        }
        this.relay.onMessage(conn, data.toString());
      });
      ws.on('close', () => this.relay.onClose(conn));
      ws.on('error', () => ws.terminate());
    });
  }

  close(): void {
    clearInterval(this.heartbeat);
    for (const ws of this.wss.clients) {
      ws.close(1001);
      setTimeout(() => ws.terminate(), 500).unref();
    }
    this.wss.close();
  }
}
