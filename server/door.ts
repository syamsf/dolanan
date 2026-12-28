import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { builtPages, notFound, safeHeaders } from './built.ts';
import { Live, originAllowed, refuse } from './live.ts';
import { MAX_PHONE_MSG, type Relay } from './relay.ts';
import { sendApk, sendJoinPage } from './routes.ts';

/** What friends need at most: 3 screens and 4 phones, some of them just coming back. */
export const DOOR = { connections: 12, rate: { perSecond: 200, saved: 400 } } as const;

/** Says that an address leads to this door, and not to something else on the computer. */
export const DOOR_SIGN = 'X-Dolanan-Door';

const digest = (s: string): Buffer => createHash('sha256').update(s).digest();

/**
 * The only thing the internet gets to see: a server of its own, on this computer's own address, for the tunnel to lead to.
 * It has the built page, the app, and with the right key the join page and a live connection as a guest of `room`.
 * Wrong keys are only refused: this one is far too long to guess, and shutting the door for a while would shut out the friends.
 */
export async function openDoor(o: { relay: Relay; dist: string; apk: string; room: string; key: string; port?: number }): Promise<{ port: number; close(): void }> {
  const pages = await builtPages(o.dist);
  const live = new Live(o.relay, { maxPayload: MAX_PHONE_MSG, rate: DOOR.rate });
  const key = digest(o.key);
  const hasKey = (url = ''): boolean => timingSafeEqual(digest(new URLSearchParams(url.split('?')[1] ?? '').get('key') ?? ''), key);

  const server = createServer((req, res) => {
    res.setHeader(DOOR_SIGN, '1');
    safeHeaders(res);
    if (pages.send(req, res)) return;
    const path = (req.url ?? '').split('?')[0]!;
    if (req.method === 'GET' && path === '/join' && hasKey(req.url)) { // it leads on with the key
      res.setHeader('Cache-Control', 'no-store');
      return sendJoinPage(req, res, o.apk, o.key);
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && path === '/dolanan.apk') return sendApk(req, res, o.apk);
    notFound(res);
  });

  server.on('upgrade', (req, socket, head) => {
    if ((req.url ?? '').split('?')[0] !== '/ws') return refuse(socket, '404 Not Found');
    if (!hasKey(req.url) || !originAllowed(req.headers.origin, req.headers.host)) return refuse(socket, '403 Forbidden');
    if (live.count >= DOOR.connections) return refuse(socket, '503 Service Unavailable');
    live.accept(req, socket, head, o.room);
  });
  server.on('clientError', (_err, socket) => { if (socket.writable) refuse(socket, '400 Bad Request'); else socket.destroy(); });

  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(o.port ?? 0, '127.0.0.1', done);
  });
  return {
    port: (server.address() as AddressInfo).port,
    close(): void {
      live.close();
      server.close();
      setTimeout(() => server.closeAllConnections(), 1000).unref();
    },
  };
}
