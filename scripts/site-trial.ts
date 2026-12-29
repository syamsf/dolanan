import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { WebSocket } from 'ws';
import { dbConfig, parseEnv } from '../server/db.ts';
import { siteSettings } from '../server/settings.ts';
import { openSite } from '../server/site.ts';
import { siteStore } from '../server/siteStore.ts';
import { openPage, type Page } from './browser.ts';

/**
 * Tries the public site out on this computer: one page for each game, with two pretend phones and a pretend screen of a friend, whose line is cut in
 * the middle of the match. `node --experimental-transform-types --no-warnings scripts/site-trial.ts [folder for pictures [game]]`,
 * after `vite build`. With `TRIAL_DB=<docker/.env>` the site keeps its matches in the database `game_test` there, and they are looked at.
 * With `TRIAL_GPU=1` the pages draw with the graphics card, one after the other, at full speed: then three friends look on, and the phones play until something is kept.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [pictures, only] = process.argv.slice(2);
const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
async function until(what: string, ok: () => boolean | Promise<boolean>, ms = 30_000): Promise<void> {
  for (const end = Date.now() + ms; !(await ok());) {
    if (Date.now() > end) throw new Error(`waited for: ${what}`);
    await sleep(100);
  }
}

/** Something on the way to the site that can be cut, or fall silent without a word. */
async function road(to: number, at = '127.0.0.1'): Promise<{ port: number; way: 'open' | 'cut' | 'silent'; set(way: 'open' | 'cut' | 'silent'): void; close(): void }> {
  const pairs = new Set<[Socket, Socket]>();
  const self = {
    port: 0, way: 'open' as 'open' | 'cut' | 'silent',
    set(way: 'open' | 'cut' | 'silent'): void {
      self.way = way;
      if (way !== 'open') for (const p of pairs) for (const s of p) way === 'cut' ? s.destroy() : s.pause();
    },
    close(): void { server.close(); for (const p of pairs) for (const s of p) s.destroy(); },
  };
  const server = createServer((a) => {
    if (self.way !== 'open') return void (self.way === 'cut' ? a.destroy() : a.on('error', () => {}));
    const b = connect(to, at);
    const pair: [Socket, Socket] = [a, b];
    pairs.add(pair);
    for (const [x, y] of [[a, b], [b, a]] as const) {
      x.pipe(y);
      x.on('error', () => {}).on('close', () => { pairs.delete(pair); y.destroy(); });
    }
  });
  await new Promise<void>((r) => { server.listen(0, '127.0.0.1', r); });
  self.port = (server.address() as AddressInfo).port;
  return self;
}

/** A phone with app 1.19 that answers, holds still, and knows what it was told last. */
function phone(open: () => WebSocket, room: string, name: string, blade: boolean): { state: any; ended: string | null; swings: boolean; close(): void } {
  const ws = open();
  const self = { state: null as any, ended: null as string | null, swings: false, close: () => { clearInterval(moves); clearInterval(plays); ws.close(); } };
  const say = (m: object): void => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };
  ws.on('open', () => say({ type: 'join', v: 4, room, name, clientId: `phone-${name}`, device: { model: 'Pretend', android: '16', app: '1.19' } }));
  ws.on('message', (d) => {
    const m = JSON.parse(d.toString());
    if (m.type === 'joined') say({ type: 'ready' });
    if (m.type === 'ping') say({ type: 'pong', id: m.id, h0: m.h0, p: performance.now() });
    if (m.type === 'state') self.state = m;
    if (m.type === 'error') self.ended = m.reason;
  });
  ws.on('error', () => {});
  const moves = setInterval(() => { if (blade && self.state?.sword === 'fight') say({ type: 'blade', t: performance.now(), q: [1, 0, 0, 0], step: 10, g: [0, 0, 0, 0, 0, 0] }); }, 40);
  const plays = setInterval(() => {
    if (!self.swings) return;
    if (self.state?.prompt === 'serve') say({ type: 'serveReady', t: performance.now() });
    else say({ type: 'swing', t: performance.now(), power: 0.7, side: 'fore', shot: 'flat' });
  }, 1100);
  return self;
}

/** Another screen, which confirms what it gets and counts it. */
function friend(open: () => WebSocket, room: string, id = 'friend-tv'): { moments: number; about: any; ended: boolean; close(): void } {
  const ws = open();
  let at: number | null = null;
  const self = { moments: 0, about: null as any, ended: false, close: () => { clearInterval(tells); ws.close(); } };
  ws.on('open', () => ws.send(JSON.stringify({ type: 'screen', v: 4, room, id })));
  ws.on('message', (d) => {
    const m = JSON.parse(d.toString());
    if (m.type === 'moment') { self.moments++; at = m.at; }
    if (m.type === 'about') self.about = m.about;
    if (m.type === 'screenJoined') at = null;
    if (m.type === 'ended') self.ended = true;
  });
  ws.on('error', () => {});
  const tells = setInterval(() => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: 'got', s: performance.now(), at, late: 100 })); }, 200);
  return self;
}

