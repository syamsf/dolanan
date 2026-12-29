import { fork, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { siteSettings } from '../server/settings.ts';
import { openSite } from '../server/site.ts';

/**
 * How the public site bears many games at once: `node --experimental-transform-types --no-warnings scripts/site-load.ts [rooms] [with a friend's screen] [seconds]`.
 * The server is one process, the visitors are others; each room comes from an address of its own.
 * `scripts/site-load.ts deaf`: one page sends all it may to three screens that do not listen, for 25 s.
 */
const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
const at = (all: number[], part: number): number => [...all].sort((a, b) => a - b)[Math.min(all.length - 1, Math.floor(all.length * part))] ?? NaN;
const now = (): number => performance.timeOrigin + performance.now();

// ---- the server -----------------------------------------------------------------
async function serve(rooms: number): Promise<void> {
  const dist = mkdtempSync(join(tmpdir(), 'dolanan-load-'));
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'index.html'), '<html>');
  const site = await openSite({ dist, apk: join(dist, 'none'), port: 0, settings: siteSettings({ SITE_OPEN: 'yes', SITE_ADDRESS_HEADER: 'cf-connecting-ip', SITE_ROOMS: String(rooms) }, 'the-secret-of-the-load') });
  const late = monitorEventLoopDelay({ resolution: 5 });
  let from = process.cpuUsage();
  let since = now();
  process.on('message', (m) => {
    if (m === 'begin') { late.enable(); late.reset(); from = process.cpuUsage(); since = now(); return; }
    const { user, system } = process.cpuUsage(from);
    process.send!({ cpu: (user + system) / 10 / (now() - since), mb: process.memoryUsage.rss() / 1e6, late: [late.percentile(50) / 1e6, late.percentile(99) / 1e6] });
    if (m === 'end') { site.close(); rmSync(dist, { recursive: true }); setTimeout(() => process.exit(), 300); }
  });
  process.send!({ port: site.port });
}

// ---- the visitors ---------------------------------------------------------------
const VIEW = { type: 'moment', at: 0, view: { x: 'x'.repeat(3000) } };
/** `LOAD_AT=<address> LOAD_NAME=<name> LOAD_PASS=<pass>`: a site that runs elsewhere, whose limits for one address have been raised for this. */
const THERE = process.env.LOAD_AT ? { at: process.env.LOAD_AT, name: process.env.LOAD_NAME!, pass: process.env.LOAD_PASS! } : null;
/** One connection, open. */
const line = (port: number, address: string, key?: string): Promise<WebSocket> => new Promise((done, fail) => {
  const ask = key ? `?key=${key}` : '';
  const ws = THERE ? new WebSocket(`wss://${THERE.at}/ws${ask}`, { servername: THERE.name, rejectUnauthorized: false, headers: { host: THERE.name } } as object)
    : new WebSocket(`ws://127.0.0.1:${port}/ws${ask}`, { headers: { 'cf-connecting-ip': address } });
  ws.on('unexpected-response', (_q, r) => { fail(new Error(String(r.statusCode))); ws.terminate(); }).on('error', fail).on('open', () => done(ws));
});
const addressOf = (n: number): string => `10.${n >> 16}.${(n >> 8) & 255}.${n & 255}`;
const page = (port: number, n: number, heard: (m: any) => void): Promise<{ ws: WebSocket; first: any }> => line(port, addressOf(n)).then((ws) => new Promise((done) => {
  let first: any = null;
  ws.on('message', (d) => { const m = JSON.parse(d.toString()); if (first) heard(m); else done({ ws, first: first = m }); });
  ws.send(JSON.stringify({ type: 'host', key: `the-secret-of-page-${n}`, ...(THERE ? { pass: THERE.pass } : {}) }));
}));

async function visit(port: number, from: number, to: number, screens: number): Promise<void> {
  const took: number[] = [];
  let measuring = false;
  let [made, joined, moments] = [0, 0, 0];
  const timers: ReturnType<typeof setInterval>[] = [];
  const say = (ws: WebSocket, m: object): void => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };
  for (let n = from; n < to; n++) {
    const { ws, first } = await page(port, n, (m) => { if (measuring && m.type === 'fromPhone' && m.msg.type === 'blade') took.push(now() - m.msg.t); });
    if (first.type !== 'roomCreated') continue;
    made++;
    for (const i of [1, 2]) {
      const p = await line(port, addressOf(n), first.key);
      p.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.type === 'joined') { joined++; say(p, { type: 'ready' }); } if (m.type === 'ping') say(p, { type: 'pong', id: m.id, h0: m.h0, p: 1 }); });
      say(p, { type: 'join', v: 4, room: first.room, name: 'Load', clientId: `phone-${n}-${i}`, device: { model: 'Load', android: '16', app: '1.19' } });
      setTimeout(() => timers.push(setInterval(() => say(p, { type: 'blade', t: now(), q: [1, 0, 0, 0], step: 10, g: Array(18).fill(1) }), 50)), Math.random() * 50);
      timers.push(setInterval(() => say(ws, { type: 'toPhone', clientId: `phone-${n}-${i}`, msg: { type: 'ping', id: 1, h0: 1 } }), 1000));
    }
    if (n < screens) {
      const tv = await line(port, addressOf(n), first.key);
      tv.on('message', (d) => { if (d.toString().startsWith('{"type":"moment"')) moments++; });
      say(tv, { type: 'screen', v: 4, room: first.room, id: 'tv' });
      timers.push(setInterval(() => say(tv, { type: 'got', s: 1, at: 1, late: 100 }), 200));
      setTimeout(() => timers.push(setInterval(() => say(ws, { type: 'toScreen', screen: 'tv', msg: VIEW }), 33)), Math.random() * 33);
    }
  }
  process.on('message', (m) => {
    if (m === 'begin') { measuring = true; took.length = moments = 0; return; }
    process.send!({ took, moments }, () => { if (m === 'end') process.exit(); });
  });
  await sleep(500);
  process.send!({ made, joined });
}

