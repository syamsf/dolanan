import { execFile } from 'node:child_process';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import type { Connect, Plugin } from 'vite';
import { WebSocketServer, type WebSocket } from 'ws';
import { dbConfig, parseEnv, pgStore, type Store } from './db.ts';
import { joinPageHtml } from './join-page.ts';
import { CalibrationFullError, MAX_CALIBRATION_BYTES, Relay, type Conn } from './relay.ts';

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

const HOST_RE = /^[A-Za-z0-9.-]+(?::(\d{1,5}))?$/;

/** The HTTP routes shared by the dev and preview servers. */
function addRoutes(middlewares: Connect.Server, root: string): void {
  const apkPath = join(root, 'dist-apk', 'phone-tennis.apk');
  const apkExists = (): boolean => {
    try { return statSync(apkPath).isFile(); } catch { return false; }
  };

  middlewares.use('/api/info', (req, res, next) => {
    if (req.method !== 'GET') return next();
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ lanIp: lanIp() }));
  });

  middlewares.use('/join', (req, res, next) => {
    if (req.method !== 'GET') return next();
    const m = HOST_RE.exec(req.headers.host ?? '');
    if (!m) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Bad Host header');
      return;
    }
    const hostname = (req.headers.host ?? '').split(':')[0];
    const port = m[1] ? Number(m[1]) : 80;
    const raw = new URL(req.url ?? '/', 'http://x').searchParams.get('room')?.toUpperCase() ?? '';
    const room = /^[A-Z]{4}$/.test(raw) ? raw : null;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(joinPageHtml({ host: hostname, port, room, apk: apkExists() }));
  });

  middlewares.use('/phone-tennis.apk', (req, res, next) => {
    if (req.method !== 'GET') return next();
    if (!apkExists()) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('APK not built yet — run npm run apk');
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="phone-tennis.apk"');
    res.setHeader('Content-Length', String(statSync(apkPath).size));
    createReadStream(apkPath).on('error', () => res.destroy()).pipe(res);
  });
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
      const root = server.config.root;
      const db = openStore(root);
      const relay = new Relay({ save: (game, json) => writeCalibrationFile(root, game, json), store: db?.store, version: () => gameVersion(root) });
      // the relay itself caps non-host messages at 4096 bytes
      const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * MAX_CALIBRATION_BYTES });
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
        if (!originAllowed(req.headers.origin, req.headers.host)) {
          socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
          return;
        }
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
      httpServer.on('close', () => { clearInterval(heartbeat); wss.close(); void db?.close(); });

      addRoutes(server.middlewares, root);
    },
    configurePreviewServer(server) {
      addRoutes(server.middlewares, server.config.root);
    },
  };
}