interface Try { game: string; mode: string; special?: string; way: 'cut' | 'silent'; sec: number }
const TRIES: Try[] = [
  { game: 'Tennis', mode: 'Versus', way: 'cut', sec: 5 },
  { game: 'Badminton', mode: 'Versus', way: 'silent', sec: 8 },
  { game: 'Bowling', mode: 'Friends', way: 'cut', sec: 5 },
  { game: 'Archery', mode: 'Friends', way: 'cut', sec: 5 },
  { game: 'Sword duel', mode: 'Versus', way: 'cut', sec: 5 },
  { game: 'Last Shell', mode: 'Friends', way: 'cut', sec: 5 },
  { game: 'Last Shell', mode: 'Friends', special: 'With the stall', way: 'silent', sec: 8 },
  { game: 'Tennis', mode: 'Versus', way: 'cut', sec: 70 },
];
const PASS = 'trial-secret-0001';
const GPU = process.env.TRIAL_GPU === '1';
/** `TRIAL_AT=<address> TRIAL_NAME=<name> TRIAL_PASS=<pass>`: against a site that runs elsewhere, such as on the practice server. */
const THERE = process.env.TRIAL_AT ? { at: process.env.TRIAL_AT, name: process.env.TRIAL_NAME!, pass: process.env.TRIAL_PASS! } : null;
const LOST = 'Lost the connection';

async function attempt(site: number, o: Try): Promise<string> {
  const line = await (THERE ? road(443, THERE.at) : road(site));
  const secure = { servername: THERE?.name, rejectUnauthorized: false, headers: { host: THERE?.name } };
  const url = THERE ? `https://${THERE.name}:${line.port}` : `http://127.0.0.1:${line.port}`;
  const undo: (() => void)[] = [() => line.close()];
  let page: Page | null = null;
  try {
    page = await openPage(`${url}/#try=${THERE?.pass ?? PASS}`, { width: 480, height: 270, gpu: GPU, flags: THERE ? [`--host-resolver-rules=MAP ${THERE.name} 127.0.0.1`, '--ignore-certificate-errors'] : [] });
    undo.push(page.close);
    const p = page;
    const text = (): Promise<string> => p.run<string>('document.body.innerText');
    const press = (label: string): Promise<boolean> => p.run(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.querySelector('.tile-name') ?? x).textContent === ${JSON.stringify(label)} && !x.disabled && x.checkVisibility()); b?.click(); return !!b; })()`);
    await until('the title', () => p.run("!!document.querySelector('button')"));
    // What the page sends, and that it is the same page all the time.
    await p.run(`(() => { window.mine = { most: 0, busiest: 0, second: 0 }; const send = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { mine.most = Math.max(mine.most, d.length); mine.second++; return send.call(this, d); }; setInterval(() => { mine.busiest = Math.max(mine.busiest, mine.second); mine.second = 0; }, 1000); })()`);
    await p.run("document.querySelector('.front-go').click()");
    await until('the link', () => p.run("!!document.querySelector('.bar-link')?.value"));
    const link = new URL(await p.run<string>("document.querySelector('.bar-link').value"));
    const [room, key] = [link.searchParams.get('room')!, link.searchParams.get('key')!];
    const ws = () => new WebSocket(THERE ? `wss://${THERE.at}/ws?key=${key}` : `ws://127.0.0.1:${site}/ws?key=${key}`, (THERE ? secure : {}) as object);
    const phones = ['Ann', 'Budi'].map((name) => phone(ws, room, name, o.game === 'Sword duel'));
    const tv = friend(ws, room);
    undo.push(...phones.map((x) => x.close), tv.close, ...(GPU ? ['friend-2', 'friend-3'].map((id) => friend(ws, room, id).close) : []));
    await until(`${o.game} to choose`, () => press(o.game));
    if (o.game === 'Last Shell') await until('the word before it', () => press('Play it'));
    await until(`${o.mode} to choose`, () => press(o.mode));
    if (o.special) await until(o.special, () => press(o.special!));
    await until('the match may start', () => press('Start match'), 45_000);
    await until('how to hold the phone, the first time', () => press('Go'));
    const playing = (): boolean => phones.every((x) => x.state?.screen === 'match');
    await until('both phones play', playing);
    await sleep(4000);
    const before = { slots: phones.map((x) => x.state.slot), score: phones.map((x) => x.state.score), match: tv.about.match };
    line.set(o.way);
    await until('the page says so', async () => (await text()).includes(LOST), 15_000); // after 5 s of silence, but a page drawn by the processor may stand still for seconds itself
    const [cut, seen] = [Date.now(), tv.moments];
    await sleep(500);
    if (pictures) await p.shot(join(pictures, `${o.game}-${o.sec}.png`));
    await sleep(Math.max(0, o.sec * 1000 - (Date.now() - cut)));
    line.set('open');
    if (o.sec > 60) {
      await until('the page says that it has ended', async () => (await text()).includes('has ended'), 12_000);
      if (!phones.every((x) => x.ended === 'hostLeft') || !tv.ended) throw new Error('phones or screen were not told');
      if (pictures) await p.shot(join(pictures, 'ended.png'));
      if (!await press('New game')) throw new Error('no new game');
      await until('the title again', () => p.run("!!document.querySelector('.front-go') && !window.mine"));
    } else {
      await until('it says when it goes on', async () => (await text()).includes('Back in'), 12_000);
      await until('the line is back', async () => !(await text()).includes(LOST), 12_000); // a try that hangs is given 5 s, and then a second goes by
      await until('the friend sees the match again', () => tv.moments > seen + 3, 10_000); // drawn by the processor, a page has only 2 or 3 pictures a second
      await until('both phones play again', playing, 6000);
      const after = { slots: phones.map((x) => x.state.slot), score: phones.map((x) => x.state.score), match: tv.about.match };
      if (JSON.stringify(after) !== JSON.stringify(before)) throw new Error(`was ${JSON.stringify(before)}, is ${JSON.stringify(after)}`);
      if (/Waiting for/.test(await text())) throw new Error(`still waits: ${await text()}`);
    }
    if (GPU && pool && o.game === 'Badminton') { // whoever swings blindly gets a rally there; a toss in tennis they never meet
      for (const x of phones) x.swings = true;
      const kept = async (): Promise<number> => (await pool.query("SELECT count(*)::int AS n FROM shots JOIN matches m ON m.id = match_id WHERE m.game_version = 'trial' AND game = $1", [o.game.toLowerCase()])).rows[0].n;
      await until('a point is kept', async () => (await kept()) > 0, 40_000);
    }
    const sent = await p.run<{ most: number; busiest: number } | undefined>('window.mine');
    const wrong = p.said.filter((s) => s.startsWith('ERROR'));
    if (wrong.length > 0) throw new Error(wrong.join('\n'));
    return `ok     ${sent ? `largest message ${sent.most} B, at most ${sent.busiest} a second` : 'ended everywhere, and a new game can begin'}`;
  } catch (err) {
    if (page && pictures) await page.shot(join(pictures, `FAILED-${o.game}-${o.sec}.png`)).catch(() => {});
    return `FAILED ${(err as Error).message}${page?.said.length ? `\n  page: ${page.said.slice(-5).join('\n  ')}` : ''}`;
  } finally {
    for (const f of undo.reverse()) f();
  }
}