const child = (...a: (string | number)[]): ChildProcess => fork(fileURLToPath(import.meta.url), a.map(String), { execArgv: process.execArgv });
const told = (c: ChildProcess): Promise<any> => new Promise((r) => { c.once('message', r); });

async function deaf(): Promise<void> {
  const server = child('serve', 5);
  const { port } = await told(server);
  const p = await page(port, 0, () => {});
  let left = 0;
  const come = async (id: string): Promise<void> => {
    const tv = await line(port, addressOf(0), p.first.key).catch(() => null);
    if (!tv) return;
    tv.on('error', () => {}).on('close', () => { left++; void come(id); });
    tv.send(JSON.stringify({ type: 'screen', v: 4, room: p.first.room, id }));
    await sleep(50);
    tv.pause();
    const alive = setInterval(() => { if (tv.readyState === tv.OPEN) tv.pong(); else clearInterval(alive); }, 1000);
  };
  for (const id of ['a', 'b', 'c']) await come(id);
  let sent = 0;
  setInterval(() => { for (const screen of ['a', 'b', 'c']) { p.ws.send(JSON.stringify({ type: 'toScreen', screen, msg: { x: 'x'.repeat(60_000) } })); sent += 0.06; } }, 200);
  for (let i = 0; i < 5; i++) {
    await sleep(5000);
    server.send('tell');
    console.log(`after ${(i + 1) * 5} s: ${sent.toFixed(0)} MB sent, memory ${(await told(server)).mb.toFixed(0)} MB, left ${left} times; the page itself is ${p.ws.readyState === p.ws.OPEN ? 'still there' : 'gone'}`);
  }
  server.kill();
  process.exit();
}

const [role, ...args] = process.argv.slice(2);
if (role === 'serve') await serve(Number(args[0]));
else if (role === 'deaf') await deaf();
else if (role === 'visit') await visit(...(args.map(Number) as [number, number, number, number]));
else {
  const [rooms = 200, screens = 50, seconds = 40] = process.argv.slice(2).map(Number);
  const server = child('serve', rooms); // also when the site is elsewhere: then it only stands by
  const { port } = await told(server);
  const WORKERS = 4;
  const visitors = Array.from({ length: WORKERS }, (_, i) => child('visit', port, Math.floor((rooms * i) / WORKERS), Math.floor((rooms * (i + 1)) / WORKERS), screens));
  // The screens are in the first rooms, and so with the first visitors: they have more to do than the others.
  const all = await Promise.all(visitors.map(told));
  console.log(`Rooms: ${all.reduce((n, a) => n + a.made, 0)} of ${rooms}, phones: ${all.reduce((n, a) => n + a.joined, 0)}, other screens: ${screens}`);
  const measure = async (what: string, sec: number, last = false): Promise<void> => {
    for (const c of [server, ...visitors]) c.send('begin');
    await sleep(sec * 1000);
    const answers = [server, ...visitors].map(told);
    for (const c of [server, ...visitors]) c.send(last ? 'end' : 'tell');
    const [s, ...v] = await Promise.all(answers);
    const took = v.flatMap((x) => x.took as number[]);
    if (!THERE) console.log(`${what}: processor ${s.cpu.toFixed(0)}% of one core, memory ${s.mb.toFixed(0)} MB, timers late by ${s.late[0].toFixed(1)} ms, 99% ${s.late[1].toFixed(1)} ms (5 of it are how it is measured)`);
    console.log(`  phone to page: ${took.length} messages, middle ${at(took, 0.5).toFixed(1)} ms, 99% ${at(took, 0.99).toFixed(1)} ms, longest ${at(took, 1).toFixed(0)} ms; ${Math.round(v.reduce((n, x) => n + x.moments, 0) / sec)} pictures a second to other screens`);
  };
  await measure('Everyone plays', seconds, THERE !== null);

  if (THERE) process.exit();
  const late = await page(port, 60_000, () => {});
  console.log(`One room more: ${late.first.why ?? late.first.type}`);
  // Somebody sends as fast as it can, again and again.
  let cut = 0;
  let going = true;
  const flood = async (): Promise<void> => {
    while (going) {
      const ws = await line(port, '10.200.0.1').catch(() => null);
      if (!ws) { await sleep(10); continue; }
      ws.on('error', () => {});
      const gone = new Promise<void>((r) => { ws.on('close', () => r()); });
      while (ws.readyState === ws.OPEN && going) { for (let i = 0; i < 50; i++) ws.send('x'.repeat(4000)); await sleep(0); }
      ws.terminate();
      await gone;
      cut++;
    }
  };
  const floods = [flood(), flood(), flood()];
  await measure('With one who sends as fast as it can', 8, true);
  going = false;
  await Promise.all(floods);
  console.log(`  cut off ${cut} times`);
  process.exit();
}
