import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { lookup } from 'node:dns/promises';
import { existsSync, readFileSync } from 'node:fs';
import { get } from 'node:http';
import { request } from 'node:https';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { connect as tls } from 'node:tls';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { parseEnv } from '../server/db.ts';
import { NOTHING } from '../tests/server/folder.ts';
import type { RelayPass } from '../src/shared/protocol.ts';
import { askRelay } from './turn.ts';

/**
 * `npm run site:check [name]`: the public site as a stranger sees it, from here. For the practice server SITE_AT is its address, and SITE_CERT=any takes
 * a certificate that nobody vouches for.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const env: Record<string, string | undefined> = { ...(existsSync(join(root, '.env')) ? parseEnv(readFileSync(join(root, '.env'), 'utf8')) : {}), ...process.env };
const name = process.argv[2] ?? env.SITE_NAMES?.split(',')[0]?.trim();
if (!name) {
  console.error('Which site? npm run site:check play.example.com');
  process.exit(1);
}
const at = env.SITE_AT || (await lookup(name, 4).then((r) => r.address, () => ''));
if (!at) {
  console.error(`${name} leads nowhere yet.`);
  process.exit(1);
}
const any = env.SITE_CERT === 'any';
const to = { host: at, servername: name, rejectUnauthorized: !any };

let bad = 0;
async function holds(what: string, ok: () => Promise<boolean | string>): Promise<void> {
  const said = await ok().catch((err: Error) => err.message.split('\n')[0]!);
  if (said !== true) bad++;
  console.log(`${said === true ? 'ok    ' : 'WRONG '} ${what}${typeof said === 'string' ? `: ${said}` : ''}`);
}
const answers = (port: number): Promise<boolean> => new Promise((done) => {
  const s = connect({ host: at, port, timeout: 4000 });
  s.on('connect', () => { s.destroy(); done(true); }).on('error', () => done(false)).on('timeout', () => { s.destroy(); done(false); });
});
const page = (path: string): Promise<{ status: number; body: string }> => new Promise((done, fail) => {
  request({ ...to, path, headers: { host: name }, timeout: 15_000 }, (r) => { let body = ''; r.on('data', (d) => { body += d; }).on('end', () => done({ status: r.statusCode!, body })); }).on('error', fail).on('timeout', function (this: any) { this.destroy(new Error('no answer')); }).end();
});
const line = (headers: Record<string, string> = {}): Promise<WebSocket | number> => new Promise((done, fail) => {
  const ws = new WebSocket(`wss://${at}/ws`, { ...to, headers: { host: name, ...headers } } as object);
  ws.on('open', () => done(ws)).on('unexpected-response', (_q, r) => { done(r.statusCode!); ws.terminate(); }).on('error', fail);
});

/** From where the helper for direct lines sees this computer (server/stun.ts); asked three times, as a packet may be lost. */
const seenFrom = (port: number): Promise<string> => new Promise((done, fail) => {
  const s = createSocket('udp4');
  const [head, id] = [Buffer.from('000100002112a442', 'hex'), randomBytes(12)];
  const asks = [0, 700, 1400].map((ms) => setTimeout(() => s.send(Buffer.concat([head, id]), port, at), ms));
  const end = (): void => { [...asks, late].forEach(clearTimeout); s.close(); };
  const late = setTimeout(() => { end(); fail(new Error(`UDP ${port} does not answer: it has to be open in the firewall of whoever rents you the server`)); }, 4000);
  s.on('error', () => {}).on('message', (m) => {
    if (m.length < 32 || !m.subarray(8, 20).equals(id)) return;
    end();
    done([0, 1, 2, 3].map((i) => m[28 + i]! ^ m[4 + i]!).join('.'));
  });
});

