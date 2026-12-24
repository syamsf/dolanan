import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import type { Server as HttpServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import pg from 'pg';
import type { Connect, Plugin } from 'vite';
import { dbConfig, parseEnv, pgStore, type Store } from './db.ts';
import { fromHome, Live, originAllowed, refuse } from './live.ts';
import { onlineBy, ownAddress, type OnlineOptions } from './online.ts';
import { CalibrationFullError, MAX_CALIBRATION_BYTES, Relay } from './relay.ts';
import { sendApk, sendJoinPage } from './routes.ts';

function lanIp(): string | null {
  for (const addrs of Object.values(networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family === 'IPv4' && !a.internal) return a.address;
    }
  }
  return null;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** Where a calibration run is saved, relative to the project root (local time). */
export function calibrationFileName(game: string, at: Date): string {
  const d = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}`;
  const t = `${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
  return `calibration/${game}-${d}-${t}.json`;
}

/** calibration/ holds at most this many files; a save past it is refused. */
export const MAX_CALIBRATION_FILES = 200;

/**
 * Writes a calibration file under `root` and resolves to its path relative to `root`. It never
 * overwrites: a taken name gets -2, -3, … before .json. Rejects with CalibrationFullError, writing
 * nothing, once calibration/ holds `maxFiles` files.
 */
export async function writeCalibrationFile(
  root: string, game: string, json: string, at: Date = new Date(), maxFiles = MAX_CALIBRATION_FILES,
): Promise<string> {
  const dir = join(root, 'calibration');
  await mkdir(dir, { recursive: true });
  if ((await readdir(dir)).length >= maxFiles) throw new CalibrationFullError();
  const base = calibrationFileName(game, at).replace(/\.json$/, '');
  for (let n = 1; n <= maxFiles; n++) {
    const rel = n === 1 ? `${base}.json` : `${base}-${n}.json`;
    try {
      await writeFile(join(root, rel), json, { flag: 'wx' });
      return rel;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
  }
  throw new CalibrationFullError();
}

/**
 * The database store from `root`/docker/.env, or null when there is no such file or it names no user
 * and password; then the relay saves files only. The pool connects on first use, so a database that
 * is down costs nothing here: each request then fails and the relay answers without it.
 */
export function openStore(root: string): { store: Store; close: () => Promise<void> } | null {
  let text: string;
  try {
    text = readFileSync(join(root, 'docker', '.env'), 'utf8');
  } catch {
    return null;
  }
  const cfg = dbConfig(parseEnv(text));
  if (!cfg) return null;
  const pool = new pg.Pool(cfg);
  // an idle client that loses its connection emits here; without a listener it would crash the server
  pool.on('error', (err) => console.warn(`[db] ${err.message}`));
  let closing: Promise<void> | null = null; // pool.end() rejects when called twice; an unhandled rejection would end the server
  return { store: pgStore(pool), close: () => (closing ??= pool.end().catch(() => {})) };
}

/** The commit the game runs from, marked -dirty with changes on top; null outside git. */
export function gameVersion(root: string): Promise<string | null> {
  return new Promise((done) => {
    execFile('git', ['describe', '--always', '--dirty'], { cwd: root, timeout: 2000 }, (err, out) => done(err ? null : out.trim().slice(0, 64) || null));
  });
}

export interface RelayPluginOptions {
  /** How often every socket is pinged (ms). */
  pingIntervalMs?: number;
  /** A socket with no pong for this long is terminated (ms). */
  pongTimeoutMs?: number;
  /** For tests: see OnlineOptions. */
  online?: Pick<OnlineOptions, 'command' | 'look' | 'lookMs' | 'ownPort'>;
}

/** What the game needs on top of its page: the relay at /ws, the join page, the app. With `dist`, the built page, it can also go online. */
function serve(httpServer: HttpServer, middlewares: Connect.Server, root: string, opts: RelayPluginOptions, dist?: string): void {
  const apk = join(root, 'dist-apk', 'dolanan.apk');
  const db = openStore(root);
  const relay: Relay = new Relay({
    save: (game, json) => writeCalibrationFile(root, game, json), store: db?.store, version: () => gameVersion(root),
    ...(dist !== undefined ? { online: onlineBy({ relay: () => relay, dist, apk, own: () => ownAddress(root), ...opts.online }) } : {}),
  });
  // the relay itself caps non-host messages at 4096 bytes
  const live = new Live(relay, { maxPayload: 2 * MAX_CALIBRATION_BYTES, pingIntervalMs: opts.pingIntervalMs, pongTimeoutMs: opts.pongTimeoutMs });

  httpServer.on('upgrade', (req, socket, head) => {
    if ((req.url ?? '').split('?')[0] !== '/ws') return; // leave Vite's own HMR upgrades alone
    if (fromHome(req.headers) && originAllowed(req.headers.origin, req.headers.host)) live.accept(req, socket, head);
    else refuse(socket, '403 Forbidden');
  });
  httpServer.on('close', () => { relay.close(); live.close(); void db?.close(); });

  middlewares.use('/api/info', (req, res, next) => {
    if (req.method !== 'GET') return next();
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ lanIp: lanIp() }));
  });
  middlewares.use('/join', (req, res, next) => (req.method === 'GET' ? sendJoinPage(req, res, apk) : next()));
  middlewares.use('/dolanan.apk', (req, res, next) => (req.method === 'GET' || req.method === 'HEAD' ? sendApk(req, res, apk) : next()));
}

export function relayPlugin(opts: RelayPluginOptions = {}): Plugin {
  return {
    name: 'phone-tennis-relay',
    configureServer(server) {
      if (server.httpServer) serve(server.httpServer as HttpServer, server.middlewares, server.config.root, opts);
    },
    // `npm start`
    configurePreviewServer(server) {
      const { root, build } = server.config;
      serve(server.httpServer as HttpServer, server.middlewares, root, opts, resolve(root, build.outDir));
    },
  };
}
