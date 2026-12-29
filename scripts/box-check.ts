import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';
import { get } from 'node:http';
import { connect } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { save } from '../tests/shared/matchData.ts';

/**
 * The three containers of deploy/compose.yaml on this computer, under another name and other ports, with Caddy's own certificates:
 * `npm run build:site && node --experimental-transform-types --no-warnings scripts/box-check.ts`. It removes them at the end, and only them.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PROJECT = 'dolanan-check';
const [HTTP, HTTPS, ADMIN] = [18080, 18443, 12019];
const secret = (): string => randomBytes(18).toString('base64url');
const env = { PATH: process.env.PATH!, HOME: process.env.HOME!, PROJECT, VERSION: 'check', SITE_NAMES: 'localhost', HTTP_PORT: String(HTTP), HTTPS_PORT: String(HTTPS), FRONT: '10.213.78', ADMIN_PORT: String(ADMIN), CADDY_EXTRA: 'local_certs', SITE_PASS: secret(), SITE_OPEN: 'yes', SITE_ROOMS_EACH: '2', POSTGRES_USER: 'site', POSTGRES_PASSWORD: secret() };
const here = mkdtempSync(join(tmpdir(), 'dolanan-box-'));
const docker = (...a: string[]): string => execFileSync('docker', a, { env, cwd: here, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 });
const compose = (...a: string[]): string => docker('compose', '-f', 'compose.yaml', ...a);
const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

let bad = 0;
async function holds(what: string, ok: () => unknown): Promise<void> {
  let why = '';
  let good = false;
  try { good = Boolean(await ok()); } catch (err) { why = `: ${(err as Error).message.split('\n')[0]}`; }
  if (!good) bad++;
  console.log(`${good ? 'ok    ' : 'FAILED'} ${what}${why}`);
}
interface Got { status: number; body: string; location?: string }
const page = (path: string, o: { from?: string; headers?: object } = {}): Promise<Got> => new Promise((done, fail) => {
  request({ host: '127.0.0.1', port: HTTPS, path, servername: 'localhost', rejectUnauthorized: false, ...(o.from ? { localAddress: o.from } : {}), headers: { host: 'localhost', ...o.headers } }, (r) => {
    let body = '';
    r.on('data', (d) => { body += d; }).on('end', () => done({ status: r.statusCode!, body }));
  }).on('error', fail).end();
});
const open = new Set<WebSocket>();
/** What the first answer is to a page that wants a room; the room stays. */
const room = (n: number, from: string, headers: Record<string, string> = {}): Promise<{ first: any; ws: WebSocket }> => new Promise((done, fail) => {
  const ws = new WebSocket(`wss://127.0.0.1:${HTTPS}/ws`, { servername: 'localhost', rejectUnauthorized: false, localAddress: from, headers: { host: 'localhost', ...headers } } as object);
  open.add(ws);
  ws.on('error', fail).on('open', () => ws.send(JSON.stringify({ type: 'host', key: `the-secret-of-page-${n}` }))).once('message', (d) => done({ first: JSON.parse(d.toString()), ws }));
});
const next = (ws: WebSocket, type: string): Promise<any> => new Promise((done, fail) => {
  const late = setTimeout(() => fail(new Error(`no ${type}`)), 12_000);
  ws.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.type === type) { clearTimeout(late); done(m); } });
});
const answers = (host: string, port: number): Promise<boolean> => new Promise((done) => {
  const s = connect({ host, port, timeout: 1500 });
  s.on('connect', () => { s.destroy(); done(true); }).on('error', () => done(false)).on('timeout', () => { s.destroy(); done(false); });
});
const until = async (ok: () => Promise<boolean>, sec = 60): Promise<boolean> => { for (const end = Date.now() + sec * 1000; Date.now() < end; await sleep(500)) if (await ok().catch(() => false)) return true; return false; };
const inspect = (name: string): any => JSON.parse(docker('inspect', `${PROJECT}-${name}-1`))[0];