const none = mkdtempSync(join(tmpdir(), 'dolanan-trial-'));
const pool = process.env.TRIAL_DB ? new pg.Pool(dbConfig(parseEnv(readFileSync(process.env.TRIAL_DB, 'utf8')), 'game_test')!) : null;
const settings = siteSettings({ SITE_OPEN: 'yes', SITE_ADDRESS_HEADER: 'none', SITE_ROOMS_EACH: '20', SITE_CONNECTIONS_EACH: '200' }, PASS);
const site = await openSite({ dist: join(root, 'dist'), apk: join(none, 'none.apk'), port: 0, settings, ...(pool ? { store: siteStore(pool, { matches: 1000, mb: 5000 }), version: async () => 'trial' } : {}) });
let bad = 0;
const queue = TRIES.filter((t) => !only || t.game === only).sort((a, b) => b.sec - a.sec);
// Four at a time: each one draws with the processor.
await Promise.all(Array.from({ length: GPU ? 1 : 4 }, async () => {
  for (let o = queue.shift(); o; o = queue.shift()) {
    const said = await attempt(site.port, o);
    if (said.startsWith('FAILED')) bad++;
    console.log(`${o.game}${o.special ? `, ${o.special}` : ''}, ${o.way} for ${o.sec} s: ${said}`);
  }
}));
if (pool) {
  const { rows } = await pool.query("SELECT game, name, model, m.game_version FROM match_players JOIN matches m ON m.id = match_id WHERE m.game_version = 'trial'");
  const text = (await Promise.all(['players', 'matches', 'match_players', 'points', 'throws', 'arrows', 'strikes', 'shells', 'shell_runs'].map(async (t) => JSON.stringify((await pool.query(`SELECT * FROM ${t}`)).rows)))).join();
  const told = ['Ann', 'Budi', 'phone-Ann'].filter((x) => text.includes(x));
  console.log(`Kept: ${rows.length} players of ${new Set(rows.map((r) => r.game)).size} sports, called ${[...new Set(rows.map((r) => r.name))].join(', ')}, with ${[...new Set(rows.map((r) => r.model))].join(', ')}. ${told.length ? `FAILED: it says ${told.join()}` : 'No name and no phone ID in it.'}`);
  if (told.length > 0) bad++;
  await pool.end();
}
site.close();
rmSync(none, { recursive: true });
setTimeout(() => process.exit(bad > 0 ? 1 : 0), 700);
