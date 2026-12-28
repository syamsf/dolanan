import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { builtPages, notFound, safeHeaders } from './built.ts';
import { parseEnv } from './db.ts';
import { Live, originAllowed, refuse } from './live.ts';
import { MAX_PHONE_MSG, Relay } from './relay.ts';
import { sendApk, sendJoinPage } from './routes.ts';

/** What one connection may send, and how many there may be: of guests, and of pages that run a game. `beatMs`: how often they hear that the line is there. */
export const SITE = {
  connections: 40, rate: { perSecond: 200, saved: 400 }, hostRate: { perSecond: 600, saved: 1200 }, hostMessage: 64 * 1024, beatMs: 2000,
} as const;

const secret = (bytes: number): string => randomBytes(bytes).toString('base64url');
const digest = (s: string): Buffer => createHash('sha256').update(s).digest();

/** `SITE_PASS` in `root`/.env, with which a page may make a room for as long as the site is not open to everyone. Made when there is none yet. */
export function sitePass(root: string): string {
  const file = join(root, '.env');
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  const known = parseEnv(text).SITE_PASS;
  if (known) return known;
  const pass = secret(18);
  appendFileSync(file, `${text === '' || text.endsWith('\n') ? '' : '\n'}SITE_PASS=${pass}\n`, { mode: 0o600 });
  return pass;
}

/**
 * The public site: the built page, the app, and a live connection for each game's page, screens and phones. It has no list of what it hides;
 * what is not named here does not exist. It keeps nothing: neither matches nor calibrations nor who was there.
 */
export async function openSite(o: { dist: string; apk: string; port: number; address?: string; pass: string; beatMs?: number }): Promise<{ port: number; close(): void }> {
  const pages = await builtPages(o.dist);
  const pass = digest(o.pass);
  const relay = new Relay({ links: { makeKey: () => secret(18), mayHost: (said) => timingSafeEqual(digest(said ?? ''), pass) } });
  const guests = new Live(relay, { maxPayload: MAX_PHONE_MSG, rate: SITE.rate });
  const hosts = new Live(relay, { maxPayload: SITE.hostMessage, rate: SITE.hostRate });
  const beat = setInterval(() => relay.beat(), o.beatMs ?? SITE.beatMs);
  const keyOf = (url = ''): string | null => new URLSearchParams(url.split('?')[1] ?? '').get('key');

  const server = createServer((req, res) => {
    safeHeaders(res);
    if (pages.send(req, res)) return;
    const path = (req.url ?? '').split('?')[0]!;
    const key = keyOf(req.url);
    if (req.method === 'GET' && path === '/join' && key !== null && relay.roomByKey(key) !== null) {
      res.setHeader('Cache-Control', 'no-store');
      return sendJoinPage(req, res, o.apk, key, 'nothing');
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && path === '/dolanan.apk') return sendApk(req, res, o.apk);
    notFound(res);
  });

  server.on('upgrade', (req, socket, head) => {
    if ((req.url ?? '').split('?')[0] !== '/ws') return refuse(socket, '404 Not Found');
    const key = keyOf(req.url);
    if ((key !== null && relay.roomByKey(key) === null) || !originAllowed(req.headers.origin, req.headers.host)) return refuse(socket, '403 Forbidden');
    if (guests.count + hosts.count >= SITE.connections) return refuse(socket, '503 Service Unavailable');
    if (key === null) hosts.accept(req, socket, head);
    else guests.accept(req, socket, head, key);
  });
  server.on('clientError', (_err, socket) => { if (socket.writable) refuse(socket, '400 Bad Request'); else socket.destroy(); });

  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(o.port, o.address ?? '127.0.0.1', done);
  });
  return {
    port: (server.address() as AddressInfo).port,
    close(): void {
      clearInterval(beat);
      guests.close();
      hosts.close();
      server.close();
      setTimeout(() => server.closeAllConnections(), 1000).unref();
    },
  };
}
