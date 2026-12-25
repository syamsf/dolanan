import { createHash, timingSafeEqual } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { Live, originAllowed, refuse } from './live.ts';
import { MAX_PHONE_MSG, type Relay } from './relay.ts';
import { sendApk, sendJoinPage } from './routes.ts';

/** What friends need at most: 3 screens and 4 phones, some of them just coming back. */
export const DOOR = { connections: 12, rate: { perSecond: 200, saved: 400 } } as const;

/** Says that an address leads to this door, and not to something else on the computer. */
export const DOOR_SIGN = 'X-Dolanan-Door';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.bin': 'application/octet-stream',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8',
};
const SMALLER = new Set(['.html', '.js', '.css', '.wasm', '.svg', '.ttf', '.bin']);

interface Page { body: Buffer; packed: Buffer | null; type: string; keep: boolean }

/** Every file of the built page, by its path: what is not in here does not exist for a stranger. */
async function pages(dist: string): Promise<Map<string, Page>> {
  const all = new Map<string, Page>();
  const found = await readdir(dist, { recursive: true, withFileTypes: true });
  await Promise.all(found.filter((f) => f.isFile()).map(async (f) => {
    const file = join(f.parentPath, f.name);
    const ext = extname(f.name);
    const type = TYPES[ext];
    if (!type) return;
    const body = await readFile(file);
    const path = file.slice(dist.length).replaceAll('\\', '/').replace(/^\/*/, '/');
    all.set(path, { body, packed: SMALLER.has(ext) ? await promisify(gzip)(body) : null, type, keep: path.startsWith('/assets/') });
  }));
  const index = all.get('/index.html');
  if (!index) throw new Error('the game is not built');
  all.set('/', index);
  return all;
}

const digest = (s: string): Buffer => createHash('sha256').update(s).digest();

/**
 * The only thing the internet gets to see: a server of its own, on this computer's own address, for the tunnel to lead to.
 * It has the built page, the app, and with the right key the join page and a live connection as a guest of `room`.
 * Wrong keys are only refused: this one is far too long to guess, and shutting the door for a while would shut out the friends.
 */
export async function openDoor(o: { relay: Relay; dist: string; apk: string; room: string; key: string; port?: number }): Promise<{ port: number; close(): void }> {
  const files = await pages(o.dist);
  const live = new Live(o.relay, { maxPayload: MAX_PHONE_MSG, rate: DOOR.rate });
  const key = digest(o.key);
  const hasKey = (url = ''): boolean => timingSafeEqual(digest(new URLSearchParams(url.split('?')[1] ?? '').get('key') ?? ''), key);

  const server = createServer((req, res) => {
    res.setHeader(DOOR_SIGN, '1');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer'); // the address holds the key
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader('X-Frame-Options', 'DENY');
    const path = (req.url ?? '').split('?')[0]!;
    if (req.method === 'GET' || req.method === 'HEAD') {
      const page = files.get(path);
      if (page) {
        const packed = page.packed && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')) ? page.packed : null;
        const body = packed ?? page.body;
        res.setHeader('Content-Type', page.type);
        res.setHeader('Cache-Control', page.keep ? 'public, max-age=31536000, immutable' : 'no-store');
        res.setHeader('Vary', 'Accept-Encoding');
        if (packed) res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Length', String(body.length));
        res.end(req.method === 'HEAD' ? undefined : body);
        return;
      }
      if (req.method === 'GET' && path === '/join' && hasKey(req.url)) { // it leads on with the key
        res.setHeader('Cache-Control', 'no-store');
        return sendJoinPage(req, res, o.apk, o.key);
      }
      if (path === '/dolanan.apk') return sendApk(req, res, o.apk);
    }
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Not found');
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