/** On a server with other things on it (BEHIND) only what is ours is looked at: the rest is somebody else's. */
const beside = Boolean(env.BEHIND);
const PORTS = { open: [22, 80, 443], closed: beside ? [5180, 5181] : [2019, 2375, 2376, 3000, 5180, 5181, 5432, 8080, 55432] };
await holds('the ports for visitors and for you answer', async () => { const no = (await Promise.all(PORTS.open.map(async (p) => [p, await answers(p)] as const))).filter(([, y]) => !y); return no.length === 0 || `${no.map(([p]) => p).join(', ')} do not`; });
await holds(beside ? 'the game itself does not' : 'no other one does', async () => { const yes = (await Promise.all(PORTS.closed.map(async (p) => [p, await answers(p)] as const))).filter(([, y]) => y); return yes.length === 0 || `${yes.map(([p]) => p).join(', ')} are open to everyone`; });
await holds('without HTTPS one is led to it', () => new Promise((done, fail) => { get({ host: at, port: 80, path: '/', headers: { host: name }, timeout: 8000 }, (r) => { r.resume(); done((r.statusCode === 308 || r.statusCode === 301) && (r.headers.location ?? '').startsWith('https://') || `it answers ${r.statusCode}`); }).on('error', fail); }));
await holds('the certificate is good, and for 14 days at least', () => new Promise((done, fail) => {
  const s = tls({ ...to, port: 443 }, () => { const days = (Date.parse(s.getPeerCertificate().valid_to) - Date.now()) / 864e5; s.destroy(); done(any || days >= 14 || `it ends in ${days.toFixed(0)} days`); }).on('error', fail);
}));
const front = await page('/').catch(() => ({ status: 0, body: '' }));
const [open, keeps] = [/data-site="open"/.test(front.body), /data-keeps="yes"/.test(front.body)];
await holds(`the page is there; the site is ${open ? 'OPEN TO EVERYONE' : 'closed'}, and ${keeps ? 'keeps matches without names' : 'keeps nothing'}`, async () => front.status === 200 && /data-site=/.test(front.body) || `it answers ${front.status}`);
const helper = /data-helper="(\d+)"/.exec(front.body)?.[1] ?? env.SITE_STUN;
if (helper) {
  await holds('the helper for direct lines answers, and sees where one comes from', async () => {
    const from = await seenFrom(Number(helper));
    if (/^(10|127|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(from) && at !== '127.0.0.1') return `it sees ${from}: that is an address inside the server`;
    return front.body.includes('data-helper=') || 'but the page does not know of it: deploy once more';
  });
}
// 400: some web servers refuse an odd path themselves.
await holds('what is private is not there', async () => { const seen = []; for (const p of NOTHING) if (![404, 400].includes((await page(p)).status)) seen.push(p); return seen.length === 0 || seen.join(' '); });
await holds('"What is kept" says what is true', async () => (await page('/kept')).body.includes('Nothing about you or your matches is stored') === !keeps);
await holds(open ? 'anyone gets a room' : 'without your link there is no room', async () => {
  const ws = await line();
  if (typeof ws === 'number') return `it answers ${ws}`;
  const said: any = await new Promise((r) => { ws.once('message', (d) => r(JSON.parse(d.toString()))); ws.send(JSON.stringify({ type: 'host', key: 'a-page-that-only-looks' })); });
  ws.terminate();
  return open ? said.type === 'roomCreated' || String(said.why) : said.why === 'closed' || (said.why === 'updating' ? 'it still waits for an update, and takes nobody: deploy once more' : 'there is one');
});
if (env.SITE_RELAY) {
  await holds('the relay answers, and passes on between its own ends only', async () => {
    const port = Number(env.SITE_RELAY);
    if (!open) return (await askRelay({ ip: at, port, user: '1:x', pass: 'x' })).error === 401 || 'it takes anyone'; // without a room there is no password
    const ws = await line();
    if (typeof ws === 'number') return `the site answers ${ws}`;
    const pass = await new Promise<RelayPass | null>((r) => {
      const late = setTimeout(() => r(null), 5000);
      ws.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.type === 'relay') { clearTimeout(late); r(m); } });
      ws.send(JSON.stringify({ type: 'host', key: 'a-page-that-only-looks' }));
    });
    ws.terminate();
    if (!pass) return 'the site does not tell of it: deploy once more';
    const [good, wrong] = [await askRelay({ ...pass, peers: [pass.ip, '8.8.8.8', '10.0.0.1', '172.17.0.1'] }), await askRelay({ ...pass, pass: 'x' })];
    if (good.relayed !== pass.ip) return good.relayed === null ? `it does not know the password (${good.error})` : `it says it is at ${good.relayed}, and the site that it is at ${pass.ip}: SITE_RELAY_IP`;
    if (good.peers.join() !== 'ok,403,403,403') return `it answers ${good.peers.join(', ')}: IT PASSES ON TO OTHERS, take SITE_RELAY out and deploy`;
    return wrong.error === 401 || 'it takes a wrong password';
  });
}
await holds('nobody gets round the limits by saying that they come from elsewhere', async () => {
  const most = Number(env.SITE_CONNECTIONS_EACH || 40);
  const all: (WebSocket | number)[] = [];
  // A line may go out by a few addresses in turn, as that of a phone company: each of them has a limit of its own.
  const enough = beside ? most * 4 : most;
  for (let i = 0; i < enough + 1 && !all.includes(503); i += 8) all.push(...await Promise.all(Array.from({ length: Math.min(8, enough + 1 - i) }, (_, k) => { const a = `198.51.100.${i + k + 1}`; return line({ 'x-real-ip': a, 'x-forwarded-for': a, 'cf-connecting-ip': a, forwarded: `for=${a}` }); })));
  for (const ws of all) if (typeof ws !== 'number') ws.terminate();
  return all.includes(503) || `${all.length} connections at once were taken`;
});
if (env.DEPLOY_TO && !beside) {
  const ssh = (user: string, ...o: string[]): string => { const r = spawnSync('ssh', [...(env.DEPLOY_SSH_CONFIG ? ['-F', env.DEPLOY_SSH_CONFIG] : []), '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', ...o, env.DEPLOY_TO!.replace(/^[^@]+/, user), 'echo in'], { encoding: 'utf8' }); return r.stdout + r.stderr; };
  await holds('SSH takes keys only, and never root', async () => {
    const [root_, word] = [ssh('root'), ssh('dolanan', '-o', 'PubkeyAuthentication=no')];
    const wrong = [...(/denied/i.test(root_) && !/^in$/m.test(root_) ? [] : ['root gets in']), ...(/Permission denied \(publickey\)/.test(word) ? [] : ['it takes passwords'])];
    return wrong.length === 0 || wrong.join(', and ');
  });
}
console.log(bad ? `${bad} WRONG` : 'All of it is as it should be.');
process.exit(bad ? 1 : 0);
