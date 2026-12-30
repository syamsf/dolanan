import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { builtPages, notFound, safeHeaders } from './built.ts';
import { parseEnv, type Store } from './db.ts';
import { keptPageHtml } from './kept-page.ts';
import { Live, originAllowed, refuse } from './live.ts';
import type { Tallies } from './ops.ts';
import { Purses } from './purse.ts';
import { MAX_PHONE_MSG, Relay, type SiteCounts } from './relay.ts';
import { relayPass } from './relayPass.ts';
import { sendApk, sendJoinPage } from './routes.ts';
import type { SiteSettings } from './settings.ts';
import { openStun } from './stun.ts';
import { addressOf, Visitors } from './visitors.ts';

/**
 * What one connection may send: a guest, and a page that runs a game, the largest of whose messages is a record of a long round. `beatMs`: how often
 * they hear that the line is there; `firstMs`: how long one may take to say who it is.
 */
export const SITE = {
  rate: { perSecond: 200, saved: 400 }, hostRate: { perSecond: 450, saved: 900, bytes: { perSecond: 1_000_000, saved: 4_000_000 } }, hostMessage: 128 * 1024,
  /** What may wait for someone who does not listen. */
  maxBehind: 1_000_000,
  /** What one address may store: new matches, and bytes of them. Five homes at one address that play without a pause need a third of it. */
  matches: { perSecond: 1 / 60, saved: 20 }, stored: { perSecond: 20_000, saved: 2_000_000 },
  beatMs: 2000, firstMs: 15_000, sweepMs: 60_000, passMs: 30 * 60_000,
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

/** `store`, that says once of each match that it is kept. */
function counting(store: Store, kept: () => void): Store {
  const known = new Set<string>();
  return {
    ...store,
    async saveMatch(m, seen, version) {
      await store.saveMatch(m, seen, version);
      if (known.has(m.id)) return;
      known.add(m.id);
      if (known.size > 1000) known.delete(known.values().next().value!);
      kept();
    },
  };
}

/** The running site. `drain`, `finish`, `passes`: see Relay. */
export interface SiteHandle { port: number; counts(): SiteCounts; drain(): void; finish(): void; passes(): void; close(): void }

/**
 * The public site: the built page, the app, and a live connection for each game's page, screens and phones. It has no list of what it hides;
 * what is not named here does not exist. With a `store` it keeps matches (siteStore.ts); never calibrations, nor who was there.
 */
export async function openSite(o: { dist: string; apk: string; port: number; address?: string; settings: SiteSettings; store?: Store; tallies?: Tallies; beatMs?: number; firstMs?: number; version?: () => Promise<string | null> }): Promise<SiteHandle> {
  const { open, header, rooms, roomsEach, idleMinutes, relay: at } = o.settings;
  // The browsers come to it themselves: whoever stands in front of the site only passes the web on. Without it all goes by the server, so it is never a reason not to start.
  const stun = o.settings.stun === null ? null : await openStun(o.settings.stun, o.address ?? '127.0.0.1')
    .catch((err: NodeJS.ErrnoException) => { console.warn(`[site] no helper for direct lines: UDP ${o.settings.stun} ${err.code ?? 'cannot be used'}`); return null; });
  const pages = await builtPages(o.dist, `data-site="${open ? 'open' : 'closed'}" data-keeps="${o.store ? 'yes' : 'no'}"${stun ? ` data-helper="${stun.port}"` : ''}`); // src/host/where.ts
  const pass = digest(o.settings.pass);
  const [matches, stored] = [new Purses(SITE.matches), new Purses(SITE.stored)];
  const relay: Relay = new Relay({
    ...(o.store ? { store: counting(o.store, () => o.tallies?.kept()) } : {}), ...(o.version ? { version: o.version } : {}),
    links: { makeKey: () => secret(18), mayHost: (said) => open || timingSafeEqual(digest(said ?? ''), pass), rooms, roomsEach, idleMs: idleMinutes * 60_000,
      made: () => o.tallies?.saw(relay.counts()),
      ...(at ? { pass: (room: string) => relayPass(at, room, Date.now()) } : {}),
      busy: () => o.tallies?.refused('busy'),
      // Also one without anything new in it is work for the database.
      mayKeep: (from = '', begins, bytes) => stored.spend(from, Math.max(4000, bytes)) && (!begins || matches.spend(from, 1)),
    },
  });
  const firstMs = o.firstMs ?? SITE.firstMs;
  const guests = new Live(relay, { maxPayload: MAX_PHONE_MSG, rate: SITE.rate, firstMs, maxBehind: SITE.maxBehind });
  const hosts = new Live(relay, { maxPayload: SITE.hostMessage, rate: SITE.hostRate, firstMs, maxBehind: SITE.maxBehind });
  const visitors = new Visitors(o.settings.connections, o.settings.connectionsEach);
  const beat = setInterval(() => relay.beat(), o.beatMs ?? SITE.beatMs);
  const sweep = setInterval(() => relay.sweep(), SITE.sweepMs);
  const passes = setInterval(() => relay.passes(), SITE.passMs);
  const kept = keptPageHtml(o.store ? o.settings.matches : null);
  const keyOf = (url = ''): string | null => new URLSearchParams(url.split('?')[1] ?? '').get('key');

  const server = createServer((req, res) => {
    safeHeaders(res);
    if (pages.send(req, res)) return;
    const path = (req.url ?? '').split('?')[0]!;
    const key = keyOf(req.url);
    if (req.method === 'GET' && path === '/join' && key !== null && relay.roomByKey(key) !== null) {
      res.setHeader('Cache-Control', 'no-store');
      return sendJoinPage(req, res, o.apk, key, o.store ? 'match' : 'nothing');
    }
    if (req.method === 'GET' && path === '/kept') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return void res.end(kept);
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && path === '/dolanan.apk') return sendApk(req, res, o.apk);
    notFound(res);
  });

  server.on('upgrade', (req, socket, head) => {
    if ((req.url ?? '').split('?')[0] !== '/ws') return refuse(socket, '404 Not Found');
    const key = keyOf(req.url);
    if ((key !== null && relay.roomByKey(key) === null) || !originAllowed(req.headers.origin, req.headers.host)) return refuse(socket, '403 Forbidden');
    const from = addressOf(req, header);
    const left = visitors.enter(from);
    if (!left) {
      o.tallies?.refused('full');
      return refuse(socket, '503 Service Unavailable');
    }
    const who = { from, left, cut: () => { visitors.shut(from); o.tallies?.refused('flood'); } };
    if (key === null) hosts.accept(req, socket, head, undefined, who);
    else guests.accept(req, socket, head, key, who);
  });
  server.on('clientError', (_err, socket) => { if (socket.writable) refuse(socket, '400 Bad Request'); else socket.destroy(); });

  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(o.port, o.address ?? '127.0.0.1', done);
  });
  return {
    port: (server.address() as AddressInfo).port,
    counts: () => relay.counts(),
    drain: () => relay.drain(),
    finish: () => relay.finish(),
    passes: () => relay.passes(),
    close(): void {
      clearInterval(beat);
      clearInterval(sweep);
      clearInterval(passes);
      guests.close();
      hosts.close();
      void stun?.close();
      server.close();
      setTimeout(() => server.closeAllConnections(), 1000).unref();
    },
  };
}