try {
  for (const f of ['compose.yaml', 'caddy']) cpSync(join(root, 'deploy', f), join(here, f), { recursive: true });
  docker('build', '-q', '-t', 'dolanan:check', '-f', join(root, 'deploy', 'Dockerfile'), join(root, 'dist-site'));
  compose('up', '-d');
  await holds('the page is there over HTTPS', () => until(async () => (await page('/')).body.includes('data-site="open" data-keeps="yes"')));
  await holds('HTTP leads to it', () => new Promise((done) => { get({ host: '127.0.0.1', port: HTTP, path: '/x', headers: { host: 'localhost' } }, (r) => done(r.statusCode === 308 && /^https:\/\/localhost/.test(r.headers.location ?? ''))).on('error', () => done(false)); }));
  const [ann, bob] = ['127.0.0.2', '127.0.0.3'];
  const first = await room(1, ann);
  await holds('a page gets a room', () => first.first.type === 'roomCreated');
  await holds('one address gets as many as it may, whatever it says of itself', async () => {
    const second = await room(2, ann, { 'x-real-ip': '198.51.100.1', 'cf-connecting-ip': '198.51.100.1' });
    const third = await room(3, ann, { 'x-real-ip': '198.51.100.2', 'cf-connecting-ip': '198.51.100.2', 'x-forwarded-for': '198.51.100.2' });
    return second.first.type === 'roomCreated' && third.first.why === 'busy';
  });
  await holds('and another address its own', async () => (await room(4, bob)).first.type === 'roomCreated');
  // A new database needs some seconds; the game does not wait for it.
  const kept = (age: number): Promise<boolean> => until(async () => { const ok = next(first.ws, 'matchSaved'); first.ws.send(JSON.stringify({ type: 'saveMatch', ...save({ age }) })); return (await ok).ok; });
  await holds('a match is kept', () => kept(20));
  const lan = Object.values(networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal && !a.address.startsWith('172.'))?.address ?? '';
  await holds('from outside only Caddy answers', async () => (await answers(lan, HTTPS)) && (await answers(lan, HTTP)) && !(await answers(lan, ADMIN)) && !(await answers(lan, 5181)));
  await holds('neither the game nor the database has a port, and the database is out of the reach of anything but the game', () => {
    const db = inspect('db');
    return !Object.values(inspect('game').NetworkSettings.Ports ?? {}).some(Boolean) && Object.keys(db.NetworkSettings.Ports ?? {}).every((p) => !db.NetworkSettings.Ports[p]) && JSON.parse(docker('network', 'inspect', `${PROJECT}_inner`))[0].Internal === true;
  });
  await holds('nobody has more rights or memory than it needs', () => {
    const [game, db, caddy] = ['game', 'db', 'caddy'].map(inspect);
    return game.HostConfig.ReadonlyRootfs && caddy.HostConfig.ReadonlyRootfs && game.Config.User === 'node'
      && String(game.HostConfig.CapDrop) === 'ALL' && String(caddy.HostConfig.CapDrop) === 'ALL' && /NET_BIND_SERVICE$/.test(String(caddy.HostConfig.CapAdd)) && !game.HostConfig.CapAdd
      && [game, db, caddy].every((c) => c.HostConfig.Memory > 0 && !c.HostConfig.Privileged && String(c.HostConfig.SecurityOpt).includes('no-new-privileges') && c.HostConfig.LogConfig.Config['max-size'] === '10m' && c.HostConfig.RestartPolicy.Name === 'unless-stopped');
  });
  await holds('it is well, by its own health check', () => until(async () => inspect('game').State.Health.Status === 'healthy', 40));

  compose('stop', 'db');
  await holds('without its database the game goes on', async () => {
    const ok = next(first.ws, 'matchSaved');
    first.ws.send(JSON.stringify({ type: 'saveMatch', ...save({ age: 21 }) }));
    return (await ok).ok === false && (await page('/')).status === 200 && (await page('/kept')).status === 200;
  });
  compose('start', 'db');
  await holds('and keeps matches again once that is back', () => kept(22));

  await holds('a wrong key is refused', async () => (await page('/join?room=ABCD&key=a-key-of-nobody-0001', { from: bob })).status === 404);
  compose('stop', 'game');
  await holds('while there is no game a page says that it comes back', async () => { const r = await page('/', { from: bob }); return r.status === 503 && r.body.includes('being updated') && r.body.includes('sedang diperbarui'); });
  await page('/join?room=ABCD&key=a-key-in-the-address-01', { from: bob });
  compose('start', 'game');
  await holds('and then it does', () => until(async () => (await page('/')).status === 200));

  const stored = (): string => docker('exec', `${PROJECT}-db-1`, 'psql', '-U', 'site', 'site', '-Atc', 'SELECT count(*) FROM matches').trim();
  const before = stored();
  env.FRONT = '10.213.79';
  compose('up', '-d');
  await holds('another inner network, while it runs: the page and the matches are there', () => until(async () => {
    const at = Object.values(inspect('game').NetworkSettings.Networks).map((n: any) => n.IPAddress);
    return at.includes('10.213.79.10') && (await page('/')).body.includes('data-site="open" data-keeps="yes"')
      && Number(before) > 0 && stored() === before;
  }));

  const logs = `${spawnSync('docker', ['compose', '-f', 'compose.yaml', 'logs', '--no-color'], { env, cwd: here, encoding: 'utf8', maxBuffer: 1 << 26 }).stdout}`;
  for (const [what, text] of [['address', /127\.0\.0\.[23]\b|198\.51\.100/], ['key', /a-key-|the-secret-of-page/], ['secret', new RegExp(`${env.SITE_PASS}|${env.POSTGRES_PASSWORD}`)]] as const) {
    await holds(`no ${what} is in the logs (${logs.split('\n').length} lines)`, () => { const m = text.exec(logs); if (m) throw new Error(logs.split('\n').find((l) => text.test(l))!.slice(0, 300)); return logs.length > 500; });
  }
  if (process.argv.includes('--logs')) writeFileSync(join(root, 'dist-site', 'logs.txt'), logs);
} catch (err) {
  bad++;
  console.log(`FAILED ${(err as Error).message}`);
  console.log(spawnSync('docker', ['compose', '-f', 'compose.yaml', 'logs', '--no-color', '--tail', '15'], { env, cwd: here, encoding: 'utf8' }).stdout);
} finally {
  for (const ws of open) ws.terminate();
  spawnSync('docker', ['compose', '-f', 'compose.yaml', 'down', '-v', '--timeout', '3'], { env, cwd: here });
  spawnSync('docker', ['image', 'rm', 'dolanan:check'], { env });
  rmSync(here, { recursive: true, force: true });
}
console.log(bad ? `${bad} FAILED` : 'all of it holds');
process.exit(bad ? 1 : 0);
